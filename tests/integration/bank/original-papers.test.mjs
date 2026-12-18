import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { paperConfirmation, parsePaperDefinitions, planPaperWrites, writePapers } from '../../../src/local/original-papers.mjs';
import { withTransaction } from '../../../src/modules/database/pool.mjs';
import { createAllocationFixture } from '../assembly/fixtures.mjs';

const HASH = `sha256:${'0'.repeat(64)}`;

test('original papers register append-only slots bound to approved versions and mark every gap', { timeout: 120_000 }, async (t) => {
  const fixture = await createAllocationFixture({ questionCount: 3, blueprintCount: 1 });
  t.after(() => fixture.close());
  const pool = fixture.pool;
  const versions = (await pool.query(`SELECT v.id, v.question_id, v.content_hash FROM tsa.question_versions v
    WHERE v.id = ANY($1::uuid[]) ORDER BY v.created_at, v.id`, [fixture.questions.map((question) => question.versionId)])).rows;
  assert.equal(versions.length, 3);
  // Exchange ids 1 and 2 are the first two questions; id 3 is the third question; 4-40 were never imported.
  for (const [index, version] of versions.entries()) {
    await pool.query(`INSERT INTO tsa_private.exchange_import_receipts
      (exchange_question_id, content_version, batch_id, question_id, question_version_id, document_hash, imported_by)
      VALUES ($1, 1, 'SRC-MATH-261299-A-P1', $2, $3, $4, $5)`,
    [`MATH-S261299A-${String(index + 1).padStart(6, '0')}`, version.question_id, version.id, HASH, randomUUID()]);
  }
  const papers = parsePaperDefinitions({ schemaVersion: 'original-papers/1', papers: [{ code: 'TEST-PAPER-1', name: 'Đề thử nghiệm',
    source: 'Nguồn thử nghiệm; không phải đề thi chính thức.', sections: { MATH: { prefix: 'MATH-S261299A-', first: 1 } } }] });

  const plan = await withTransaction(pool, (client) => planPaperWrites(client, papers));
  assert.equal(plan.problems.length, 0);
  assert.equal(paperConfirmation(plan), 'PAPERS 1 SLOTS 40');
  assert.deepEqual(plan.summary[0].sections.MATH.filled, 3);
  assert.equal(plan.summary[0].sections.MATH.gaps.length, 37);
  assert.ok(plan.summary[0].sections.MATH.gaps.every((gap) => gap.endsWith('MISSING')));
  assert.equal(await withTransaction(pool, (client) => writePapers(client, plan, 'test')), 40);

  const current = (await pool.query(`SELECT ordinal, question_version_id, gap_reason FROM tsa.original_paper_current_slots ORDER BY ordinal`)).rows;
  assert.equal(current.length, 40);
  assert.deepEqual(current.slice(0, 3).map((row) => row.question_version_id), versions.map((version) => version.id));
  assert.ok(current.slice(3).every((row) => row.question_version_id === null && row.gap_reason === 'MISSING'));

  // Re-planning writes nothing; a filled gap appends one row and the latest row wins.
  const again = await withTransaction(pool, (client) => planPaperWrites(client, papers));
  assert.deepEqual([again.papers.length, again.slots.length, again.unchanged], [0, 0, 40]);
  const paperId = (await pool.query("SELECT id FROM tsa.original_papers WHERE code = 'TEST-PAPER-1'")).rows[0].id;
  const extra = await fixture.createQuestion();
  const extraVersion = (await pool.query('SELECT id, question_id, content_hash FROM tsa.question_versions WHERE id = $1', [extra.versionId])).rows[0];
  await pool.query(`INSERT INTO tsa_private.exchange_import_receipts
    (exchange_question_id, content_version, batch_id, question_id, question_version_id, document_hash, imported_by)
    VALUES ('MATH-S261299A-000004', 1, 'SRC-MATH-261299-A-P1', $1, $2, $3, $4)`, [extraVersion.question_id, extraVersion.id, HASH, randomUUID()]);
  const filled = await withTransaction(pool, (client) => planPaperWrites(client, papers));
  assert.deepEqual(filled.slots.map((slot) => [slot.ordinal, slot.versionId, slot.gapReason]), [[4, extraVersion.id, null]]);
  await withTransaction(pool, (client) => writePapers(client, filled, 'test'));
  const slotFour = (await pool.query('SELECT question_version_id, gap_reason FROM tsa.original_paper_current_slots WHERE ordinal = 4')).rows[0];
  assert.deepEqual(slotFour, { question_version_id: extraVersion.id, gap_reason: null });
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM tsa.original_paper_slots WHERE ordinal = 4')).rows[0].n, 2);

  // The database refuses rows that break the registry's rules.
  const insertSlot = (values) => pool.query(`INSERT INTO tsa.original_paper_slots (id, paper_id, section, ordinal, source_number,
    question_version_id, content_hash, gap_reason, recorded_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'test')`, values);
  const first = versions[0];
  await assert.rejects(insertSlot([randomUUID(), paperId, 'MATH', 1, 1, first.id, HASH, null]), /does not match its question version/);
  await assert.rejects(insertSlot([randomUUID(), paperId, 'READING', 1, 41, null, null, 'MISSING']), /foreign key/);
  await assert.rejects(insertSlot([randomUUID(), paperId, 'MATH', 41, 41, null, null, 'MISSING']), /check constraint|beyond the section/);
  await assert.rejects(insertSlot([randomUUID(), paperId, 'MATH', 2, 2, first.id, first.content_hash, 'MISSING']), /check constraint/);
  await assert.rejects(insertSlot([randomUUID(), paperId, 'MATH', 2, 2, null, null, null]), /check constraint/);
  await assert.rejects(pool.query("UPDATE tsa.original_paper_slots SET recorded_by = 'other'"), /immutable|append-only|cannot/i);
  await assert.rejects(pool.query('DELETE FROM tsa.original_paper_slots'), /immutable|append-only|cannot/i);
  await assert.rejects(pool.query("UPDATE tsa.original_papers SET name = 'Đề khác'"), /immutable|append-only|cannot/i);
  await assert.rejects(pool.query("INSERT INTO tsa.original_paper_sections (paper_id, section, question_count) VALUES ($1, 'READING', 40)", [paperId]), /check constraint/);

  // A renamed paper is refused rather than overwritten.
  const renamed = parsePaperDefinitions({ schemaVersion: 'original-papers/1', papers: [{ code: 'TEST-PAPER-1', name: 'Đề đổi tên',
    source: 'Nguồn thử nghiệm; không phải đề thi chính thức.', sections: { MATH: { prefix: 'MATH-S261299A-', first: 1 } } }] });
  const refused = await withTransaction(pool, (client) => planPaperWrites(client, renamed));
  assert.equal(refused.problems.length, 1);
  assert.equal(refused.slots.length, 0);
});
