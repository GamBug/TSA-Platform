// Phase 5 (CONTENT-107): live-publish tags — the tag file written by the live job path, the idempotent
// pull merge, the PC recheck queue summary, and a two-copy rehearsal (live jobs -> pull -> PC tags).
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createAdminJobs } from '../../src/local/admin/admin-jobs.mjs';
import { createAdminRoutes } from '../../src/local/admin/admin-routes.mjs';
import {
  LIVE_PUBLISH_TAGS_FILENAME,
  createLivePublishTags,
  mergeLivePublishTagTexts,
  parseLivePublishTags,
  summarizeLiveTags,
} from '../../src/local/admin/live-publish-tags.mjs';
import { pullLiveBank } from '../../scripts/pull-live-bank.mjs';

const V1 = '11111111-1111-4111-8111-111111111111';
const V2 = '22222222-2222-4222-8222-222222222222';
const V3 = '33333333-3333-4333-8333-333333333333';

const publishTag = (overrides = {}) => ({
  versionId: V1, displayId: 'MATH-A-1', action: 'PUBLISH', username: 'AdminBao',
  at: '2026-12-11T08:00:00Z', ...overrides,
});

test('tag store appends and reads back JSONL; summarize tracks the recheck queue', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-live-tags-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createLivePublishTags({ filePath: path.join(root, LIVE_PUBLISH_TAGS_FILENAME) });
  assert.deepEqual(await store.readAll(), []);

  await store.appendTags([
    publishTag({ generatedViaFreeApi: true }),
    publishTag({ versionId: V2, displayId: 'READING-B-2', action: 'WITHHOLD', bulk: true }),
  ]);
  await store.appendTags([{ versionId: V1, displayId: 'MATH-A-1', action: 'RECHECK', username: 'AdminBao', at: '2026-12-11T09:00:00Z' }]);

  const entries = await store.readAll();
  assert.equal(entries.length, 3);
  assert.equal(entries[0].generatedViaFreeApi, true);
  assert.equal(entries[1].bulk, true);

  const summary = summarizeLiveTags(entries);
  assert.equal(summary.get(V1).needsRecheck, false, 'a recheck after the live publish clears the queue entry');
  assert.equal(summary.get(V1).recheckedBy, 'AdminBao');
  assert.equal(summary.get(V2).needsRecheck, true, 'a withhold without a recheck stays queued');

  // A newer live change re-queues a rechecked version; a recheck from before the change does not clear it.
  const requeried = summarizeLiveTags([
    ...entries,
    publishTag({ at: '2026-12-11T10:00:00Z' }),
  ]);
  assert.equal(requeried.get(V1).needsRecheck, true);
  assert.equal(requeried.get(V1).generatedViaFreeApi, true, 'new changes retain the AI origin');
  assert.equal(requeried.get(V1).at, '2026-12-11T10:00:00Z');
});

test('merge is idempotent, de-duplicates pulled tags and keeps local rechecks', () => {
  const remote = `${JSON.stringify(publishTag())}\n${JSON.stringify(publishTag({ versionId: V2, displayId: null, at: '2026-12-11T08:01:00Z' }))}\n`;
  const local = `${JSON.stringify(publishTag())}\n${JSON.stringify({ versionId: V2, displayId: null, action: 'RECHECK', username: 'AdminBao', at: '2026-12-11T08:30:00Z' })}\nnot json\n`;

  const merged = mergeLivePublishTagTexts(local, remote);
  const entries = parseLivePublishTags(merged);
  assert.equal(entries.length, 3, 'duplicate publish pulled once, local recheck kept, broken line dropped');
  assert.deepEqual(entries.map((e) => e.action), ['PUBLISH', 'PUBLISH', 'RECHECK'], 'oldest first');
  assert.equal(mergeLivePublishTagTexts(merged, remote), merged, 'merging the same remote text again changes nothing');
  assert.equal(mergeLivePublishTagTexts('', ''), '');
});

const okRunCommand = async (args) => ({
  exitCode: 0,
  output: args.includes('--confirm') ? 'applied' : 'dry run: re-run with --confirm "GO NOW" to apply',
});

function liveJobs(root, { runCommand = okRunCommand, store } = {}) {
  return createAdminJobs({
    dataDirectory: path.join(root, 'track-b'),
    inboxDirectory: path.join(root, 'inbox'),
    runCommand,
    livePublishTags: store,
    tagInfoFor: (ids) => Object.fromEntries(ids.map((id) => [id, { displayId: `Q-${id.slice(0, 4)}`, generatedViaFreeApi: id === V1 }])),
    liveTagCandidates: async () => [V3],
  });
}

test('live jobs tag confirmed publish, bulk withhold, move and pool publish; dry runs and failures do not tag', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-live-jobs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createLivePublishTags({ filePath: path.join(root, LIVE_PUBLISH_TAGS_FILENAME) });
  const jobs = liveJobs(root, { store });

  const dry = await jobs.change({ versionId: V1, action: 'PUBLISH', actor: 'AdminBao' });
  assert.equal(dry.ok, true);
  assert.deepEqual(await store.readAll(), [], 'a dry run changes nothing and tags nothing');

  const published = await jobs.change({ versionId: V1, action: 'PUBLISH', confirm: 'GO NOW', actor: 'AdminBao' });
  assert.equal(published.ok, true);
  let entries = await store.readAll();
  assert.equal(entries.length, 1);
  assert.deepEqual(
    { action: entries[0].action, username: entries[0].username, displayId: entries[0].displayId, generatedViaFreeApi: entries[0].generatedViaFreeApi },
    { action: 'PUBLISH', username: 'AdminBao', displayId: 'Q-1111', generatedViaFreeApi: true },
  );

  await jobs.change({ versionId: V2, action: 'MOVE', section: 'SCIENCE', confirm: 'x', actor: 'SubLan' });
  await jobs.bulkChange({ versionIds: [V1, V2], action: 'WITHHOLD', reason: 'key needs recheck', confirm: 'x', actor: 'AdminBao' });
  const studioPublished = await jobs.publishVersions({ versionIds: [V2], actor: 'AdminBao' });
  assert.equal(studioPublished.ok, true);
  const poolPublished = await jobs.publish({
    taxonomyVersionId: V3, confirm: 'x', actor: 'AdminBao',
  });
  assert.equal(poolPublished.ok, true);

  entries = await store.readAll();
  const byAction = entries.map((e) => `${e.action}:${e.versionId.slice(0, 1)}${e.bulk ? ':bulk' : ''}${e.section ? `:${e.section}` : ''}`);
  assert.deepEqual(byAction, [
    'PUBLISH:1',
    'MOVE:2:SCIENCE',
    'WITHHOLD:1:bulk',
    'WITHHOLD:2:bulk',
    'PUBLISH:2:bulk',
    'PUBLISH:3:bulk',
  ]);
  assert.equal(summarizeLiveTags(entries).get(V2).action, 'PUBLISH');
  assert.equal(summarizeLiveTags(entries).get(V2).needsRecheck, true);

  // A failed confirmed command tags nothing.
  const failing = liveJobs(root, { store, runCommand: async () => ({ exitCode: 1, output: 'boom' }) });
  const failed = await failing.change({ versionId: V1, action: 'PUBLISH', confirm: 'x' });
  assert.equal(failed.ok, false);
  assert.equal((await store.readAll()).length, entries.length);

  // Without a live tag store (the PC), jobs never write tags and behave as before.
  const pcJobs = liveJobs(root, {});
  assert.equal((await pcJobs.change({ versionId: V1, action: 'PUBLISH', confirm: 'x' })).ok, true);
  assert.equal((await store.readAll()).length, entries.length);
});

test('rehearsal: tags written on a live copy travel with bank:pull-live into the PC copy and merge idempotently', async (t) => {
  const liveRoot = await mkdtemp(path.join(os.tmpdir(), 'tsa-live-copy-'));
  const pcRoot = await mkdtemp(path.join(os.tmpdir(), 'tsa-pc-copy-'));
  t.after(() => rm(liveRoot, { recursive: true, force: true }));
  t.after(() => rm(pcRoot, { recursive: true, force: true }));

  // The "live site": jobs publish a version and tag it beside its bank-generation.json.
  const liveStore = createLivePublishTags({ filePath: path.join(liveRoot, LIVE_PUBLISH_TAGS_FILENAME) });
  const jobs = liveJobs(liveRoot, { store: liveStore });
  assert.equal((await jobs.change({ versionId: V1, action: 'PUBLISH', confirm: 'x', actor: 'AdminBao' })).ok, true);
  const remoteTagsText = await readFile(path.join(liveRoot, LIVE_PUBLISH_TAGS_FILENAME), 'utf8');

  // The PC: an old local Bank and a local tag file that already rechecked another version.
  const localBank = path.join(pcRoot, '.local', 'track-b');
  await mkdir(localBank, { recursive: true });
  await writeFile(path.join(localBank, '.tsa-track-b-cluster'), 'old-pc');
  const pcTagsFile = path.join(pcRoot, '.local', LIVE_PUBLISH_TAGS_FILENAME);
  await writeFile(pcTagsFile, `${JSON.stringify({ versionId: V2, displayId: null, action: 'RECHECK', username: 'AdminBao', at: '2026-12-11T07:00:00Z' })}\n`);

  const run = async (file, args) => {
    const joined = args.join(' ');
    if (joined.includes('postmaster.pid')) return 'closed';
    if (joined.includes('bank-generation.json')) return JSON.stringify({ generation: 9, updatedBy: 'AdminBao', updatedAt: '2026-12-11T08:00:00Z' });
    if (joined.includes(LIVE_PUBLISH_TAGS_FILENAME)) return remoteTagsText;
    return '';
  };
  const downloadTar = async ({ stage }) => {
    await mkdir(path.join(stage, 'track-b'), { recursive: true });
    await writeFile(path.join(stage, 'track-b', '.tsa-track-b-cluster'), 'new-live');
  };

  const pulled = await pullLiveBank({ root: pcRoot, env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent' }, run, downloadTar, report: () => {} });
  assert.equal(pulled.generation, 9);
  assert.equal(pulled.tagsAdded, 1, 'only the new live publish tag is added');
  assert.equal(await readFile(path.join(localBank, '.tsa-track-b-cluster'), 'utf8'), 'new-live');

  const pcStore = createLivePublishTags({ filePath: pcTagsFile });
  const summary = summarizeLiveTags(await pcStore.readAll());
  assert.equal(summary.get(V1).needsRecheck, true, 'the PC sees the live publish in its recheck queue');
  assert.equal(summary.has(V2), false, 'a lone local recheck is history, not a queue entry');

  const second = await pullLiveBank({ root: pcRoot, env: { SSH_TARGET: 'vps', SSH_AUTH_SOCK: '/agent' }, run, downloadTar, report: () => {} });
  assert.equal(second.tagsAdded, 0, 'pulling the same tags again adds nothing');
});

test('routes enrich the list with liveTag and the recheck endpoint appends a RECHECK entry', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-recheck-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createLivePublishTags({ filePath: path.join(root, LIVE_PUBLISH_TAGS_FILENAME) });
  await store.appendTags([publishTag({ generatedViaFreeApi: true })]);

  const session = { username: 'AdminBao', role: 'OWNER', token: 't', csrf: 'c' };
  const snapshot = {
    readAt: '2026-12-11T08:00:00Z',
    total: 1,
    counts: {},
    importTaxonomyId: null,
    summaries: [{ versionId: V1, qq: 1, state: 'APPROVED', displayId: 'MATH-A-1' }],
    detail: (id) => (id === V1 ? { versionId: V1, displayId: 'MATH-A-1', state: 'APPROVED' } : null),
  };
  const handler = createAdminRoutes({
    auth: { session: () => session, mutation: () => session, cookie: () => '', clearedCookie: '' },
    jobs: { available: true, status: () => ({ available: true, running: null }) },
    getSnapshot: () => snapshot,
    contentMode: 'PUBLISHED',
    inboxDirectory: root,
    auditLog: { append: async () => {} },
    livePublishTags: store,
  });

  const list = await handler(new Request('http://admin.test/local/admin/questions'), {});
  assert.equal(list.status, 200);
  const listed = (await list.json()).items[0];
  assert.equal(listed.liveTag.needsRecheck, true);
  assert.equal(listed.liveTag.generatedViaFreeApi, true);

  const unknown = await handler(new Request('http://admin.test/local/admin/question/recheck', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ versionId: V2 }),
  }), {});
  assert.equal(unknown.status, 400);

  const rechecked = await handler(new Request('http://admin.test/local/admin/question/recheck', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ versionId: V1 }),
  }), {});
  assert.equal(rechecked.status, 200);
  assert.deepEqual(await rechecked.json(), { ok: true });

  const entries = await store.readAll();
  assert.equal(entries.length, 2, 'the recheck appends; the publish tag history stays');
  assert.equal(entries[1].action, 'RECHECK');
  assert.equal(entries[1].username, 'AdminBao');

  const relist = await handler(new Request('http://admin.test/local/admin/questions'), {});
  const after = (await relist.json()).items[0];
  assert.equal(after.liveTag.needsRecheck, false);
  assert.equal(after.liveTag.action, 'PUBLISH', 'the queue entry still shows what happened on live');

  const detail = await handler(new Request(`http://admin.test/local/admin/question?id=${V1}`), {});
  assert.equal((await detail.json()).liveTag.needsRecheck, false);
});
