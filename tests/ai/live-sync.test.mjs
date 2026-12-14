import assert from 'node:assert/strict';
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  bumpBankGeneration,
  checkLiveBankDivergence,
  readBankGeneration,
  readLocalBankSync,
  writeLocalBankSync,
} from '../../src/local/admin/live-sync.mjs';
import { PUBLISH_CONFIRMATION, publishLive } from '../../src/local/live-publish.mjs';
import { pullLiveBank } from '../../scripts/pull-live-bank.mjs';

test('bank-generation watermark bumps atomically and checkLiveBankDivergence catches newer live edits', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-live-sync-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const genFile = path.join(root, 'bank-generation.json');
  const syncFile = path.join(root, 'live-bank-sync.json');

  assert.equal(await readBankGeneration(genFile), null);
  const [g1, g2] = await Promise.all([
    bumpBankGeneration(genFile, { updatedBy: 'AdminBao', action: 'QUESTION_PUBLISH', now: () => new Date('2026-12-10T08:00:00Z') }),
    bumpBankGeneration(genFile, { updatedBy: 'AdminBao', action: 'QUESTION_WITHHOLD', now: () => new Date('2026-12-10T08:01:00Z') }),
  ]);
  assert.equal(g1.generation, 1);
  assert.equal(g2.generation, 2);
  assert.equal((await readBankGeneration(genFile)).generation, 2);

  assert.equal(checkLiveBankDivergence({ remoteGeneration: null, localSynced: null }).diverged, false);
  assert.equal(checkLiveBankDivergence({ remoteGeneration: g2, localSynced: { generation: 2 } }).diverged, false);

  const diverged = checkLiveBankDivergence({ remoteGeneration: g2, localSynced: { generation: 1 } });
  assert.equal(diverged.diverged, true);
  assert.match(diverged.reason, /bank:pull-live/);
  assert.match(diverged.reason, /generation 2/);

  assert.equal(checkLiveBankDivergence({ remoteGeneration: g2, localSynced: { generation: 1 }, forceOverwriteLive: true }).diverged, false);

  await writeLocalBankSync(syncFile, { generation: 2, syncedAt: '2026-12-10T08:02:00Z' });
  assert.equal((await readLocalBankSync(syncFile)).generation, 2);
});

test('publishLive aborts before snapshot/upload when remote live Bank has newer web edits', async () => {
  const commit = 'a'.repeat(40);
  const previous = 'demo-261208-rc2';
  const calls = [];
  const run = async (file, args) => {
    calls.push({ file, args });
    if (args[0] === 'rev-parse') return commit;
    if (args.includes('readlink /opt/tsa-platform/current')) return `/opt/tsa-platform/releases/${previous}`;
    if (args.includes('cat /opt/tsa-platform/current/.tsa-release-commit 2>/dev/null || true')) return commit;
    if (file === 'curl') return '{"ok":true}';
    if (args.some((a) => a.includes('track-b-backups'))) return `before-start-abc ${Math.floor(Date.now() / 1000) - 60}`;
    if (args.some((a) => a.includes('.tsa-track-b-cluster'))) return 'ok';
    if (args.some((a) => a.includes('bank-sync-enabled'))) return 'standalone:nosock';
    if (args.some((a) => a.includes('bank-activity.mjs'))) {
      const cmd = args.join(' ');
      const activity = { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0, measuredAt: new Date().toISOString() };
      if (cmd.includes(' begin ')) return JSON.stringify({ ok: true, available: true, state: 'draining', lockToken: 'sync-test-token-1234', activity });
      if (cmd.includes(' lock ')) return JSON.stringify({ ok: true, available: true, state: 'locked', lockToken: 'sync-test-token-1234', activity });
      if (cmd.includes(' cancel ')) return JSON.stringify({ ok: true, state: 'open', reopened: true });
      return JSON.stringify(activity);
    }
    if (args.some((a) => a.includes('bank-generation.json'))) {
      return JSON.stringify({ generation: 4, updatedBy: 'AdminBao', updatedAt: '2026-12-10T08:00:00Z' });
    }
    return '';
  };

  let snapCalled = false;
  await assert.rejects(
    publishLive({
      dryRun: true,
      run,
      env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
      lock: async () => () => {},
      snapshot: async () => { snapCalled = true; return { bank: '/x', images: '/y', counts: {} }; },
      readLocalMarker: async () => ({ present: false, corrupt: false }),
      readLocalSync: async () => ({ generation: 2 }),
      writeLocalSync: async () => {},
    }),
    /bank:pull-live/,
  );
  assert.equal(snapCalled, false, 'divergence guard stops before snapshot');

  let synced = null;
  const ok = await publishLive({
    forceOverwriteLive: true,
    run,
    env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' },
    lock: async () => () => {},
    snapshot: async ({ onStock }) => { onStock({ MATH: 1, READING: 1, SCIENCE: 1 }); return { bank: '/b', images: '/i', counts: { MATH: 1, READING: 1, SCIENCE: 1 } }; },
    confirm: async () => PUBLISH_CONFIRMATION,
    record: async () => {},
    readLocalMarker: async () => ({ present: false, corrupt: false }),
    readLocalSync: async () => ({ generation: 2 }),
    writeLocalSync: async (entry) => { synced = entry; },
  });
  assert.equal(ok.result, 'published');
  assert.equal(synced.generation, 4);
});

test('pullLiveBank backs up local Bank, rejects symlinks and open clusters, and updates sync file', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-pull-live-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const localDir = path.join(root, '.local');
  const bankDir = path.join(localDir, 'track-b');
  await mkdir(bankDir, { recursive: true });
  await writeFile(path.join(bankDir, '.tsa-track-b-cluster'), 'old');
  await writeFile(path.join(bankDir, 'postmaster.pid'), '1234');

  await assert.rejects(
    pullLiveBank({ root, env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent' } }),
    /postmaster\.pid/,
  );
  await rm(path.join(bankDir, 'postmaster.pid'));

  const run = async (file, args) => {
    if (args.some((a) => a.includes('postmaster.pid'))) return 'closed';
    if (args.some((a) => a.includes('bank-generation.json'))) return JSON.stringify({ generation: 7, updatedBy: 'AdminBao', updatedAt: '2026-12-10T08:10:00Z' });
    return '';
  };

  // Symlink inside downloaded archive must be refused without touching local Bank.
  await assert.rejects(
    pullLiveBank({
      root,
      env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent' },
      run,
      downloadTar: async ({ stage }) => {
        await mkdir(path.join(stage, 'track-b'), { recursive: true });
        await writeFile(path.join(stage, 'track-b', '.tsa-track-b-cluster'), 'new');
        await symlink('/etc/passwd', path.join(stage, 'track-b', 'evil-link'));
      },
      report: () => {},
    }),
    /symlink/,
  );
  assert.equal(await readFile(path.join(bankDir, '.tsa-track-b-cluster'), 'utf8'), 'old');

  const pulled = await pullLiveBank({
    root,
    env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent' },
    run,
    now: () => new Date('2026-12-10T08:15:00Z'),
    downloadTar: async ({ stage }) => {
      await mkdir(path.join(stage, 'track-b'), { recursive: true });
      await mkdir(path.join(stage, 'track-b-images'), { recursive: true });
      await writeFile(path.join(stage, 'track-b', '.tsa-track-b-cluster'), 'new-live');
      await writeFile(path.join(stage, 'track-b-images', 'img.png'), 'png');
    },
    report: () => {},
  });
  assert.equal(pulled.generation, 7);
  assert.equal(await readFile(path.join(bankDir, '.tsa-track-b-cluster'), 'utf8'), 'new-live');
  assert.equal((await lstat(path.join(localDir, 'track-b-images', 'img.png'))).isFile(), true);
  assert.equal((await readLocalBankSync(path.join(localDir, 'live-bank-sync.json'))).generation, 7);
  const backups = await import('node:fs/promises').then((fs) => fs.readdir(path.join(localDir, 'track-b-backups')));
  assert.equal(backups.length, 1);
  assert.match(backups[0], /^pre-pull-/);
});
