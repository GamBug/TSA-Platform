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
