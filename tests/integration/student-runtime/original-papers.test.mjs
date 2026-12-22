import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createSimulationFixture } from './simulation-fixture.mjs';
import { createAttemptService } from '../../../src/modules/attempts/service.mjs';
import { createStudentDirectoryService } from '../../../src/modules/attempts/directory.mjs';
import { createPaperService } from '../../../src/modules/papers/service.mjs';
import { createStudentRuntime } from '../../../src/local/student.mjs';
import { createPersistentApi } from '../../../apps/practice-prototype/public/app/persistent-api.js';
import { createDatabasePool } from '../../../src/modules/database/pool.mjs';
import { createExamWorker } from '../../../src/modules/jobs/exam-worker.mjs';
import { jsonDigest } from '../../../src/modules/bank/common.mjs';
import { FULL_SIMULATION_SECTIONS } from '../../../packages/contracts/src/simulation.ts';

const rate = { capacity: 1000, refillPerSecond: 100 };

async function grader(f) {
  const login = 'paper_worker_' + randomUUID().replaceAll('-', '');
  await f.pool.query('CREATE ROLE ' + login + ' LOGIN');
  await f.pool.query('GRANT tsa_exam_worker TO ' + login);
  return createDatabasePool({ ...f.harness.database.connectionConfig, user: login });
}

/** The random section tests the papers mirror: one blueprint/4 section test per section, as served to students. */
async function registerSectionTests(f) {
  for (const s of FULL_SIMULATION_SECTIONS) {
    const config = { ...structuredClone(f.blueprint.config), schemaVersion: 'blueprint/4', profileKind: 'INDEPENDENT_PRACTICE',
      name: 'Section test ' + s.section, quotas: [],
      sections: [{ id: s.id + '-section-test', section: s.section, count: s.count, durationSeconds: s.durationSeconds }] };
    const id = randomUUID(), versionId = randomUUID(), contentHash = jsonDigest(config);
    await f.pool.query('INSERT INTO tsa.blueprints(id,name) VALUES($1,$2)', [id, config.name]);
    await f.pool.query(`INSERT INTO tsa.blueprint_versions(id,blueprint_id,taxonomy_version_id,version_no,schema_version,config,content_hash)
      VALUES($1,$2,$3,1,'blueprint/4',$4,$5)`, [versionId, id, config.taxonomyVersionId, config, contentHash]);
    await f.pool.query('INSERT INTO tsa_private.cloze_matching_profiles(blueprint_version_id,blueprint_hash) VALUES($1,$2)', [versionId, contentHash]);
    await f.pool.query(`INSERT INTO tsa.blueprint_offerings(blueprint_version_id,enabled,available_from,available_until,start_ttl_seconds)
      VALUES($1,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day',600)`, [versionId]);
  }
}

/** One original paper with all three sections, each in reverse fixture order so the test can see the paper's order. */
async function registerPaper(f) {
  const rows = (await f.pool.query('SELECT id, section::text AS section, content_hash FROM tsa.question_versions WHERE id = ANY($1::uuid[])',
    [f.questions.map((question) => question.versionId)])).rows;
  const bySection = Object.fromEntries(['MATH', 'READING', 'SCIENCE'].map((section) => [section,
    f.questions.map((question) => rows.find((row) => row.id === question.versionId)).filter((row) => row.section === section).reverse()]));
  const paperId = randomUUID();
  await f.pool.query(`INSERT INTO tsa.original_papers(id,code,name,source_label,created_by)
    VALUES($1,'TEST-PAPER-A','Đề gốc thử nghiệm A','Nguồn thử nghiệm; không phải đề thi chính thức.','test')`, [paperId]);
  for (const section of ['MATH', 'READING', 'SCIENCE']) {
    await f.pool.query('INSERT INTO tsa.original_paper_sections(paper_id,section,question_count) VALUES($1,$2,$3)',
      [paperId, section, section === 'READING' ? 20 : 40]);
    for (const [index, row] of bySection[section].entries()) {
      // The last Math question is held back: its slot is a gap that a substitute fills later.
      const gap = section === 'MATH' && index === bySection[section].length - 1;
      await f.pool.query(`INSERT INTO tsa.original_paper_slots(id,paper_id,section,ordinal,source_number,question_version_id,content_hash,gap_reason,recorded_by)
        VALUES($1,$2,$3,$4,$4,$5,$6,$7,'test')`, [randomUUID(), paperId, section, index + 1, gap ? null : row.id, gap ? null : row.content_hash, gap ? 'MISSING' : null]);
    }
  }
  return { paperId, bySection };
}

/** A fully published paper: the Math gap is filled with the question held back, then each section is published. */
async function publishPaper(f) {
  const paper = await registerPaper(f);
  await f.pool.query("SELECT tsa_private.original_paper_fill($1,'MATH',40,$2,'test')", [paper.paperId, paper.bySection.MATH.at(-1).id]);
  const offerings = {};
  for (const section of ['MATH', 'READING', 'SCIENCE']) {
    offerings[section] = (await f.pool.query('SELECT tsa_private.original_paper_publish($1,$2,$3) AS id', [paper.paperId, section, 'test'])).rows[0].id;
  }
  return { ...paper, offerings };
}

/** A cookie-keeping browser for one student on the runtime. */
function browser(origin) {
  const jar = new Map();
  const fetchImpl = async (pathname, options = {}) => {
    const headers = new Headers(options.headers); headers.set('origin', origin);
    if (jar.size) headers.set('cookie', [...jar].map(([key, value]) => key + '=' + value).join('; '));
    const response = await fetch(origin + pathname, { ...options, headers });
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(';', 1)[0], at = pair.indexOf('=');
      if (pair.slice(at + 1)) jar.set(pair.slice(0, at), pair.slice(at + 1)); else jar.delete(pair.slice(0, at));
    }
    return response;
  };
  const post = (pathname, body, { key = randomUUID(), csrf = true } = {}) => fetchImpl(pathname, { method: 'POST', headers: {
    'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': jar.get('tsa_local_csrf') } : {}), 'idempotency-key': key,
  }, body: JSON.stringify(body) });
  return { fetchImpl, post, login: (actor) => createPersistentApi({ fetchImpl, readCookie: (key) => jar.get(key) }).loginCandidate(actor) };
}

const formVersions = async (f, formId) => (await f.pool.query(
  'SELECT question_version_id FROM tsa.form_slots WHERE form_id=$1 ORDER BY ordinal', [formId])).rows.map((row) => row.question_version_id);

/** The owner puts a full test together from papers (Math, Reading, Science). */
const addFullTest = async (f, name, papers) => (await f.pool.query('SELECT tsa_private.original_paper_full_test_add($1,$2,$3,$4,$5) AS id',
  [name, ...papers, 'test'])).rows[0].id;

test('original papers publish complete sections, seal them in the original order and run as repeatable section tests and a hand-picked full test',
  { timeout: 300_000 }, async (t) => {
    const f = await createSimulationFixture({ mixed: true });
    let workerPool;
    t.after(async () => { await workerPool?.end(); await f.close(); });
    await registerSectionTests(f);
    const { paperId, bySection } = await registerPaper(f);
    const owner = f.principals.studentA;
    const papers = createPaperService({ examPool: f.examPool, identityService: f.identityService, createRate: rate });
    const sectionTests = createAttemptService({ examPool: f.examPool, identityService: f.identityService, createRate: rate,
      saveRate: { user: rate, attempt: rate }, enableClozeMatching: true });
    const fullTests = createAttemptService({ examPool: f.examPool, identityService: f.identityService, createRate: rate,
      saveRate: { user: rate, attempt: rate }, enableFullSimulation: true, enableMixedSimulation: true, enablePaperViews: true });
    workerPool = await grader(f);
    const worker = createExamWorker({ workerPool, executorId: 'papers', leaseSeconds: 30, retrySeconds: 1 });

    // A section with a gap cannot be published; a substitute fills the gap and is marked as such.
    await assert.rejects(f.pool.query("SELECT tsa_private.original_paper_publish($1,'MATH','test')", [paperId]), /still has gaps or unusable questions at 40/);
    await assert.rejects(f.pool.query("SELECT tsa_private.original_paper_fill($1,'MATH',40,$2,'test')", [paperId, bySection.READING[0].id]), /not of this section/);
    await assert.rejects(f.pool.query("SELECT tsa_private.original_paper_fill($1,'MATH',40,$2,'test')", [paperId, bySection.MATH[0].id]), /already in this paper section/);
    const held = bySection.MATH.at(-1);
    await f.pool.query("SELECT tsa_private.original_paper_fill($1,'MATH',40,$2,'test')", [paperId, held.id]);
    assert.deepEqual((await f.pool.query("SELECT substitute, gap_reason FROM tsa.original_paper_current_slots WHERE paper_id=$1 AND section='MATH' AND ordinal=40", [paperId])).rows[0],
      { substitute: true, gap_reason: null });
    const publish = async (section) => (await f.pool.query('SELECT tsa_private.original_paper_publish($1,$2,$3) AS id', [paperId, section, 'test'])).rows[0].id;
    const offerings = { MATH: await publish('MATH'), READING: await publish('READING'), SCIENCE: await publish('SCIENCE') };
    assert.equal(await publish('MATH'), offerings.MATH, 'publishing an unchanged section keeps its offering');
    await assert.rejects(f.pool.query("UPDATE tsa.original_paper_offerings SET published_by='x'"), /immutable|append/i);

    // The student sees the published section paper with the section-test clock and its one substitute.
    const mathList = await papers.catalog(owner, 'MATH');
    assert.equal(mathList.items.length, 1);
    assert.deepEqual({ ...mathList.items[0], offeringId: undefined }, { offeringId: undefined, name: 'Đề gốc thử nghiệm A',
      source: 'Nguồn thử nghiệm; không phải đề thi chính thức.', section: 'MATH', questionCount: 40, durationSeconds: 3600,
      substituteCount: 1, attemptCount: 0 });
    // Published sections alone offer no full test: the owner puts each one together by hand.
    assert.deepEqual((await papers.catalog(owner, 'FULL')).full, { available: false, questionCount: 100, durationSeconds: 9000, attemptCount: 0, tests: [] });
    const fullTestId = await addFullTest(f, '  Full đề 01  ', [paperId, paperId, paperId]);
    const fullCatalog = (await papers.catalog(owner, 'FULL')).full;
    assert.equal(fullCatalog.available, true);
    assert.deepEqual(fullCatalog.tests, [{ fullTestId, name: 'Full đề 01', substituteCount: 1, attemptCount: 0,
      papers: { MATH: 'Đề gốc thử nghiệm A', READING: 'Đề gốc thử nghiệm A', SCIENCE: 'Đề gốc thử nghiệm A' } }]);
    await assert.rejects(papers.create(owner, randomUUID(), offerings.MATH, { scope: 'READING' }), (error) => error.status === 404);
    await assert.rejects(papers.create(owner, randomUUID(), 'full', { scope: 'MATH' }), (error) => error.status === 422);
    await assert.rejects(papers.create(owner, randomUUID(), 'full', { scope: 'FULL' }), (error) => error.status === 410,
      'the full test combined at random is retired');
    await assert.rejects(papers.create(owner, randomUUID(), offerings.MATH, { scope: 'FULL' }), (error) => error.status === 404);
    await assert.rejects(papers.create(owner, randomUUID(), fullTestId, { scope: 'MATH' }), (error) => error.status === 404);

    // A section paper is a fixed form in the paper's order, run and graded on the section-test protocol.
    const key = randomUUID();
    const created = await papers.create(owner, key, offerings.MATH, { scope: 'MATH' });
    assert.equal(created.status, 201);
    assert.deepEqual((await papers.create(owner, key, offerings.MATH, { scope: 'MATH' })).body, created.body);
    const expectedMath = [...bySection.MATH.slice(0, 39).map((row) => row.id), held.id];
    assert.deepEqual(await formVersions(f, created.body.formId), expectedMath);
    await assert.rejects(papers.create(owner, randomUUID(), offerings.READING, { scope: 'READING' }),
      (error) => error.code === 'CONCURRENT_ATTEMPT_EXISTS' && error.details.existingAttemptId === created.body.attemptId);
    await sectionTests.start(owner, created.body.attemptId, randomUUID());
    const view = await sectionTests.read(owner, created.body.attemptId);
    assert.equal(view.formMode, 'PUBLISHED_FIXED');
    assert.equal(view.reuseMode, 'FIXED_AS_PUBLISHED');
    assert.equal(view.slots.length, 40);
    const first = view.slots[0];
    assert.equal(first.interaction.type, 'SINGLE_CHOICE');
    await sectionTests.save(owner, created.body.attemptId, first.slotId, randomUUID(), { expectedRevision: 0, value: { type: 'SINGLE_CHOICE', optionId: 'b' } });
    await sectionTests.submit(owner, created.body.attemptId, randomUUID());
    assert.equal((await worker.runOnce()).status, 'GRADED');
    const sectionResult = await sectionTests.withReadBoundary(owner, async (ports) => {
      const access = await ports.readAccess({ attemptId: created.body.attemptId, userId: owner.userId });
      return ports.loadReleasedReview({ attemptId: created.body.attemptId, userId: owner.userId, access });
    });
    assert.equal(sectionResult.correctCount, 1);
    assert.equal(sectionResult.totalCount, 40);

    // Taking it again uses the same sealed form.
    const again = await papers.create(owner, randomUUID(), offerings.MATH, { scope: 'MATH' });
    assert.notEqual(again.body.attemptId, created.body.attemptId);
    assert.equal(again.body.formId, created.body.formId);
    assert.equal((await papers.catalog(owner, 'MATH')).items[0].attemptCount, 2);
    await sectionTests.start(owner, again.body.attemptId, randomUUID());
    await sectionTests.submit(owner, again.body.attemptId, randomUUID());
    assert.equal((await worker.runOnce()).status, 'GRADED');

    // The chosen full test holds its three papers in order on the full-test clocks.
    const full = await papers.create(owner, randomUUID(), fullTestId, { scope: 'FULL' });
    assert.equal(full.body.scope, 'FULL');
    assert.deepEqual(await formVersions(f, full.body.formId),
      [...expectedMath, ...bySection.READING.map((row) => row.id), ...bySection.SCIENCE.map((row) => row.id)]);
    await fullTests.start(owner, full.body.attemptId, randomUUID());
    let fullView = await fullTests.read(owner, full.body.attemptId);
    assert.equal(fullView.formMode, 'PUBLISHED_FIXED');
    assert.deepEqual(fullView.sections.map((section) => [section.sectionId, section.count, section.budgetSeconds]),
      [['math', 40, 3600], ['reading', 20, 1800], ['science', 40, 3600]]);
    await fullTests.switchSection(owner, full.body.attemptId, randomUUID(), { sectionId: 'science' });
    fullView = await fullTests.read(owner, full.body.attemptId);
    const science = fullView.slots.find((slot) => slot.sectionId === 'science' && slot.interaction.type === 'SINGLE_CHOICE');
    await fullTests.save(owner, full.body.attemptId, science.slotId, randomUUID(), { expectedRevision: 0, value: { type: 'SINGLE_CHOICE', optionId: 'b' } });
    await fullTests.submit(owner, full.body.attemptId, randomUUID());
    assert.equal((await worker.runOnce()).status, 'GRADED');
    const fullResult = await fullTests.withReadBoundary(owner, async (ports) => {
      const access = await ports.readAccess({ attemptId: full.body.attemptId, userId: owner.userId });
      return ports.loadReleasedReview({ attemptId: full.body.attemptId, userId: owner.userId, access });
    });
    assert.equal(fullResult.totalCount, 100);
    assert.equal(fullResult.formMode, 'PUBLISHED_FIXED');
    assert.deepEqual(fullResult.sections.map((section) => section.correctCount), [0, 0, 1]);

    // v6 lists the pre-made full test; v5, which never had one, keeps listing random tests only.
    const directory = (paperViews) => createStudentDirectoryService({ examPool: f.examPool, identityService: f.identityService,
      enableFullSimulation: true, enableMixedSimulation: true, enablePaperViews: paperViews });
    assert.deepEqual((await directory(true).history(owner, { limit: '20' })).items.map((item) => item.attemptId), [full.body.attemptId]);
    assert.deepEqual((await directory(false).history(owner, { limit: '20' })).items, []);

    assert.equal((await papers.catalog(owner, 'FULL')).full.tests[0].attemptCount, 1, 'the list counts the attempt on this full test');
    assert.equal((await papers.catalog(f.principals.studentB, 'FULL')).full.tests[0].attemptCount, 0);

    // Withdrawing a section hides it and the full test that needs it; past attempts stay readable.
    await f.pool.query("SELECT tsa_private.original_paper_withdraw($1,'Thử rút đề','test')", [offerings.MATH]);
    assert.deepEqual((await papers.catalog(owner, 'MATH')).items, []);
    assert.equal((await papers.catalog(owner, 'FULL')).full.available, false);
    await assert.rejects(papers.create(owner, randomUUID(), offerings.MATH, { scope: 'MATH' }), (error) => error.status === 404);
    await assert.rejects(papers.create(owner, randomUUID(), fullTestId, { scope: 'FULL' }), (error) => error.status === 410);
    assert.equal((await fullTests.read(owner, full.body.attemptId)).state, 'GRADED');

    // Published again, the section brings the full test back; withdrawn, the full test is gone for new attempts only.
    await publish('MATH');
    assert.deepEqual((await papers.catalog(owner, 'FULL')).full.tests.map((item) => [item.fullTestId, item.attemptCount]), [[fullTestId, 1]]);
    await f.pool.query("SELECT tsa_private.original_paper_full_test_withdraw($1,'Đổi đề Toán','test')", [fullTestId]);
    assert.deepEqual((await papers.catalog(owner, 'FULL')).full.tests, []);
    await assert.rejects(papers.create(owner, randomUUID(), fullTestId, { scope: 'FULL' }), (error) => error.status === 404);
    assert.equal((await fullTests.read(owner, full.body.attemptId)).state, 'GRADED');
  });

test('a student gets exactly the papers of the full test they choose, and the owner cannot open a broken or repeated one', { timeout: 300_000 }, async (t) => {
  const f = await createSimulationFixture({ mixed: true });
  t.after(() => f.close());
  const { paperId, bySection } = await publishPaper(f);
  // A second paper with a Math section only: the same questions in the opposite order.
  const mathOnly = randomUUID();
  await f.pool.query(`INSERT INTO tsa.original_papers(id,code,name,source_label,created_by)
    VALUES($1,'TEST-PAPER-B','Đề gốc thử nghiệm B','Nguồn thử nghiệm; không phải đề thi chính thức.','test')`, [mathOnly]);
  await f.pool.query("INSERT INTO tsa.original_paper_sections(paper_id,section,question_count) VALUES($1,'MATH',40)", [mathOnly]);
  const reversed = [...bySection.MATH].reverse();
  for (const [index, row] of reversed.entries()) {
    await f.pool.query(`INSERT INTO tsa.original_paper_slots(id,paper_id,section,ordinal,source_number,question_version_id,content_hash,recorded_by)
      VALUES($1,$2,'MATH',$3,$3,$4,$5,'test')`, [randomUUID(), mathOnly, index + 1, row.id, row.content_hash]);
  }
  await assert.rejects(addFullTest(f, 'Full đề B', [mathOnly, paperId, paperId]), /Not published yet: MATH/);
  await f.pool.query("SELECT tsa_private.original_paper_publish($1,'MATH','test')", [mathOnly]);
  await assert.rejects(addFullTest(f, 'Full đề B', [mathOnly, mathOnly, paperId]), /Not published yet: READING/);
  await assert.rejects(addFullTest(f, 'B', [mathOnly, paperId, paperId]), /check constraint/);
  await assert.rejects(f.pool.query(`INSERT INTO tsa.original_paper_full_tests(id,name,math_paper_id,reading_paper_id,science_paper_id,created_by)
    VALUES(gen_random_uuid(),'Full đề hỏng',$1,$1,$2,'test')`, [mathOnly, paperId]), /needs a paper with each section/);

  const first = await addFullTest(f, 'Full đề 01', [paperId, paperId, paperId]);
  await assert.rejects(addFullTest(f, 'full ĐỀ 01', [mathOnly, paperId, paperId]), /this name is already open/);
  const second = await addFullTest(f, 'Full đề 02', [mathOnly, paperId, paperId]);
  await assert.rejects(addFullTest(f, 'Full đề 03', [mathOnly, paperId, paperId]), /these three papers is already open/);
  await assert.rejects(f.pool.query("UPDATE tsa.original_paper_full_tests SET name='Khác'"), /immutable|append/i);
  await assert.rejects(f.pool.query('DELETE FROM tsa.original_paper_full_tests'), /immutable|append/i);

  const papers = createPaperService({ examPool: f.examPool, identityService: f.identityService, createRate: rate });
  const rest = [...bySection.READING, ...bySection.SCIENCE].map((row) => row.id);
  assert.deepEqual((await papers.catalog(f.principals.studentA, 'FULL')).full.tests.map((item) => [item.fullTestId, item.papers.MATH]),
    [[first, 'Đề gốc thử nghiệm A'], [second, 'Đề gốc thử nghiệm B']]);
  const chosen = await papers.create(f.principals.studentA, randomUUID(), second, { scope: 'FULL' });
  assert.deepEqual(await formVersions(f, chosen.body.formId), [...reversed.map((row) => row.id), ...rest]);
  const other = await papers.create(f.principals.studentB, randomUUID(), first, { scope: 'FULL' });
  assert.deepEqual(await formVersions(f, other.body.formId), [...bySection.MATH.map((row) => row.id), ...rest]);
  assert.deepEqual((await papers.catalog(f.principals.studentA, 'FULL')).full.tests.map((item) => item.attemptCount), [0, 1]);
});

test('pre-made paper routes list papers, create attempts under CSRF and replay, and serve the full test through v6 only', { timeout: 300_000 }, async (t) => {
  const f = await createSimulationFixture({ mixed: true });
  let workerPool, runtime;
  t.after(async () => { await runtime?.close(); await workerPool?.end(); await f.close(); });
  await registerSectionTests(f);
  const { paperId, offerings } = await publishPaper(f);
  const fullTestId = await addFullTest(f, 'Full đề 01', [paperId, paperId, paperId]);
  workerPool = await grader(f);
  runtime = await createStudentRuntime({ identityPool: f.harness.authPool, examPool: f.examPool, workerPool,
    env: { NODE_ENV: 'test', LOCAL_SYNTHETIC_ONLY: 'true' }, port: 0, pollMilliseconds: 20, sweepBatchSize: 10,
    executorId: 'papers-http-test', leaseSeconds: 30, retrySeconds: 1, createRate: rate, saveRate: { user: rate, attempt: rate },
    enableClozeMatching: true, enableFullSimulation: true, enableOriginalPapers: true });
  assert.equal((await fetch(runtime.origin + '/api/v6/papers?scope=MATH')).status, 401);
  const a = browser(runtime.origin);
  await a.login('studentA');
  const listed = await a.fetchImpl('/api/v6/papers?scope=MATH');
  assert.equal(listed.status, 200);
  assert.deepEqual((await listed.json()).items.map((item) => item.offeringId), [offerings.MATH]);
  for (const query of ['scope=ALL', 'scope=MATH&scope=FULL', 'scope=MATH&extra=1', '']) {
    assert.equal((await a.fetchImpl('/api/v6/papers?' + query)).status, 422, query);
  }
  assert.doesNotMatch(JSON.stringify(await (await a.fetchImpl('/api/v6/papers?scope=FULL')).json()), /answerKey|explanation|questionVersionId|contentHash/);

  const mathPath = '/api/v6/papers/' + offerings.MATH + '/attempts';
  assert.equal((await a.post(mathPath, { scope: 'MATH' }, { csrf: false })).status, 403);
  assert.equal((await a.post('/api/v6/papers/full/attempts', { scope: 'MATH' })).status, 422);
  assert.equal((await a.post(mathPath, { scope: 'MATH', extra: true })).status, 422);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM tsa.attempts')).rows[0].n, 0, 'refused requests reserve nothing');
  const key = randomUUID();
  const created = await a.post(mathPath, { scope: 'MATH' }, { key });
  assert.equal(created.status, 201);
  const receipt = await created.json();
  assert.equal(receipt.scope, 'MATH');
  assert.deepEqual(await (await a.post(mathPath, { scope: 'MATH' }, { key })).json(), receipt, 'a repeated request replays its receipt');
  const changed = await a.post('/api/v6/papers/' + offerings.READING + '/attempts', { scope: 'READING' }, { key });
  assert.equal((await changed.json()).error.code, 'IDEMPOTENCY_CONFLICT');
  const fullPath = '/api/v6/papers/' + fullTestId + '/attempts';
  const busy = await a.post(fullPath, { scope: 'FULL' });
  assert.equal(busy.status, 409);
  assert.deepEqual((await busy.json()).error.details, { existingAttemptId: receipt.attemptId });

  // The section paper runs through the section-test routes.
  const sectionView = await a.fetchImpl('/api/v4/attempts/' + receipt.attemptId);
  assert.equal(sectionView.status, 200);
  assert.equal((await sectionView.json()).formMode, 'PUBLISHED_FIXED');
  assert.equal((await a.post('/api/v4/attempts/' + receipt.attemptId + '/start', {})).status, 200);
  assert.equal((await a.post('/api/v4/attempts/' + receipt.attemptId + '/submit', {})).status, 200);

  // The pre-made full test reads through v6; v5, which never serves a fixed form, refuses it without leaking anything.
  const retired = await a.post('/api/v6/papers/full/attempts', { scope: 'FULL' });
  assert.equal(retired.status, 410);
  assert.equal((await retired.json()).error.code, 'FORM_UNAVAILABLE');
  const full = await a.post(fullPath, { scope: 'FULL' });
  assert.equal(full.status, 201);
  const fullId = (await full.json()).attemptId;
  const fullView = await a.fetchImpl('/api/v6/attempts/' + fullId);
  assert.equal(fullView.status, 200);
  const fullBody = await fullView.json();
  assert.equal(fullBody.formMode, 'PUBLISHED_FIXED');
  assert.deepEqual(fullBody.sections.map((section) => section.count), [40, 20, 40]);
  assert.notEqual((await a.fetchImpl('/api/v5/attempts/' + fullId)).status, 200);
  const history = await (await a.fetchImpl('/api/v6/attempts?limit=20')).json();
  assert.deepEqual(history.items.map((item) => item.attemptId), [fullId]);

  // Another student sees the paper untaken and cannot read this student's attempts.
  const b = browser(runtime.origin);
  await b.login('studentB');
  assert.equal((await (await b.fetchImpl('/api/v6/papers?scope=MATH')).json()).items[0].attemptCount, 0);
  assert.equal((await b.fetchImpl('/api/v6/attempts/' + fullId)).status, 404);
});
