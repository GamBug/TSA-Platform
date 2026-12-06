// Difficulty ratings in the Bank: stored as PASS validation records that never block publication, the latest row
// wins, and a corrected question starts unrated.
import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { applyCorrections } from '../../../scripts/bank-correct.mjs';
import { effectiveDifficulty } from '../../../src/local/admin/difficulty-rating.mjs';
import { readBankSnapshot } from '../../../src/local/admin/admin-bank.mjs';
import { appendDifficultyRating, readLatestRatings } from '../../../src/local/difficulty-store.mjs';
import { startPersistentPostgres } from '../../../src/local/postgres.mjs';
import { assertPublicationChecks, loadWorkflowTarget } from '../../../src/modules/bank/publication-gates.mjs';
import { withTransaction } from '../../../src/modules/database/pool.mjs';
import { buildPublishedBank, choice, silent, text } from './published-bank-fixture.mjs';

const ensemble = (level, confidence = 'HIGH') => ({ level, confidence, decidedBy: 'ensemble', actor: 'test',
  raters: [{ role: 'A', rater: 'claude:sonnet:medium', level: 'M2' }, { role: 'B', rater: 'codex::medium', level: 'M2' }] });
const hashOf = async (pool, id) => (await pool.query('SELECT content_hash FROM tsa.question_versions WHERE id=$1', [id])).rows[0].content_hash;
const ROLLBACK = Symbol('rollback');

test('difficulty ratings are PASS records that never block publication; the latest wins; a correction starts unrated', { timeout: 240_000 }, async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-difficulty-store-'));
  await chmod(root, 0o700);
  t.after(() => rm(root, { recursive: true, force: true }));
  const dataDirectory = path.join(root, 'bank');
  // Ratings are written while the versions are still IN_REVIEW: the owner's approval (every publication check) must pass.
  const versions = await buildPublishedBank(dataDirectory, [choice('Rated stem', 'a'), choice('Control stem', 'b')], {
    beforeApprove: async (pool, ids) => withTransaction(pool, async (client) => {
      const contentHash = await hashOf(client, ids[0]);
      await appendDifficultyRating(client, { versionId: ids[0], contentHash, ...ensemble('EASY', 'MEDIUM') });
      await appendDifficultyRating(client, { versionId: ids[0], contentHash, ...ensemble('HARD') });
    }),
  });
  const [rated, control] = versions;

  let database = await startPersistentPostgres(dataDirectory);
  try {
    const pool = database.ownerPool;
    const rows = (await pool.query("SELECT outcome::text, kind, validator_version FROM tsa.validation_runs WHERE kind='DIFFICULTY_RATING'")).rows;
    assert.deepEqual(rows, [1, 2].map(() => ({ outcome: 'PASS', kind: 'DIFFICULTY_RATING', validator_version: 'difficulty-ensemble/1' })));
    assert.equal((await pool.query('SELECT bool_and(tsa.bank_question_selection_allowed(id)) AS ok FROM unnest($1::uuid[]) id', [versions])).rows[0].ok, true);
    const latest = await readLatestRatings(pool);
    assert.deepEqual([...latest.keys()], [rated]);
    assert.equal(latest.get(rated).level, 'HARD', 'the latest row wins');
    assert.equal(latest.get(rated).confidence, 'HIGH');
    assert.deepEqual(effectiveDifficulty(latest.get(rated), 'EASY').level, 'HARD');

    // Control: the gate this test relies on does refuse a version with a non-PASS validation run; a rating never is one.
    const gate = (id, extra) => withTransaction(pool, async (client) => {
      if (extra) await client.query(`INSERT INTO tsa.validation_runs (id,question_version_id,input_hash,validator_version,kind,outcome,evidence,actor)
        VALUES (gen_random_uuid(),$1,$2,'control/1','CONTROL','FAIL','{}'::jsonb,'test')`, [id, await hashOf(client, id)]);
      await assertPublicationChecks(client, await loadWorkflowTarget(client, id));
      throw ROLLBACK;
    }).catch((error) => (error === ROLLBACK ? 'passed' : error));
    assert.equal(await gate(rated, false), 'passed');
    const refused = await gate(control, true);
    assert.equal(refused.code ?? refused.message, 'VALIDATION_ERROR');
    await assert.rejects(withTransaction(pool, (client) => appendDifficultyRating(client, { versionId: rated, contentHash: `sha256:${'0'.repeat(64)}`, ...ensemble('EASY') })),
      /foreign key|violates/, 'a rating is bound to the version\'s own content');
    await assert.rejects(appendDifficultyRating(pool, { versionId: rated, contentHash: 'x', ...ensemble('EASY'), raters: [] }), /two raters/);
    await assert.rejects(appendDifficultyRating(pool, { versionId: rated, contentHash: 'x', level: 'HARD', confidence: 'HIGH', decidedBy: 'owner', actor: 't' }), /OWNER/);
    // The admin snapshot carries the rating and the effective difficulty.
    const snapshot = await readBankSnapshot(pool);
    assert.equal(snapshot.detail(rated).rating.level, 'HARD');
    assert.deepEqual(snapshot.detail(rated).effectiveDifficulty, { level: 'HARD', source: 'AI', confidence: 'HIGH' });
    assert.equal(snapshot.detail(control).rating, null);
    assert.deepEqual(snapshot.detail(control).effectiveDifficulty, { level: 'EASY', source: 'AUTHOR', confidence: null });
    const hidden = await readBankSnapshot(pool, { hideRatingsOf: new Set([rated]) });
    assert.equal(hidden.detail(rated).rating, null, 'gold questions hide their rating until the labels exist');
    assert.equal(hidden.detail(rated).effectiveDifficulty.source, 'AUTHOR');
  } finally { await database.stop(); }

  // A correction makes a new version (new content): it starts unrated and falls back to the author's target.
  const applied = await applyCorrections({ dataDirectory, log: silent, confirm: 'CORRECT 1', spec: { reason: 'Independent verification of the rated fixture item.',
    items: [{ versionId: rated, action: 'REVISE', classification: 'INCORRECT_ANSWER_KEY', note: 'The key was wrong.',
      changes: { answerKey: { type: 'SINGLE_CHOICE', optionId: 'b' }, explanation: text('Corrected private explanation.') } }] } });
  const corrected = applied.revisions[0].to;
  database = await startPersistentPostgres(dataDirectory);
  try {
    const latest = await readLatestRatings(database.ownerPool, [rated, corrected]);
    assert.equal(latest.has(corrected), false);
    assert.equal(latest.get(rated).level, 'HARD', 'the old version keeps its own rating');
    assert.deepEqual(effectiveDifficulty(latest.get(corrected), 'EASY'), { level: 'EASY', source: 'AUTHOR', confidence: null });
  } finally { await database.stop(); }
});
