import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildRehearsalSource } from '../../../scripts/uni-demo-rehearsal-source.mjs';
import { migrate } from '../../../src/modules/database/migrate.mjs';
import { createDatabasePool } from '../../../src/modules/database/pool.mjs';
import {
  bootstrapLocalSyntheticIdentity,
  createLocalSyntheticIdentityService,
  LOCAL_SYNTHETIC_ACTORS,
  LOCAL_SYNTHETIC_ISSUER,
  preparePublicGuestIdentity,
} from '../../../src/modules/identity/local-synthetic.mjs';
import { installDemoPreparation } from '../../../src/local/demo-preparation.mjs';
import { applyPublicDemoSpeedups } from '../../../src/local/public-demo-speedups.mjs';
import { seedUniDemoOfferings } from '../../../src/local/uni-demo-seed.mjs';
import {
  backupLocalDatabase,
  deactivateServingDb,
  inspectServingWatermarks,
  reconcileAndRestoreServingBackup,
  rotateServingDbEpoch,
} from '../../../src/local/database-backup.mjs';
import { startPersistentPostgres } from '../../../src/local/postgres.mjs';
import { ownerApprove, ownerConfirmSingleton } from '../../../src/local/owner-publication.mjs';
import { createTrackBRuntime } from '../../../src/local/track-b.mjs';
import { restoreArchive, startUniDemo } from '../../../src/local/uni-demo.mjs';
import { bankRequest, loginActor } from '../bank/harness.mjs';
import { cleanupInReverse } from './cleanup-order.mjs';

const PUBLIC_ORIGIN = 'https://demo.example';
const SYNTH_ENV = {
  NODE_ENV: 'test',
  LOCAL_SYNTHETIC_ONLY: 'true',
  LOCAL_AUTH_TRUSTED_ORIGIN: 'http://127.0.0.1:1',
};

function call(demo, pathname, { method = 'GET', host = 'demo.example', origin, headers = {}, body, jar } = {}) {
  const send = { host, ...headers };
  if (origin !== undefined) send.origin = origin;
  else if (method !== 'GET') send.origin = PUBLIC_ORIGIN;
  if (jar) {
    send.cookie = jar.cookies.join('; ');
    if (method !== 'GET') send['x-csrf-token'] = jar.csrf ?? '';
  }
  if (body !== undefined) send['content-type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest({ host: '127.0.0.1', port: demo.port, path: pathname, method, headers: send }, (incoming) => {
      const chunks = [];
      incoming.on('data', (chunk) => chunks.push(chunk));
      incoming.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: incoming.statusCode,
          headers: incoming.headers,
          text,
          json: () => JSON.parse(text),
          setCookies: incoming.headers['set-cookie'] ?? [],
        });
      });
    });
    outgoing.on('error', reject);
    outgoing.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

function jarFrom(response) {
  const pair = (name) => response.setCookies.find((cookie) => cookie.startsWith(`${name}=`)).split(';', 1)[0];
  const cookies = [pair('tsa_local_session'), pair('tsa_local_csrf')];
  return { cookies, csrf: cookies[1].slice('tsa_local_csrf='.length) };
}

async function newGuest(demo) {
  const response = await call(demo, '/local-auth/guest', { method: 'POST', body: {} });
  return { response, jar: response.status === 201 ? jarFrom(response) : null };
}

function firstValidAnswer(slot) {
  if (slot.interaction.type === 'SINGLE_CHOICE') {
    return { type: 'SINGLE_CHOICE', optionId: slot.interaction.options[0].id };
  }
  if (slot.interaction.type === 'MULTIPLE_CHOICE') {
    return { type: 'MULTIPLE_CHOICE', optionIds: [slot.interaction.options[0].id] };
  }
  if (slot.interaction.type === 'TRUE_FALSE_GROUP') {
    return { type: 'TRUE_FALSE_GROUP', values: Object.fromEntries(slot.interaction.statements.map((s) => [s.id, true])) };
  }
  if (slot.interaction.type === 'NUMERIC_RESPONSE') {
    return { type: 'NUMERIC_RESPONSE', raw: '1' };
  }
  if (slot.interaction.type === 'CLOZE') {
    return { type: 'CLOZE', values: Object.fromEntries(slot.interaction.blanks.map((b) => [b.id, '1'])) };
  }
  if (slot.interaction.type === 'MATCHING') {
    const rightId = slot.interaction.rightItems[0].id;
    return { type: 'MATCHING', pairs: Object.fromEntries(slot.interaction.leftItems.map((l) => [l.id, rightId])) };
  }
  throw new Error(`Unsupported interaction type ${slot.interaction.type}`);
}

test('migration 038 enforces CANDIDATE-only guest minting, fail-closed persistent validation, and session preservation', { timeout: 120_000 }, async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-038-identity-'));
  const pools = [];
  let db;
  t.after(async () => {
    await Promise.all(pools.map((p) => p.end().catch(() => {})));
    await db?.stop();
    await rm(root, { recursive: true, force: true });
  });

  db = await startPersistentPostgres(path.join(root, 'cluster'), { transient: true });
  await migrate(db.ownerPool);
  await db.ownerPool.query(`
    CREATE ROLE role_identity LOGIN INHERIT; GRANT tsa_identity TO role_identity;
    CREATE ROLE role_exam LOGIN INHERIT; GRANT tsa_exam TO role_exam;
    CREATE ROLE role_bank LOGIN INHERIT; GRANT tsa_bank TO role_bank;
    CREATE ROLE role_worker LOGIN INHERIT; GRANT tsa_exam_worker TO role_worker;
  `);

  const mkPool = (user) => {
    const p = createDatabasePool({ ...db.connectionConfig, user });
    pools.push(p);
    return p;
  };
  const identityPool = mkPool('role_identity');
  const examPool = mkPool('role_exam');
  const bankPool = mkPool('role_bank');
  const workerPool = mkPool('role_worker');

  // Cannot mint before SYNTHETIC_ONLY marker is initialized.
  await assert.rejects(
    identityPool.query('SELECT tsa_private.mint_synthetic_guest()'),
    /SYNTHETIC_ONLY|permission denied/,
  );

  await bootstrapLocalSyntheticIdentity(db.ownerPool, { env: SYNTH_ENV });
  await preparePublicGuestIdentity(db.ownerPool, { env: SYNTH_ENV, guestPool: 1 });

  // Non-identity roles are denied mint_synthetic_guest() and serving_db_state.
  for (const deniedPool of [examPool, bankPool, workerPool]) {
    await assert.rejects(deniedPool.query('SELECT tsa_private.mint_synthetic_guest()'), (e) => e.code === '42501');
    await assert.rejects(deniedPool.query('SELECT * FROM tsa_private.serving_db_state'), (e) => e.code === '42501');
  }
  await assert.rejects(identityPool.query('SELECT * FROM tsa_private.serving_db_state'), (e) => e.code === '42501');

  // Minting via identity service after static pool of 1 is used produces distinct non-recycled CANDIDATE guests.
  const svc = await createLocalSyntheticIdentityService(identityPool, {
    env: SYNTH_ENV,
    guestPool: 1,
    guestsOnly: true,
    mintGuestsOnDemand: true,
  });
  const s1 = await svc.startGuestSession();
  const s2 = await svc.startGuestSession();
  const s3 = await svc.startGuestSession();
  assert.ok(s1 && s2 && s3);
  assert.equal(new Set([s1.principal.userId, s2.principal.userId, s3.principal.userId]).size, 3);
  assert.match(s2.principal.actorKey, /^guest$/);
  assert.deepEqual(s2.principal.roles, ['CANDIDATE']);
  // A guest keeps the browser session for 30 days; the table allows no longer session.
  const lifetimes = await db.ownerPool.query(`SELECT EXTRACT(EPOCH FROM expires_at - created_at)::int AS seconds
    FROM tsa_private.local_auth_sessions WHERE user_id = ANY($1::uuid[])`, [[s1.principal.userId, s2.principal.userId, s3.principal.userId]]);
  assert.deepEqual(lifetimes.rows.map((row) => row.seconds), [2_592_000, 2_592_000, 2_592_000]);
  await assert.rejects(db.ownerPool.query(`INSERT INTO tsa_private.local_auth_sessions (id, token_hash, csrf_hash, user_id, created_at, expires_at)
    VALUES (gen_random_uuid(), 'sha256:' || repeat('a', 64), 'sha256:' || repeat('b', 64), $1, clock_timestamp(), clock_timestamp() + interval '31 days')`,
  [s1.principal.userId]), (error) => error.code === '23514');

  // Also insert an unrevoked staff session; preserveActiveSessions must keep guest sessions and revoke staff session.
  const staffIdentity = await createLocalSyntheticIdentityService(identityPool, {
    env: SYNTH_ENV,
    guestPool: 1,
    guestsOnly: false,
    allowMintedGuests: true,
  });
  const staffGuest = await staffIdentity.createGuestSession();
  const staffGuestPrincipal = await staffIdentity.authenticate(new Request('http://127.0.0.1:1/', {
    headers: { cookie: `tsa_local_session=${staffGuest.token}` },
  }));
  const staffSession = await staffIdentity.login(staffGuestPrincipal, 'author');
  assert.ok(staffSession);

  // Re-validate in persistent mode: succeeds while all guests are synthetic CANDIDATE-only.
  await bootstrapLocalSyntheticIdentity(db.ownerPool, { env: SYNTH_ENV, allowExistingGuests: true });
  const prep = await preparePublicGuestIdentity(db.ownerPool, {
    env: SYNTH_ENV,
    guestPool: 1,
    preserveActiveSessions: true,
  });
  assert.equal(prep.preservedSessions, 3);
  assert.equal(prep.revokedSessions, 1);

  // Guest sessions still authenticate; staff session was revoked.
  const authGuest2 = await svc.authenticate(new Request('http://127.0.0.1:1/', {
    headers: { cookie: `tsa_local_session=${s2.token}` },
  }));
  assert.equal(authGuest2?.userId, s2.principal.userId);
  const authStaff = await staffIdentity.authenticate(new Request('http://127.0.0.1:1/', {
    headers: { cookie: `tsa_local_session=${staffSession.token}` },
  }));
  assert.equal(authStaff, null);

  // Append-only triggers remain intact (cannot DELETE sessions, and attempts_no_delete trigger is active).
  await assert.rejects(db.ownerPool.query('DELETE FROM tsa_private.local_auth_sessions'), /cannot be deleted/);
  const attemptsTrigger = await db.ownerPool.query(
    "SELECT tgname FROM pg_trigger WHERE tgrelid = 'tsa.attempts'::regclass AND tgname = 'attempts_no_delete' AND tgenabled = 'O'",
  );
  assert.equal(attemptsTrigger.rowCount, 1);

  // Fail-closed: if a minted guest receives an elevated role or an unexpected user exists, validation refuses.
  await db.ownerPool.query(
    "INSERT INTO tsa.user_roles (user_id, role) VALUES ($1, 'AUTHOR'::tsa.user_role)",
    [s2.principal.userId],
  );
  await assert.rejects(
    bootstrapLocalSyntheticIdentity(db.ownerPool, { env: SYNTH_ENV, allowExistingGuests: true }),
    /unexpected guest identity or elevated role/,
  );
  await assert.rejects(
    preparePublicGuestIdentity(db.ownerPool, { env: SYNTH_ENV, guestPool: 1, preserveActiveSessions: true }),
    /unexpected guest identity or elevated role/,
  );
  await assert.rejects(
    createLocalSyntheticIdentityService(identityPool, { env: SYNTH_ENV, guestPool: 1, allowMintedGuests: true }),
    /unexpected guest identity or elevated role/,
  );
  // Cleanup elevated role and verify unexpected issuer user also fails closed.
  await db.ownerPool.query("DELETE FROM tsa.user_roles WHERE user_id = $1 AND role = 'AUTHOR'", [s2.principal.userId]);
  await db.ownerPool.query(
    "INSERT INTO tsa.users (id, issuer, subject) VALUES ($1, 'https://evil.example', 'intruder')",
    [randomUUID()],
  );
  await assert.rejects(
    bootstrapLocalSyntheticIdentity(db.ownerPool, { env: SYNTH_ENV, allowExistingGuests: true }),
    /unexpected guest identity or elevated role/,
  );
  assert.ok(LOCAL_SYNTHETIC_ISSUER && LOCAL_SYNTHETIC_ACTORS.studentA.id);
});

test('persistent serving DB survives restart + incremental Bank change, preserves original form/deadline/answers, grades once, and protects backups/epochs', { timeout: 240_000 }, async (t) => {
  const cleanup = cleanupInReverse(t);
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-persistent-serving-'));
  const sourceBankDir = path.join(root, 'source-bank');
  const servingDir = path.join(root, 'serving-db');
  cleanup(() => rm(root, { recursive: true, force: true }));

  const source1 = await buildRehearsalSource({ counts: { MATH: 40, READING: 20, SCIENCE: 40 }, queue: { draft: 2, inReview: 0 } });
  await restoreArchive({ archive: source1.archive, roles: source1.roles, clusterDirectory: sourceBankDir, workDirectory: root, transient: true });
  await source1.close();

  let demo = await startUniDemo({
    mode: 'PUBLISHED',
    port: 0,
    sourceDataDirectory: sourceBankDir,
    servingDbDirectory: servingDir,
    sourceCredit: 'Tổng hợp phục vụ kiểm thử.',
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 1,
    guestsPerHour: 100,
    idlePollMilliseconds: 1500,
    immediateWake: true,
    releaseUnusedBankPool: true,
    pgSettings: { shared_buffers: '32MB', work_mem: '2MB', max_connections: 32, jit: 'off' },
  });
  cleanup(async () => { await demo?.close().catch(() => {}); });

  assert.equal(demo.persistentServing, true);
  assert.equal((await demo.activity()).persistentServingDb, true);
  assert.equal(demo.report.published.MATH, 40);

  // Guest 1 takes static guest slot 1; Guest 2 triggers on-demand minting (pool=1).
  const guest1 = await newGuest(demo);
  assert.equal(guest1.response.status, 201);
  const guest2 = await newGuest(demo);
  assert.equal(guest2.response.status, 201);
  assert.notEqual(guest1.response.json().principal.userId, guest2.response.json().principal.userId);

  // Guest 1 creates & starts a Math section test (v4) and saves an acknowledged answer.
  const mathOffering = demo.report.offerings.find((o) => o.kind === 'SECTION_PRACTICE' && o.section === 'MATH');
  assert.ok(mathOffering);
  const created = await call(demo, '/api/v4/attempts', {
    method: 'POST',
    jar: guest1.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathOffering.blueprintVersionId },
  });
  assert.equal(created.status, 201, created.text);
  const attemptId = created.json().attemptId;
  const started = await call(demo, `/api/v4/attempts/${attemptId}/start`, {
    method: 'POST',
    jar: guest1.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: {},
  });
  assert.equal(started.status, 200, started.text);
  const beforeRestartView = (await call(demo, `/api/v4/attempts/${attemptId}`, { jar: guest1.jar })).json();
  const originalDeadline = beforeRestartView.deadlineAt;
  const originalSlotIds = beforeRestartView.slots.map((s) => s.slotId);
  const savedAnswer = firstValidAnswer(beforeRestartView.slots[0]);
  const saveRes = await call(demo, `/api/v4/attempts/${attemptId}/answers/${originalSlotIds[0]}`, {
    method: 'PUT',
    jar: guest1.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: { expectedRevision: 0, value: savedAnswer },
  });
  assert.equal(saveRes.status, 200, saveRes.text);

  // Stop server cleanly; servingDir must remain intact.
  await demo.close();
  demo = null;
  await access(path.join(servingDir, '.tsa-track-b-cluster'));

  // Capture a backup at T1 (1 attempt, 1 answer) before advancing live state.
  let t1Backup;
  {
    const snapDb = await startPersistentPostgres(servingDir, { transient: true });
    try {
      t1Backup = await backupLocalDatabase({ connectionConfig: snapDb.connectionConfig, directory: path.join(root, 'manual-backups') });
    } finally {
      await snapDb.stop();
    }
  }

  // Change retained Bank content (approve & publish one DRAFT Math question) without touching servingDir.
  let publishedVersionId;
  {
    const bankRuntime = await createTrackBRuntime({
      dataDirectory: sourceBankDir,
      port: 0,
      env: { NODE_ENV: 'test', LOCAL_SYNTHETIC_ONLY: 'true' },
    });
    try {
      const author = await loginActor(bankRuntime, 'author');
      const listRes = await bankRequest(bankRuntime, author, '/api/v1/questions', { query: 'state=DRAFT&limit=10' });
      const drafts = (await listRes.json()).items;
      assert.ok(drafts.length > 0);
      const target = drafts[0];
      publishedVersionId = target.versionId;
      const meta = (await bankRuntime.bankPool.query(
        'SELECT w.revision::int AS revision FROM tsa.question_workflow w WHERE w.question_version_id = $1',
        [target.versionId],
      )).rows[0];
      const submitRes = await bankRequest(bankRuntime, author, `/api/v1/question-versions/${target.versionId}/submit-review`, {
        method: 'POST', key: randomUUID(), body: { expectedRevision: meta.revision },
      });
      assert.equal(submitRes.status, 200);
    } finally {
      await bankRuntime.close();
    }
    const bankOwnerDb = await startPersistentPostgres(sourceBankDir, { transient: true });
    try {
      await ownerConfirmSingleton(bankOwnerDb.ownerPool, publishedVersionId);
      await ownerApprove(bankOwnerDb.ownerPool, publishedVersionId);
    } finally {
      await bankOwnerDb.stop();
    }
  }

  // Restart against the updated sourceBankDir and the SAME servingDir.
  demo = await startUniDemo({
    mode: 'PUBLISHED',
    port: 0,
    sourceDataDirectory: sourceBankDir,
    servingDbDirectory: servingDir,
    sourceCredit: 'Tổng hợp phục vụ kiểm thử.',
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 1,
    guestsPerHour: 100,
    idlePollMilliseconds: 1500,
    immediateWake: true,
    releaseUnusedBankPool: true,
    pgSettings: { shared_buffers: '32MB', work_mem: '2MB', max_connections: 32, jit: 'off' },
  });

  // Guest 1 & minted Guest 2 sessions survived restart; newly published Math question synced!
  assert.equal((await call(demo, '/local-auth/session', { jar: guest1.jar })).json().authenticated, true);
  assert.equal((await call(demo, '/local-auth/session', { jar: guest2.jar })).json().authenticated, true);
  assert.equal(demo.report.published.MATH, 41);

  // Guest 1 resumes the EXACT original questions, original deadline, and acknowledged saved answer!
  const resumedView = (await call(demo, `/api/v4/attempts/${attemptId}`, { jar: guest1.jar })).json();
  assert.equal(resumedView.state, 'IN_PROGRESS');
  assert.equal(resumedView.deadlineAt, originalDeadline);
  assert.deepEqual(resumedView.slots.map((s) => s.slotId), originalSlotIds);
  const resumedAnswer = resumedView.answers.find((a) => a.slotId === originalSlotIds[0]);
  assert.deepEqual(resumedAnswer?.value, savedAnswer);

  // Guest 2 still cannot access Guest 1's attempt (session ownership preserved).
  assert.equal((await call(demo, `/api/v4/attempts/${attemptId}`, { jar: guest2.jar })).status, 404);

  // Guest 1 submits; immediate wake (D-opt2) grades it well below the 1500ms idle poll!
  const submitStarted = Date.now();
  const submitted = await call(demo, `/api/v4/attempts/${attemptId}/submit`, {
    method: 'POST',
    jar: guest1.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: {},
  });
  assert.equal(submitted.status, 200, submitted.text);

  let gradedView;
  for (let i = 0; i < 60; i += 1) {
    gradedView = (await call(demo, `/api/v4/attempts/${attemptId}`, { jar: guest1.jar })).json();
    if (gradedView.state === 'GRADED') break;
    await new Promise((r) => setTimeout(r, 25));
  }
  const gradeElapsedMs = Date.now() - submitStarted;
  assert.equal(gradedView.state, 'GRADED');
  assert.ok(gradeElapsedMs < 1_000, `expected immediate worker wake-up < 1000ms (got ${gradeElapsedMs}ms)`);
  const gradedResultRes = await call(demo, `/api/v4/attempts/${attemptId}/result`, { jar: guest1.jar });
  assert.equal(gradedResultRes.status, 200, gradedResultRes.text);
  const gradedScore = gradedResultRes.json();

  // Guest 2 creates a second attempt (so live DB now has newer writes than T1 backup).
  const created2 = await call(demo, '/api/v4/attempts', {
    method: 'POST',
    jar: guest2.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: demo.report.offerings.find((o) => o.kind === 'SECTION_PRACTICE' && o.section === 'READING').blueprintVersionId },
  });
  assert.equal(created2.status, 201);

  // Warm restart with same source2: verify idempotency (blueprints count does not grow) and score survival!
  await demo.close();
  demo = null;
  let blueprintCountBeforeWarmRestart;
  {
    const db = await startPersistentPostgres(servingDir, { transient: true });
    try {
      blueprintCountBeforeWarmRestart = (await db.ownerPool.query('SELECT count(*)::int AS c FROM tsa.blueprint_versions')).rows[0].c;
      assert.equal((await db.ownerPool.query('SELECT count(*)::int AS c FROM tsa.score_runs')).rows[0].c, 1, 'exactly-once grading');
      await assert.rejects(db.ownerPool.query('DELETE FROM tsa.attempts'), /attempts rows are immutable/);
      // Verify idempotent helpers can be called repeatedly safely.
      await applyPublicDemoSpeedups(db.ownerPool);
      await installDemoPreparation(db.ownerPool);
      await seedUniDemoOfferings(db.ownerPool, { offeringDays: 1 });
    } finally {
      await db.stop();
    }
  }
  demo = await startUniDemo({
    mode: 'PUBLISHED',
    port: 0,
    sourceDataDirectory: sourceBankDir,
    servingDbDirectory: servingDir,
    sourceCredit: 'Tổng hợp phục vụ kiểm thử.',
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 1,
    guestsPerHour: 100,
    pgSettings: { shared_buffers: '32MB', work_mem: '2MB', max_connections: 32, jit: 'off' },
  });
  const afterWarmView = (await call(demo, `/api/v4/attempts/${attemptId}`, { jar: guest1.jar })).json();
  assert.equal(afterWarmView.state, 'GRADED');
  const afterWarmResult = (await call(demo, `/api/v4/attempts/${attemptId}/result`, { jar: guest1.jar })).json();
  assert.deepEqual(afterWarmResult, gradedScore);

  // Epoch rotation refuses while reservation created2 (CREATED) is still active!
  const activeCounts = await demo.activity();
  assert.equal(activeCounts.reservations, 1);
  await demo.close();
  demo = null;

  {
    const db = await startPersistentPostgres(servingDir, { transient: true });
    try {
      const bpAfter = (await db.ownerPool.query('SELECT count(*)::int AS c FROM tsa.blueprint_versions')).rows[0].c;
      assert.equal(bpAfter, blueprintCountBeforeWarmRestart, 'warm restart does not mint duplicate blueprint versions');
    } finally {
      await db.stop();
    }
  }

  await assert.rejects(
    rotateServingDbEpoch({ servingDbDirectory: servingDir, activityCounts: activeCounts }),
    (err) => err.code === 'DRAIN_REQUIRED',
  );
  await assert.rejects(
    deactivateServingDb({ servingDbDirectory: servingDir, activityCounts: activeCounts }),
    (err) => err.code === 'DRAIN_REQUIRED',
  );

  // Reconcile & restore: T1 backup is older than live DB (which has created2 + graded score) -> must refuse by default!
  let frozen = false;
  await assert.rejects(
    reconcileAndRestoreServingBackup({
      servingDbDirectory: servingDir,
      backupArchive: t1Backup.archive,
      freezeWrites: async () => { frozen = true; },
    }),
    (err) => err.code === 'NEWER_LIVE_WRITES',
  );
  assert.equal(frozen, true);

  // With archiveBeforeRestore: true, newer live state is archived intact before restoring T1.
  const reconciled = await reconcileAndRestoreServingBackup({
    servingDbDirectory: servingDir,
    backupArchive: t1Backup.archive,
    freezeWrites: async () => {},
    archiveBeforeRestore: true,
  });
  assert.ok(reconciled.archivedNewerPath);
  await access(path.join(reconciled.archivedNewerPath, '.tsa-track-b-cluster'));
  assert.equal(reconciled.restoredWatermark.attempts, 1);
  assert.equal(reconciled.liveWatermark.attempts, 2);

  // Re-open archived newer cluster -> drain & test epoch rotation + deactivation cleanly!
  const drainedCounts = { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0 };
  let flushed = false;
  const epochDir = path.join(root, 'epochs');
  const rotated = await rotateServingDbEpoch({
    servingDbDirectory: servingDir,
    activityCounts: drainedCounts,
    flushRollups: async () => { flushed = true; },
    archiveDirectory: epochDir,
    keepArchives: 1,
  });
  assert.equal(flushed, true);
  await access(rotated.archivedPath);
  await assert.rejects(access(servingDir), (e) => e.code === 'ENOENT');

  // Initialize fresh epoch and deactivate cleanly once drained.
  await mkdir(servingDir, { mode: 0o700 });
  const freshDb = await startPersistentPostgres(servingDir, { transient: true });
  await freshDb.stop();
  const deactivated = await deactivateServingDb({
    servingDbDirectory: servingDir,
    activityCounts: drainedCounts,
    archiveDirectory: epochDir,
  });
  await access(deactivated.archivedPath);
  const epochEntries = await readdir(epochDir);
  assert.ok(epochEntries.some((name) => name.startsWith('epoch-')));
  assert.ok(epochEntries.some((name) => name.startsWith('deactivated-')));
});

test('expiry across restart and D-opt3/D-opt4/D-opt5/D-opt6 runtime flags behave cleanly', { timeout: 120_000 }, async (t) => {
  const cleanup = cleanupInReverse(t);
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-expiry-dopts-'));
  const servingDir = path.join(root, 'serving-db');
  cleanup(() => rm(root, { recursive: true, force: true }));

  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 20, SCIENCE: 40 } });
  cleanup(() => source.close());

  let demo = await startUniDemo({
    mode: 'REHEARSAL',
    port: 0,
    sourceArchive: source,
    servingDbDirectory: servingDir,
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 2,
    guestsPerHour: 100,
    demoPreparationSeconds: 2,
    releaseUnusedBankPool: true,
    poolLimits: { exam: 4, identity: 2, worker: 2, bank: 2 },
    pgSettings: { shared_buffers: '16MB', work_mem: '2MB', maintenance_work_mem: '16MB', max_connections: 24, jit: 'off' },
  });
  cleanup(async () => { await demo?.close().catch(() => {}); });

  const guest = await newGuest(demo);
  const mathOffering = demo.report.offerings.find((o) => o.kind === 'SECTION_PRACTICE' && o.section === 'MATH');
  const created = await call(demo, '/api/v4/attempts', {
    method: 'POST',
    jar: guest.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathOffering.blueprintVersionId },
  });
  const attemptId = created.json().attemptId;
  await call(demo, `/api/v4/attempts/${attemptId}/start`, {
    method: 'POST',
    jar: guest.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: {},
  });
  const view = (await call(demo, `/api/v4/attempts/${attemptId}`, { jar: guest.jar })).json();
  const saved = firstValidAnswer(view.slots[0]);
  await call(demo, `/api/v4/attempts/${attemptId}/answers/${view.slots[0].slotId}`, {
    method: 'PUT',
    jar: guest.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: { expectedRevision: 0, value: saved },
  });

  // Also start a full simulation attempt (v5) and set its active math section budget to 1s to prove expiry + grading across restart.
  const simOffering = demo.report.offerings.find((o) => o.kind === 'FULL_SIMULATION');
  assert.ok(simOffering);
  const simGuest = await newGuest(demo);
  const simCreated = await call(demo, '/api/v5/attempts', {
    method: 'POST',
    jar: simGuest.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: simOffering.blueprintVersionId },
  });
  assert.equal(simCreated.status, 201, simCreated.text);
  const simId = simCreated.json().attemptId;
  await call(demo, `/api/v5/attempts/${simId}/start`, {
    method: 'POST',
    jar: simGuest.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: {},
  });
  const simView = (await call(demo, `/api/v5/attempts/${simId}`, { jar: simGuest.jar })).json();
  const simSaved = firstValidAnswer(simView.slots[0]);
  await call(demo, `/api/v5/attempts/${simId}/answers/${simView.slots[0].slotId}`, {
    method: 'PUT',
    jar: simGuest.jar,
    headers: { 'idempotency-key': randomUUID() },
    body: { expectedRevision: 0, value: simSaved },
  });

  // Stop server, check PG memory/JIT settings, shorten simulation section budgets to 1s, wait past expiry, and restart.
  await demo.close();
  demo = null;
  {
    const db = await startPersistentPostgres(servingDir, {
      pgSettings: { shared_buffers: '16MB', work_mem: '2MB', maintenance_work_mem: '16MB', max_connections: 24, jit: 'off' },
    });
    try {
      assert.equal((await db.ownerPool.query('SHOW jit')).rows[0].jit, 'off');
      assert.equal((await db.ownerPool.query('SHOW max_connections')).rows[0].max_connections, '24');
      assert.equal((await db.ownerPool.query('SHOW shared_buffers')).rows[0].shared_buffers, '16MB');
      await db.ownerPool.query(
        "UPDATE tsa_private.simulation_section_clocks SET budget_seconds = 1 WHERE attempt_id = $1",
        [simId],
      );
    } finally {
      await db.stop();
    }
  }
  await new Promise((r) => setTimeout(r, 2_200));

  demo = await startUniDemo({
    mode: 'REHEARSAL',
    port: 0,
    sourceArchive: source,
    servingDbDirectory: servingDir,
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 2,
    guestsPerHour: 100,
    demoPreparationSeconds: 2,
    immediateWake: true,
    releaseUnusedBankPool: true,
  });
  // Verify previous IN_PROGRESS math attempt still resumes cleanly.
  const resumed = (await call(demo, `/api/v4/attempts/${attemptId}`, { jar: guest.jar })).json();
  assert.equal(resumed.state, 'IN_PROGRESS');
  assert.deepEqual(resumed.answers.find((a) => a.slotId === view.slots[0].slotId)?.value, saved);

  // Verify the expired full simulation attempt is automatically swept and graded with its saved answer!
  let simAfter;
  for (let i = 0; i < 80; i += 1) {
    simAfter = (await call(demo, `/api/v5/attempts/${simId}`, { jar: simGuest.jar })).json();
    if (simAfter.state === 'GRADED') break;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(simAfter.state, 'GRADED');
  const simResult = await call(demo, `/api/v5/attempts/${simId}/result`, { jar: simGuest.jar });
  assert.equal(simResult.status, 200, simResult.text);
  assert.equal(typeof simResult.json().percentage, 'string');

  await demo.close();
  demo = null;
});
