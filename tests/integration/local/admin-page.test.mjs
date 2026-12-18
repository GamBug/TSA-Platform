// The local admin page: one AdminBao account on the loopback demo, the whole Bank, inbox import and publication
// through the owner commands, and AI questions through OpenAI when a key is set (owner decision 2026-11-22).
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import { createAdminAccounts } from '../../../src/local/admin/admin-accounts.mjs';
import { createAdminAudit } from '../../../src/local/admin/admin-audit.mjs';
import { ADMIN_USERNAME, createAdminAuth, hashPassword, verifyPassword } from '../../../src/local/admin/admin-auth.mjs';
import { totpAt } from '../../../src/local/admin/admin-totp.mjs';
import { blocksText, questionPreview } from '../../../src/local/admin/admin-bank.mjs';
import { confirmationFromOutput, createAdminJobs, inboxFileName, runNodeScript } from '../../../src/local/admin/admin-jobs.mjs';
import { createAdminRoutes } from '../../../src/local/admin/admin-routes.mjs';
import { batchDate, createMessage, generateQuestions, generationStatus, nextBatchLetter } from '../../../src/local/admin/admin-generate.mjs';
import { startUniDemo } from '../../../src/local/uni-demo.mjs';
import { startPersistentPostgres } from '../../../src/local/postgres.mjs';
import { migrate } from '../../../src/modules/database/migrate.mjs';
import { buildPublishedBank, choice } from './published-bank-fixture.mjs';
import { buildZip } from '../../ai/fixtures/zip-builder.mjs';
import { buildRehearsalSource } from '../../../scripts/uni-demo-rehearsal-source.mjs';
import { cleanupInReverse } from './cleanup-order.mjs';

const ORIGIN = 'http://127.0.0.1:4180';
const post = (url, headers = {}) => new Request(url, { method: 'POST', headers: { origin: ORIGIN, ...headers } });

test('the admin account checks the password, origin, session and CSRF, and locks after repeated failures', () => {
  let clock = 1_000_000;
  const auth = createAdminAuth({ trustedOrigin: ORIGIN, env: { DEMO_ADMIN_PASSWORD: 'test-secret' }, now: () => clock });
  assert.throws(() => createAdminAuth({ trustedOrigin: 'https://tsa.example' }), /loopback/);
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: ADMIN_USERNAME, password: 'nope' }).code, 'INVALID_CREDENTIALS');
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'adminbao', password: 'test-secret' }).ok, true, 'username is canonicalized');
  assert.equal(auth.login(new Request(`${ORIGIN}/x`, { method: 'POST', headers: { origin: 'http://evil.example' } }),
    { username: ADMIN_USERNAME, password: 'test-secret' }).code, 'ORIGIN_REJECTED');
  assert.equal(auth.login(post('http://127.0.0.1:9999/local/admin/login'), { username: ADMIN_USERNAME, password: 'test-secret' }).code,
    'ORIGIN_REJECTED', 'another Host is refused');

  const ok = auth.login(post(`${ORIGIN}/local/admin/login`), { username: ADMIN_USERNAME, password: 'test-secret' });
  assert.equal(ok.ok, true);
  const cookie = auth.cookie(ok.token, ok.expiresAt);
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.match(cookie, /Path=\/local\/admin\//);
  const jar = { cookie: cookie.split(';')[0] };
  assert.equal(auth.session(new Request(`${ORIGIN}/local/admin/overview`, { headers: jar }))?.username, ADMIN_USERNAME);
  assert.equal(auth.mutation(post(`${ORIGIN}/local/admin/inbox/run`, jar)), null, 'no CSRF header');
  assert.equal(auth.mutation(post(`${ORIGIN}/local/admin/inbox/run`, { ...jar, 'x-admin-csrf': 'x'.repeat(43) })), null, 'wrong CSRF');
  assert.ok(auth.mutation(post(`${ORIGIN}/local/admin/inbox/run`, { ...jar, 'x-admin-csrf': ok.csrf })));
  assert.equal(auth.mutation(new Request(`${ORIGIN}/local/admin/inbox/run`, { method: 'POST', headers: { ...jar, 'x-admin-csrf': ok.csrf } })),
    null, 'a state change needs the Origin header');
  clock += 9 * 60 * 60 * 1000;
  assert.equal(auth.session(new Request(`${ORIGIN}/local/admin/overview`, { headers: jar })), null, 'sessions expire after 8 hours');

  for (let attempt = 0; attempt < 5; attempt++) auth.login(post(`${ORIGIN}/local/admin/login`), { username: ADMIN_USERNAME, password: 'bad' }, '203.0.113.9');
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: ADMIN_USERNAME, password: 'test-secret' }, '203.0.113.9').code, 'LOCKED');
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: ADMIN_USERNAME, password: 'test-secret' }, '198.51.100.7').ok, true,
    'wrong passwords from one address do not lock out the owner elsewhere');
  clock += 16 * 60 * 1000;
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: ADMIN_USERNAME, password: 'test-secret' }, '203.0.113.9').ok, true, 'the lock ends');
  // 10 failures across distinct IPs lock the canonical username, without a global '*' DoS.
  for (let attempt = 0; attempt < 10; attempt++) auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'AdminBao', password: 'bad' }, `10.0.${attempt >> 2}.${attempt}`);
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'adminbao', password: 'test-secret' }, '198.51.100.8').code, 'LOCKED',
    'ten wrong passwords across addresses lock that username');
  assert.doesNotMatch(auth.cookie('t', clock + 1000), /Secure/);
  assert.match(createAdminAuth({ trustedOrigin: ORIGIN, secureCookie: true }).cookie('t', clock + 1000), /; Secure/);

  const stored = hashPassword('another');
  assert.equal(verifyPassword('another', stored), true);
  assert.equal(verifyPassword('Another', stored), false);
  assert.doesNotMatch(stored, /another/);
});

test('job helpers read the printed confirmation and keep inbox file names safe', async () => {
  assert.equal(confirmationFromOutput('Dry run only. To import 3 file(s)...\n  npm run questions:inbox -- --confirm "IMPORT 20"'), 'IMPORT 20');
  assert.equal(confirmationFromOutput('a --confirm "PUBLISH 1 ALL"\nb --confirm "PUBLISH 4 ALL"'), 'PUBLISH 4 ALL');
  assert.equal(confirmationFromOutput('nothing to do'), null);
  assert.equal(inboxFileName('../../etc/passwd', '20261122-1200'), '20261122-1200-passwd.json');
  assert.equal(inboxFileName('GPT Math (1).md', 'S'), 'S-GPT-Math-1-.md');
  assert.equal(inboxFileName('', 'S'), 'S-pasted.json');
  assert.equal(blocksText([{ type: 'text', text: 'Cho' }, { type: 'math', tex: 'x^2' }, { type: 'table', headers: ['a'], rows: [['1']] }]), 'Cho x^2 a 1');
  assert.equal(questionPreview([{ type: 'text', text: 'Cho' }, { type: 'math', tex: 'x^2' }, { type: 'table', headers: ['a'], rows: [['1']] }]), 'Cho $x^2$ a 1');
  assert.equal(questionPreview([{ type: 'math', tex: 'x^2', accessibleText: 'x bình phương' }]), '$x^2$');
  assert.equal(questionPreview([{ type: 'math', tex: '', accessibleText: 'x bình phương' }]), 'x bình phương');
  const prefix = 'a'.repeat(215);
  assert.equal(questionPreview([{ type: 'text', text: `${prefix} $\\vec u=(2;-2;1)$` }]), `${prefix}…`);
  const italicPrefix = 'a'.repeat(214);
  assert.equal(questionPreview([{ type: 'text', text: `${italicPrefix} \\italic{Nguồn dài}` }]), `${italicPrefix}…`);
  const longStart = `$${'x'.repeat(230)}$`;
  assert.equal(questionPreview([{ type: 'text', text: `${longStart} sau` }]), longStart);

  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-admin-jobs-'));
  try {
    const calls = [];
    let changed = 0;
    const jobs = createAdminJobs({ dataDirectory: path.join(root, 'bank'), inboxDirectory: path.join(root, 'inbox'),
      runCommand: async (args, env) => { calls.push({ args, env }); return { exitCode: 0, output: 'run with --confirm "IMPORT 2"' }; },
      onBankChanged: async () => { changed += 1; } });
    const saved = await jobs.saveInboxFile({ section: 'SCIENCE', fileName: 'set.json', text: '{"questions":[]}' });
    assert.equal(saved.ok, true);
    assert.deepEqual(await readdir(path.join(root, 'inbox', 'science')), [saved.name]);
    assert.equal((await jobs.saveInboxFile({ section: 'ART', fileName: 'a.json', text: '{}' })).code, 'INVALID_SECTION');
    assert.equal((await jobs.saveInboxFile({ section: 'MATH', fileName: 'a.json', text: '  ' })).code, 'EMPTY_FILE');
    assert.equal((await jobs.saveInboxFile({ section: 'MATH', fileName: 'a.json', text: 'x'.repeat(1024 * 1024) })).code, 'FILE_TOO_LARGE');
    assert.equal((await jobs.listInbox()).SCIENCE.pending.count, 1);

    const dry = await jobs.inbox();
    assert.equal(dry.confirmation, 'IMPORT 2');
    assert.equal(changed, 0, 'a dry run changes nothing');
    await jobs.inbox({ confirm: 'IMPORT 2' });
    assert.equal(changed, 1, 'a confirmed import re-reads the Bank');
    assert.deepEqual(calls[1].args.slice(1), ['--confirm', 'IMPORT 2']);
    assert.equal(calls[1].env.TRACK_B_DATA_DIRECTORY, path.join(root, 'bank'));
    assert.equal((await jobs.publish({ taxonomyVersionId: null })).code, 'POOL_NOT_REGISTERED');
    const pool = '11111111-1111-4111-8111-111111111111';
    await jobs.publish({ taxonomyVersionId: pool, section: 'MATH', keepOneOfTwins: true });
    assert.deepEqual(calls.at(-1).args.slice(1), ['--taxonomy-version', pool, '--section', 'MATH', '--keep-one-of-twins']);
    assert.match(calls.at(-1).args[0], /owner-publish\.mjs$/);

    const rehearsal = createAdminJobs({ dataDirectory: null, runCommand: async () => assert.fail('no job may run without a retained Bank') });
    assert.equal((await rehearsal.inbox()).code, 'NO_RETAINED_BANK');
  } finally { await rm(root, { recursive: true, force: true }); }
});

// Figures for image requests are saved under the inbox naming rule, a rejected file can go back to the inbox, and one
// question's status or section is changed through the owner command with a dry run first.
test('admin jobs save figures, return rejected files to the inbox and change one question', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-admin-figures-'));
  try {
    const calls = [];
    let changed = 0;
    const jobs = createAdminJobs({ dataDirectory: path.join(root, 'bank'), inboxDirectory: path.join(root, 'inbox'),
      runCommand: async (args) => { calls.push(args); return { exitCode: 0, output: 'Dry run only. To apply, run again with --confirm "MOVE 11111111 TO SCIENCE".' }; },
      onBankChanged: async () => { changed += 1; } });
    const png = (await sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } }).png().toBuffer()).toString('base64');
    const saved = await jobs.saveFigure({ section: 'MATH', fileName: 'MATH-S261122A-000031_NEW-IMG-001.png', base64: png });
    assert.deepEqual(saved, { ok: true, section: 'MATH', name: 'MATH-S261122A-000031_NEW-IMG-001.png' });
    assert.equal((await jobs.saveFigure({ section: 'MATH', fileName: 'figure.png', base64: png })).code, 'FIGURE_NAME_INVALID');
    assert.equal((await jobs.saveFigure({ section: 'MATH', fileName: '../MATH-S1-000001_NEW-IMG-001.png', base64: png })).ok, true, 'only the base name is used');
    assert.equal((await jobs.saveFigure({ section: 'MATH', fileName: 'MATH-S1-000002_NEW-IMG-001.png', base64: Buffer.from('<svg/>').toString('base64') })).code, 'FIGURE_NOT_IMAGE');
    assert.equal((await jobs.saveFigure({ section: 'MATH', fileName: 'MATH-S1-000002_NEW-IMG-001.png', base64: 'not base64!' })).code, 'EMPTY_FILE');

    // A rejected answer lists the figures its image requests need, read from its JSON, and goes back without its message.
    const rejected = path.join(root, 'inbox', 'math', 'rejected');
    await mkdir(rejected, { recursive: true });
    const answer = { format: 'tsa-question-set/1', batch_id: 'SRC-MATH-261122-A-P4', passages: [], questions: [{ question_id: 'MATH-S261122A-000031',
      content_blocks: [{ type: 'image_request', request_id: 'NEW-IMG-001', description: 'graph', alt: 'graph' }] }] };
    await writeFile(path.join(rejected, '20261122-152008-20261122-151944-P4.json'), JSON.stringify(answer));
    await writeFile(path.join(rejected, '20261122-152008-20261122-151944-P4.json.errors.txt'), '- MATH-S261122A-000031: [ASSET_REQUIRED] ...');
    const listing = (await jobs.listInbox()).MATH;
    assert.equal(listing.rejected.count, 1, 'the .errors.txt message is not listed as a file of its own');
    assert.deepEqual(listing.rejected.items[0].figures, ['MATH-S261122A-000031_NEW-IMG-001.png']);
    assert.equal(listing.figures.count, 2);
    assert.deepEqual(await jobs.retryRejected({ section: 'MATH', name: '20261122-152008-20261122-151944-P4.json' }),
      { ok: true, section: 'MATH', name: '20261122-151944-P4.json' });
    assert.deepEqual(await readdir(rejected), []);
    assert.deepEqual((await jobs.listInbox()).MATH.pending.items.map((item) => [item.name, item.figures]), [['20261122-151944-P4.json', ['MATH-S261122A-000031_NEW-IMG-001.png']]]);
    assert.equal((await jobs.retryRejected({ section: 'MATH', name: '../../secret.json' })).code, 'NOT_FOUND');

    const version = '11111111-1111-4111-8111-111111111111';
    assert.equal((await jobs.change({ versionId: 'x', action: 'PUBLISH' })).code, 'INVALID_VERSION');
    assert.equal((await jobs.change({ versionId: version, action: 'WITHHOLD', reason: 'no' })).code, 'REASON_REQUIRED');
    assert.equal((await jobs.change({ versionId: version, action: 'MOVE', section: 'ART' })).code, 'INVALID_SECTION');
    const dry = await jobs.change({ versionId: version, action: 'MOVE', section: 'SCIENCE' });
    assert.equal(dry.confirmation, 'MOVE 11111111 TO SCIENCE');
    assert.equal(changed, 0);
    await jobs.change({ versionId: version, action: 'WITHHOLD', reason: 'key to check', confirm: 'WITHHOLD 11111111' });
    assert.match(calls.at(-1)[0], /question-change\.mjs$/);
    assert.deepEqual(calls.at(-1).slice(1), ['--version', version, '--withhold', '--reason', 'key to check', '--confirm', 'WITHHOLD 11111111']);
    assert.equal(changed, 1, 'a confirmed change re-reads the Bank');
  } finally { await rm(root, { recursive: true, force: true }); }
});

// Jev's OpenRouter key is used by the demo itself: no admin job (a Node script that may start more programs) gets it.
test('admin jobs never pass on API keys, Jev\'s key or its budget', async () => {
  const names = ['OPENROUTER_API_KEY', 'JEV_BUDGET_USD', 'OPENAI_API_KEY', 'DEMO_ADMIN_PASSWORD', 'TSA_JOB_PROBE'];
  const probe = `process.stdout.write(JSON.stringify(${JSON.stringify(names)}.map((name) => name in process.env)))`;
  const result = await runNodeScript(['-e', probe], { OPENROUTER_API_KEY: 'sk-or-test-not-a-real-key', JEV_BUDGET_USD: '0.5', OPENAI_API_KEY: 'sk-test',
    DEMO_ADMIN_PASSWORD: 'rehearsal-secret', TSA_JOB_PROBE: 'kept' });
  assert.equal(result.exitCode, 0, result.output);
  assert.deepEqual(JSON.parse(result.output), [false, false, false, false, true]);
});

// The list colours and filters by each version's level; the studio adds the level its raters decided, and the local page
// shows what Jev spent. The public page has no studio.
test('the admin list carries each version\'s level, the studio\'s rating where it runs, and Jev\'s spending on the local page', async () => {
  const AUTHOR_HARD = { level: 'HARD', source: 'AUTHOR', confidence: null };
  const UNRATED = { level: null, source: null, confidence: null };
  const summary = (versionId, difficulty) => ({ versionId, displayId: versionId.toUpperCase(), section: 'MATH', state: 'DRAFT', difficulty });
  const snapshot = { readAt: '2026-12-08T09:00:00.000Z', total: 4, counts: { MATH: { DRAFT: 4 } }, importTaxonomyId: 'pool', image: () => null,
    summaries: [summary('v-rated', AUTHOR_HARD), summary('v-relabelled', AUTHOR_HARD), summary('v-bank', { level: 'EASY', source: 'AI', confidence: 'HIGH' }), summary('v-none', UNRATED)],
    detail: (id) => (['v-rated', 'v-none'].includes(id) ? { versionId: id, state: 'DRAFT', effectiveDifficulty: UNRATED } : null) };
  const rating = (level) => ({ level, confidence: 'MEDIUM', decidedBy: 'jev', raters: [], jev: null, at: '2026-12-08T09:00:00.000Z', batchId: 'GPT-MATH-261208-A' });
  const records = { 'v-rated': { verdict: 'PASS', rating: rating('HARD') }, 'v-relabelled': { rating: rating('MEDIUM') }, 'v-bank': { verdict: 'FIX', rating: rating('MEDIUM') } };
  const jev = { configured: true, spentUsd: 0.0123, budgetUsd: 0.9, model: 'typesafe/jev-1.16', problem: null };
  const studio = { reviewOf: (id) => records[id] ?? null, ratingOf: (id) => records[id]?.rating ?? null, jevStatus: async () => jev };
  const auth = { session: () => ({ username: 'AdminBao', csrf: 'token' }), mutation: () => null };
  const routes = (readOnly) => createAdminRoutes({ auth, jobs: readOnly ? null : { status: () => ({ available: false, running: null }) }, studio: readOnly ? null : studio,
    getSnapshot: () => snapshot, contentMode: 'REHEARSAL', inboxDirectory: null, env: { PATH: '' }, readOnly });
  const get = async (handler, route) => (await handler(new Request(`http://127.0.0.1/local/admin/${route}`))).json();

  const local = routes(false);
  assert.deepEqual((await get(local, 'questions')).items.map((item) => [item.versionId, item.difficulty, item.aiReview ?? null]), [
    // The studio saved the level its raters decided as the author's label: it reads as AI-rated.
    ['v-rated', { level: 'HARD', source: 'AI', confidence: 'MEDIUM' }, 'PASS'],
    // A label that differs from the studio's rating stays the author's.
    ['v-relabelled', AUTHOR_HARD, null],
    // The Bank's own rating is kept.
    ['v-bank', { level: 'EASY', source: 'AI', confidence: 'HIGH' }, 'FIX'],
    ['v-none', UNRATED, null]]);
  assert.deepEqual((await get(local, 'question?id=v-rated')).studioRating, rating('HARD'));
  assert.equal((await get(local, 'question?id=v-none')).studioRating, null);
  assert.deepEqual((await get(local, 'overview')).jev, jev);

  const readOnly = routes(true);
  assert.equal('jev' in await get(readOnly, 'overview'), false, 'the public page says nothing about Jev');
  assert.deepEqual((await get(readOnly, 'questions')).items.map((item) => item.difficulty), snapshot.summaries.map((item) => item.difficulty));
  assert.equal((await get(readOnly, 'question?id=v-rated')).studioRating, null);
});

test('AI generation needs a key, sends the Project instructions and saves the reply into the inbox', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-admin-generate-'));
  try {
    const inboxDirectory = path.join(root, 'inbox');
    assert.equal((await generateQuestions({ section: 'MATH', inboxDirectory, env: {} })).code, 'NO_API_KEY');
    const now = new Date('2026-11-22T10:00:00Z');
    const yymmdd = batchDate(now);
    assert.equal(yymmdd, '261122');
    await mkdir(path.join(inboxDirectory, 'math', 'imported'), { recursive: true });
    await writeFile(path.join(inboxDirectory, 'math', 'imported', 'old.json'), `{"batch_id":"GPT-MATH-${yymmdd}-A"}`);
    assert.equal(nextBatchLetter([`GPT-MATH-${yymmdd}-A`, `GPT-MATH-${yymmdd}-B`, `GPT-READING-${yymmdd}-C`], 'MATH', yymmdd), 'C');
    assert.match(createMessage({ topic: 'CALCULUS', count: 4, letter: 'B', yymmdd }), /^CREATE · topic CALCULUS · 4 questions · default 4\/3\/3 mix · batch letter B/);

    const document = { schema_version: 'tsa-question-set/1', batch_id: `GPT-MATH-${yymmdd}-B`, questions: [] };
    let sent;
    const fetchImpl = async (url, init) => {
      sent = { url, init, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ choices: [{ message: { content: `Report: 0 questions.\n\n\`\`\`json\n${JSON.stringify(document)}\n\`\`\`` } }] }), { status: 200 });
    };
    const result = await generateQuestions({ section: 'MATH', topic: 'CALCULUS', count: 4, inboxDirectory, now, fetchImpl,
      env: { OPENAI_API_KEY: 'sk-test', OPENAI_MODEL: 'test-model' } });
    assert.equal(result.ok, true);
    assert.equal(sent.url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(sent.init.headers.authorization, 'Bearer sk-test');
    assert.equal(sent.body.model, 'test-model');
    assert.match(sent.body.messages[0].content, /TSA MATH question agent/, 'the Project instructions are the system prompt');
    assert.match(sent.body.messages[0].content, /===== AGENT\.md =====/);
    assert.match(sent.body.messages[1].content, /batch letter B/, 'letter A was already used today');
    assert.equal(result.file, `math/GPT-MATH-${yymmdd}-B-openai.json`);
    assert.deepEqual(JSON.parse(await readFile(path.join(inboxDirectory, result.file), 'utf8')), document);
    assert.ok(result.problems.length > 0, 'an empty set is reported by the validator, not hidden');
    assert.equal(result.report, 'Report: 0 questions.');

    const refused = await generateQuestions({ section: 'MATH', inboxDirectory, now, env: { OPENAI_API_KEY: 'sk-bad' },
      fetchImpl: async () => new Response(JSON.stringify({ error: { message: 'Incorrect API key provided.' } }), { status: 401 }) });
    assert.deepEqual([refused.ok, refused.code, refused.status, refused.message], [false, 'PROVIDER_ERROR', 401, 'Incorrect API key provided.']);
    assert.equal((await generateQuestions({ section: 'ART', inboxDirectory, env: { OPENAI_API_KEY: 'k' } })).code, 'INVALID_SECTION');
    assert.equal((await generateQuestions({ section: 'MATH', count: 11, inboxDirectory, env: { OPENAI_API_KEY: 'k' } })).code, 'INVALID_COUNT');
  } finally { await rm(root, { recursive: true, force: true }); }
});

// A coding-agent CLI signed in on the owner's computer writes the batch instead of the paid API.
test('AI generation runs a signed-in agent CLI without a shell and saves its reply into the inbox', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-admin-agent-'));
  try {
    const inboxDirectory = path.join(root, 'inbox');
    const bin = path.join(root, 'bin');
    await mkdir(bin);
    for (const command of ['codex', 'claude']) await writeFile(path.join(bin, command), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const env = { PATH: bin };
    const status = await generationStatus(env);
    assert.deepEqual(status.providers.map((provider) => [provider.id, provider.available]),
      [['openai', false], ['codex', true], ['claude', true], ['agy', false]]);
    assert.equal(status.configured, true);
    assert.equal((await generateQuestions({ section: 'MATH', provider: 'agy', inboxDirectory, env })).code, 'PROVIDER_NOT_INSTALLED');
    assert.equal((await generateQuestions({ section: 'MATH', provider: 'gemini-web', inboxDirectory, env })).code, 'INVALID_PROVIDER');

    const now = new Date('2026-11-24T10:00:00Z');
    const document = { schema_version: 'tsa-question-set/1', batch_id: 'GPT-MATH-261124-A', questions: [] };
    const calls = [];
    const runAgentImpl = async (executable, args, options) => {
      calls.push({ executable, args, options });
      if (executable.endsWith('codex')) await writeFile(args[args.indexOf('-o') + 1], `Report.\n\n\`\`\`json\n${JSON.stringify(document)}\n\`\`\``);
      return { exitCode: 0, timedOut: false, stdout: executable.endsWith('claude') ? `\`\`\`json\n${JSON.stringify({ ...document, batch_id: 'GPT-MATH-261124-B' })}\n\`\`\`` : '', stderr: '' };
    };
    const codex = await generateQuestions({ section: 'MATH', provider: 'codex', count: 2, inboxDirectory, env, now, runAgentImpl });
    assert.equal(codex.ok, true, JSON.stringify(codex));
    assert.equal(codex.file, 'math/GPT-MATH-261124-A-codex.json');
    assert.deepEqual(calls[0].args.slice(0, 5), ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '--ephemeral']);
    assert.match(calls[0].options.stdin, /===== AGENT\.md =====[\s\S]*CREATE · topic any topic of the subject · 2 questions/);
    assert.notEqual(calls[0].options.cwd, process.cwd(), 'the agent runs in an empty temporary directory');
    const claude = await generateQuestions({ section: 'MATH', provider: 'claude', inboxDirectory, env, now, runAgentImpl });
    assert.equal(claude.file, 'math/GPT-MATH-261124-B-claude.json');
    assert.deepEqual(calls[1].args.slice(0, 3), ['-p', '--tools', '']);

    const failed = await generateQuestions({ section: 'MATH', provider: 'claude', inboxDirectory, env, now,
      runAgentImpl: async () => ({ exitCode: 1, timedOut: false, stdout: '', stderr: 'Not logged in' }) });
    assert.deepEqual([failed.ok, failed.code, failed.message], [false, 'PROVIDER_ERROR', 'Claude Code stopped: Not logged in']);
    const slow = await generateQuestions({ section: 'MATH', provider: 'codex', inboxDirectory, env, now,
      runAgentImpl: async () => ({ exitCode: null, timedOut: true, stdout: '', stderr: '' }) });
    assert.equal(slow.code, 'PROVIDER_TIMEOUT');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('the local demo starts guests, hides the old staff home and serves the whole Bank to AdminBao only', { timeout: 240_000 }, async (t) => {
  const cleanup = cleanupInReverse(t);
  const source = await buildRehearsalSource({});
  cleanup(() => source.close());
  // The studio gets a throwaway folder, so the test never reads or creates chats in the owner's .local/ai-studio.
  const studioDirectory = await mkdtemp(path.join(os.tmpdir(), 'tsa-admin-studio-'));
  cleanup(() => rm(studioDirectory, { recursive: true, force: true }));
  const demo = await startUniDemo({ mode: 'REHEARSAL', port: 0, sourceArchive: source,
    adminEnv: { DEMO_ADMIN_PASSWORD: 'rehearsal-secret', TSA_AI_STUDIO_DIRECTORY: studioDirectory } });
  cleanup(() => demo.close());
  const origin = demo.origin;
  assert.equal(demo.urls.staff, null);
  assert.equal(demo.urls.admin, `${origin}/student/?page=admin`);

  const home = await fetch(`${origin}/`, { redirect: 'manual' });
  assert.deepEqual([home.status, home.headers.get('location')], [303, '/student/']);
  const notice = await (await fetch(`${origin}/local/demo-notice`)).json();
  assert.deepEqual(notice.localGuests, { guestPath: '/local-auth/guest', adminPath: '/student/?page=admin' });
  assert.equal(notice.publicDemo, undefined);

  const started = await fetch(`${origin}/local-auth/guest`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(started.status, 201);
  const guestCookies = started.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
  assert.doesNotMatch(started.headers.getSetCookie().join('\n'), /Secure/, 'loopback http keeps cookies without Secure');
  // A guest sees the three mixed section tests (v4).
  const catalog = await fetch(`${origin}/api/v4/catalog?limit=100`, { headers: { cookie: guestCookies } });
  assert.equal(catalog.status, 200);
  assert.equal((await catalog.json()).items.length, 3);
  const other = await fetch(`${origin}/local-auth/guest`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  assert.notEqual((await other.json()).principal.userId, (await (await fetch(`${origin}/local-auth/session`, { headers: { cookie: guestCookies } })).json()).principal.userId,
    'every browser gets its own guest');

  assert.equal((await fetch(`${origin}/local/admin/questions`)).status, 401);
  assert.equal((await fetch(`${origin}/local/admin/questions`, { headers: { cookie: guestCookies } })).status, 401, 'a student session is not an admin session');
  const login = (password) => fetch(`${origin}/local/admin/login`, { method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'AdminBao', password }) });
  assert.equal((await login('wrong')).status, 401);
  const signedIn = await login('rehearsal-secret');
  assert.equal(signedIn.status, 200);
  const admin = { cookie: signedIn.headers.getSetCookie()[0].split(';')[0] };
  const { csrf } = await signedIn.json();

  const overview = await (await fetch(`${origin}/local/admin/overview`, { headers: admin })).json();
  assert.equal(overview.contentMode, 'REHEARSAL');
  assert.deepEqual(overview.counts.MATH, { APPROVED: 100, DRAFT: 5 }, 'drafts and versions in review count as the owner\'s DRAFT');
  assert.equal(overview.readOnly, false);
  assert.equal(overview.jobs.available, false);
  // Jev is off without OPENROUTER_API_KEY; the page still shows its budget and what it spent.
  assert.deepEqual(Object.keys(overview.jev).sort(), ['budgetUsd', 'configured', 'model', 'problem', 'spentUsd']);
  assert.equal(overview.jev.problem, null, 'a valid setup reports no Jev problem');
  assert.deepEqual([overview.jev.configured, overview.jev.budgetUsd, overview.jev.model, typeof overview.jev.spentUsd], [false, 0.9, 'typesafe/jev-1.16', 'number']);
  const { items } = await (await fetch(`${origin}/local/admin/questions`, { headers: admin })).json();
  assert.equal(items.length, overview.total);
  for (const item of items) {
    assert.deepEqual(Object.keys(item.difficulty).sort(), ['confidence', 'level', 'source'], item.displayId);
    assert.ok([null, 'EASY', 'MEDIUM', 'HARD'].includes(item.difficulty.level) && [null, 'AI', 'OWNER', 'AUTHOR'].includes(item.difficulty.source), item.displayId);
  }
  assert.ok(items.some((item) => item.difficulty.level !== null), 'the list carries the level of each rated or labelled version');
  assert.doesNotMatch(JSON.stringify(items), /answerKey|explanation/, 'the list carries no keys');
  const draft = items.find((item) => item.state === 'DRAFT');
  const detail = await (await fetch(`${origin}/local/admin/question?id=${draft.versionId}`, { headers: admin })).json();
  assert.equal(detail.state, 'DRAFT');
  assert.ok(detail.answerKey?.type, 'the admin sees the private key');
  assert.equal(detail.studioRating, null, 'rehearsal content was not written by the studio');
  assert.match(detail.displayId, /^(Q-[0-9A-F]{8}|[A-Z]+-[A-Z0-9]+-\d{6})$/);
  assert.equal(items.find((item) => item.versionId === draft.versionId).displayId, detail.displayId);
  assert.ok(items.some((item) => item.state === 'DRAFT' && detail.workflowState) && items.every((item) => ['DRAFT', 'APPROVED', 'QUARANTINED'].includes(item.state)));
  assert.equal((await fetch(`${origin}/local/admin/question?id=not-a-uuid`, { headers: admin })).status, 404);
  assert.equal((await fetch(`${origin}/local/admin/coverage`)).status, 401, 'coverage needs the admin session');
  const coverage = await (await fetch(`${origin}/local/admin/coverage`, { headers: admin })).json();
  assert.deepEqual(coverage.sections.map((entry) => entry.section), ['MATH', 'READING', 'SCIENCE']);
  for (const entry of coverage.sections) {
    const served = items.filter((item) => item.section === entry.section && item.state === 'APPROVED' && item.eligible).length;
    assert.equal(entry.served, served, `${entry.section}: the panel's total equals the served count of the Bank`);
    assert.equal(entry.plan.slots.length, 10);
  }

  const mutate = (route, body, headers = {}) => fetch(`${origin}/local/admin/${route}`, { method: 'POST',
    headers: { ...admin, origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  assert.equal((await mutate('inbox/run', {})).status, 403, 'no CSRF header');
  assert.equal((await mutate('inbox/run', {}, { 'x-admin-csrf': csrf })).status, 200);
  assert.equal((await (await mutate('inbox/run', {}, { 'x-admin-csrf': csrf })).json()).code, 'NO_RETAINED_BANK');
  assert.equal((await mutate('inbox/file', { section: 'MATH', fileName: 'a.json', text: '{}' }, { 'x-admin-csrf': csrf })).status, 409);
  assert.equal((await mutate('ai/session/fill', { id: '00000000-0000-4000-8000-000000000000', batches: 2 }, { 'x-admin-csrf': csrf })).status, 404, 'an unknown chat');
  const logout = await mutate('logout', {}, { 'x-admin-csrf': csrf });
  assert.equal(logout.status, 200);
  assert.equal((await fetch(`${origin}/local/admin/overview`, { headers: admin })).status, 401, 'the session ends at sign-out');
});

test('the local admin can upload a 2 MiB figure and check live publishing through HTTP', { timeout: 90_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-admin-upload-'));
  let demo;
  try {
    const sourceDataDirectory = path.join(root, 'bank');
    const inboxDirectory = path.join(root, 'inbox');
    const database = await startPersistentPostgres(sourceDataDirectory);
    try { await migrate(database.ownerPool); } finally { await database.stop(); }
    const imageStoreDirectory = path.join(root, 'images');
    await mkdir(imageStoreDirectory, { mode: 0o700 });
    let finishSnapshot, checkStarted;
    const reachedSnapshot = new Promise((resolve) => { checkStarted = resolve; });
    const allowSnapshot = new Promise((resolve) => { finishSnapshot = resolve; });
    const commit = 'a'.repeat(40);
    demo = await startUniDemo({ sourceDataDirectory, inboxDirectory, port: 0, imageStoreDirectory,
      adminEnv: { DEMO_ADMIN_PASSWORD: 'figure-upload-fixture', SSH_AUTH_SOCK: '/injected/agent' },
      adminPublishOptions: {
        lock: async () => () => {},
        run: async (file, args) => {
          if (file === 'git' && args[0] === 'status') return '';
          if (file === 'git' && args[0] === 'rev-parse') return commit;
          if (file === 'curl' && args.at(-1).endsWith('/healthz')) return '{"ok":true}';
          if (file === 'ssh' && args.at(-1) === 'true') return '';
          if (file === 'ssh' && args.at(-1).startsWith('readlink ')) return '/opt/tsa-platform/releases/demo-fixture';
          if (file === 'ssh' && args.at(-1).startsWith('cat ')) return commit;
          if (file === 'ssh' && args.at(-1).includes('track-b-backups')) return `before-start-abc ${Math.floor(Date.now() / 1000) - 60}`;
          if (file === 'ssh' && args.at(-1).includes('.tsa-track-b-cluster')) return 'ok';
          if (file === 'ssh' && args.at(-1).includes('bank-sync-enabled')) return 'standalone:nosock';
          if (file === 'ssh' && args.at(-1).includes('bank-activity.mjs')) {
            return JSON.stringify({ available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0, measuredAt: new Date().toISOString() });
          }
          if (file === 'ssh' && args.at(-1).includes('bank-generation.json')) return '';
          throw new Error('Unexpected publish operation in the dry-run fixture');
        },
        snapshot: async ({ onStock }) => {
          const counts = { MATH: 40, READING: 20, SCIENCE: 40 };
          onStock(counts);
          checkStarted();
          await allowSnapshot;
          return { counts };
        },
      } });
    const origin = demo.origin;
    const jsonHeaders = { origin, 'content-type': 'application/json', connection: 'close' };
    const login = await fetch(`${origin}/local/admin/login`, { method: 'POST', headers: jsonHeaders,
      body: JSON.stringify({ username: ADMIN_USERNAME, password: 'figure-upload-fixture' }) });
    assert.equal(login.status, 200);
    const { csrf } = await login.json();
    const cookie = login.headers.getSetCookie()[0].split(';')[0];

    const scopedCookie = login.headers.getSetCookie().find((value) => value.includes('Path=/api/admin/live/'));
    assert.match(scopedCookie, /HttpOnly/);
    const live = (route, init = {}) => fetch(origin + '/api/admin/live/' + route, {
      ...init, headers: { ...jsonHeaders, ...init.headers },
    });
    const liveHeaders = { cookie: scopedCookie.split(';')[0], 'x-admin-csrf': csrf };
    const submit = (body, headers = liveHeaders) => live('publish', { method: 'POST', headers, body: JSON.stringify(body) });
    assert.equal((await live('status')).status, 401);
    assert.equal((await submit({ mode: 'check' }, { cookie })).status, 403);
    assert.equal((await submit({ mode: 'check' }, { ...liveHeaders, origin: 'http://foreign.example' })).status, 403);
    assert.equal((await submit({ mode: 'publish', confirm: 'wrong' })).status, 400);
    const status = async (query = '') => (await live('status' + query, { headers: liveHeaders })).json();
    assert.equal((await status('?refresh=1')).live.release, 'demo-fixture');
    assert.equal((await submit({ mode: 'check' })).status, 202);
    try {
      await reachedSnapshot;
      assert.equal((await status()).job.state, 'running');
      assert.equal((await submit({ mode: 'check' })).status, 409);
    } finally {
      finishSnapshot();
    }
    const finished = (await status()).job;
    assert.equal(finished.state, 'succeeded');
    assert.match(finished.lines.join('\n'), /Snapshot verified/);

    // Add standard PNG text metadata before IEND to hit the byte boundary exactly.
    const small = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } }).png().toBuffer();
    const figureOfSize = (size) => {
      const text = Buffer.alloc(size - small.length - 12, 'x');
      text.write('Comment\0');
      const chunk = Buffer.concat([Buffer.from('tEXt'), text]);
      const length = Buffer.alloc(4), checksum = Buffer.alloc(4);
      length.writeUInt32BE(text.length);
      checksum.writeUInt32BE(crc32(chunk));
      return Buffer.concat([small.subarray(0, -12), length, chunk, checksum, small.subarray(-12)]);
    };
    const maxFigureBytes = 2 * 1024 * 1024;
    const image = figureOfSize(maxFigureBytes);
    assert.equal(image.length, maxFigureBytes);
    assert.equal((await sharp(image).metadata()).format, 'png');
    const fileName = 'MATH-S1-000001_NEW-IMG-001.png';
    const upload = (bytes, route = 'inbox/figure', csrfHeader = csrf) => fetch(`${origin}/local/admin/${route}`, {
      method: 'POST', headers: { ...jsonHeaders, cookie, 'x-admin-csrf': csrfHeader },
      body: JSON.stringify({ section: 'MATH', fileName, base64: bytes.toString('base64') }),
    });
    const accepted = await upload(image);
    assert.equal(accepted.status, 201, await accepted.text());

    const oversized = await upload(figureOfSize(maxFigureBytes + 1));
    assert.equal(oversized.status, 400);
    assert.equal((await oversized.json()).error, 'FILE_TOO_LARGE');
    assert.equal((await upload(image, 'inbox/figure', '')).status, 403);
    assert.equal((await upload(image, 'inbox/file')).status, 413, 'other routes retain the 1 MiB request limit');
    assert.equal((await upload(figureOfSize(3 * 1024 * 1024))).status, 413, 'figure request envelopes are capped too');
    assert.deepEqual(await readFile(path.join(inboxDirectory, 'math', fileName)), image);

    // One ZIP of several full-size figures passes the envelope limit that a single figure may not.
    const archive = buildZip([['MATH-S1-000002_NEW-IMG-001.png', image, 0], ['MATH-S1-000003_NEW-IMG-001.png', image, 0], ['MATH-S1-000004_NEW-IMG-001.png', image, 0]]);
    const sent = await fetch(`${origin}/local/admin/inbox/archive`, { method: 'POST', headers: { ...jsonHeaders, cookie, 'x-admin-csrf': csrf },
      body: JSON.stringify({ section: 'MATH', base64: archive.toString('base64') }) });
    const sentBody = await sent.json();
    assert.equal(sent.status, 201, JSON.stringify(sentBody));
    assert.equal(sentBody.figures.length, 3);
    assert.deepEqual(await readFile(path.join(inboxDirectory, 'math', 'MATH-S1-000004_NEW-IMG-001.png')), image);
  } finally {
    try { await demo?.close(); } finally { await rm(root, { recursive: true, force: true }); }
  }
});

// ChatGPT hands over one ZIP with the answer and its figures; the admin uploads it once and the files land sorted.
test('admin jobs unpack one ZIP of an answer and its figures into the subject inbox', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-admin-archive-'));
  try {
    const jobs = createAdminJobs({ dataDirectory: path.join(root, 'bank'), inboxDirectory: path.join(root, 'inbox'), runCommand: async () => ({ exitCode: 0, output: '' }) });
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } }).png().toBuffer();
    const answer = Buffer.from(JSON.stringify({ format: 'tsa-question-set/1', batch_id: 'SRC-SCIENCE-261124-A-P1', passages: [],
      questions: [{ question_id: 'SCIE-S261124A-000001', subject: 'SCIENCE', content_blocks: [{ type: 'image_request', request_id: 'NEW-IMG-001', description: 'g', alt: 'g' }] }] }));
    const upload = (entries, section = 'MATH') => jobs.saveArchive({ section, base64: buildZip(entries).toString('base64') });

    const saved = await upload([['SRC-SCIENCE-261124-A-P1.json', answer], ['figures/SCIE-S261124A-000001_NEW-IMG-001.png', png, 0],
      ['notes.txt.bak', Buffer.from('x')], ['page22.png', png, 0], ['__MACOSX/._x.png', png, 0]]);
    assert.deepEqual(saved, { ok: true, section: 'SCIENCE', answers: ['SRC-SCIENCE-261124-A-P1.json'], figures: ['SCIE-S261124A-000001_NEW-IMG-001.png'],
      ignored: ['notes.txt.bak', 'page22.png'] }, 'the subject comes from the answer, not from the selector; other files are reported');
    const listing = (await jobs.listInbox()).SCIENCE;
    assert.equal(listing.pending.count, 1);
    assert.deepEqual(listing.pending.items[0].figures, ['SCIE-S261124A-000001_NEW-IMG-001.png']);
    assert.equal(listing.figures.count, 1);
    assert.deepEqual(await readFile(path.join(root, 'inbox', 'science', 'SCIE-S261124A-000001_NEW-IMG-001.png')), png);
    assert.equal((await jobs.listInbox()).MATH.pending.count, 0);

    // A figure-only archive uses the selected subject; a bad archive writes nothing.
    assert.equal((await upload([['MATH-S1-000001_NEW-IMG-001.png', png, 0]], 'MATH')).section, 'MATH');
    assert.equal((await upload([['MATH-S1-000002_NEW-IMG-001.png', png, 0], ['MATH-S1-000003_NEW-IMG-001.png', Buffer.from('<svg/>'), 0]])).code, 'FIGURE_NOT_IMAGE');
    assert.equal((await jobs.listInbox()).MATH.figures.count, 1, 'the good figure of a refused archive was not saved');
    assert.equal((await upload([['readme.pdf', Buffer.from('x')]])).code, 'ARCHIVE_EMPTY');
    assert.equal((await upload([['a/MATH-S1-000009_NEW-IMG-001.png', png, 0], ['b/MATH-S1-000009_NEW-IMG-001.png', png, 0]])).code, 'ARCHIVE_DUPLICATE_NAME');
    assert.equal((await upload([['a.json', Buffer.from(JSON.stringify({ questions: [{ subject: 'MATH' }] }))], ['b.json', Buffer.from(JSON.stringify({ questions: [{ subject: 'READING' }] }))]])).code, 'MIXED_SUBJECTS');
    assert.equal((await jobs.saveArchive({ section: 'MATH', base64: Buffer.from('not a zip file at all, just text').toString('base64') })).code, 'ZIP_INVALID');
    assert.equal((await jobs.saveArchive({ section: 'MATH', base64: '***' })).code, 'EMPTY_FILE');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('SUB_ADMIN RBAC, live permission toggles, answer-key redaction, TOTP 2FA, session revocation, and audit trail', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-admin-rbac-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let clock = 1_700_000_000_000;
  const accountStore = createAdminAccounts({
    filePath: path.join(root, 'admin-accounts.json'),
    env: { DEMO_ADMIN_PASSWORD: 'owner-strong-password-123' },
    now: () => clock,
  });
  await accountStore.ready;
  const auditLog = createAdminAudit({ filePath: path.join(root, 'admin-audit.jsonl'), now: () => new Date(clock) });
  const auth = createAdminAuth({ trustedOrigin: ORIGIN, accountStore, now: () => clock });

  const qPub = '11111111-1111-4111-8111-111111111111';
  const qHeld = '22222222-2222-4222-8222-222222222222';
  const details = {
    [qPub]: {
      versionId: qPub, questionId: qPub, versionNo: 1, displayId: 'Q-11111111', section: 'MATH', state: 'APPROVED',
      eligible: true, answerKey: { type: 'SINGLE_CHOICE', optionId: 'A' }, explanation: [{ type: 'text', text: 'Key A' }],
      sources: ['Secret Source'], quarantineReason: null, effectiveDifficulty: { level: 'MEDIUM', source: 'AI', confidence: 'HIGH' },
    },
    [qHeld]: {
      versionId: qHeld, questionId: qHeld, versionNo: 1, displayId: 'Q-22222222', section: 'MATH', state: 'QUARANTINED',
      eligible: false, answerKey: { type: 'SINGLE_CHOICE', optionId: 'B' }, explanation: [{ type: 'text', text: 'Held' }],
      sources: ['Secret Source'], quarantineReason: 'Bad key', effectiveDifficulty: { level: 'HARD', source: 'AI', confidence: 'HIGH' },
    },
  };
  const snapshot = {
    readAt: '2026-12-10T00:00:00.000Z',
    total: 2,
    counts: { MATH: { APPROVED: 1, QUARANTINED: 1 } },
    importTaxonomyId: 'pool-1',
    summaries: [
      { versionId: qPub, displayId: 'Q-11111111', section: 'MATH', state: 'APPROVED', eligible: true, difficulty: details[qPub].effectiveDifficulty },
      { versionId: qHeld, displayId: 'Q-22222222', section: 'MATH', state: 'QUARANTINED', eligible: false, difficulty: details[qHeld].effectiveDifficulty },
    ],
    detail: (id) => details[id] ?? null,
    image: () => null,
  };
  const chats = new Map([['00000000-0000-4000-8000-000000000001', { id: '00000000-0000-4000-8000-000000000001', owner: 'adminbao', title: 'Owner chat' }]]);
  const studio = {
    catalog: async () => [],
    list: async ({ owner = null } = {}) => [...chats.values()].filter((c) => !owner || c.owner === owner),
    get: async (id) => chats.get(id),
    ownerOf: async (id) => { if (!chats.has(id)) throw Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); return chats.get(id).owner; },
    create: async (_settings, { owner = 'adminbao' } = {}) => {
      const id = '00000000-0000-4000-8000-000000000002';
      const c = { id, owner, title: 'Sub chat' };
      chats.set(id, c);
      return c;
    },
    update: async (id) => chats.get(id),
    remove: async () => ({ ok: true }),
    reviewOf: () => null,
    ratingOf: () => null,
    jevStatus: async () => ({ configured: false, spentUsd: 0, budgetUsd: 0.9, model: 'typesafe/jev-1.16', problem: null }),
  };
  const livePublish = { status: async () => ({ live: null, job: null }), start: () => ({ status: 202 }) };
  const handler = createAdminRoutes({
    auth,
    jobs: { available: false, status: () => ({ available: false, running: null }) },
    studio,
    livePublish,
    getSnapshot: () => snapshot,
    contentMode: 'REHEARSAL',
    inboxDirectory: null,
    env: { PATH: '' },
    accountStore,
    auditLog,
  });

  const callRoute = (pathname, { method = 'GET', cookie = '', csrf = '', body = undefined } = {}) =>
    handler(new Request(`${ORIGIN}${pathname}`, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(method !== 'GET' ? { origin: ORIGIN, 'content-type': 'application/json', ...(csrf ? { 'x-admin-csrf': csrf } : {}) } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }), { clientIp: '127.0.0.1' });

  // Owner logs in and receives both /local/admin/ and /api/admin/live/ cookies.
  const ownerLogin = await callRoute('/local/admin/login', { method: 'POST', body: { username: 'AdminBao', password: 'owner-strong-password-123' } });
  assert.equal(ownerLogin.status, 200);
  assert.equal(ownerLogin.headers.get('x-frame-options'), 'DENY');
  assert.equal(ownerLogin.headers.get('referrer-policy'), 'no-referrer');
  const ownerCookies = ownerLogin.headers.getSetCookie();
  assert.ok(ownerCookies.some((c) => c.includes('Path=/api/admin/live/')));
  const ownerCookie = ownerCookies[0].split(';')[0];
  const ownerCsrf = (await ownerLogin.json()).csrf;

  // Owner creates contributor account.
  const created = await callRoute('/local/admin/accounts/create', {
    method: 'POST', cookie: ownerCookie, csrf: ownerCsrf,
    body: { username: 'Teacher.Lan', displayName: 'Cô Lan', password: 'lan-strong-password-1' },
  });
  assert.equal(created.status, 201);

  // Sub-admin logs in: NEVER receives /api/admin/live/ cookie.
  const subLogin = await callRoute('/local/admin/login', { method: 'POST', body: { username: 'teacher.lan', password: 'lan-strong-password-1' } });
  assert.equal(subLogin.status, 200);
  const subCookies = subLogin.headers.getSetCookie();
  assert.equal(subCookies.some((c) => c.includes('Path=/api/admin/live/')), false, 'SUB_ADMIN never gets live-publish cookie');
  const subCookie = subCookies[0].split(';')[0];
  const subJson = await subLogin.json();
  assert.equal(subJson.role, 'SUB_ADMIN');
  assert.equal(subJson.permissions.canViewAnswerKeys, false);

  // Sub-admin gets 403 ROLE_FORBIDDEN on every OWNER-only route.
  for (const getRoute of ['/local/admin/coverage', '/local/admin/inbox', '/local/admin/accounts', '/local/admin/sessions',
    '/local/admin/audit', '/local/admin/security/totp', '/local/admin/maintenance', '/local/admin/feedback', '/api/admin/live/status']) {
    const res = await callRoute(getRoute, { cookie: subCookie });
    assert.equal(res.status, 403, `GET ${getRoute}`);
    assert.equal((await res.json()).error, 'ROLE_FORBIDDEN');
  }
  for (const postRoute of ['publish', 'question/change', 'inbox/run', 'pool/setup', 'refresh', 'generate', 'bulk-change',
    'live-apply', 'maintenance', 'feedback/status', 'history/undo-latest', 'history/undo-reverse',
    'accounts/create', 'accounts/update', 'accounts/disable', 'security/totp/setup',
    'sessions/revoke-all', 'ai/session/publish', 'ai/session/fill', 'ai/session/review-drafts']) {
    const res = await callRoute(`/local/admin/${postRoute}`, { method: 'POST', cookie: subCookie, csrf: subJson.csrf, body: {} });
    assert.equal(res.status, 403, `POST ${postRoute}`);
    assert.equal((await res.json()).error, 'ROLE_FORBIDDEN');
  }
  assert.equal((await callRoute('/api/admin/live/publish', { method: 'POST', cookie: subCookie, csrf: subJson.csrf, body: { mode: 'check' } })).status, 403);

  // Sub-admin Bank projection hides QUARANTINED rows and strips answerKey/explanation/sources/quarantineReason.
  const subList = await (await callRoute('/local/admin/questions', { cookie: subCookie })).json();
  assert.deepEqual(subList.items.map((i) => i.versionId), [qPub]);
  assert.equal((await callRoute(`/local/admin/question?id=${qHeld}`, { cookie: subCookie })).status, 403);
  const subDetail = await (await callRoute(`/local/admin/question?id=${qPub}`, { cookie: subCookie })).json();
  assert.equal(subDetail.answerKey, null);
  assert.deepEqual(subDetail.explanation, []);
  assert.deepEqual(subDetail.sources, []);

  // Sub-admin AI Studio sees only own chats.
  assert.equal((await callRoute('/local/admin/ai/session?id=00000000-0000-4000-8000-000000000001', { cookie: subCookie })).status, 403);
  const ownChat = await callRoute('/local/admin/ai/session/create', { method: 'POST', cookie: subCookie, csrf: subJson.csrf, body: {} });
  assert.equal(ownChat.status, 200);
  assert.equal((await (await callRoute('/local/admin/ai/sessions', { cookie: subCookie })).json()).length, 1);

  // Owner toggles permissions live: sub-admin sees answerKey on next request without re-login.
  await callRoute('/local/admin/accounts/update', {
    method: 'POST', cookie: ownerCookie, csrf: ownerCsrf,
    body: { username: 'teacher.lan', permissions: { canViewAnswerKeys: true, canViewHiddenQuestions: true } },
  });
  const subDetailAfter = await (await callRoute(`/local/admin/question?id=${qPub}`, { cookie: subCookie })).json();
  assert.deepEqual(subDetailAfter.answerKey, { type: 'SINGLE_CHOICE', optionId: 'A' });
  assert.equal((await callRoute(`/local/admin/question?id=${qHeld}`, { cookie: subCookie })).status, 200);

  // Disabling sub-admin immediately invalidates active session.
  await callRoute('/local/admin/accounts/disable', { method: 'POST', cookie: ownerCookie, csrf: ownerCsrf, body: { username: 'teacher.lan' } });
  assert.equal((await callRoute('/local/admin/questions', { cookie: subCookie })).status, 401);

  // Owner sets up TOTP 2FA via HTTP and signs out all devices.
  const setup = await (await callRoute('/local/admin/security/totp/setup', { method: 'POST', cookie: ownerCookie, csrf: ownerCsrf, body: {} })).json();
  assert.ok(setup.secret && Array.isArray(setup.qrMatrix));
  const verified = await callRoute('/local/admin/security/totp/verify', {
    method: 'POST', cookie: ownerCookie, csrf: ownerCsrf, body: { code: totpAt(setup.secret, clock) },
  });
  assert.equal(verified.status, 200);

  const auditItems = (await (await callRoute('/local/admin/audit', { cookie: ownerCookie })).json()).items;
  assert.ok(auditItems.some((e) => e.action === 'ACCOUNT_CREATE' && e.targetId === 'teacher.lan'));
  assert.ok(auditItems.some((e) => e.action === 'TOTP_ENABLE'));

  const revokeAll = await callRoute('/local/admin/sessions/revoke-all', { method: 'POST', cookie: ownerCookie, csrf: ownerCsrf, body: {} });
  assert.equal(revokeAll.status, 200);
  assert.equal((await callRoute('/local/admin/overview', { cookie: ownerCookie })).status, 401);

  // Next owner login requires TOTP.
  const needTotp = await callRoute('/local/admin/login', { method: 'POST', body: { username: 'AdminBao', password: 'owner-strong-password-123' } });
  assert.equal(needTotp.status, 401);
  assert.equal((await needTotp.json()).error, 'TOTP_REQUIRED');
  clock += 30_000;
  const withTotp = await callRoute('/local/admin/login', {
    method: 'POST', body: { username: 'AdminBao', password: 'owner-strong-password-123', totpCode: totpAt(setup.secret, clock) },
  });
  assert.equal(withTotp.status, 200);
});

test('the owner sees health data, and undo restores or reverses a change on a disposable Bank', { timeout: 600_000 }, async (t) => {
  const cleanup = cleanupInReverse(t);
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-admin-undo-'));
  cleanup(() => rm(root, { recursive: true, force: true }));
  const sourceDataDirectory = path.join(root, 'bank');
  const imageStoreDirectory = path.join(root, 'images');
  await mkdir(imageStoreDirectory, { mode: 0o700 });
  const [versionId] = await buildPublishedBank(sourceDataDirectory, [choice('Undo fixture question?', 'a')]);
  const demo = await startUniDemo({ sourceDataDirectory, inboxDirectory: path.join(root, 'inbox'), port: 0, imageStoreDirectory,
    sourceCredit: 'Undo fixture credit',
    adminEnv: { DEMO_ADMIN_PASSWORD: 'undo-test-secret', TSA_AI_STUDIO_DIRECTORY: path.join(root, 'studio') } });
  cleanup(() => demo.close());
  const origin = demo.origin;
  const login = await fetch(`${origin}/local/admin/login`, { method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'AdminBao', password: 'undo-test-secret' }) });
  assert.equal(login.status, 200);
  const { csrf } = await login.json();
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const call = (route, body = {}) => fetch(`${origin}/local/admin/${route}`, { method: 'POST',
    headers: { origin, 'content-type': 'application/json', cookie, 'x-admin-csrf': csrf }, body: JSON.stringify(body) });
  const overview = async () => (await (await fetch(`${origin}/local/admin/overview`, { headers: { cookie } })).json());
  const stateOf = async () => (await (await fetch(`${origin}/local/admin/question?id=${versionId}`, { headers: { cookie } })).json()).state;
  const audit = async () => (await (await fetch(`${origin}/local/admin/audit?limit=200`, { headers: { cookie } })).json()).items;

  const before = await overview();
  assert.equal(before.health.unrecheckedLivePublishes, 0, 'no live publishes were pulled into this Bank copy');
  assert.equal(typeof before.health.freeAiRemainingToday, 'number');
  assert.ok('lastBackupAt' in before.health, 'the strip reports the last Bank backup where the demo can measure it');
  const countsBefore = before.counts.MATH;
  assert.equal(await stateOf(), 'APPROVED');

  const withhold = async () => {
    const dry = await (await call('question/change', { versionId, action: 'WITHHOLD', reason: 'Undo fixture withholding' })).json();
    assert.ok(dry.confirmation, dry.output);
    const done = await (await call('question/change', { versionId, action: 'WITHHOLD', reason: 'Undo fixture withholding', confirm: dry.confirmation })).json();
    assert.equal(done.ok, true, done.output);
  };

  await withhold();
  assert.equal(await stateOf(), 'QUARANTINED');
  const withheld = (await audit()).find((entry) => entry.action === 'QUESTION_WITHHOLD');
  assert.match(withheld.detail.backup, /^before-start-/);
  assert.ok(withheld.detail.displayId, 'the audit entry carries the question code for the history sentence');
  const undoable = await overview();
  assert.equal(undoable.historyUndo.backup, withheld.detail.backup);
  assert.equal(undoable.historyUndo.backupExists, true);

  assert.equal((await call('history/undo-latest', { backup: withheld.detail.backup })).status, 200);
  assert.equal(await stateOf(), 'APPROVED', 'undoing the withhold restored the pre-change state');
  assert.deepEqual((await overview()).counts.MATH, countsBefore, 'stock counts match the pre-change overview');
  assert.ok((await audit()).some((entry) => entry.action === 'UNDO_RESTORE'));

  await withhold();
  const reversed = await call('history/undo-reverse', { versionId, action: 'WITHHOLD' });
  assert.equal(reversed.status, 200);
  assert.equal((await reversed.json()).ok, true);
  assert.equal(await stateOf(), 'DRAFT', 'the reverse action restored the question to a draft awaiting publication');
  assert.ok((await audit()).some((entry) => entry.action === 'UNDO_REVERSE' && entry.targetId === versionId));

  const dryPublish = await (await call('question/change', { versionId, action: 'PUBLISH' })).json();
  assert.ok(dryPublish.confirmation, dryPublish.output);
  const published = await (await call('question/change', { versionId, action: 'PUBLISH', confirm: dryPublish.confirmation })).json();
  assert.equal(published.ok, true, published.output);
  assert.equal(await stateOf(), 'APPROVED');

  await withhold();
  const gone = (await audit()).find((entry) => entry.action === 'QUESTION_WITHHOLD');
  await rm(path.join(`${sourceDataDirectory}-backups`, gone.detail.backup), { recursive: true, force: true });
  assert.equal((await overview()).historyUndo.backupExists, false);
  const refused = await call('history/undo-latest', { backup: gone.detail.backup });
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).error, 'BACKUP_GONE');
  assert.equal(await stateOf(), 'QUARANTINED', 'a refused undo changes nothing');
});
