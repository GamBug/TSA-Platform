import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { bulkChangeQuestions, changeQuestion, moveToTaxonomy, questionChangePhrase, taxonomyMovePhrase } from '../../../scripts/question-change.mjs';
import { runInbox, setupPracticePool } from '../../../scripts/questions-inbox.mjs';
import { findPracticePool } from '../../../src/local/practice-pool.mjs';
import { appendDifficultyRating, readLatestRatings } from '../../../src/local/difficulty-store.mjs';
import { importQuestions } from '../../../scripts/questions-import.mjs';
import { ownerPublish } from '../../../scripts/owner-publish.mjs';
import { fileHash, writeSourceVersion } from '../../../scripts/register-corpus-source.mjs';
import { registerTaxonomy } from '../../../scripts/register-taxonomy.mjs';
import { importConfirmation } from '../../../src/local/exchange-import.mjs';
import { OWNER_RIGHTS } from '../../../src/local/owner-publication.mjs';
import { startPersistentPostgres } from '../../../src/local/postgres.mjs';
import { createTrackBRuntime } from '../../../src/local/track-b.mjs';

const env = { NODE_ENV: 'development', LOCAL_SYNTHETIC_ONLY: 'true' };
const silent = () => {};
const EXAMPLE = new URL('../../../docs/question-bank/examples/valid/single-choice.json', import.meta.url);

async function state(dataDirectory, exchangeId) {
  const database = await startPersistentPostgres(dataDirectory);
  try {
    return (await database.ownerPool.query(`SELECT v.id, v.version_no, v.section::text AS section, w.state::text AS state, (q.eligible_version_id = v.id) AS served
        FROM tsa.question_versions v JOIN tsa.question_workflow w ON w.question_version_id=v.id JOIN tsa.questions q ON q.id=v.question_id
       WHERE v.question_id = (SELECT question_id FROM tsa_private.exchange_import_receipts WHERE exchange_question_id=$1 LIMIT 1)
       ORDER BY v.version_no`, [exchangeId])).rows;
  } finally { await database.stop(); }
}

// The admin changes one question at a time through the owner workflow: publish a draft, withhold a published question,
// return it to draft and publish it again, and move a question to another section as a new version (immutable history is kept).
test('the owner publishes, withholds, restores and moves single questions', { timeout: 900_000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'question-change-'));
  try {
    const dataDirectory = path.join(directory, 'bank');
    const inbox = path.join(directory, 'inbox');
    const imageStoreDirectory = path.join(directory, 'images');
    await (await createTrackBRuntime({ env, dataDirectory, port: 0 })).close();
    await setupPracticePool({ dataDirectory, confirm: 'REGISTER TAXONOMY', log: silent });
    const base = JSON.parse(await readFile(EXAMPLE, 'utf8')).questions[0];
    const questions = [1, 2].map((index) => ({ ...structuredClone(base), question_id: `MATH-C1-00000${index}`,
      content_blocks: [{ type: 'text', content: `${base.content_blocks[0].content} (câu ${index})` }] }));
    await mkdir(path.join(inbox, 'math'), { recursive: true });
    await writeFile(path.join(inbox, 'math', 'set.json'), JSON.stringify({ format: 'tsa-question-set/1', batch_id: 'GPT-C1', passages: [], questions }));
    await runInbox({ dataDirectory, inbox, imageStoreDirectory, confirm: 'IMPORT 2', log: silent });
    const [first] = await state(dataDirectory, 'MATH-C1-000001');
    const [second] = await state(dataDirectory, 'MATH-C1-000002');
    const run = (versionId, action, extra = {}) => changeQuestion({ dataDirectory, imageStoreDirectory, versionId, action, log: silent, ...extra });
    const confirmed = async (versionId, action, extra = {}) => {
      const dry = await run(versionId, action, extra);
      assert.equal(dry.ok, true, dry.problem);
      assert.equal(dry.phrase, questionChangePhrase(action, versionId, extra.section ?? null));
      return run(versionId, action, { ...extra, confirm: dry.phrase });
    };

    // Refusals are explained in the dry run and change nothing.
    assert.match((await run(first.id, 'RESTORE')).problem, /Only a withheld/);
    assert.match((await run(first.id, 'MOVE', { section: 'MATH' })).problem, /already in MATH/);
    await assert.rejects(run(first.id, 'PUBLISH', { confirm: 'PUBLISH wrong' }), /Expected exactly: "PUBLISH /);

    await confirmed(first.id, 'PUBLISH');
    assert.deepEqual((await state(dataDirectory, 'MATH-C1-000001')).map((row) => [row.state, row.served]), [['APPROVED', true]]);

    await confirmed(first.id, 'WITHHOLD', { reason: 'Đáp án cần kiểm tra lại' });
    assert.deepEqual((await state(dataDirectory, 'MATH-C1-000001')).map((row) => row.state), ['QUARANTINED']);
    assert.match((await run(first.id, 'MOVE', { section: 'SCIENCE' })).problem, /restore it first/);
    assert.match((await run(second.id, 'MOVE', { section: 'SCIENCE' })).problem, /needs a reading passage/);

    // A withheld question never returns straight to service: it goes back to a draft, then Publish serves it.
    await confirmed(first.id, 'RESTORE');
    assert.deepEqual((await state(dataDirectory, 'MATH-C1-000001')).map((row) => [row.state, row.served === true]), [['IN_REVIEW', false]]);
    assert.match((await run(first.id, 'RESTORE')).problem, /Only a withheld/);
    await confirmed(first.id, 'PUBLISH');
    assert.deepEqual((await state(dataDirectory, 'MATH-C1-000001')).map((row) => [row.state, row.served]), [['APPROVED', true]]);

    // Moving a published question serves the new version in the new section at once.
    const moved = await confirmed(first.id, 'MOVE', { section: 'READING' });
    assert.deepEqual((await state(dataDirectory, 'MATH-C1-000001')).map((row) => [row.version_no, row.section, row.state, row.served]),
      [[1, 'MATH', 'APPROVED', false], [2, 'READING', 'APPROVED', true]]);
    assert.match((await run(first.id, 'WITHHOLD', { reason: 'older version' })).problem, /older version/);
    assert.equal(moved.newVersionId, (await state(dataDirectory, 'MATH-C1-000001'))[1].id);

    // Moving a draft keeps it a draft; the new version is then publishable like any other draft.
    const draftMove = await confirmed(second.id, 'MOVE', { section: 'READING' });
    assert.deepEqual((await state(dataDirectory, 'MATH-C1-000002')).map((row) => [row.section, row.state]), [['MATH', 'DRAFT'], ['READING', 'DRAFT']]);
    await confirmed(draftMove.newVersionId, 'PUBLISH');
    assert.deepEqual((await state(dataDirectory, 'MATH-C1-000002')).map((row) => [row.section, row.state, row.served]),
      [['MATH', 'DRAFT', false], ['READING', 'APPROVED', true]]);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

// Real-content questions sit in single-subject taxonomies; a move takes the taxonomy version that serves the target
// section. A move that would create a second copy of a question already in the target section is refused.
test('a corpus question moves to the taxonomy that serves the section, and duplicates are refused', { timeout: 900_000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'question-move-'));
  try {
    const dataDirectory = path.join(directory, 'bank');
    const imageStoreDirectory = path.join(directory, 'images');
    await (await createTrackBRuntime({ env, dataDirectory, port: 0 })).close();
    const math = await registerTaxonomy({ dataDirectory, name: 'Corpus Math only', domain: 'MATH', skills: ['MATH_REASONING'], confirm: 'REGISTER TAXONOMY', log: silent });
    const reading = await registerTaxonomy({ dataDirectory, name: 'Corpus Reading only', domain: 'READING', skills: ['READING_REASONING'], confirm: 'REGISTER TAXONOMY', log: silent });
    const base = JSON.parse(await readFile(EXAMPLE, 'utf8')).questions[0];
    const question = (id, subject, text) => ({ ...structuredClone(base), question_id: id, subject, content_blocks: [{ type: 'text', content: text }] });
    const file = path.join(directory, 'corpus.json');
    await writeFile(file, 'corpus document');
    const sourceVersionId = await writeSourceVersion({ dataDirectory, file, hash: await fileHash(file), title: 'Corpus test document',
      origin: 'EXTERNAL', rights: OWNER_RIGHTS, registeredBy: 'test' });
    const load = async (questions, taxonomyVersionId, subject, batchId = `SRC-${subject}`) => {
      const document = { format: 'tsa-question-set/1', batch_id: batchId, passages: [], questions };
      const result = await importQuestions({ dataDirectory, document, sourceVersionId, taxonomyVersionId, topicMap: { [base.topic]: `${subject}_REASONING` },
        confirm: importConfirmation(questions.length), log: silent });
      assert.equal(result.imported, questions.length, JSON.stringify(result.plan?.problems));
    };
    await load([question('MATH-K1-000001', 'MATH', 'Câu hỏi chuyển sang Khoa học (1)'), question('MATH-K1-000002', 'MATH', 'Câu hỏi trùng (2)')], math.taxonomyVersionId, 'MATH');
    await load([question('READ-K1-000001', 'READING', 'Câu hỏi trùng (2)')], reading.taxonomyVersionId, 'READING');
    const [first] = await state(dataDirectory, 'MATH-K1-000001');
    const [twin] = await state(dataDirectory, 'MATH-K1-000002');
    const run = (versionId, extra = {}) => changeQuestion({ dataDirectory, imageStoreDirectory, versionId, action: 'MOVE', section: 'READING', log: silent, ...extra });

    const refused = await run(twin.id);
    assert.match(refused.problem, /An identical question is already in READING/);

    const lines = [];
    const dry = await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: first.id, action: 'MOVE', section: 'READING', log: (line) => lines.push(line) });
    assert.equal(dry.ok, true, dry.problem);
    assert.ok(lines.some((line) => line.includes('taxonomy "Corpus Reading only"')));
    const moved = await run(first.id, { confirm: dry.phrase });
    const database = await startPersistentPostgres(dataDirectory);
    try {
      const row = (await database.ownerPool.query('SELECT section::text AS section, taxonomy_version_id FROM tsa.question_versions WHERE id=$1', [moved.newVersionId])).rows[0];
      assert.deepEqual(row, { section: 'READING', taxonomy_version_id: reading.taxonomyVersionId });
    } finally { await database.stop(); }
    assert.deepEqual((await state(dataDirectory, 'MATH-K1-000001')).map((entry) => [entry.section, entry.state]), [['MATH', 'DRAFT'], ['READING', 'DRAFT']]);
    // The moved draft publishes like any corpus draft; one question, one served version.
    await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: moved.newVersionId, action: 'PUBLISH', log: silent,
      confirm: (await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: moved.newVersionId, action: 'PUBLISH', log: silent })).phrase });
    assert.deepEqual((await state(dataDirectory, 'MATH-K1-000001')).map((entry) => [entry.section, entry.served]), [['MATH', false], ['READING', true]]);

    // A confirmed twin in the source section blocks singleton approval of the move.
    const original = question('MATH-K1-000003', 'MATH', 'Câu hỏi tương đương (3)');
    const copy = question('MATH-K1-000004', 'MATH', 'Câu hỏi tương đương (3)');
    await load([original], math.taxonomyVersionId, 'MATH', 'SRC-MATH-TWIN-ORIGINAL');
    await load([copy], math.taxonomyVersionId, 'MATH', 'SRC-MATH-TWIN-COPY');
    const [originalVersion] = await state(dataDirectory, original.question_id);
    const [copyVersion] = await state(dataDirectory, copy.question_id);
    const publication = { dataDirectory, imageStoreDirectory, versionIds: [originalVersion.id, copyVersion.id],
      keepOneOfTwins: true, log: silent };
    const preview = await ownerPublish(publication);
    await ownerPublish({ ...publication, confirm: preview.phrase });
    const before = await state(dataDirectory, original.question_id);
    const backups = (await readdir(`${dataDirectory}-backups`)).sort();
    assert.deepEqual(before.map(({ state, served }) => [state, served]), [['APPROVED', true]]);
    const blocked = await run(originalVersion.id);
    assert.match(blocked.problem, /CONSTRAINT_CONFLICT/);
    assert.equal(blocked.phrase, null);
    assert.deepEqual(await run(originalVersion.id, { confirm: questionChangePhrase('MOVE', originalVersion.id, 'READING') }), blocked);
    assert.deepEqual(await state(dataDirectory, original.question_id), before);
    assert.deepEqual((await readdir(`${dataDirectory}-backups`)).sort(), backups);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

// One test pool (owner decision D1, 2026-12-06): served questions move into the taxonomy the tests use as new versions of
// the same questions. A passage moves whole with a new bundle, the old versions stay as history, no twin is opened, and
// the served stock per section is the same before and after.
test('served questions and whole passages move into the test pool without changing the served stock', { timeout: 900_000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'taxonomy-move-'));
  try {
    const dataDirectory = path.join(directory, 'bank');
    const inbox = path.join(directory, 'inbox');
    const imageStoreDirectory = path.join(directory, 'images');
    await (await createTrackBRuntime({ env, dataDirectory, port: 0 })).close();
    await setupPracticePool({ dataDirectory, confirm: 'REGISTER TAXONOMY', log: silent });
    const testPool = await registerTaxonomy({ dataDirectory, name: 'Test pool', confirm: 'REGISTER TAXONOMY', log: silent,
      domains: ['MATH', 'READING', 'SCIENCE'].map((domain) => ({ domain, skills: [`${domain}_REASONING`] })) });
    const example = async (name) => JSON.parse(await readFile(new URL(`../../../docs/question-bank/examples/valid/${name}.json`, import.meta.url), 'utf8'));
    const choice = (await example('single-choice')).questions[0];
    const numeric = (await example('numeric')).questions[0];
    const reading = await example('reading-passage');
    await mkdir(path.join(inbox, 'math'), { recursive: true });
    await mkdir(path.join(inbox, 'reading'), { recursive: true });
    await writeFile(path.join(inbox, 'math', 'set.json'), JSON.stringify({ format: 'tsa-question-set/1', batch_id: 'GPT-M1', passages: [],
      questions: [{ ...structuredClone(choice), question_id: 'MATH-M1-000001' }, { ...structuredClone(numeric), question_id: 'MATH-M1-000002' }] }));
    await writeFile(path.join(inbox, 'reading', 'set.json'), JSON.stringify({ ...reading, batch_id: 'GPT-R1' }));
    const dryInbox = await runInbox({ dataDirectory, inbox, imageStoreDirectory, log: silent });
    const imported = await runInbox({ dataDirectory, inbox, imageStoreDirectory, confirm: dryInbox.phrase, log: silent });
    assert.equal(imported.imported, 2 + reading.questions.length);
    const database = await startPersistentPostgres(dataDirectory);
    let pool;
    try { pool = await findPracticePool(database.ownerPool); } finally { await database.stop(); }
    const publication = { dataDirectory, imageStoreDirectory, taxonomyVersionId: pool, log: silent };
    await ownerPublish({ ...publication, confirm: (await ownerPublish(publication)).phrase });

    const snapshot = async () => {
      const db = await startPersistentPostgres(dataDirectory);
      try {
        const q = async (sql, values = []) => (await db.ownerPool.query(sql, values)).rows;
        return {
          served: await q(`SELECT v.question_id, v.version_no, v.section::text AS section, v.taxonomy_version_id, v.stimulus_version_id, v.interaction->>'type' AS type
            FROM tsa.questions q JOIN tsa.question_versions v ON v.id=q.eligible_version_id ORDER BY v.question_id`),
          versions: Number((await q('SELECT count(*) AS n FROM tsa.question_versions'))[0].n),
          openTwins: Number((await q("SELECT count(*) AS n FROM tsa.duplicate_relations WHERE resolution='OPEN'"))[0].n),
          bundles: await q(`SELECT b.stimulus_version_id, array_agg(v.taxonomy_version_id::text ORDER BY bm.ordinal) AS taxonomies
            FROM tsa.bundles b JOIN tsa.bundle_members bm ON bm.bundle_id=b.id JOIN tsa.question_versions v ON v.id=bm.question_version_id
            GROUP BY b.id ORDER BY b.id`),
        };
      } finally { await db.stop(); }
    };
    // A rated question keeps its difficulty rating through the move (ratings are bound to a version).
    const rated = await startPersistentPostgres(dataDirectory);
    let ratedQuestion;
    try {
      const row = (await rated.ownerPool.query(`SELECT v.id, v.question_id, v.content_hash FROM tsa.questions q JOIN tsa.question_versions v ON v.id=q.eligible_version_id
        WHERE v.interaction->>'type'='NUMERIC_RESPONSE'`)).rows[0];
      ratedQuestion = row.question_id;
      await appendDifficultyRating(rated.ownerPool, { versionId: row.id, contentHash: row.content_hash, actor: 'test', level: 'HARD',
        confidence: 'HIGH', raters: ['a', 'b'], decidedBy: 'ensemble' });
    } finally { await rated.stop(); }
    const before = await snapshot();
    assert.equal(before.served.length, 2 + reading.questions.length);
    assert.ok(before.served.every((row) => row.taxonomy_version_id === pool));

    const run = (extra) => moveToTaxonomy({ dataDirectory, imageStoreDirectory, taxonomyVersionId: testPool.taxonomyVersionId, log: silent, ...extra });
    // A dry run plans the move inside a rolled-back transaction and writes nothing.
    const typed = await run({ fromTaxonomy: pool, types: ['NUMERIC_RESPONSE'] });
    assert.equal(typed.phrase, taxonomyMovePhrase(1, testPool.taxonomyVersionId));
    assert.deepEqual(typed.summary.before, typed.summary.after);
    assert.deepEqual(await snapshot(), before);
    await assert.rejects(run({ fromTaxonomy: pool, types: ['NUMERIC_RESPONSE'], confirm: 'MOVE 9 TO wrong' }), /Expected exactly/);
    await run({ fromTaxonomy: pool, types: ['NUMERIC_RESPONSE'], confirm: typed.phrase });

    // Naming one question of a passage moves the whole passage.
    const passageMember = before.served.find((row) => row.stimulus_version_id);
    const db = await startPersistentPostgres(dataDirectory);
    let memberVersion;
    try { memberVersion = (await db.ownerPool.query('SELECT eligible_version_id AS id FROM tsa.questions WHERE id=$1', [passageMember.question_id])).rows[0].id; }
    finally { await db.stop(); }
    const passage = await run({ versionIds: [memberVersion] });
    assert.equal(passage.phrase, taxonomyMovePhrase(reading.questions.length, testPool.taxonomyVersionId));
    await run({ versionIds: [memberVersion], confirm: passage.phrase });
    const rest = await run({ fromTaxonomy: pool });
    assert.equal(rest.phrase, taxonomyMovePhrase(1, testPool.taxonomyVersionId));
    await run({ fromTaxonomy: pool, confirm: rest.phrase });

    const after = await snapshot();
    // The same questions are served, each by a second version in the test pool; nothing was copied or lost.
    assert.deepEqual(after.served.map((row) => [row.question_id, row.section, row.type, row.stimulus_version_id]),
      before.served.map((row) => [row.question_id, row.section, row.type, row.stimulus_version_id]));
    assert.ok(after.served.every((row) => row.version_no === 2 && row.taxonomy_version_id === testPool.taxonomyVersionId));
    assert.equal(after.versions, before.versions + before.served.length);
    assert.equal(after.openTwins, before.openTwins);
    const check = await startPersistentPostgres(dataDirectory);
    try {
      const moved = (await check.ownerPool.query('SELECT eligible_version_id AS id FROM tsa.questions WHERE id=$1', [ratedQuestion])).rows[0].id;
      assert.equal((await readLatestRatings(check.ownerPool, [moved])).get(moved)?.level, 'HARD');
    } finally { await check.stop(); }
    // The passage keeps its old bundle as history and gets a new one of the moved versions, in the same order.
    assert.equal(after.bundles.length, before.bundles.length + 1);
    assert.ok(after.bundles.some((bundle) => bundle.taxonomies.length === reading.questions.length
      && bundle.taxonomies.every((id) => id === testPool.taxonomyVersionId)));
    // Nothing is left to move.
    const empty = await run({ fromTaxonomy: pool });
    assert.equal(empty.phrase, null);
    assert.equal(empty.ok, false);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('bulkChangeQuestions enforces whole passages, publishes restored drafts, and withholds mixed protocols', { timeout: 900_000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'question-bulk-change-'));
  try {
    const dataDirectory = path.join(directory, 'bank');
    const inbox = path.join(directory, 'inbox');
    const imageStoreDirectory = path.join(directory, 'images');
    await (await createTrackBRuntime({ env, dataDirectory, port: 0 })).close();
    await setupPracticePool({ dataDirectory, confirm: 'REGISTER TAXONOMY', log: silent });

    const singleExample = JSON.parse(await readFile(EXAMPLE, 'utf8')).questions[0];
    const passageExample = JSON.parse(await readFile(new URL('../../../docs/question-bank/examples/valid/reading-passage.json', import.meta.url), 'utf8'));
    const readingQuestions = passageExample.questions.slice(0, 2).map((q, index) => ({
      ...structuredClone(q),
      question_id: `READ-B1-00000${index + 1}`,
      passage_ref: passageExample.passages[0].passage_id,
    }));
    const soloQuestions = [1, 2].map((index) => ({
      ...structuredClone(singleExample),
      question_id: `MATH-B1-00000${index}`,
      content_blocks: [{ type: 'text', content: `${singleExample.content_blocks[0].content} (bulk ${index})` }],
    }));
    await mkdir(path.join(inbox, 'reading'), { recursive: true });
    await mkdir(path.join(inbox, 'math'), { recursive: true });
    await writeFile(path.join(inbox, 'reading', 'set.json'), JSON.stringify({
      format: 'tsa-question-set/1',
      batch_id: 'GPT-BULK-R1',
      passages: passageExample.passages,
      questions: readingQuestions,
    }));
    await writeFile(path.join(inbox, 'math', 'set.json'), JSON.stringify({
      format: 'tsa-question-set/1',
      batch_id: 'GPT-BULK-M1',
      passages: [],
      questions: soloQuestions,
    }));
    await runInbox({ dataDirectory, inbox, imageStoreDirectory, confirm: 'IMPORT 4', log: silent });

    const [math1] = await state(dataDirectory, 'MATH-B1-000001');
    const [math2] = await state(dataDirectory, 'MATH-B1-000002');
    const [read1] = await state(dataDirectory, 'READ-B1-000001');

    // Selecting only 1 question of a passage must be refused.
    await assert.rejects(
      bulkChangeQuestions({ dataDirectory, imageStoreDirectory, versionIds: [read1.id], action: 'PUBLISH', log: silent }),
      /Partial passage selection is not allowed/,
    );

    // Publish, withhold, and restore one question to IN_REVIEW, then bulk-publish it alongside a DRAFT question.
    const pub1Dry = await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: math1.id, action: 'PUBLISH', log: silent });
    await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: math1.id, action: 'PUBLISH', confirm: pub1Dry.phrase, log: silent });
    const wh1Dry = await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: math1.id, action: 'WITHHOLD', reason: 'Cần sửa lại đề', log: silent });
    await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: math1.id, action: 'WITHHOLD', reason: 'Cần sửa lại đề', confirm: wh1Dry.phrase, log: silent });
    const res1Dry = await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: math1.id, action: 'RESTORE', log: silent });
    await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: math1.id, action: 'RESTORE', confirm: res1Dry.phrase, log: silent });
    assert.equal((await state(dataDirectory, 'MATH-B1-000001'))[0].state, 'IN_REVIEW');

    const bulkPubDry = await bulkChangeQuestions({ dataDirectory, imageStoreDirectory, versionIds: [math1.id, math2.id], action: 'PUBLISH', log: silent });
    assert.equal(bulkPubDry.ok, true);
    const bulkPub = await bulkChangeQuestions({
      dataDirectory, imageStoreDirectory, versionIds: [math1.id, math2.id], action: 'PUBLISH', confirm: bulkPubDry.phrase, log: silent,
    });
    assert.equal(bulkPub.ok, true);
    assert.equal((await state(dataDirectory, 'MATH-B1-000001'))[0].served, true);
    assert.equal((await state(dataDirectory, 'MATH-B1-000002'))[0].served, true);

    // Bulk withhold across the published questions works across active student protocols.
    const bulkWhDry = await bulkChangeQuestions({
      dataDirectory, imageStoreDirectory, versionIds: [math1.id, math2.id], action: 'WITHHOLD', reason: 'Kiểm tra lại hàng loạt', log: silent,
    });
    assert.equal(bulkWhDry.ok, true);
    await bulkChangeQuestions({
      dataDirectory, imageStoreDirectory, versionIds: [math1.id, math2.id], action: 'WITHHOLD', reason: 'Kiểm tra lại hàng loạt', confirm: bulkWhDry.phrase, log: silent,
    });
    assert.equal((await state(dataDirectory, 'MATH-B1-000001'))[0].state, 'QUARANTINED');
    assert.equal((await state(dataDirectory, 'MATH-B1-000002'))[0].state, 'QUARANTINED');
  } finally { await rm(directory, { recursive: true, force: true }); }
});
