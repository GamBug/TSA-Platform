import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildRehearsalSource } from '../../../scripts/uni-demo-rehearsal-source.mjs';
import { createAdminAccounts } from '../../../src/local/admin/admin-accounts.mjs';
import { requestReadOnlySummary } from '../../../src/local/admin/bank-channel.mjs';
import { rotateServingDbEpoch } from '../../../src/local/database-backup.mjs';
import { restoreArchive, startUniDemo } from '../../../src/local/uni-demo.mjs';
import { cleanupInReverse } from './cleanup-order.mjs';

const PUBLIC_ORIGIN = 'https://demo.example';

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

function answerFor(slot) {
  const it = slot.interaction;
  if (it.type === 'SINGLE_CHOICE') return { type: it.type, optionId: it.options[0].id };
  if (it.type === 'MULTIPLE_CHOICE') return { type: it.type, optionIds: [it.options[0].id] };
  if (it.type === 'TRUE_FALSE_GROUP') return { type: it.type, values: Object.fromEntries(it.statements.map((s) => [s.id, true])) };
  if (it.type === 'NUMERIC_RESPONSE') return { type: it.type, value: '1' };
  if (it.type === 'CLOZE') return { type: it.type, values: Object.fromEntries(it.fields.map((f) => [f.id, 'a'])) };
  if (it.type === 'MATCHING') return { type: it.type, assignments: Object.fromEntries(it.rows.map((r) => [r.id, it.targets[0].id])) };
  throw new Error(`Unsupported interaction type ${it.type}`);
}

async function loginAdmin(demo, username, password) {
  const res = await call(demo, '/local/admin/login', {
    method: 'POST',
    body: { username, password },
  });
  assert.equal(res.status, 200, res.text);
  const cookie = res.setCookies.find((c) => c.startsWith('tsa_admin_session=')).split(';', 1)[0];
  return { cookie, csrf: res.json().csrf };
}

test('exam traffic integration: lifecycle transitions, smoke exclusion, DB reconciliation, OWNER-only routes, SSH summary, and epoch rotation', { timeout: 240_000 }, async (t) => {
  const cleanup = cleanupInReverse(t);
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-int-traffic-'));
  const sourceBankDir = path.join(root, 'source-bank');
  const servingDir = path.join(root, 'serving-db');
  const trafficDir = path.join(root, 'traffic');
  const accountsFile = path.join(root, 'admin-accounts.json');
  const auditFile = path.join(root, 'admin-audit.jsonl');
  cleanup(() => rm(root, { recursive: true, force: true }));

  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 20, SCIENCE: 40 } });
  await restoreArchive({ archive: source.archive, roles: source.roles, clusterDirectory: sourceBankDir, workDirectory: root, transient: true });
  await source.close();

  const ownerPass = 'owner-traffic-secret-123';
  const SMOKE_SECRET = 'smoke-exclusion-secret-123';
  const subPass = 'sub-traffic-secret-123';
  const accountStore = createAdminAccounts({ filePath: accountsFile, env: { DEMO_ADMIN_PASSWORD: ownerPass } });
  await accountStore.ready;
  await accountStore.createAccount({
    username: 'subtraffic',
    displayName: 'Sub Traffic',
    password: subPass,
    permissions: { canViewBank: true, canUseAiStudio: true, canViewFeedback: true },
  });

  const adminEnv = {
    DEMO_ADMIN_PASSWORD: ownerPass,
    DEMO_BANK_SYNC: 'true',
    TSA_ADMIN_ACCOUNTS_FILE: accountsFile,
    TSA_ADMIN_AUDIT_FILE: auditFile,
    TSA_TRAFFIC_DIRECTORY: trafficDir,
    DEMO_TRAFFIC_EXCLUDE_SECRET: SMOKE_SECRET,
  };

  let demo = await startUniDemo({
    mode: 'PUBLISHED',
    port: 0,
    sourceDataDirectory: sourceBankDir,
    servingDbDirectory: servingDir,
    sourceCredit: 'Tổng hợp phục vụ kiểm thử.',
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 2,
    guestsPerHour: 100,
    maxActiveDevices: 3,
    liveAdminEnabled: true,
    adminEnv,
    trafficDirectory: trafficDir,
    idlePollMilliseconds: 1500,
    immediateWake: true,
    releaseUnusedBankPool: true,
    pgSettings: { shared_buffers: '32MB', work_mem: '2MB', max_connections: 32, jit: 'off' },
  });
  cleanup(async () => { await demo?.close().catch(() => {}); });

  const mathOffering = demo.report.offerings.find((o) => o.kind === 'SECTION_PRACTICE' && o.section === 'MATH');
  const fullOffering = demo.report.offerings.find((o) => o.kind === 'FULL_SIMULATION');
  assert.ok(mathOffering && fullOffering);

  // Guest 1: Math section test -> reserve, start (plus replayed start!), save answer, submit
  const g1 = await newGuest(demo);
  assert.equal(g1.response.status, 201);
  const c1 = await call(demo, '/api/v4/attempts', {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathOffering.blueprintVersionId },
  });
  assert.equal(c1.status, 201);
  const a1 = c1.json().attemptId;
  const startKey = randomUUID();
  const s1 = await call(demo, `/api/v4/attempts/${a1}/start`, {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': startKey }, body: {},
  });
  assert.equal(s1.status, 200);
  // Idempotent replay of start must NOT double-count
  const s1Replay = await call(demo, `/api/v4/attempts/${a1}/start`, {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': startKey }, body: {},
  });
  assert.equal(s1Replay.status, 200);

  const view1 = (await call(demo, `/api/v4/attempts/${a1}`, { jar: g1.jar })).json();
  const saveRes = await call(demo, `/api/v4/attempts/${a1}/answers/${view1.slots[0].slotId}`, {
    method: 'PUT', jar: g1.jar, headers: { 'idempotency-key': randomUUID() },
    body: { expectedRevision: 0, value: answerFor(view1.slots[0]) },
  });
  assert.equal(saveRes.status, 200);

  const sub1 = await call(demo, `/api/v4/attempts/${a1}/submit`, {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  });
  assert.equal(sub1.status, 200);

  // Guest 2: Smoke run with explicit origin header -> MUST be excluded
  const g2 = await newGuest(demo);
  assert.equal(g2.response.status, 201);
  const c2 = await call(demo, '/api/v5/attempts', {
    method: 'POST', jar: g2.jar,
    headers: { 'idempotency-key': randomUUID(), 'x-tsa-traffic-origin': 'smoke', 'x-tsa-traffic-token': SMOKE_SECRET },
    body: { blueprintVersionId: fullOffering.blueprintVersionId },
  });
  assert.equal(c2.status, 201);
  const a2 = c2.json().attemptId;
  assert.equal((await call(demo, `/api/v5/attempts/${a2}/start`, {
    method: 'POST', jar: g2.jar, headers: { 'idempotency-key': randomUUID(), 'x-tsa-traffic-origin': 'smoke', 'x-tsa-traffic-token': SMOKE_SECRET }, body: {},
  })).status, 200);
  assert.equal((await call(demo, `/api/v5/attempts/${a2}/submit`, {
    method: 'POST', jar: g2.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);

  // Guest 3: Math attempt started and left open (pending)
  const g3 = await newGuest(demo);
  assert.equal(g3.response.status, 201);
  const c3 = await call(demo, '/api/v4/attempts', {
    method: 'POST', jar: g3.jar, headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathOffering.blueprintVersionId },
  });
  assert.equal(c3.status, 201);
  const a3 = c3.json().attemptId;
  assert.equal((await call(demo, `/api/v4/attempts/${a3}/start`, {
    method: 'POST', jar: g3.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);

  // Guest 4: exceeds maxActiveDevices=3 -> hits waiting room!
  const g4 = await newGuest(demo);
  assert.equal(g4.response.status, 503);

  // Access control checks
  assert.equal((await call(demo, '/local/admin/traffic')).status, 401);
  assert.equal((await call(demo, '/api/v4/traffic')).status, 404);
  const subAuth = await loginAdmin(demo, 'subtraffic', subPass);
  assert.equal((await call(demo, '/local/admin/traffic', { headers: { cookie: subAuth.cookie } })).status, 403);
  assert.equal((await call(demo, '/local/admin/traffic.csv', { headers: { cookie: subAuth.cookie } })).status, 403);

  const ownerAuth = await loginAdmin(demo, 'AdminBao', ownerPass);
  const trafficRes = await call(demo, '/local/admin/traffic', { headers: { cookie: ownerAuth.cookie } });
  assert.equal(trafficRes.status, 200, trafficRes.text);
  const report = trafficRes.json();
  assert.equal(report.source, 'live');
  assert.equal(report.totals.reservations, 2, 'only g1 and g3 counted, smoke g2 excluded');
  assert.equal(report.totals.starts, 2);
  assert.equal(report.totals.submissions, 1);
  assert.equal(report.totals.cohort.submitted, 1);
  assert.equal(report.totals.cohort.pending, 1);
  assert.equal(report.totals.waitingRoomHits, 1);
  assert.equal(JSON.stringify(report).includes(a1), false);
  assert.equal(JSON.stringify(report).includes(a3), false);

  // CSV export matches
  const csvRes = await call(demo, '/local/admin/traffic.csv?granularity=daily', { headers: { cookie: ownerAuth.cookie } });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.text, /date_vn,section,practice_mode,data_status/);
  assert.equal(csvRes.text.includes(a1), false);

  // SSH read-only summary over bank.sock
  const bankSock = path.join(root, 'bank.sock');
  const sshSummary = await requestReadOnlySummary(bankSock, 'trafficSummary', {});
  assert.equal(sshSummary.ok, true);
  assert.equal(sshSummary.source, 'live');
  assert.equal(sshSummary.summary.totals.starts, 2);
  assert.equal(JSON.stringify(sshSummary).includes(a1), false);

  // Restart with deleted traffic files -> DB reconciliation recovers g1 + g3 (note: g2 smoke was in DB,
  // whereas on restart WITHOUT trafficDir, DB doesn't store smoke header, so let's test normal restart
  // preserving trafficDir first to verify zero duplicates across restart + reconciliation!)
  await demo.close();
  demo = null;

  demo = await startUniDemo({
    mode: 'PUBLISHED',
    port: 0,
    sourceDataDirectory: sourceBankDir,
    servingDbDirectory: servingDir,
    sourceCredit: 'Tổng hợp phục vụ kiểm thử.',
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 2,
    guestsPerHour: 100,
    maxActiveDevices: 3,
    liveAdminEnabled: true,
    adminEnv,
    trafficDirectory: trafficDir,
    idlePollMilliseconds: 1500,
    immediateWake: true,
    releaseUnusedBankPool: true,
    pgSettings: { shared_buffers: '32MB', work_mem: '2MB', max_connections: 32, jit: 'off' },
  });

  const ownerAuth2 = await loginAdmin(demo, 'AdminBao', ownerPass);
  const afterRestart = (await call(demo, '/local/admin/traffic', { headers: { cookie: ownerAuth2.cookie } })).json();
  assert.equal(afterRestart.totals.starts, 2, 'restart + DB reconciliation produces zero duplicates');
  assert.equal(afterRestart.totals.submissions, 1);
  assert.equal(afterRestart.totals.cohort.pending, 1);

  // Submit g3, close demo, rotate serving DB epoch -> hourly rollups survive epoch rotation!
  assert.equal((await call(demo, `/api/v4/attempts/${a3}/submit`, {
    method: 'POST', jar: g3.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);
  await demo.flushTraffic();
  await demo.close();
  demo = null;

  await rotateServingDbEpoch({
    servingDbDirectory: servingDir,
    activityCounts: { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0 },
    flushRollups: async () => {},
  });

  demo = await startUniDemo({
    mode: 'PUBLISHED',
    port: 0,
    sourceDataDirectory: sourceBankDir,
    servingDbDirectory: servingDir,
    sourceCredit: 'Tổng hợp phục vụ kiểm thử.',
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 2,
    guestsPerHour: 100,
    liveAdminEnabled: true,
    adminEnv,
    trafficDirectory: trafficDir,
    idlePollMilliseconds: 1500,
    immediateWake: true,
    releaseUnusedBankPool: true,
    pgSettings: { shared_buffers: '32MB', work_mem: '2MB', max_connections: 32, jit: 'off' },
  });
  const ownerAuth3 = await loginAdmin(demo, 'AdminBao', ownerPass);
  const afterEpoch = (await call(demo, '/local/admin/traffic', { headers: { cookie: ownerAuth3.cookie } })).json();
  assert.equal(afterEpoch.totals.starts, 2, 'traffic rollups survive serving-DB epoch rotation');
  assert.equal(afterEpoch.totals.submissions, 2);
});

test('REHEARSAL mode excludes rehearsal exam activity from traffic reporting', { timeout: 120_000 }, async (t) => {
  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 20, SCIENCE: 40 } });
  t.after(() => source.close());

  const demo = await startUniDemo({
    mode: 'REHEARSAL',
    port: 0,
    sourceArchive: source,
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 2,
    guestsPerHour: 100,
    adminEnv: { DEMO_ADMIN_PASSWORD: 'rehearsal-traffic-secret' },
  });
  t.after(() => demo.close());

  const guest = await newGuest(demo);
  const mathOffering = demo.report.offerings.find((o) => o.kind === 'SECTION_PRACTICE' && o.section === 'MATH');
  const created = await call(demo, '/api/v4/attempts', {
    method: 'POST', jar: guest.jar, headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathOffering.blueprintVersionId },
  });
  assert.equal(created.status, 201);
  const attemptId = created.json().attemptId;
  assert.equal((await call(demo, `/api/v4/attempts/${attemptId}/start`, {
    method: 'POST', jar: guest.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);

  const admin = await loginAdmin(demo, 'AdminBao', 'rehearsal-traffic-secret');
  const res = await call(demo, '/local/admin/traffic', { headers: { cookie: admin.cookie } });
  assert.equal(res.status, 200);
  const body = res.json();
  assert.equal(body.reporting.enabled, false);
  assert.equal(body.reporting.excludedRehearsal, true);
  assert.equal(body.totals.starts, 0);
});

test('sweeper start-TTL cancellation and post-downtime DB reconciliation work without duplicates', { timeout: 180_000 }, async (t) => {
  const cleanup = cleanupInReverse(t);
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-int-traffic-sweep-'));
  const sourceBankDir = path.join(root, 'source-bank');
  const servingDir = path.join(root, 'serving-db');
  const trafficDir = path.join(root, 'traffic');
  cleanup(() => rm(root, { recursive: true, force: true }));

  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 20, SCIENCE: 40 } });
  await restoreArchive({ archive: source.archive, roles: source.roles, clusterDirectory: sourceBankDir, workDirectory: root, transient: true });
  await source.close();

  const demo = await startUniDemo({
    mode: 'PUBLISHED',
    port: 0,
    sourceDataDirectory: sourceBankDir,
    servingDbDirectory: servingDir,
    sourceCredit: 'Tổng hợp phục vụ kiểm thử.',
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 2,
    guestsPerHour: 100,
    demoPreparationSeconds: 1,
    pollMilliseconds: 50,
    idlePollMilliseconds: 100,
    immediateWake: true,
    trafficDirectory: trafficDir,
    adminEnv: { DEMO_ADMIN_PASSWORD: 'sweep-traffic-secret', TSA_TRAFFIC_DIRECTORY: trafficDir },
  });
  let closed = false;
  cleanup(async () => { if (!closed) await demo.close().catch(() => {}); });

  const mathOffering = demo.report.offerings.find((o) => o.kind === 'SECTION_PRACTICE' && o.section === 'MATH');
  const g1 = await newGuest(demo);
  const c1 = await call(demo, '/api/v4/attempts', {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathOffering.blueprintVersionId },
  });
  assert.equal(c1.status, 201);

  // Wait for 1s preparation TTL + sweeper cancellation
  let cancelled = false;
  for (let i = 0; i < 40; i += 1) {
    await new Promise((r) => setTimeout(r, 150));
    const report = await demo.trafficReport();
    if (report.totals.cancellations >= 1) {
      cancelled = true;
      break;
    }
  }
  assert.equal(cancelled, true, 'sweeper cancellation is captured in traffic totals');

  await demo.close();
  closed = true;

  // Wipe traffic files to simulate lost local reporting cache during downtime; restart must reconcile from DB.
  await rm(trafficDir, { recursive: true, force: true });
  const demo2 = await startUniDemo({
    mode: 'PUBLISHED',
    port: 0,
    sourceDataDirectory: sourceBankDir,
    servingDbDirectory: servingDir,
    sourceCredit: 'Tổng hợp phục vụ kiểm thử.',
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 2,
    guestsPerHour: 100,
    trafficDirectory: trafficDir,
    adminEnv: { DEMO_ADMIN_PASSWORD: 'sweep-traffic-secret', TSA_TRAFFIC_DIRECTORY: trafficDir },
  });
  cleanup(() => demo2.close());

  const reconciledReport = await demo2.trafficReport();
  assert.equal(reconciledReport.totals.reservations, 1);
  assert.equal(reconciledReport.totals.cancellations, 1);
});
