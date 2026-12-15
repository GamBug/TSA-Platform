import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import {
  livePublishStatus,
  parseRemoteActivity,
  PUBLISH_CONFIRMATION,
  publishLive,
  runPublishCommand,
} from '../../src/local/live-publish.mjs';

const commit = 'a'.repeat(40);
const oldCommit = 'b'.repeat(40);
const previous = 'demo-261125-rc1';
const fixedNow = () => new Date('2026-12-06T10:00:00Z');
const backupTs = Math.floor(fixedNow().getTime() / 1000) - 1200;

function freshActivity(overrides = {}) {
  return JSON.stringify({
    available: true,
    activeAttempts: 0,
    reservations: 0,
    ungradedJobs: 0,
    measuredAt: '2026-12-06T09:59:50Z',
    maintenanceState: 'open',
    source: 'tsa-demo',
    ...overrides,
  });
}

function setup({
  protectedBank = false,
  remoteSocket = protectedBank,
  sameRelease = false,
  fail = '',
  target = 'vps',
  commitFile = true,
  remoteCluster = 'ok',
  remoteAuthority = null,
  remoteBackup = `before-start-abc123 ${backupTs}`,
  remoteActivity = freshActivity(),
  remoteGeneration = '',
  localMarker = false,
  localSync = null,
  replicaSync = { present: true, lastRefreshAt: '2026-12-06T09:59:00Z', revision: 'rev-1', pending: 0, conflicts: 0, affected: [], corrupt: false },
} = {}) {
  const calls = [], output = [], records = [];
  const authOutput = remoteAuthority ?? `${protectedBank ? 'shared' : 'standalone'}:${remoteSocket ? 'socket' : 'nosock'}`;
  const run = async (file, args, options = {}) => {
    assert(Array.isArray(args) && args.every((arg) => typeof arg === 'string'));
    calls.push({ file, args, options });
    if (args.includes(fail) || (fail === 'verify' && args.includes('--skip-load'))) throw new Error('injected failure');
    if (args[0] === 'rev-parse') return commit;
    if (args.includes('readlink /opt/tsa-platform/current')) return '/opt/tsa-platform/releases/' + previous;
    if (args.includes('cat /opt/tsa-platform/current/.tsa-release-commit 2>/dev/null || true')) return !commitFile ? '' : sameRelease ? commit : oldCommit;
    if (args.some((arg) => arg.includes('track-b-backups'))) return remoteBackup;
    if (args.some((arg) => arg.includes('.tsa-track-b-cluster'))) return remoteCluster;
    if (args.some((arg) => arg.includes('bank-sync-enabled'))) return authOutput;
    if (args.some((arg) => arg.includes('bank-activity.mjs'))) {
      const cmd = args.join(' ');
      if (cmd.includes(' begin ')) {
        return JSON.stringify({ ok: true, available: true, state: 'draining', lockToken: 'test-lock-token-1234', activity: JSON.parse(remoteActivity) });
      }
      if (cmd.includes(' lock ')) {
        const parsed = JSON.parse(remoteActivity);
        const total = (parsed.activeAttempts ?? 0) + (parsed.reservations ?? 0) + (parsed.ungradedJobs ?? 0);
        if (total > 0) return JSON.stringify({ ok: false, code: 'ACTIVE_WORK', activity: parsed });
        return JSON.stringify({ ok: true, available: true, state: 'locked', lockToken: 'test-lock-token-1234', activity: remoteActivity });
      }
      if (cmd.includes(' cancel ')) {
        return JSON.stringify({ ok: true, state: 'open', reopened: true });
      }
      return remoteActivity;
    }
    if (args.some((arg) => arg.includes('bank-generation.json'))) return remoteGeneration;
    if (file === 'curl') return '{"ok":true}';
    return '';
  };
  const execute = (flags = {}) => publishLive({
    readLocalMarker: async () => ({ present: localMarker, corrupt: false }),
    readLocalSync: async () => localSync,
    readReplicaSync: async () => replicaSync,
    writeLocalSync: async () => {},
    run,
    env: { SSH_TARGET: target, SSH_AUTH_SOCK: '/agent/socket' },
    now: fixedNow,
    snapshot: async ({ onStock }) => {
      const counts = { MATH: 560, READING: 230, SCIENCE: 195 };
      onStock(counts);
      calls.push({ file: 'snapshot' });
      return { bank: '/tmp/copied Bank', images: '/tmp/copied Images', counts };
    },
    lock: async () => () => {},
    record: async (entry) => { records.push(entry); },
    report: (line) => output.push(line),
    confirm: async () => PUBLISH_CONFIRMATION,
    ...flags,
  });
  return { calls, output, records, execute, run };
}

test('checks, snapshots, confirms, releases, uploads, verifies and records in order', async () => {
  const s = setup();
  await s.execute({ confirm: async () => { s.calls.push({ file: 'confirmation' }); return PUBLISH_CONFIRMATION; } });
  const mutations = s.calls.filter(({ file, args }) => ['snapshot', 'confirmation', 'bash', process.execPath].includes(file) || (args[0] === 'tag' && args[1] !== '--list'));
  assert.deepEqual(mutations.map(({ file }) => file), ['snapshot', 'confirmation', 'git', 'bash', 'bash', process.execPath]);
  assert.deepEqual(mutations[2].args, ['tag', 'demo-261206-rc1', commit]);
  assert.equal(mutations[4].options.env.BANK_SOURCE, '/tmp/copied Bank');
  assert.equal(mutations[4].options.env.BANK_IMAGE_SOURCE, '/tmp/copied Images');
  assert.equal(s.records[0].result, 'published');
  assert.deepEqual(s.records[0].counts, { MATH: 560, READING: 230, SCIENCE: 195 });
});

test('every command runs with the caller\'s environment, so none inherits Jev\'s key from the demo process', async () => {
  const commandsOf = (calls) => calls.filter(({ args }) => args);
  const assertCallerEnv = (calls, label) => {
    assert(commandsOf(calls).some(({ file }) => file === 'git'), `${label}: the git commands are covered`);
    for (const { file, args, options } of commandsOf(calls)) {
      assert.equal(options.env?.SSH_AUTH_SOCK, '/agent/socket', `${label}: ${file} ${args[0]} runs with the caller's environment`);
      for (const name of ['OPENROUTER_API_KEY', 'JEV_BUDGET_USD']) assert.equal(name in options.env, false, `${label}: ${file} ${args[0]} gets no ${name}`);
    }
  };
  const dry = setup();
  await dry.execute({ dryRun: true });
  assertCallerEnv(dry.calls, 'dry run');
  const full = setup();
  await full.execute();
  assert(commandsOf(full.calls).some(({ file, args }) => file === 'git' && args[0] === 'tag' && args[1] !== '--list'), 'the release tag is covered');
  assertCallerEnv(full.calls, 'publish');

  const status = setup({ commitFile: false });
  const result = await livePublishStatus({
    run: status.run,
    env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
    now: fixedNow,
    readLog: async () => '',
    readLocalMarker: async () => ({ present: false, corrupt: false }),
    readLocalSync: async () => null,
    readReplicaSync: async () => ({ present: false, lastRefreshAt: null, revision: null, pending: 0, conflicts: 0, affected: [], corrupt: false }),
  });
  assert.deepEqual(result.live, { release: previous, commit });
  assert.equal(result.lastPublish, null);
  assert.equal(result.statusError, null);
  assert.equal(result.target.valid, true);
  assert.equal(result.authority.mode, 'standalone');
  assert.equal(result.backup.latestName, 'before-start-abc123');
  assert.equal(result.backup.ageSeconds, 1200);
  assert.equal(result.activity.reliable, true);
  assert.equal(result.activity.totalActive, 0);
  assert.equal(result.canPublish, true);
  assert.deepEqual(result.blockers, []);
  assertCallerEnv(status.calls, 'status');
});

test('dry run prints all 8 safeguard preview fields and plans without tagging or mutating', async () => {
  const s = setup();
  const res = await s.execute({ dryRun: true });
  assert.equal(res.result, 'dry-run');
  assert(s.calls.some(({ file }) => file === 'snapshot'));
  assert(!s.calls.some(({ file, args }) => file === 'bash' || (args?.[0] === 'tag' && args[1] !== '--list')));
  for (const label of ['Target:', 'Release:', 'Authority:', 'Last successful refresh:', 'Queue / conflicts:', 'Backup age:', 'Active attempts:', 'Restart impact:']) {
    assert(s.output.some((line) => line.startsWith(label)), `missing preview line ${label}`);
  }
  assert(s.output.some((line) => line.includes('Would deploy')));
  assert.equal(s.records.length, 0);
});

test('an unchanged release skips the tag and release script', async () => {
  const s = setup({ sameRelease: true });
  await s.execute();
  assert(!s.calls.some(({ args }) => args?.[0] === 'tag' || args?.includes('infra/server/release.sh')));
  assert.equal(s.records[0].release, previous);
});

test('preflight and snapshot errors stop before all mutations', async () => {
  const s = setup({ fail: '--porcelain' });
  await assert.rejects(s.execute(), /injected failure/);
  assert(!s.calls.some(({ file }) => file === 'snapshot' || file === 'bash'));
  const other = setup();
  await assert.rejects(other.execute({ snapshot: async () => { throw new Error('counts differ'); } }), /counts differ/);
  assert(!other.calls.some(({ file }) => file === 'bash'));
});

test('an incorrect confirmation stops before tagging and upload', async () => {
  const s = setup();
  await assert.rejects(s.execute({ confirm: async () => 'yes' }), /confirmation/i);
  assert(!s.calls.some(({ file, args }) => file === 'bash' || (args?.[0] === 'tag' && args[1] !== '--list')));
});

test('release failure prevents upload and upload failure prevents verification and Bank rollback', async () => {
  for (const fail of ['infra/server/release.sh', 'infra/server/upload-bank.sh']) {
    const s = setup({ fail });
    await assert.rejects(s.execute(), /injected failure/);
    assert(!s.calls.some(({ file }) => file === process.execPath));
    assert(!s.output.some((line) => line.includes('track-b.previous')));
    assert.equal(s.calls.some(({ args }) => args?.includes('infra/server/upload-bank.sh')), fail.endsWith('upload-bank.sh'));
    assert.equal(s.records[0].result, 'failed');
  }
});

test('failed verification prints rollback and can restore Bank before code in standalone or code-only in shared', async () => {
  for (const rollback of [false, true]) {
    const s = setup({ fail: 'verify' });
    await assert.rejects(s.execute({ rollback }), /injected failure/);
    assert(s.output.some((line) => line.includes('track-b.previous')));
    assert(s.output.some((line) => line.includes('ln -sfn /opt/tsa-platform/releases/' + previous)));
    const afterVerify = s.calls.slice(s.calls.findIndex(({ file }) => file === process.execPath) + 1);
    assert.equal(afterVerify.length, rollback ? 2 : 0);
    if (rollback) {
      assert(afterVerify[0].args.at(-1).includes('track-b.previous'));
      assert(afterVerify[1].args.join(' ').includes('ln -sfn'));
    }
    assert.equal(s.records[0].result, rollback ? 'rolled-back' : 'failed');
  }

  // Shared mode rollback MUST restore code symlink ONLY and never touch track-b.previous.
  const shared = setup({ protectedBank: true, localMarker: true, fail: 'verify' });
  await assert.rejects(shared.execute({ rollback: true }), /injected failure/);
  assert(!shared.output.some((line) => line.includes('track-b.previous')));
  const afterSharedVerify = shared.calls.slice(shared.calls.findIndex(({ file }) => file === process.execPath) + 1);
  assert.equal(afterSharedVerify.length, 1);
  assert(afterSharedVerify[0].args.join(' ').includes('ln -sfn /opt/tsa-platform/releases/' + previous));
  assert.equal(shared.records[0].result, 'rolled-back');
});

test('SSH aliases cannot supply options or shell metacharacters', async () => {
  for (const target of ['-F/tmp/config', 'vps;touch x', 'vps\nls', 'vps\n', 'user@-vps']) {
    const s = setup({ target });
    await assert.rejects(s.execute(), /SSH_TARGET/);
    assert.equal(s.calls.length, 0);
  }
});

test('connected releases deploy code without copying the Bank or resetting the sync watermark', async () => {
  const { execute, calls } = setup({ protectedBank: true, localMarker: true });
  await execute({
    env: { DEMO_BANK_SYNC: 'true', SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
    writeLocalSync: async () => assert.fail('must not change the watermark'),
  });
  assert.equal(calls.some(({ file }) => file === 'snapshot'), false);
  assert.deepEqual(calls.filter(({ file }) => file === 'bash').map(({ args }) => args[0]), ['infra/server/release.sh']);
});

test('the server marker prevents standalone uploads even with the divergence override', async () => {
  const { execute, calls } = setup({ protectedBank: true });
  await execute({ forceOverwriteLive: true });
  assert.equal(calls.some(({ file }) => file === 'snapshot'), false);
  assert.deepEqual(calls.filter(({ file }) => file === 'bash').map(({ args }) => args[0]), ['infra/server/release.sh']);
});

test('blocks unknown or inconsistent authority markers', async () => {
  // Unknown authority from remote
  await assert.rejects(setup({ remoteAuthority: 'unexpected' }).execute({ dryRun: true }), /authority mode could not be determined/i);
  // Local shared marker/env without remote bank-sync-enabled
  await assert.rejects(setup({ protectedBank: false, localMarker: true }).execute({ dryRun: true }), /remote \/var\/lib\/tsa\/bank-sync-enabled is missing/i);
  await assert.rejects(
    setup({ protectedBank: false }).execute({ dryRun: true, env: { DEMO_BANK_SYNC: 'true', SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' } }),
    /remote \/var\/lib\/tsa\/bank-sync-enabled is missing/i,
  );
  // Explicit DEMO_BANK_SYNC=false conflicting with remote bank-sync-enabled (even with forceOverwriteLive)
  await assert.rejects(
    setup({ protectedBank: true }).execute({ forceOverwriteLive: true, env: { DEMO_BANK_SYNC: 'false', SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' } }),
    /DEMO_BANK_SYNC=false conflicts with remote shared Bank marker/,
  );
  // Remote shared marker present without bank.sock while service is healthy
  await assert.rejects(
    setup({ protectedBank: true, remoteSocket: false, localMarker: true }).execute({ dryRun: true }),
    /bank\.sock is missing/,
  );
  // Remote bank.sock present without bank-sync-enabled
  await assert.rejects(
    setup({ protectedBank: false, remoteSocket: true }).execute({ dryRun: true }),
    /bank\.sock exists without/,
  );
});

test('blocks missing backup evidence and invalid backup timestamps', async () => {
  await assert.rejects(setup({ remoteBackup: 'NONE' }).execute({ dryRun: true }), /No verified Bank backup/);
  await assert.rejects(setup({ remoteBackup: '' }).execute({ dryRun: true }), /Could not verify Bank backup/);
  await assert.rejects(setup({ remoteBackup: 'bad-format' }).execute({ dryRun: true }), /could not be parsed/);
});

test('blocks unavailable, stale, or active student activity counts', async () => {
  // Missing Task C signal
  await assert.rejects(setup({ remoteActivity: '' }).execute({ dryRun: true }), /activity counts are unavailable/i);
  // Unparseable JSON
  await assert.rejects(setup({ remoteActivity: '{bad' }).execute({ dryRun: true }), /could not be parsed/i);
  // Stale activity timestamp (> 60s old)
  await assert.rejects(
    setup({ remoteActivity: freshActivity({ measuredAt: '2026-12-06T09:58:00Z' }) }).execute({ dryRun: true }),
    /stale or missing a valid timestamp/i,
  );
  // Active student work
  await assert.rejects(
    setup({ remoteActivity: freshActivity({ activeAttempts: 2 }) }).execute({ dryRun: true }),
    /2 active attempt\(s\)/,
  );
  await assert.rejects(
    setup({ remoteActivity: freshActivity({ reservations: 1 }) }).execute({ dryRun: true }),
    /1 reservation\(s\)/,
  );
  await assert.rejects(
    setup({ remoteActivity: freshActivity({ ungradedJobs: 3 }) }).execute({ dryRun: true }),
    /3 ungraded job\(s\)/,
  );
  // Direct parser unit checks
  assert.equal(parseRemoteActivity('', { now: fixedNow }).reliable, false);
  assert.equal(parseRemoteActivity(freshActivity({ activeAttempts: -1 }), { now: fixedNow }).reliable, false);
  assert.equal(parseRemoteActivity(freshActivity(), { now: fixedNow }).reliable, true);
});

test('blocks wrong target (missing remote cluster marker or bad release symlink) and remote timeout', async () => {
  await assert.rejects(setup({ remoteCluster: 'missing' }).execute({ dryRun: true }), /Wrong target: missing \/var\/lib\/tsa\/track-b\/\.tsa-track-b-cluster/);

  // Timeout via runPublishCommand
  await assert.rejects(
    runPublishCommand(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], { timeout: 50 }),
    /timed out/i,
  );
  // Timeout propagated in livePublishStatus & publishLive
  const timedOutStatus = await livePublishStatus({
    run: async () => { throw new Error('ssh timed out (true).'); },
    env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
    readLog: async () => '',
  });
  assert.equal(timedOutStatus.canPublish, false);
  assert.match(timedOutStatus.statusError, /timed out/i);
});

test('blocks stale PC replica (pending outbox, unresolved conflicts, or older snapshot) in shared mode', async () => {
  await assert.rejects(
    setup({
      protectedBank: true,
      localMarker: true,
      replicaSync: { present: true, lastRefreshAt: '2026-12-06T09:59:00Z', revision: 'r1', pending: 1, conflicts: 0, affected: [], corrupt: false },
    }).execute({ dryRun: true }),
    /1 pending Bank edit/,
  );
  await assert.rejects(
    setup({
      protectedBank: true,
      localMarker: true,
      replicaSync: { present: true, lastRefreshAt: '2026-12-06T09:59:00Z', revision: 'r1', pending: 0, conflicts: 1, affected: ['Q-001'], corrupt: false },
    }).execute({ dryRun: true }),
    /1 unresolved Bank conflict/,
  );
  await assert.rejects(
    setup({
      protectedBank: true,
      localMarker: true,
      remoteGeneration: JSON.stringify({ generation: 3, updatedAt: '2026-12-06T09:59:30Z' }),
      replicaSync: { present: true, lastRefreshAt: '2026-12-06T09:58:00Z', revision: 'r1', pending: 0, conflicts: 0, affected: [], corrupt: false },
    }).execute({ dryRun: true }),
    /older than the latest live Bank edit/,
  );
});

async function makeUploadFixture(t, { sshScript, rsyncExit = 0, localSyncJson = null, localSharedMarker = false } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-upload-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const bank = path.join(root, 'Bank copy');
  const images = path.join(root, 'Image copy');
  const calls = path.join(root, 'calls');
  const localSyncFile = path.join(root, 'live-bank-sync.json');
  await Promise.all([bin, bank, images].map((directory) => mkdir(directory)));
  await writeFile(path.join(bank, '.tsa-track-b-cluster'), 'track-b-local-cluster/1\n');
  if (localSyncJson !== null) {
    await writeFile(localSyncFile, typeof localSyncJson === 'string' ? localSyncJson : JSON.stringify(localSyncJson));
  }
  if (localSharedMarker) {
    await writeFile(path.join(root, 'bank-sync-enabled'), 'shared\n');
  }
  await writeFile(path.join(bin, 'ssh'), sshScript, { mode: 0o700 });
  await writeFile(path.join(bin, 'rsync'), [
    '#!/bin/sh',
    'printf "rsync\\n" >> "$PUBLISH_TEST_CALLS"',
    `exit ${rsyncExit}`,
  ].join('\n'), { mode: 0o700 });
  return { root, bin, bank, images, calls, localSyncFile };
}

function preflightSsh({ auth = 'standalone', target = 'ok', backup = `before-start-abc ${Math.floor(Date.now() / 1000) - 60}`, gen = '', act = JSON.stringify({ available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0, measuredAt: new Date().toISOString() }) } = {}) {
  return [
    '#!/bin/sh',
    'printf "%s\\n" "$(printf "%s" "$*" | tr "\\n" " ")" >> "$PUBLISH_TEST_CALLS"',
    'case "$*" in',
    `  *"AUTH="*) printf "AUTH=%s\\nTARGET=%s\\nBACKUP=%s\\nGEN=%s\\nACTIVITY=%s\\n" ${JSON.stringify(auth)} ${JSON.stringify(target)} ${JSON.stringify(backup)} ${JSON.stringify(gen)} ${JSON.stringify(act)} ;;`,
    '  *"mktemp -d"*) printf "%s\\n" /var/tmp/tsa-incoming.AbCd1234 ;;',
    '  *"rm -rf"*) exit 0 ;;',
    '  *) exit 99 ;;',
    'esac',
  ].join('\n');
}

test('upload-bank.sh cleans its stage and never switches if rsync fails', async (t) => {
  const f = await makeUploadFixture(t, { sshScript: preflightSsh(), rsyncExit: 24 });
  await assert.rejects(promisify(execFile)('bash', ['infra/server/upload-bank.sh'], {
    env: {
      ...process.env,
      PATH: f.bin + path.delimiter + process.env.PATH,
      PUBLISH_TEST_CALLS: f.calls,
      BANK_SOURCE: f.bank,
      BANK_IMAGE_SOURCE: f.images,
      LOCAL_SYNC_FILE: f.localSyncFile,
      SSH_TARGET: 'fixture-vps',
    },
  }), { code: 24 });
  const steps = (await readFile(f.calls, 'utf8')).trim().split('\n');
  assert.equal(steps.length, 4);
  assert.match(steps[0], /AUTH=/);
  assert.match(steps[1], /mktemp -d/);
  assert.equal(steps[2], 'rsync');
  assert.match(steps[3], /rm -rf -- \/var\/tmp\/tsa-incoming\.AbCd1234$/);
});

test('upload-bank.sh blocks protected targets (even with --force-overwrite-live), stale markers, wrong target, missing backup, unavailable/active activity, and remote timeout', async (t) => {
  const runUpload = (f, extraArgs = [], extraEnv = {}) => promisify(execFile)('bash', ['infra/server/upload-bank.sh', ...extraArgs], {
    env: {
      ...process.env,
      PATH: f.bin + path.delimiter + process.env.PATH,
      PUBLISH_TEST_CALLS: f.calls,
      BANK_SOURCE: f.bank,
      BANK_IMAGE_SOURCE: f.images,
      LOCAL_SYNC_FILE: f.localSyncFile,
      SSH_TARGET: 'fixture-vps',
      ...extraEnv,
    },
  });

  // 1. Standalone force against protected target -> refused before staging/rsync
  const protectedFix = await makeUploadFixture(t, { sshScript: preflightSsh({ auth: 'shared' }) });
  await assert.rejects(runUpload(protectedFix, ['--force-overwrite-live']), (err) => {
    assert.match(err.stderr, /Shared Bank protected/);
    return true;
  });
  assert.equal((await readFile(protectedFix.calls, 'utf8')).trim().split('\n').length, 1);

  // 2. Wrong target (missing remote cluster marker)
  const wrongTarget = await makeUploadFixture(t, { sshScript: preflightSsh({ target: 'missing' }) });
  await assert.rejects(runUpload(wrongTarget), (err) => {
    assert.match(err.stderr, /Wrong target/);
    return true;
  });

  // 3. Stale local marker vs remote generation
  const staleMarker = await makeUploadFixture(t, {
    sshScript: preflightSsh({ gen: JSON.stringify({ generation: 5 }) }),
    localSyncJson: { generation: 2 },
  });
  await assert.rejects(runUpload(staleMarker), (err) => {
    assert.match(err.stderr, /bank:pull-live/);
    return true;
  });

  // 4. Missing backup evidence
  const noBackup = await makeUploadFixture(t, { sshScript: preflightSsh({ backup: 'NONE' }) });
  await assert.rejects(runUpload(noBackup), (err) => {
    assert.match(err.stderr, /Missing backup evidence/);
    return true;
  });

  // 5. Unavailable activity counts
  const noActivity = await makeUploadFixture(t, { sshScript: preflightSsh({ act: '' }) });
  await assert.rejects(runUpload(noActivity), (err) => {
    assert.match(err.stderr, /activity counts are unavailable/);
    return true;
  });

  // 6. Active attempts on target
  const active = await makeUploadFixture(t, {
    sshScript: preflightSsh({
      act: JSON.stringify({ available: true, activeAttempts: 1, reservations: 0, ungradedJobs: 0, measuredAt: new Date().toISOString() }),
    }),
  });
  await assert.rejects(runUpload(active), (err) => {
    assert.match(err.stderr, /1 active attempt/);
    return true;
  });

  // 7. Remote preflight timeout
  const timeoutFix = await makeUploadFixture(t, {
    sshScript: '#!/bin/sh\nsleep 3\n',
  });
  await assert.rejects(runUpload(timeoutFix, [], { TSA_SSH_PROBE_TIMEOUT: '1' }), (err) => {
    assert.equal(err.code, 124);
    assert.match(err.stderr, /timed out/);
    return true;
  });
});

test('publishLive drains racing student, passes TSA_MAINTENANCE_TOKEN to release.sh, and cancels maintenance on timeout or failure', async () => {
  // 1. Student starts racing confirm: drain waits until totalActive === 0, then passes TSA_MAINTENANCE_TOKEN.
  let lockPolls = 0;
  let passedToken = null;
  let releaseCalled = false;
  const s = setup({ protectedBank: true, localMarker: true });
  await publishLive({
    readLocalMarker: async () => ({ present: true, corrupt: false }),
    readReplicaSync: async () => ({ present: true, lastRefreshAt: '2026-12-06T09:59:00Z', revision: 'r1', pending: 0, conflicts: 0, affected: [], corrupt: false }),
    writeLocalSync: async () => {},
    env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
    now: fixedNow,
    pause: async () => {},
    drainTimeoutMs: 5000,
    drainPollMs: 10,
    lock: async () => () => {},
    record: async () => {},
    confirm: async () => PUBLISH_CONFIRMATION,
    beginRemoteMaintenance: async () => ({
      ok: true, available: true, state: 'draining', lockToken: 'drain-token-9999',
      activity: { available: true, activeAttempts: 1, reservations: 0, ungradedJobs: 0, measuredAt: '2026-12-06T09:59:55Z' },
    }),
    lockRemoteMaintenance: async (_ssh, { lockToken }) => {
      lockPolls += 1;
      if (lockPolls < 2) {
        return { ok: false, code: 'ACTIVE_WORK', activity: { available: true, activeAttempts: 1, reservations: 0, ungradedJobs: 0, measuredAt: '2026-12-06T09:59:56Z' } };
      }
      return { ok: true, available: true, state: 'locked', lockToken, activity: { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0, measuredAt: '2026-12-06T09:59:57Z' } };
    },
    run: async (file, args, options = {}) => {
      if (file === 'bash' && args[0] === 'infra/server/release.sh') {
        releaseCalled = true;
        passedToken = options.env?.TSA_MAINTENANCE_TOKEN;
        return '';
      }
      return s.run(file, args, options);
    },
  });
  assert.equal(lockPolls, 2);
  assert.equal(releaseCalled, true);
  assert.equal(passedToken, 'drain-token-9999');

  // 2. Drain timeout cancels maintenance and reopens without releasing.
  let cancelledOnTimeout = null;
  let clockMs = Date.parse('2026-12-06T10:00:00Z');
  await assert.rejects(
    publishLive({
      readLocalMarker: async () => ({ present: true, corrupt: false }),
      readReplicaSync: async () => ({ present: true, lastRefreshAt: '2026-12-06T09:59:00Z', revision: 'r1', pending: 0, conflicts: 0, affected: [], corrupt: false }),
      writeLocalSync: async () => {},
      env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
      now: () => new Date(clockMs),
      pause: async (ms) => { clockMs += ms; },
      drainTimeoutMs: 50,
      drainPollMs: 25,
      lock: async () => () => {},
      record: async () => {},
      confirm: async () => PUBLISH_CONFIRMATION,
      beginRemoteMaintenance: async () => ({ ok: true, available: true, state: 'draining', lockToken: 'timeout-token-1234' }),
      lockRemoteMaintenance: async () => ({ ok: false, code: 'ACTIVE_WORK', activity: { available: true, activeAttempts: 1, reservations: 0, ungradedJobs: 0, measuredAt: new Date(clockMs).toISOString() } }),
      cancelRemoteMaintenance: async (_ssh, { lockToken }) => { cancelledOnTimeout = lockToken; return { ok: true, state: 'open' }; },
      run: async (file, args, options = {}) => {
        if (file === 'bash' && args[0] === 'infra/server/release.sh') assert.fail('must not release after timeout');
        return s.run(file, args, options);
      },
    }),
    /timed out/i,
  );
  assert.equal(cancelledOnTimeout, 'timeout-token-1234');

  // 3. Failed release.sh cancels maintenance and reopens.
  let cancelledOnFail = null;
  await assert.rejects(
    publishLive({
      readLocalMarker: async () => ({ present: true, corrupt: false }),
      readReplicaSync: async () => ({ present: true, lastRefreshAt: '2026-12-06T09:59:00Z', revision: 'r1', pending: 0, conflicts: 0, affected: [], corrupt: false }),
      writeLocalSync: async () => {},
      env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
      now: fixedNow,
      lock: async () => () => {},
      record: async () => {},
      confirm: async () => PUBLISH_CONFIRMATION,
      beginRemoteMaintenance: async () => ({ ok: true, available: true, state: 'draining', lockToken: 'fail-token-5678' }),
      lockRemoteMaintenance: async (_ssh, { lockToken }) => ({
        ok: true, available: true, state: 'locked', lockToken,
        activity: { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0, measuredAt: '2026-12-06T09:59:57Z' },
      }),
      cancelRemoteMaintenance: async (_ssh, { lockToken }) => { cancelledOnFail = lockToken; return { ok: true, state: 'open' }; },
      run: async (file, args, options = {}) => {
        if (file === 'bash' && args[0] === 'infra/server/release.sh') throw new Error('deploy build failed');
        return s.run(file, args, options);
      },
    }),
    /deploy build failed/,
  );
  assert.equal(cancelledOnFail, 'fail-token-5678');

  // 4. Shared mode with no code change skips acquiring maintenance lock so live admissions stay open.
  let noOpBeginCalls = 0;
  const sSame = setup({ sameRelease: true, protectedBank: true, localMarker: true });
  const noOpEntry = await publishLive({
    readLocalMarker: async () => ({ present: true, corrupt: false }),
    readReplicaSync: async () => ({ present: true, lastRefreshAt: '2026-12-06T09:59:00Z', revision: 'r1', pending: 0, conflicts: 0, affected: [], corrupt: false }),
    writeLocalSync: async () => {},
    env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
    now: fixedNow,
    lock: async () => () => {},
    record: async () => {},
    confirm: async () => PUBLISH_CONFIRMATION,
    beginRemoteMaintenance: async () => { noOpBeginCalls += 1; return { ok: true, lockToken: 'should-not-happen' }; },
    run: sSame.run,
  });
  assert.equal(noOpEntry.result, 'published');
  assert.equal(noOpBeginCalls, 0);

  // 5. Standalone upload receives TSA_MAINTENANCE_TOKEN so upload-bank.sh rechecks lock after rsync.
  let uploadToken = null;
  const sStandalone = setup({ sameRelease: true, protectedBank: false, localMarker: false });
  await publishLive({
    readLocalMarker: async () => ({ present: false, corrupt: false }),
    readLocalSync: async () => ({ generation: 0 }),
    writeLocalSync: async () => {},
    env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
    now: fixedNow,
    lock: async () => () => {},
    record: async () => {},
    snapshot: async () => ({ bank: '/tmp/b', images: '/tmp/i', counts: { MATH: 40 } }),
    confirm: async () => PUBLISH_CONFIRMATION,
    beginRemoteMaintenance: async () => ({ ok: true, available: true, state: 'draining', lockToken: 'upload-token-7777' }),
    lockRemoteMaintenance: async (_ssh, { lockToken }) => ({
      ok: true, available: true, state: 'locked', lockToken,
      activity: { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0, measuredAt: '2026-12-06T09:59:57Z' },
    }),
    run: async (file, args, options = {}) => {
      if (file === 'bash' && args[0] === 'infra/server/upload-bank.sh') {
        uploadToken = options.env?.TSA_MAINTENANCE_TOKEN;
        return '';
      }
      return sStandalone.run(file, args, options);
    },
  });
  assert.equal(uploadToken, 'upload-token-7777');
});
