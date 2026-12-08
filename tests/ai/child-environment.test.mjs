// What other programs get from the demo's environment: Jev's key reaches only the AI studio (which calls Jev itself),
// never the admin routes (their generate action starts agent CLIs) or the live publish (git, ssh and the release
// scripts), and PostgreSQL programs get none of the owner's secrets. Offline: fake commands only, nothing is contacted.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { cleanEnvironment } from '../../src/local/postgres.mjs';
import { createLocalAdmin } from '../../src/local/uni-demo.mjs';

const KEY = 'sk-or-test-not-a-real-key';
const JEV = ['OPENROUTER_API_KEY', 'JEV_BUDGET_USD'];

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

test('the demo gives Jev\'s variables to the AI studio only: the admin routes and the live publish never get them', async (t) => {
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
    if (file === 'curl') return '{"ok":true}';
    // git status, ssh true, and an older live release without a commit file (git finds the commit of its tag).
    return '';
  };
  const routes = localAdmin(root, {
    adminEnv: { PATH: '/usr/bin:/bin', DEMO_ADMIN_PASSWORD: 'local-check', SSH_AUTH_SOCK: '/agent/socket', OPENROUTER_API_KEY: KEY,
      JEV_BUDGET_USD: '0.5', TSA_AI_STUDIO_DIRECTORY: studioDirectory },
    adminPublishOptions: { run, lock: async () => async () => {}, record: async () => {}, readLog: async () => '',
      snapshot: async ({ onStock }) => { onStock({ MATH: 40 }); return { counts: { MATH: 40 } }; } },
  });

  // The routes' generate action starts the agent CLIs with this environment.
  for (const name of JEV) assert.equal(name in routes.env, false, `the admin routes get no ${name}`);
  assert.equal(routes.env.DEMO_ADMIN_PASSWORD, 'local-check', 'the routes keep the rest of the environment');
  // The studio sees both variables, and keeps its chats in TSA_AI_STUDIO_DIRECTORY: it reads back Jev's ledger there.
  assert.deepEqual(await routes.studio.jevStatus(), { configured: true, spentUsd: 0.125, budgetUsd: 0.5, model: 'typesafe/jev-1.14', problem: null });

  // The live publish: a status refresh and a check run every command with the job's environment, without Jev's variables.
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
    for (const name of JEV) assert.equal(name in options.env, false, `${file} ${args[0]} gets no ${name}`);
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

test('PostgreSQL programs get neither PG settings nor the owner\'s keys and admin password', () => {
  const env = { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', HOME: '/home/owner', PGPASSWORD: 'pg-secret', PGHOST: '/tmp', pgdatabase: 'other',
    OPENROUTER_API_KEY: KEY, JEV_BUDGET_USD: '0.5', OPENAI_API_KEY: 'sk-openai-test', AI_ENDPOINT_KEY: 'endpoint-test', DEMO_ADMIN_PASSWORD: 'secret' };
  assert.deepEqual(cleanEnvironment(env), { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', HOME: '/home/owner' });
  assert.equal(env.OPENROUTER_API_KEY, KEY, 'the given environment is not changed');
  assert.equal(cleanEnvironment().PATH, process.env.PATH, 'by default it starts from this process\'s environment');
});
