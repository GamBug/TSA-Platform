import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  applyExplanationBackfill,
  explainConfirmationPhrase,
  generateExplanationDrafts,
  listMissingExplanations,
  servedAnswerKeyDigest,
} from '../../../src/local/explanation-backfill.mjs';
import { appendDifficultyRating, readLatestRatings } from '../../../src/local/difficulty-store.mjs';
import { runInbox, setupPracticePool } from '../../../scripts/questions-inbox.mjs';
import { changeQuestion, questionChangePhrase } from '../../../scripts/question-change.mjs';
import { ownerPublish } from '../../../scripts/owner-publish.mjs';
import { startPersistentPostgres } from '../../../src/local/postgres.mjs';
import { createTrackBRuntime } from '../../../src/local/track-b.mjs';
import { withTransaction } from '../../../src/modules/database/pool.mjs';

const env = { NODE_ENV: 'development', LOCAL_SYNTHETIC_ONLY: 'true' };
const silent = () => {};
const SINGLE_EXAMPLE = new URL('../../../docs/question-bank/examples/valid/single-choice.json', import.meta.url);
const PASSAGE_EXAMPLE = new URL('../../../docs/question-bank/examples/valid/reading-passage.json', import.meta.url);

test('CONTENT-105 explanation backfill generates, blind-reviews, and applies standalone + whole-passage versions without changing answer keys or ratings', { timeout: 180_000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'explain-backfill-'));
  try {
    const dataDirectory = path.join(dir, 'bank');
    const inbox = path.join(dir, 'inbox');
    const imageStoreDirectory = path.join(dir, 'images');
    const stateFile = path.join(dir, 'state', 'backfill.json');

    await (await createTrackBRuntime({ env, dataDirectory, port: 0 })).close();
    await setupPracticePool({ dataDirectory, confirm: 'REGISTER TAXONOMY', log: silent });

    const singleBase = JSON.parse(await readFile(SINGLE_EXAMPLE, 'utf8')).questions[0];
    const standaloneQuestions = [1, 2].map((i) => ({
      ...structuredClone(singleBase),
      question_id: `MATH-EB-00000${i}`,
      content_blocks: [{ type: 'text', content: `${singleBase.content_blocks[0].content} (bài ${i})` }],
      explanation: [{ type: 'text', content: 'No explanation retained in the source capture. Owner review required.' }],
    }));
    await mkdir(path.join(inbox, 'math'), { recursive: true });
    await writeFile(
      path.join(inbox, 'math', 'standalone.json'),
      JSON.stringify({ format: 'tsa-question-set/1', batch_id: 'GPT-EB1', passages: [], questions: standaloneQuestions }),
    );

    const passageDoc = JSON.parse(await readFile(PASSAGE_EXAMPLE, 'utf8'));
    const passageQuestions = passageDoc.questions.map((q, idx) => ({
      ...q,
      question_id: `READ-EB-00000${idx + 1}`,
      explanation: [{ type: 'text', content: 'No explanation retained in the source capture. Owner review required.' }],
    }));
    await mkdir(path.join(inbox, 'reading'), { recursive: true });
    await writeFile(
      path.join(inbox, 'reading', 'passage.json'),
      JSON.stringify({ format: 'tsa-question-set/1', batch_id: 'GPT-EB2', passages: passageDoc.passages, questions: passageQuestions }),
    );

    const totalImported = standaloneQuestions.length + passageQuestions.length;
    await runInbox({ dataDirectory, inbox, imageStoreDirectory, confirm: `IMPORT ${totalImported}`, log: silent });

    // Publish all imported questions (standalone via changeQuestion, passage via ownerPublish).
    let versions;
    let db = await startPersistentPostgres(dataDirectory);
    try {
      versions = (await db.ownerPool.query(
        'SELECT id, section::text AS section, stimulus_version_id, content_hash FROM tsa.question_versions ORDER BY section, id',
      )).rows;
    } finally {
      await db.stop();
    }
    const standaloneIds = versions.filter((v) => !v.stimulus_version_id).map((v) => v.id);
    for (const id of standaloneIds) {
      await changeQuestion({ dataDirectory, imageStoreDirectory, versionId: id, action: 'PUBLISH', confirm: questionChangePhrase('PUBLISH', id), log: silent });
    }
    const passagePreview = await ownerPublish({ dataDirectory, imageStoreDirectory, log: silent });
    assert.ok(passagePreview.phrase);
    await ownerPublish({ dataDirectory, imageStoreDirectory, confirm: passagePreview.phrase, log: silent });

    // Attach AI difficulty ratings to all served versions and capture initial key digest.
    let beforeKeys;
    let missingBefore;
    db = await startPersistentPostgres(dataDirectory);
    try {
      await withTransaction(db.ownerPool, async (client) => {
        for (const v of versions) {
          await appendDifficultyRating(client, {
            versionId: v.id,
            contentHash: v.content_hash,
            actor: 'test:explain-backfill',
            level: 'MEDIUM',
            confidence: 'HIGH',
            decidedBy: 'ensemble',
            raters: [
              { role: 'A', rater: 'test-a', level: 'M2' },
              { role: 'B', rater: 'test-b', level: 'M2' },
            ],
          });
        }
        beforeKeys = await servedAnswerKeyDigest(client);
        missingBefore = await listMissingExplanations(client);
      });
    } finally {
      await db.stop();
    }
    assert.equal(missingBefore.length, totalImported);

    // Fake writer & blind reviewer: reject the second standalone question, PASS all others (including passage questions).
    const rejectedId = standaloneIds[1];
    const fakeRunAgent = async ({ provider, prompt }) => {
      if (provider === 'agy') {
        const marker = prompt.indexOf('Dữ liệu câu hỏi:\n');
        const items = JSON.parse(prompt.slice(marker + 'Dữ liệu câu hỏi:\n'.length));
        return {
          ok: true,
          text: JSON.stringify({
            items: items.map((item) => ({
              versionId: item.versionId,
              explanation: [{
                type: 'text',
                text: `Lời giải chi tiết bằng tiếng Việt cho câu hỏi thuộc phần ${item.section}: phân tích từng bước theo dữ kiện đã cho để suy ra đáp án chính xác.`,
              }],
            })),
          }),
          figures: [],
        };
      }
      const marker = prompt.indexOf('Items:\n');
      const items = JSON.parse(prompt.slice(marker + 'Items:\n'.length));
      return {
        ok: true,
        text: JSON.stringify({
          reviews: items.map((item) => ({
            versionId: item.versionId,
            verdict: item.versionId === rejectedId ? 'REJECT' : 'PASS',
            agreesWithKey: item.versionId !== rejectedId,
            reason: item.versionId === rejectedId ? 'Simulated blind review mismatch' : 'Consistent with key',
          })),
        }),
        figures: [],
      };
    };

    const gen = await generateExplanationDrafts({
      dataDirectory,
      stateFile,
      limit: totalImported,
      batchSize: 4,
      writer: { provider: 'agy', model: 'fake' },
      reviewer: { provider: 'claude', model: 'fake' },
      runAgent: fakeRunAgent,
      log: silent,
    });
    assert.equal(gen.processed, totalImported);
    assert.equal(gen.ready, totalImported - 1);
    assert.equal(gen.rejected, 1);

    // Dry run applies nothing and returns the exact confirmation phrase.
    const dry = await applyExplanationBackfill({ dataDirectory, stateFile, imageStoreDirectory, log: silent });
    assert.equal(dry.ok, true);
    assert.equal(dry.applied, 0);
    assert.equal(dry.phrase, explainConfirmationPhrase(totalImported - 1));

    // Confirm applies standalone + whole-passage versions, carries ratings, and preserves 100% of keys and bundles.
    const applied = await applyExplanationBackfill({
      dataDirectory,
      stateFile,
      imageStoreDirectory,
      confirm: dry.phrase,
      log: silent,
    });
    assert.equal(applied.ok, true);
    assert.equal(applied.applied, totalImported - 1);

    db = await startPersistentPostgres(dataDirectory);
    try {
      await withTransaction(db.ownerPool, async (client) => {
        const afterKeys = await servedAnswerKeyDigest(client);
        assert.deepEqual(afterKeys, beforeKeys, 'every published answer key must remain 100% unchanged');

        const missingAfter = await listMissingExplanations(client);
        assert.equal(missingAfter.length, 1, 'only the blind-review-rejected question should still lack an explanation');
        assert.equal(missingAfter[0].version_id, rejectedId);

        const servedNow = (await client.query(`
          SELECT v.id, v.stimulus_version_id FROM tsa.questions q
          JOIN tsa.question_versions v ON v.id = q.eligible_version_id
        `)).rows;
        const ratingsAfter = await readLatestRatings(client, servedNow.map((r) => r.id));
        assert.equal(ratingsAfter.size, totalImported, 'all difficulty ratings must be carried over to the new versions');

        // Confirm the passage bundle was recreated cleanly for the new served passage versions.
        const passageServedIds = servedNow.filter((r) => r.stimulus_version_id).map((r) => r.id);
        const bundleCount = (await client.query(`
          SELECT count(*)::integer AS n FROM tsa.bundles b
          WHERE (SELECT count(*) FROM tsa.bundle_members bm WHERE bm.bundle_id = b.id AND bm.question_version_id = ANY($1::uuid[])) = $2
        `, [passageServedIds, passageServedIds.length])).rows[0].n;
        assert.equal(bundleCount, 1, 're-bundled passage must hold all newly served passage versions');
      });
    } finally {
      await db.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('CONTENT-105 explanation backfill applies to confirmed exact twins in a multi-member equivalence group', { timeout: 180_000 }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'explain-backfill-twins-'));
  try {
    const dataDirectory = path.join(dir, 'bank');
    const inbox = path.join(dir, 'inbox');
    const imageStoreDirectory = path.join(dir, 'images');
    const stateFile = path.join(dir, 'state', 'backfill.json');

    await (await createTrackBRuntime({ env, dataDirectory, port: 0 })).close();
    await setupPracticePool({ dataDirectory, confirm: 'REGISTER TAXONOMY', log: silent });

    const singleBase = JSON.parse(await readFile(SINGLE_EXAMPLE, 'utf8')).questions[0];
    const mkQuestion = (questionId, suffix) => ({
      ...structuredClone(singleBase),
      question_id: questionId,
      content_blocks: [{ type: 'text', content: `${singleBase.content_blocks[0].content} ${suffix}` }],
      explanation: [{ type: 'text', content: 'No explanation retained in the source capture. Owner review required.' }],
    });
    // Two exact twins (identical content, hence identical duplicate fingerprint) plus one unique question.
    // The inbox validator rejects identical prompts within one run, so the twins arrive in sequential runs.
    const writeInboxFile = async (name, questions) => {
      await mkdir(path.join(inbox, 'math'), { recursive: true });
      await writeFile(
        path.join(inbox, 'math', name),
        JSON.stringify({ format: 'tsa-question-set/1', batch_id: `GPT-EB-${name}`, passages: [], questions }),
      );
    };
    await writeInboxFile('twins-a.json', [
      mkQuestion('MATH-EB-90001', '(bài twin)'),
      mkQuestion('MATH-EB-90003', '(bài duy nhất)'),
    ]);
    await runInbox({ dataDirectory, inbox, imageStoreDirectory, confirm: 'IMPORT 2', log: silent });
    await writeInboxFile('twins-b.json', [mkQuestion('MATH-EB-90002', '(bài twin)')]);
    await runInbox({ dataDirectory, inbox, imageStoreDirectory, confirm: 'IMPORT 1', log: silent });

    let db = await startPersistentPostgres(dataDirectory);
    let versionIds;
    try {
      versionIds = (await db.ownerPool.query(
        'SELECT id, question_id FROM tsa.question_versions ORDER BY id',
      )).rows;
    } finally {
      await db.stop();
    }
    assert.equal(versionIds.length, 3);

    const preview = await ownerPublish({
      dataDirectory, imageStoreDirectory, versionIds: versionIds.map((row) => row.id), keepOneOfTwins: true, log: silent,
    });
    assert.ok(preview.phrase);
    await ownerPublish({
      dataDirectory, imageStoreDirectory, versionIds: versionIds.map((row) => row.id),
      keepOneOfTwins: true, confirm: preview.phrase, log: silent,
    });

    let beforeKeys;
    db = await startPersistentPostgres(dataDirectory);
    try {
      beforeKeys = await withTransaction(db.ownerPool, (client) => servedAnswerKeyDigest(client));
    } finally {
      await db.stop();
    }

    const fakeRunAgent = async ({ provider, prompt }) => {
      if (provider === 'agy') {
        const marker = prompt.indexOf('Dữ liệu câu hỏi:\n');
        const items = JSON.parse(prompt.slice(marker + 'Dữ liệu câu hỏi:\n'.length));
        return {
          ok: true,
          text: JSON.stringify({
            items: items.map((item) => ({
              versionId: item.versionId,
              explanation: [{
                type: 'text',
                text: 'Lời giải chi tiết bằng tiếng Việt cho câu hỏi: phân tích từng bước theo dữ kiện đã cho để suy ra đáp án chính xác.',
              }],
            })),
          }),
          figures: [],
        };
      }
      const marker = prompt.indexOf('Items:\n');
      const items = JSON.parse(prompt.slice(marker + 'Items:\n'.length));
      return {
        ok: true,
        text: JSON.stringify({
          reviews: items.map((item) => ({ versionId: item.versionId, verdict: 'PASS', agreesWithKey: true, reason: 'Consistent with key' })),
        }),
        figures: [],
      };
    };

    const gen = await generateExplanationDrafts({
      dataDirectory,
      stateFile,
      limit: 3,
      batchSize: 5,
      writer: { provider: 'agy', model: 'fake' },
      reviewer: { provider: 'claude', model: 'fake' },
      runAgent: fakeRunAgent,
      log: silent,
    });
    assert.equal(gen.ready, 3);

    const dry = await applyExplanationBackfill({ dataDirectory, stateFile, imageStoreDirectory, log: silent });
    assert.equal(dry.applied, 0);
    const applied = await applyExplanationBackfill({
      dataDirectory, stateFile, imageStoreDirectory, confirm: dry.phrase, log: silent,
    });
    assert.equal(applied.ok, true);
    assert.equal(applied.applied, 3, 'both twins and the unique question must receive explanations');

    db = await startPersistentPostgres(dataDirectory);
    try {
      await withTransaction(db.ownerPool, async (client) => {
        assert.deepEqual(await servedAnswerKeyDigest(client), beforeKeys);
        assert.equal((await listMissingExplanations(client)).length, 0);
        const groups = (await client.query(`
          SELECT m.question_id, m.group_id FROM tsa.duplicate_group_members m
          WHERE m.question_id = ANY($1::uuid[])`, [versionIds.map((row) => row.question_id)])).rows;
        assert.equal(groups.length, 3);
        const byGroup = new Map();
        for (const row of groups) byGroup.set(row.group_id, [...(byGroup.get(row.group_id) ?? []), row.question_id]);
        const sizes = [...byGroup.values()].map((members) => members.length).sort();
        assert.deepEqual(sizes, [1, 2], 'the twin pair shares one canonical group and the unique question stays separate');
      });
    } finally {
      await db.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
