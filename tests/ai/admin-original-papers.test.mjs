// The admin page's original papers (ADR-017): the owner reads every paper section from the Bank snapshot and fills a gap,
// publishes or withdraws a section through the owner command, a dry run first. The view-only site has none of it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAdminJobs } from '../../src/local/admin/admin-jobs.mjs';
import { approvedVersionOf, createAdminRoutes } from '../../src/local/admin/admin-routes.mjs';
import { interactiveOperations } from '../../src/local/admin/shared-bank.mjs';

const V1 = '11111111-1111-4111-8111-111111111111';
const V2 = '22222222-2222-4222-8222-222222222222';
const V3 = '33333333-3333-4333-8333-333333333333';
const PAPER = Object.freeze({ code: 'PAPER-A', name: 'Đề A', section: 'MATH', questionCount: 40, gaps: [40], substitutes: 0, unusable: [],
  offeringId: null, publishedAt: null });

function makeSnapshot() {
  const details = [
    { versionId: V1, versionNo: 1, displayId: 'Q-AAAAAAAA', state: 'APPROVED' },
    { versionId: V2, versionNo: 2, displayId: 'Q-AAAAAAAA', state: 'APPROVED' },
    { versionId: V3, versionNo: 1, displayId: 'MATH-S261122A-000031', state: 'DRAFT' },
  ];
  return { readAt: '2026-12-18T00:00:00.000Z', total: details.length, counts: {}, importTaxonomyId: null, papers: [PAPER],
    summaries: details, detail: (id) => details.find((row) => row.versionId === id) ?? null, image: () => null };
}

test('a question id names the newest approved version; drafts and unknown ids name none', () => {
  const snapshot = makeSnapshot();
  assert.equal(approvedVersionOf(snapshot, ' q-aaaaaaaa '), V2);
  assert.equal(approvedVersionOf(snapshot, V1), V1, 'an approved version id is taken as it is');
  assert.equal(approvedVersionOf(snapshot, V3), null, 'a draft cannot fill a slot');
  assert.equal(approvedVersionOf(snapshot, 'MATH-S261122A-000031'), null);
  assert.equal(approvedVersionOf(snapshot, ''), null);
  assert.equal(approvedVersionOf(snapshot, undefined), null);
});

test('the paper job runs the owner command with a dry run first and re-reads the Bank only after a confirmed change', async () => {
  const calls = [];
  let changed = 0;
  const jobs = createAdminJobs({ dataDirectory: '/tmp/tsa-papers-bank', runCommand: async (args, env) => {
    calls.push({ args, env });
    return { exitCode: 0, output: 'Dry run only. To fill, run again with --confirm "FILL PAPER-A MATH 40".' };
  }, onBankChanged: async () => { changed += 1; } });
  const dry = await jobs.paper({ kind: 'fill', paper: 'PAPER-A', section: 'MATH', ordinal: 40, versionId: V2, actor: 'AdminBao' });
  assert.equal(dry.confirmation, 'FILL PAPER-A MATH 40');
  assert.match(calls[0].args[0], /bank-papers\.mjs$/);
  assert.deepEqual(calls[0].args.slice(1), ['fill', '--paper', 'PAPER-A', '--section', 'MATH', '--ordinal', '40', '--version', V2, '--actor', 'AdminBao']);
  assert.equal(calls[0].env.TRACK_B_DATA_DIRECTORY, '/tmp/tsa-papers-bank');
  assert.equal(changed, 0, 'a dry run changes nothing');
  await jobs.paper({ kind: 'withdraw', paper: 'PAPER-A', section: 'MATH', reason: '  Sai đề  ', confirm: 'WITHDRAW PAPER-A MATH' });
  assert.deepEqual(calls[1].args.slice(1), ['withdraw', '--paper', 'PAPER-A', '--section', 'MATH', '--reason', 'Sai đề', '--confirm', 'WITHDRAW PAPER-A MATH']);
  assert.equal(changed, 1, 'a confirmed change re-reads the Bank');

  // One job runs at a time, so the refused requests go one after another.
  const refused = [];
  for (const request of [
    { kind: 'delete', paper: 'PAPER-A', section: 'MATH' },
    { kind: 'publish', paper: '--confirm', section: 'MATH' },
    { kind: 'publish', paper: 'PAPER-A', section: 'ART' },
    { kind: 'fill', paper: 'PAPER-A', section: 'MATH', ordinal: 41, versionId: V2 },
    { kind: 'fill', paper: 'PAPER-A', section: 'MATH', ordinal: 40, versionId: 'Q-AAAAAAAA' },
    { kind: 'withdraw', paper: 'PAPER-A', section: 'MATH', reason: 'x' },
  ]) refused.push(await jobs.paper(request));
  assert.deepEqual(refused.map((result) => result.code), ['INVALID_ACTION', 'INVALID_PAPER', 'INVALID_SECTION', 'INVALID_SLOT', 'INVALID_SLOT', 'REASON_REQUIRED']);
  assert.equal(calls.length, 2, 'nothing else reached the owner command');
  assert.equal((await createAdminJobs({ dataDirectory: null }).paper({ kind: 'publish', paper: 'PAPER-A', section: 'MATH' })).code, 'NO_RETAINED_BANK');
  assert.equal(interactiveOperations.has('paper'), true, 'the shared Bank previews a paper change on the server before it queues it');
});

test('only the owner reads and changes the papers, and only on a writable admin page', async () => {
  const owner = { username: 'AdminBao', role: 'OWNER', token: 't', csrf: 'c' };
  const contributor = { username: 'Teacher.Lan', role: 'SUB_ADMIN', token: 'u', csrf: 'd', permissions: {} };
  let session = owner;
  const audits = [];
  const calls = [];
  const jobs = { available: true, status: () => ({ available: true, running: null }),
    paper: async (input) => { calls.push(input); return { ok: true, output: 'ok', confirmation: input.confirm ? null : 'FILL PAPER-A MATH 40', backupName: 'b1' }; } };
  const routes = (options) => createAdminRoutes({ auth: { session: () => session, mutation: () => session, cookie: () => '', clearedCookie: '' },
    jobs, getSnapshot: makeSnapshot, contentMode: 'PUBLISHED', inboxDirectory: null, env: { PATH: '' },
    auditLog: { append: async (entry) => { audits.push(entry); } }, ...options });
  const handler = routes({});
  const send = (route, body) => handler(new Request(`http://admin.test/local/admin/${route}`, body === undefined ? {}
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), {});

  const listed = await send('papers');
  assert.equal(listed.status, 200);
  assert.deepEqual((await listed.json()).papers, [PAPER]);
  const viewOnly = await routes({ readOnly: true, jobs: null })(new Request('http://admin.test/local/admin/papers'), {});
  assert.equal(viewOnly.status, 404, 'the view-only site shows the Bank only');

  const unknown = await (await send('papers/action', { kind: 'fill', paper: 'PAPER-A', section: 'MATH', ordinal: 40, question: 'MATH-S261122A-000031' })).json();
  assert.equal(unknown.code, 'UNKNOWN_QUESTION');
  assert.equal(calls.length, 0, 'a draft or unknown question never reaches the job');
  const dry = await (await send('papers/action', { kind: 'fill', paper: 'PAPER-A', section: 'MATH', ordinal: '40', question: 'Q-AAAAAAAA' })).json();
  assert.equal(dry.confirmation, 'FILL PAPER-A MATH 40');
  assert.deepEqual(calls[0], { kind: 'fill', paper: 'PAPER-A', section: 'MATH', ordinal: 40, versionId: V2, reason: null, confirm: undefined, actor: 'AdminBao' });
  assert.equal(audits.filter((entry) => entry.action.startsWith('PAPER_')).length, 0, 'a dry run is not audited');
  await send('papers/action', { kind: 'fill', paper: 'PAPER-A', section: 'MATH', ordinal: 40, question: 'Q-AAAAAAAA', confirm: 'FILL PAPER-A MATH 40' });
  const audit = audits.find((entry) => entry.action === 'PAPER_FILL');
  assert.equal(audit.targetId, 'PAPER-A MATH');
  assert.deepEqual(audit.detail, { paper: 'PAPER-A', section: 'MATH', ordinal: '40', versionId: V2, reason: null, backup: 'b1' });

  session = contributor;
  assert.equal((await send('papers')).status, 403, 'contributors do not see the papers');
  assert.equal((await send('papers/action', { kind: 'publish', paper: 'PAPER-A', section: 'MATH' })).status, 403);
  session = owner;
  const readOnlyPost = await routes({ readOnly: true, jobs: null })(new Request('http://admin.test/local/admin/papers/action',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'publish', paper: 'PAPER-A', section: 'MATH' }) }), {});
  assert.equal(readOnlyPost.status, 404, 'the view-only site has no paper changes');
  assert.equal(calls.length, 2);
});

const FULL_TEST = Object.freeze({ id: V1, name: 'Full đề 01', missing: [], createdAt: '2026-12-22T00:00:00.000Z',
  papers: { MATH: { code: 'PAPER-A', name: 'Đề A' }, READING: { code: 'PAPER-B', name: 'Đề B' }, SCIENCE: { code: 'PAPER-C', name: 'Đề C' } } });

test('the full-test job puts three papers together or withdraws a full test through the owner command', async () => {
  const calls = [];
  let changed = 0;
  const jobs = createAdminJobs({ dataDirectory: '/tmp/tsa-papers-bank', runCommand: async (args) => {
    calls.push(args.slice(1));
    return { exitCode: 0, output: 'Dry run only. To apply, run again with --confirm "FULL-ADD 0A1B2C3D".' };
  }, onBankChanged: async () => { changed += 1; } });
  const add = { kind: 'add', name: ' Full đề 01 ', math: 'PAPER-A', reading: 'PAPER-B', science: 'PAPER-C' };
  assert.equal((await jobs.fullTest({ ...add, actor: 'AdminBao' })).confirmation, 'FULL-ADD 0A1B2C3D');
  assert.deepEqual(calls[0], ['full-add', '--name', 'Full đề 01', '--math', 'PAPER-A', '--reading', 'PAPER-B', '--science', 'PAPER-C', '--actor', 'AdminBao']);
  assert.equal(changed, 0, 'a dry run changes nothing');
  await jobs.fullTest({ kind: 'remove', id: V1, reason: ' Đổi đề ', confirm: `FULL-REMOVE ${V1}` });
  assert.deepEqual(calls[1], ['full-remove', '--test', V1, '--reason', 'Đổi đề', '--confirm', `FULL-REMOVE ${V1}`]);
  assert.equal(changed, 1);
  const refused = [];
  for (const request of [{ kind: 'publish' }, { ...add, name: 'x' }, { ...add, name: 'Đề "một"' }, { ...add, reading: '--confirm' }, { ...add, science: undefined },
    { kind: 'remove', id: 'x', reason: 'Đổi đề' }, { kind: 'remove', id: V1, reason: '' }]) refused.push((await jobs.fullTest(request)).code);
  assert.deepEqual(refused, ['INVALID_ACTION', 'INVALID_NAME', 'INVALID_NAME', 'INVALID_PAPER', 'INVALID_PAPER', 'INVALID_FULL_TEST', 'REASON_REQUIRED']);
  assert.equal(calls.length, 2, 'nothing else reached the owner command');
  assert.equal(interactiveOperations.has('fullTest'), true, 'the shared Bank previews a full test on the server before it queues it');
});

test('only the owner puts full tests together, each confirmed change is audited by name, and the view-only site has none', async () => {
  let session = { username: 'AdminBao', role: 'OWNER', token: 't', csrf: 'c' };
  const audits = [], calls = [];
  const jobs = { available: true, status: () => ({ available: true, running: null }),
    fullTest: async (input) => { calls.push(input); return { ok: true, output: 'ok', confirmation: input.confirm ? null : 'FULL-ADD 0A1B2C3D', backupName: 'b1' }; } };
  const routes = (options) => createAdminRoutes({ auth: { session: () => session, mutation: () => session, cookie: () => '', clearedCookie: '' },
    jobs, getSnapshot: () => ({ ...makeSnapshot(), fullTests: [FULL_TEST] }), contentMode: 'PUBLISHED', inboxDirectory: null, env: { PATH: '' },
    auditLog: { append: async (entry) => { audits.push(entry); } }, ...options });
  const send = (handler, body) => handler(new Request('http://admin.test/local/admin/full-tests/action',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), {});
  const handler = routes({});
  assert.deepEqual((await (await handler(new Request('http://admin.test/local/admin/papers'), {})).json()).fullTests, [FULL_TEST]);
  const add = { kind: 'add', name: 'Full đề 02', math: 'PAPER-A', reading: 'PAPER-B', science: 'PAPER-C' };
  assert.equal((await (await send(handler, add)).json()).confirmation, 'FULL-ADD 0A1B2C3D');
  assert.equal(audits.length, 0, 'a dry run is not audited');
  await send(handler, { ...add, confirm: 'FULL-ADD 0A1B2C3D' });
  await send(handler, { kind: 'remove', id: V1, reason: 'Đổi đề', confirm: `FULL-REMOVE ${V1}` });
  assert.deepEqual(audits.map((entry) => [entry.action, entry.targetId]), [['FULL_TEST_ADD', 'Full đề 02'], ['FULL_TEST_REMOVE', 'Full đề 01']]);
  assert.equal(calls.length, 3);
  session = { username: 'Teacher.Lan', role: 'SUB_ADMIN', token: 'u', csrf: 'd', permissions: {} };
  assert.equal((await send(handler, add)).status, 403);
  session = { username: 'AdminBao', role: 'OWNER', token: 't', csrf: 'c' };
  assert.equal((await send(routes({ readOnly: true, jobs: null }), add)).status, 404);
  assert.equal(calls.length, 3);
});
