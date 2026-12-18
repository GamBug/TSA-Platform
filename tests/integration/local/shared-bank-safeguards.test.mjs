import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { lstat, mkdir, mkdtemp, readdir, readFile, readlink, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { createBankReplica } from '../../../src/local/admin/bank-replica.mjs';
import { socketRequest } from '../../../src/local/admin/bank-channel.mjs';
import { digest } from '../../../src/local/admin/shared-bank.mjs';
import { PUBLISH_CONFIRMATION, publishLive } from '../../../src/local/live-publish.mjs';
import { setupPracticePool } from '../../../scripts/questions-inbox.mjs';
import { buildRehearsalSource } from '../../../scripts/uni-demo-rehearsal-source.mjs';
import { restoreArchive, startUniDemo } from '../../../src/local/uni-demo.mjs';

const PUBLIC_ORIGIN = 'https://tsa.smartnovi.tech';

function call(demo, route, { method = 'GET', host = 'tsa.smartnovi.tech', origin, headers = {}, body } = {}) {
  const send = { host, ...headers };
  if (origin !== undefined) send.origin = origin;
  else if (method !== 'GET') send.origin = PUBLIC_ORIGIN;
  if (body !== undefined) send['content-type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest({ host: '127.0.0.1', port: demo.port, path: route, method, headers: send }, (incoming) => {
      const chunks = [];
      incoming.on('data', (chunk) => chunks.push(chunk));
      incoming.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: incoming.statusCode,
          setCookies: incoming.headers['set-cookie'] ?? [],
          text,
          json: () => JSON.parse(text),
        });
      });
    });
    outgoing.on('error', reject);
    outgoing.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

async function listFilesRecursive(root) {
  const entries = [];
  const walk = async (dir) => {
    const items = await readdir(dir, { withFileTypes: true }).catch((e) => (e.code === 'ENOENT' ? [] : Promise.reject(e)));
    for (const item of items) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) await walk(full);
      else if (item.isFile()) {
        const bytes = await readFile(full);
        entries.push({
          rel: path.relative(root, full),
          byteSize: bytes.length,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        });
      }
    }
  };
  await walk(root);
  return entries.sort((a, b) => a.rel.localeCompare(b.rel));
}

async function collectManifest({ demo, adminHeaders, imageStoreDir, receiptsDir, pc }) {
  const overview = (await call(demo, '/local/admin/overview', { headers: adminHeaders })).json();
  const list = (await call(demo, '/local/admin/questions', { headers: adminHeaders })).json();
  const versionIds = list.items.map((item) => item.versionId).sort();
  const details = [];
  for (const id of versionIds) {
    const detail = (await call(demo, `/local/admin/question?id=${id}`, { headers: adminHeaders })).json();
    details.push({
      versionId: detail.versionId,
      questionId: detail.questionId,
      versionNo: detail.versionNo,
      section: detail.section,
      state: detail.state,
      workflowState: detail.workflowState,
      imageCodes: detail.imageCodes,
      content: detail.content,
      interaction: detail.interaction,
      answerKey: detail.answerKey,
    });
  }
  const receiptNames = (await readdir(receiptsDir).catch((e) => (e.code === 'ENOENT' ? [] : Promise.reject(e)))).sort();
  const receipts = {};
  for (const name of receiptNames) {
    receipts[name] = JSON.parse(await readFile(path.join(receiptsDir, name), 'utf8'));
  }
  const pcSnap = pc.getSnapshot();
  return {
    counts: overview.counts,
    versionIds,
    fingerprint: digest({ counts: overview.counts, details }),
    pcFingerprint: digest({
      versionIds: pcSnap.summaries.map((s) => s.versionId).sort(),
      states: pcSnap.summaries.map((s) => [s.versionId, s.state]).sort((a, b) => a[0].localeCompare(b[0])),
    }),
    assets: await listFilesRecursive(imageStoreDir),
    receipts,
  };
}

test('Step 2: live-only draft with image, offline conflict, lost ack retry, and code release/rollback preservation on disposable copies', { timeout: 240_000 }, async (t) => {
  const workDir = await mkdtemp(path.join(os.tmpdir(), 'tsa-shared-safeguards-'));
  t.after(() => rm(workDir, { recursive: true, force: true }));

  const bankDir = path.join(workDir, 'track-b');
  const imagesDir = path.join(workDir, 'track-b-images');
  const backupsDir = path.join(workDir, 'track-b-backups');
  const studioDir = path.join(workDir, 'ai-studio');
  const pcDir = path.join(workDir, 'pc-sync', 'vps');
  const pcInboxDir = path.join(workDir, 'pc-inbox');
  const receiptsDir = path.join(workDir, 'bank-receipts');
  const releasesDir = path.join(workDir, 'releases');
  const currentLink = path.join(workDir, 'current');
  const restoreWork = path.join(workDir, 'restore-work');

  const dateTagPrefix = 'demo-' + new Date().toISOString().slice(2, 10).replaceAll('-', '') + '-rc';
  const r1 = `${dateTagPrefix}1`;
  await Promise.all([
    mkdir(bankDir, { recursive: true, mode: 0o700 }),
    mkdir(imagesDir, { recursive: true, mode: 0o700 }),
    mkdir(path.join(backupsDir, 'before-start-initial'), { recursive: true, mode: 0o700 }),
    mkdir(path.join(releasesDir, r1), { recursive: true }),
    mkdir(restoreWork, { recursive: true, mode: 0o700 }),
  ]);
  await writeFile(path.join(backupsDir, 'before-start-initial', 'database.dump'), 'initial-backup-dump');
  await symlink(path.join(releasesDir, r1), currentLink);

  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
  try {
    await restoreArchive({ archive: source.archive, roles: source.roles, clusterDirectory: bankDir, workDirectory: restoreWork });
  } finally {
    await source.close();
  }
  await setupPracticePool({ dataDirectory: bankDir, confirm: 'REGISTER TAXONOMY', log: () => {} });

  const startServer = () => startUniDemo({
    mode: 'PUBLISHED',
    sourceDataDirectory: bankDir,
    imageStoreDirectory: imagesDir,
    aiStudioDirectory: studioDir,
    port: 0,
    publicOrigin: PUBLIC_ORIGIN,
    sourceCredit: 'Câu hỏi kiểm thử bảo toàn dữ liệu.',
    liveAdminEnabled: true,
    adminEnv: {
      DEMO_BANK_SYNC: 'true',
      DEMO_ADMIN_PASSWORD: 'owner-strong-password-2026',
    },
  });

  let demo = await startServer();
  let pc = null;
  t.after(async () => {
    await pc?.close().catch(() => {});
    await demo?.close().catch(() => {});
  });

  const loginAsOwner = async (instance) => {
    const res = await call(instance, '/local/admin/login', {
      method: 'POST',
      body: { username: 'AdminBao', password: 'owner-strong-password-2026' },
    });
    assert.equal(res.status, 200);
    const cookie = res.setCookies.find((c) => c.startsWith('tsa_admin_session=')).split(';', 1)[0];
    return { cookie, 'x-admin-csrf': res.json().csrf };
  };

  let ownerHeaders = await loginAsOwner(demo);

  // 1. Create one live-only draft with an image on the live server.
  const pngBytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#1c4d8d' } }).png().toBuffer();
  const expectedImgHash = 'sha256:' + createHash('sha256').update(pngBytes).digest('hex');
  const nowIso = new Date().toISOString();
  const liveDraftRes = await call(demo, '/local/admin/drafts/submit', {
    method: 'POST',
    headers: ownerHeaders,
    body: {
      document: {
        format: 'tsa-question-set/1',
        passages: [],
        questions: [{
          schema_version: 'tsa-question/1',
          question_type: 'SINGLE_CHOICE',
          subject: 'MATH',
          topic: 'GEOMETRY_PLANE',
          subtopic: 'MATH.GEO.PLANE_GEOMETRY',
          difficulty: 'MEDIUM',
          tags: ['live-only-draft'],
          content_blocks: [
            { type: 'text', content: 'Quan sát sơ đồ thí nghiệm và cho biết giá trị đo được.' },
            { type: 'image_request', request_id: 'NEW-IMG-001', alt: 'Sơ đồ thí nghiệm', description: 'Hình minh họa' },
          ],
          options: [
            { option_id: 'A', content_blocks: [{ type: 'text', content: '$1$' }] },
            { option_id: 'B', content_blocks: [{ type: 'text', content: '$2$' }] },
            { option_id: 'C', content_blocks: [{ type: 'text', content: '$3$' }] },
            { option_id: 'D', content_blocks: [{ type: 'text', content: '$4$' }] },
          ],
          response_config: { selection: 'SINGLE' },
          answer: { option_id: 'B' },
          answer_validation: { match: 'EXACT_SELECTION' },
          asset_refs: [],
          explanation: [{ type: 'text', content: 'Đáp án đúng là $2$.' }],
          scoring_config: { policy: 'BINARY_ALL_OR_NOTHING', points: 1 },
          metadata: { created_at: nowIso, updated_at: nowIso, status: 'DRAFT', content_version: 1 },
        }],
      },
      imageAttachment: { name: 'experiment.png', base64: pngBytes.toString('base64') },
    },
  });
  assert.equal(liveDraftRes.status, 201, liveDraftRes.text);
  const draftVersionId = liveDraftRes.json().versionIds[0];

  // 2. Connect PC replica, verify live-only draft + image arrive.
  let offline = false;
  let loseReply = false;
  let capturedAcceptedReq = null;
  const connect = (req) => socketRequest(path.join(workDir, 'bank.sock'), req);
  const replicaOptions = {
    directory: pcDir,
    inboxDirectory: pcInboxDir,
    interval: 600_000,
    send: (req) => {
      if (offline) throw new Error('PC disconnected');
      if (req.op === 'change' && req.args?.reason === 'Retried after lost acknowledgement') {
        capturedAcceptedReq = req;
      }
      return connect(req).then((reply) => {
        if (loseReply && req.op === 'change') {
          loseReply = false;
          throw new Error('dropped acknowledgement');
        }
        return reply;
      });
    },
  };
  pc = await createBankReplica(replicaOptions);
  assert.equal(pc.getSnapshot().detail(draftVersionId).state, 'DRAFT');
  const [imageId] = Object.keys(pc.getSnapshot().detail(draftVersionId).imageCodes);
  const imgMeta = pc.getSnapshot().image(imageId);
  assert.equal(imgMeta.contentHash, expectedImgHash);
  assert.deepEqual((await pc.imageStore.read(imgMeta)).bytes, pngBytes);

  // 3. Go offline and queue an edit to that same version; verify persistence across PC restart.
  offline = true;
  const offlineArgs = { versionId: draftVersionId, action: 'WITHHOLD', reason: 'Offline edit before reconnect' };
  const offlinePreview = await pc.jobs.change(offlineArgs);
  assert.equal(offlinePreview.confirmation, 'QUEUE');
  assert.equal((await pc.jobs.change({ ...offlineArgs, confirm: offlinePreview.confirmation })).code, 'QUEUED');
  assert.equal(pc.status().pending, 1);
  await pc.close();
  pc = null;

  // 4. Meanwhile on live, publish that same version (DRAFT -> APPROVED).
  const dryPub = await call(demo, '/local/admin/questions/bulk-change', {
    method: 'POST',
    headers: ownerHeaders,
    body: { versionIds: [draftVersionId], action: 'PUBLISH' },
  });
  assert.equal(dryPub.status, 200);
  const livePub = await call(demo, '/local/admin/questions/bulk-change', {
    method: 'POST',
    headers: ownerHeaders,
    body: {
      versionIds: [draftVersionId],
      action: 'PUBLISH',
      confirm: dryPub.json().confirmation,
      expected: dryPub.json().expected,
    },
  });
  assert.equal(livePub.status, 200);
  assert.equal(livePub.json().ok, true);

  // 5. Reconnect PC -> BANK_CONFLICT preserves conflicting input and live state, requires explicit review.
  offline = false;
  pc = await createBankReplica(replicaOptions);
  assert.equal(pc.status().conflicts, 1);
  assert.equal(pc.getSnapshot().detail(draftVersionId).state, 'APPROVED');
  const outboxConflict = JSON.parse(await readFile(path.join(pcDir, 'outbox.json'), 'utf8'));
  assert.equal(outboxConflict.conflicts.length, 1);
  assert.equal(outboxConflict.conflicts[0].request.args.reason, 'Offline edit before reconnect');
  assert.equal(outboxConflict.conflicts[0].response.code, 'BANK_CONFLICT');

  const conflictId = pc.status().latestConflict;
  await pc.refresh(conflictId);
  assert.equal(pc.status().conflicts, 0);
  const reviewedRecord = JSON.parse(await readFile(path.join(pcDir, `reviewed-${conflictId}.json`), 'utf8'));
  assert.equal(reviewedRecord.request.args.reason, 'Offline edit before reconnect');
  assert.equal(reviewedRecord.response.code, 'BANK_CONFLICT');

  // 6. Drop an acknowledgement on a fresh mutation and retry -> exactly one accepted mutation + stored receipt.
  const holdArgs = { versionId: draftVersionId, action: 'WITHHOLD', reason: 'Retried after lost acknowledgement' };
  const holdPreview = await pc.jobs.change(holdArgs);
  assert.ok(holdPreview.confirmation);
  loseReply = true;
  const queuedReply = await pc.jobs.change({ ...holdArgs, confirm: holdPreview.confirmation });
  assert.equal(queuedReply.code, 'QUEUED');
  assert.equal(pc.status().pending, 1);

  const receiptsBeforeRetry = (await readdir(receiptsDir)).sort();
  assert.equal(receiptsBeforeRetry.length, 2);
  assert.ok(capturedAcceptedReq);
  assert.ok(receiptsBeforeRetry.includes(`${conflictId}.json`));
  assert.ok(receiptsBeforeRetry.includes(`${capturedAcceptedReq.id}.json`));
  const conflictReceipt = JSON.parse(await readFile(path.join(receiptsDir, `${conflictId}.json`), 'utf8'));
  assert.equal(conflictReceipt.result.code, 'BANK_CONFLICT');
  const savedReceiptBefore = JSON.parse(await readFile(path.join(receiptsDir, `${capturedAcceptedReq.id}.json`), 'utf8'));
  assert.equal(savedReceiptBefore.result.ok, true);

  await pc.refresh();
  assert.equal(pc.status().pending, 0);
  assert.equal(pc.status().conflicts, 0);
  assert.equal(pc.getSnapshot().detail(draftVersionId).state, 'QUARANTINED');
  assert.deepEqual((await readdir(receiptsDir)).sort(), receiptsBeforeRetry, 'retry deduplicates via existing receipt');

  const auditEntries = (await call(demo, '/local/admin/audit', { headers: ownerHeaders })).json().items;
  assert.equal(auditEntries.filter((e) => e.action === 'PC_CHANGE' && e.targetId === draftVersionId).length, 1);

  // 7. Capture pre-release manifest across live Bank, images, receipts, and PC replica.
  const preRelease = await collectManifest({ demo, adminHeaders: ownerHeaders, imageStoreDir: imagesDir, receiptsDir, pc });
  assert.ok(preRelease.versionIds.includes(draftVersionId));

  await pc.close();
  pc = null;
  await demo.close();
  demo = null;

  // 8. Simulate shared-mode code release (rc1 -> rc2) via publishLive, then restart service on same disposable store.
  const commit1 = '1'.repeat(40);
  const commit2 = '2'.repeat(40);
  await writeFile(path.join(releasesDir, r1, '.tsa-release-commit'), `${commit1}\n`);
  await writeFile(path.join(workDir, 'bank-sync-enabled'), 'shared\n', { mode: 0o600 });

  const makeReleaseRunner = ({ failVerify = false } = {}) => async (file, args) => {
    if (file === 'git' && args[0] === 'status') return '';
    if (file === 'git' && args[0] === 'rev-parse') return commit2;
    if (file === 'git' && args[0] === 'tag' && args[1] === '--list') return r1;
    if (file === 'git' && args[0] === 'tag') return '';
    if (file === 'curl') return '{"ok":true}';
    if (file === 'ssh') {
      const cmd = args.at(-1);
      if (cmd === 'true') return '';
      if (cmd.startsWith('readlink ')) return `/opt/tsa-platform/releases/${path.basename(await readlink(currentLink))}`;
      if (cmd.startsWith('cat /opt/tsa-platform/current/.tsa-release-commit')) {
        return (await readFile(path.join(currentLink, '.tsa-release-commit'), 'utf8')).trim();
      }
      if (cmd.includes('track-b-backups')) return `before-start-initial ${Math.floor(Date.now() / 1000) - 30}`;
      if (cmd.includes('.tsa-track-b-cluster')) return 'ok';
      if (cmd.includes('bank-sync-enabled')) return 'shared:socket';
      if (cmd.includes('bank-generation.json')) return '';
      if (cmd.includes('bank-activity.mjs')) {
        const activity = { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0, measuredAt: new Date().toISOString() };
        if (cmd.includes(' begin ')) return JSON.stringify({ ok: true, available: true, state: 'draining', lockToken: 'safeguard-token-1234', activity });
        if (cmd.includes(' lock ')) return JSON.stringify({ ok: true, available: true, state: 'locked', lockToken: 'safeguard-token-1234', activity });
        if (cmd.includes(' cancel ')) return JSON.stringify({ ok: true, state: 'open', reopened: true });
        return JSON.stringify(activity);
      }
      if (cmd === 'ls -1 /opt/tsa-platform/releases') return (await readdir(releasesDir)).join('\n');
      const fullCmd = args.join(' ');
      if (fullCmd.includes('ln -sfn')) {
        const match = /ln -sfn \/opt\/tsa-platform\/releases\/([a-zA-Z0-9._-]+)/.exec(fullCmd);
        assert.ok(match, `unexpected rollback command: ${fullCmd}`);
        await unlink(currentLink);
        await symlink(path.join(releasesDir, match[1]), currentLink);
        return '';
      }
    }
    if (file === 'bash' && args[0] === 'infra/server/release.sh') {
      const rel = args[1];
      await mkdir(path.join(releasesDir, rel), { recursive: true });
      await writeFile(path.join(releasesDir, rel, '.tsa-release-commit'), `${commit2}\n`);
      await unlink(currentLink);
      await symlink(path.join(releasesDir, rel), currentLink);
      return '';
    }
    if (file === 'bash' && args[0] === 'infra/server/upload-bank.sh') {
      assert.fail('shared-mode release must never call upload-bank.sh');
    }
    if (file === process.execPath && args.includes('--skip-load')) {
      if (failVerify) throw new Error('simulated post-release smoke failure');
      return '';
    }
    throw new Error(`Unexpected command: ${file} ${args.join(' ')}`);
  };

  const releaseResult = await publishLive({
    env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket', TRACK_B_DATA_DIRECTORY: bankDir },
    run: makeReleaseRunner({ failVerify: false }),
    lock: async () => () => {},
    record: async () => {},
    confirm: async () => PUBLISH_CONFIRMATION,
    snapshot: async () => assert.fail('shared-mode release must never snapshot local Bank'),
    readReplicaSync: async () => ({ present: true, lastRefreshAt: new Date().toISOString(), revision: 'ok', pending: 0, conflicts: 0, affected: [], corrupt: false }),
  });
  assert.equal(releaseResult.result, 'published');
  const deployedRelease = releaseResult.release;
  assert.notEqual(deployedRelease, r1);
  assert.equal(path.basename(await readlink(currentLink)), deployedRelease);

  // Restart service after code release and verify Bank, draft, image, and receipts match.
  demo = await startServer();
  ownerHeaders = await loginAsOwner(demo);
  pc = await createBankReplica(replicaOptions);
  const postRelease = await collectManifest({ demo, adminHeaders: ownerHeaders, imageStoreDir: imagesDir, receiptsDir, pc });
  assert.deepEqual(postRelease, preRelease);

  await pc.close();
  pc = null;
  await demo.close();
  demo = null;

  // 9. Simulate failed code release from r1 triggering automatic code-only rollback back to r1.
  await unlink(currentLink);
  await symlink(path.join(releasesDir, r1), currentLink);

  await assert.rejects(
    publishLive({
      rollback: true,
      env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket', TRACK_B_DATA_DIRECTORY: bankDir },
      run: makeReleaseRunner({ failVerify: true }),
      lock: async () => () => {},
      record: async () => {},
      confirm: async () => PUBLISH_CONFIRMATION,
      snapshot: async () => assert.fail('shared-mode release must never snapshot local Bank'),
      readReplicaSync: async () => ({ present: true, lastRefreshAt: new Date().toISOString(), revision: 'ok', pending: 0, conflicts: 0, affected: [], corrupt: false }),
    }),
    /simulated post-release smoke failure/,
  );

  // Confirm current symlink rolled back to r1, restart demo, verify live-only draft, image, and receipts survived intact.
  assert.equal(path.basename(await readlink(currentLink)), r1);
  assert.equal((await lstat(path.join(workDir, 'bank-sync-enabled'))).isFile(), true);

  demo = await startServer();
  ownerHeaders = await loginAsOwner(demo);
  pc = await createBankReplica(replicaOptions);
  const postRollback = await collectManifest({ demo, adminHeaders: ownerHeaders, imageStoreDir: imagesDir, receiptsDir, pc });
  assert.deepEqual(postRollback, preRelease);

  // Verify the live-only draft image is still readable and byte-identical through PC replica after rollback.
  const rolledBackDraft = pc.getSnapshot().detail(draftVersionId);
  assert.equal(rolledBackDraft.state, 'QUARANTINED');
  const [rolledImgId] = Object.keys(rolledBackDraft.imageCodes);
  assert.deepEqual((await pc.imageStore.read(pc.getSnapshot().image(rolledImgId))).bytes, pngBytes);

  // Verify receipt still deduplicates exact replay AND rejects altered payload after code rollback.
  assert.ok(capturedAcceptedReq);
  const exactReplay = await socketRequest(path.join(workDir, 'bank.sock'), capturedAcceptedReq);
  assert.deepEqual(exactReplay, savedReceiptBefore.result);
  const alteredReplay = await socketRequest(path.join(workDir, 'bank.sock'), {
    ...capturedAcceptedReq,
    args: { ...capturedAcceptedReq.args, reason: 'Altered payload' },
  });
  assert.equal(alteredReplay.code, 'BANK_CONFLICT', 'reusing receipt ID with altered payload must fail closed');
  const reviewedExists = await lstat(path.join(pcDir, `reviewed-${conflictId}.json`)).then((s) => s.isFile());
  assert.equal(reviewedExists, true);
});
