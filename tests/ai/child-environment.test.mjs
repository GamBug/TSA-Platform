// What other programs get from the demo's environment: Jev's key reaches only the AI studio (which calls Jev itself),
// never the admin routes (their generate action starts agent CLIs), live publish (explicit allowlist only), or
// PostgreSQL programs. Offline: fake commands only, nothing is contacted.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { agentEnv } from '../../src/local/admin/ai-agents.mjs';
import { resolveOpenRouterFreeKey } from '../../src/local/admin/openrouter-free.mjs';
import { cleanEnvironment } from '../../src/local/postgres.mjs';
import { createLocalAdmin } from '../../src/local/uni-demo.mjs';

const KEY = 'sk-or-test-not-a-real-key';
const JEV = ['OPENROUTER_API_KEY', 'JEV_BUDGET_USD'];
const ALL_SECRETS = [
  'OPENROUTER_API_KEY', 'OPENROUTER_FREE_API_KEY', 'JEV_BUDGET_USD',
  'DEMO_ADMIN_PASSWORD', 'DEMO_ADMIN_PASSWORD_HASH', 'DEMO_SUBADMIN_PASSWORD', 'DEMO_SUBADMIN_ACCOUNTS',
  'OPENAI_API_KEY', 'AI_ENDPOINT_KEY', 'TRACK_B_DATA_DIRECTORY', 'PGPASSWORD',
];

/** A Jev spending ledger in `directory`: the studio that reads it back shows which folder it uses. */
async function ledgerIn(directory, spentUsd) {
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'jev-usage.json'), JSON.stringify({ spentUsd, calls: 1, lastAt: '2026-12-08T09:00:00.000Z' }));
}

/** The loopback admin page of a PUBLISHED demo under `root`; returns what the admin routes were built with. */
function localAdmin(root, { adminEnv, aiStudioDirectory, adminPublishOptions } = {}) {
  let routes = null;
  const handler = createLocalAdmin({ origin: 'http://127.0.0.1:4180', mode: 'PUBLISHED', retained: path.join(root, 'track-b'), getSnapshot: () => null,
    imageStore: {}, imageStoreDirectory: path.join(root, 'images'), inboxDirectory: path.join(root, 'question-inbox'), aiStudioDirectory, adminEnv,
    adminPublishOptions, createRoutes: (options) => { routes = options; return 'admin handler'; } });
  assert.equal(handler, 'admin handler');
  return routes;
}

test('the demo isolates secrets: routes, livePublish allowlist, and agent CLIs never receive owner secrets', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-demo-admin-env-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const studioDirectory = path.join(root, 'studio');
  await ledgerIn(studioDirectory, 0.125);
  const commit = 'a'.repeat(40);
  const calls = [];
  const run = async (file, args, options = {}) => {
    calls.push({ file, args, options });
    if (file === 'git' && args[0] === 'rev-parse') return commit;
    if (file === 'ssh' && args.at(-1).startsWith('readlink ')) return '/opt/tsa-platform/releases/demo-261208-rc1';
    if (file === 'ssh' && args.at(-1).includes('track-b-backups')) return `before-start-abc ${Math.floor(Date.now() / 1000) - 60}`;
    if (file === 'ssh' && args.at(-1).includes('.tsa-track-b-cluster')) return 'ok';
    if (file === 'ssh' && args.at(-1).includes('bank-sync-enabled')) return 'standalone:nosock';
    if (file === 'ssh' && args.at(-1).includes('bank-activity.mjs')) {
      return JSON.stringify({ available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0, measuredAt: new Date().toISOString() });
    }
    if (file === 'curl') return '{"ok":true}';
    // git status, ssh true, and an older live release without a commit file (git finds the commit of its tag).
    return '';
  };
  const routes = localAdmin(root, {
    adminEnv: {
      PATH: '/usr/bin:/bin',
      DEMO_ADMIN_PASSWORD: 'local-check',
      DEMO_SUBADMIN_PASSWORD: 'sub-secret-password',
      SSH_AUTH_SOCK: '/agent/socket',
      OPENROUTER_API_KEY: KEY,
      OPENROUTER_FREE_API_KEY: 'sk-or-free-test',
      JEV_BUDGET_USD: '0.5',
      AI_ENDPOINT_KEY: 'endpoint-secret',
      PGPASSWORD: 'pg-secret',
      TSA_AI_STUDIO_DIRECTORY: studioDirectory,
    },
    adminPublishOptions: { run, lock: async () => async () => {}, record: async () => {}, readLog: async () => '',
      snapshot: async ({ onStock }) => { onStock({ MATH: 40 }); return { counts: { MATH: 40 } }; } },
  });

  // Admin routes never get Jev's variables, admin passwords, endpoint keys, or PGPASSWORD.
  for (const name of [...JEV, 'DEMO_ADMIN_PASSWORD', 'DEMO_SUBADMIN_PASSWORD', 'OPENROUTER_FREE_API_KEY', 'AI_ENDPOINT_KEY', 'PGPASSWORD']) {
    assert.equal(name in routes.env, false, `the admin routes get no ${name}`);
  }
  assert.equal(routes.env.PATH, '/usr/bin:/bin', 'the routes keep PATH');

  // The studio sees Jev's variables, and keeps its chats in TSA_AI_STUDIO_DIRECTORY.
  assert.deepEqual(await routes.studio.jevStatus(), { configured: true, spentUsd: 0.125, budgetUsd: 0.5, model: 'typesafe/jev-1.14', problem: null });

  // Agent CLI environment scrubs ALL secrets, including OPENAI_API_KEY and TRACK_B_DATA_DIRECTORY.
  const scrubbedAgent = agentEnv({
    PATH: '/usr/bin:/bin',
    ...Object.fromEntries(ALL_SECRETS.map((k) => [k, 'secret-val'])),
  });
  assert.deepEqual(scrubbedAgent, { PATH: '/usr/bin:/bin' });

  // The live publish: explicit allowlist only; no admin passwords, Jev keys, OpenAI keys, or TSA_AI_STUDIO_DIRECTORY.
  assert.equal((await routes.livePublish.status({ refresh: true })).statusError, null);
  assert.deepEqual(routes.livePublish.start({ mode: 'check' }), { status: 202 });
  let job;
  for (let tries = 0; tries < 1000 && (job = (await routes.livePublish.status({ refresh: false })).job).state === 'running'; tries += 1) {
    await new Promise(setImmediate);
  }
  assert.equal(job.state, 'succeeded', job.lines.join('\n'));
  assert(['git', 'ssh', 'curl'].every((file) => calls.some((call) => call.file === file)), 'git, ssh and curl ran');
  for (const { file, args, options } of calls) {
    assert.equal(options.env?.TRACK_B_DATA_DIRECTORY, path.join(root, 'track-b'), `${file} ${args[0]} runs with the job's environment`);
    assert.equal('TSA_AI_STUDIO_DIRECTORY' in options.env, false, `${file} ${args[0]} does not receive TSA_AI_STUDIO_DIRECTORY`);
    for (const name of ALL_SECRETS.filter((k) => k !== 'TRACK_B_DATA_DIRECTORY')) {
      assert.equal(name in options.env, false, `${file} ${args[0]} gets no ${name}`);
    }
  }
});

test('the AI studio\'s folder is the option, else TSA_AI_STUDIO_DIRECTORY, else the folder beside a custom inbox', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-demo-studio-folder-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fromEnvironment = path.join(root, 'from-environment'), chosen = path.join(root, 'chosen');
  await ledgerIn(fromEnvironment, 0.1);
  await ledgerIn(chosen, 0.2);
  await ledgerIn(path.join(root, 'ai-studio'), 0.3);
  const spent = async (options) => (await localAdmin(root, options).studio.jevStatus()).spentUsd;
  assert.equal(await spent({ adminEnv: { TSA_AI_STUDIO_DIRECTORY: fromEnvironment } }), 0.1);
  assert.equal(await spent({ adminEnv: { TSA_AI_STUDIO_DIRECTORY: fromEnvironment }, aiStudioDirectory: chosen }), 0.2, 'the option wins');
  assert.equal(await spent({ adminEnv: { TSA_AI_STUDIO_DIRECTORY: '' } }), 0.3, 'a blank variable keeps the folder beside the inbox');
});

test('PostgreSQL programs get neither PG settings nor the owner\'s keys and admin passwords', () => {
  const env = { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', HOME: '/home/owner', PGPASSWORD: 'pg-secret', PGHOST: '/tmp', pgdatabase: 'other',
    OPENROUTER_API_KEY: KEY, OPENROUTER_FREE_API_KEY: 'sk-free', JEV_BUDGET_USD: '0.5', OPENAI_API_KEY: 'sk-openai-test',
    AI_ENDPOINT_KEY: 'endpoint-test', DEMO_ADMIN_PASSWORD: 'secret', DEMO_SUBADMIN_PASSWORD: 'sub-secret' };
  assert.deepEqual(cleanEnvironment(env), { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', HOME: '/home/owner' });
  assert.equal(env.OPENROUTER_API_KEY, KEY, 'the given environment is not changed');
  assert.equal(cleanEnvironment().PATH, process.env.PATH, 'by default it starts from this process\'s environment');
});

test('OPENROUTER_FREE_API_KEY is isolated from Jev and never falls back to OPENROUTER_API_KEY in public mode', () => {
  const env = {
    OPENROUTER_API_KEY: 'sk-paid-jev',
    OPENROUTER_FREE_ALLOW_SHARED_KEY: 'true',
  };
  assert.deepEqual(resolveOpenRouterFreeKey(env, { isPublic: true }), { configured: false, key: null, usingSharedKey: false });
  assert.deepEqual(resolveOpenRouterFreeKey(env, { isPublic: false }), { configured: true, key: 'sk-paid-jev', usingSharedKey: true });
  assert.deepEqual(
    resolveOpenRouterFreeKey({ ...env, OPENROUTER_FREE_API_KEY: 'sk-free-dedicated' }, { isPublic: true }),
    { configured: true, key: 'sk-free-dedicated', usingSharedKey: false },
  );
  assert.deepEqual(agentEnv({
    PATH: '/usr/bin:/bin',
    OPENROUTER_FREE_API_KEY: 'sk-free',
    OPENROUTER_FREE_DAILY_LIMIT: '45',
    OPENROUTER_FREE_USER_DAILY_LIMIT: '15',
    OPENROUTER_FREE_ALLOW_SHARED_KEY: 'false',
  }), { PATH: '/usr/bin:/bin' });
});
