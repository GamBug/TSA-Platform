import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { livePublishStatus, PUBLISH_CONFIRMATION, publishLive, runPublishCommand } from '../../src/local/live-publish.mjs';

const commit = 'a'.repeat(40);
const oldCommit = 'b'.repeat(40);
const previous = 'demo-261125-rc1';

function setup({ protectedBank = false, sameRelease = false, fail = '', target = 'vps', commitFile = true } = {}) {
  const calls = [], output = [], records = [];
  const run = async (file, args, options = {}) => {
    assert(Array.isArray(args) && args.every((arg) => typeof arg === 'string'));
    calls.push({ file, args, options });
    if (args.includes(fail) || (fail === 'verify' && args.includes('--skip-load'))) throw new Error('injected failure');
    if (args[0] === 'rev-parse') return commit;
    if (args.includes('readlink /opt/tsa-platform/current')) return '/opt/tsa-platform/releases/' + previous;
    if (args.includes('cat /opt/tsa-platform/current/.tsa-release-commit 2>/dev/null || true')) return !commitFile ? '' : sameRelease ? commit : oldCommit;
    if (protectedBank && args.some((arg) => arg.includes('bank-sync-enabled'))) return 'shared';
    if (file === 'curl') return '{"ok":true}';
    return '';
  };
  const execute = (flags = {}) => publishLive({
    readLocalSync: async () => null, writeLocalSync: async () => {},
    run, env: { SSH_TARGET: target, SSH_AUTH_SOCK: '/agent/socket' },
    now: () => new Date('2026-12-06T10:00:00Z'),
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
  // The demo gives the live publish an environment without Jev's variables. A command that names no environment would
  // fall back to this process's, which holds OPENROUTER_API_KEY whenever Jev is on.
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
  // The status of an older release without a commit file asks git for the commit of its tag.
  const status = setup({ commitFile: false });
  assert.deepEqual(await livePublishStatus({ run: status.run, env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent/socket' }, readLog: async () => '' }),
    { live: { release: previous, commit }, lastPublish: null, statusError: null });
  assertCallerEnv(status.calls, 'status');
});

test('dry run snapshots and prints the plan without tagging or contacting live write steps', async () => {
  const s = setup();
  await s.execute({ dryRun: true });
  assert(s.calls.some(({ file }) => file === 'snapshot'));
  assert(!s.calls.some(({ file, args }) => file === 'bash' || (args?.[0] === 'tag' && args[1] !== '--list')));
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

test('failed verification prints rollback and can restore Bank before code', async () => {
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
});

test('SSH aliases cannot supply options or shell metacharacters', async () => {
  for (const target of ['-F/tmp/config', 'vps;touch x', 'vps\nls', 'vps\n', 'user@-vps']) {
    const s = setup({ target });
    await assert.rejects(s.execute(), /SSH_TARGET/);
    assert.equal(s.calls.length, 0);
  }
});

test('the upload script cleans its stage and never switches if rsync fails', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-upload-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const bank = path.join(root, 'Bank copy');
  const images = path.join(root, 'Image copy');
  const calls = path.join(root, 'calls');
  await Promise.all([bin, bank, images].map((directory) => mkdir(directory)));
  await writeFile(path.join(bank, '.tsa-track-b-cluster'), '');
  await writeFile(path.join(bin, 'ssh'), [
    '#!/bin/sh',
    'printf "%s\\n" "$*" >> "$PUBLISH_TEST_CALLS"',
    'case "$*" in',
    '  *"mktemp -d"*) printf "%s\\n" /var/tmp/tsa-incoming.AbCd1234 ;;',
    '  *"rm -rf"*) exit 0 ;;',
    '  *) exit 99 ;;',
    'esac',
  ].join('\n'), { mode: 0o700 });
  await writeFile(path.join(bin, 'rsync'), [
    '#!/bin/sh',
    'printf "rsync\\n" >> "$PUBLISH_TEST_CALLS"',
    'for arg do [ "$arg" != "$BANK_SOURCE/" ] || exit 24; done',
    'exit 99',
  ].join('\n'), { mode: 0o700 });
  await assert.rejects(promisify(execFile)('bash', ['infra/server/upload-bank.sh'], {
    env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH, PUBLISH_TEST_CALLS: calls,
      BANK_SOURCE: bank, BANK_IMAGE_SOURCE: images, SSH_TARGET: 'fixture-vps' },
  }), { code: 24 });
  const steps = (await readFile(calls, 'utf8')).trim().split('\n');
  assert.equal(steps.length, 3);
  assert.match(steps[0], /mktemp -d/);
  assert.equal(steps[1], 'rsync');
  assert.match(steps[2], /rm -rf -- \/var\/tmp\/tsa-incoming\.AbCd1234$/);
});

test('a failing command reports the tail of its own output', async () => {
  await assert.rejects(runPublishCommand(process.execPath, ['-e', 'console.log("step one"); console.error("Bank restoration is incomplete."); process.exit(3)']),
    (error) => /failed \(-e\)/.test(error.message) && error.message.includes('step one') && error.message.includes('Bank restoration is incomplete.'));
});

test('connected releases deploy code without copying the Bank or resetting the sync watermark', async () => {
  const { execute, calls } = setup();
  await execute({ env: { DEMO_BANK_SYNC: 'true', SSH_AUTH_SOCK: '/agent/socket' },
    writeLocalSync: async () => assert.fail('must not change the watermark') });
  assert.equal(calls.some(({ file }) => file === 'snapshot'), false);
  assert.deepEqual(calls.filter(({ file }) => file === 'bash').map(({ args }) => args[0]), ['infra/server/release.sh']);
});

test('the server marker prevents standalone uploads even with the divergence override', async () => {
  const { execute, calls } = setup({ protectedBank: true });
  await execute({ forceOverwriteLive: true });
  assert.equal(calls.some(({ file }) => file === 'snapshot'), false);
  assert.deepEqual(calls.filter(({ file }) => file === 'bash').map(({ args }) => args[0]), ['infra/server/release.sh']);
});
