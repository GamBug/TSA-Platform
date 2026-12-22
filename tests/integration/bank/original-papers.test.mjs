import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { fullTestConfirmation, paperActionConfirmation, paperConfirmation, parseFullTestAction, parsePaperAction, parsePaperDefinitions,
  planPaperWrites, readFullTests, readPaperStatus, runFullTestAction, runPaperAction, writePapers } from '../../../src/local/original-papers.mjs';
import { withTransaction } from '../../../src/modules/database/pool.mjs';
import { createAllocationFixture } from '../assembly/fixtures.mjs';
import { createSimulationFixture } from '../student-runtime/simulation-fixture.mjs';
import { readBankSnapshot } from '../../../src/local/admin/admin-bank.mjs';
import { exportSnapshot, restoreSnapshot } from '../../../src/local/admin/shared-bank.mjs';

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

test('the owner fills a gap with a substitute, publishes the section and withdraws it, each through the database checks', { timeout: 120_000 }, async (t) => {
  const f = await createSimulationFixture();
  t.after(() => f.close());
  const reading = (await f.pool.query(`SELECT id, question_id, content_hash FROM tsa.question_versions
    WHERE id = ANY($1::uuid[]) AND section = 'READING' ORDER BY id`, [f.questions.map((question) => question.versionId)])).rows;
  assert.equal(reading.length, 20);
  const paperId = randomUUID();
  await f.pool.query(`INSERT INTO tsa.original_papers(id,code,name,source_label,created_by)
    VALUES($1,'OWNER-PAPER-1','Đề của chủ dự án','Nguồn thử nghiệm; không phải đề thi chính thức.','test')`, [paperId]);
  await f.pool.query(`INSERT INTO tsa.original_paper_sections(paper_id,section,question_count) VALUES($1,'READING',20)`, [paperId]);
  for (let ordinal = 1; ordinal <= 19; ordinal += 1) {
    await f.pool.query(`INSERT INTO tsa.original_paper_slots(id,paper_id,section,ordinal,source_number,question_version_id,content_hash,recorded_by)
      VALUES($1,$2,'READING',$3,$3,$4,$5,'test')`, [randomUUID(), paperId, ordinal, reading[ordinal - 1].id, reading[ordinal - 1].content_hash]);
  }
  // Registration records every ordinal; the original paper's question 20 is missing.
  await f.pool.query(`INSERT INTO tsa.original_paper_slots(id,paper_id,section,ordinal,source_number,gap_reason,recorded_by)
    VALUES($1,$2,'READING',20,20,'MISSING','test')`, [randomUUID(), paperId]);
  const statusOf = async () => (await withTransaction(f.pool, (client) => readPaperStatus(client, 'OWNER-PAPER-1')))[0];
  assert.deepEqual(await statusOf(), { code: 'OWNER-PAPER-1', name: 'Đề của chủ dự án', section: 'READING', questionCount: 20,
    gaps: [20], substitutes: 0, unusable: [], offeringId: null, publishedAt: null });

  const action = (input) => parsePaperAction({ code: 'OWNER-PAPER-1', section: 'READING', actor: 'owner-test', ...input });
  const run = (input) => withTransaction(f.pool, (client) => runPaperAction(client, action(input)));
  await assert.rejects(run({ kind: 'publish' }), /still has gaps or unusable questions at 20/);
  await assert.rejects(run({ kind: 'fill', ordinal: 20, versionId: reading[0].id }), /already in this paper section/);
  await assert.rejects(run({ kind: 'withdraw', reason: 'Chưa đăng' }), /is not published/);
  await run({ kind: 'fill', ordinal: 20, versionId: reading[19].id });
  assert.deepEqual({ ...(await statusOf()), offeringId: null }, { code: 'OWNER-PAPER-1', name: 'Đề của chủ dự án', section: 'READING',
    questionCount: 20, gaps: [], substitutes: 1, unusable: [], offeringId: null, publishedAt: null });

  // Re-running the registry keeps the substitute: the source still lacks question 20, and a MISSING row would reopen the gap.
  for (const [index, version] of reading.slice(0, 19).entries()) {
    await f.pool.query(`INSERT INTO tsa_private.exchange_import_receipts
      (exchange_question_id, content_version, batch_id, question_id, question_version_id, document_hash, imported_by)
      VALUES ($1, 1, 'SRC-READING-261299-A-P1', $2, $3, $4, $5)`,
    [`READING-S261299A-${String(index + 1).padStart(6, '0')}`, version.question_id, version.id, HASH, randomUUID()]);
  }
  const definitions = parsePaperDefinitions({ schemaVersion: 'original-papers/1', papers: [{ code: 'OWNER-PAPER-1', name: 'Đề của chủ dự án',
    source: 'Nguồn thử nghiệm; không phải đề thi chính thức.', sections: { READING: { prefix: 'READING-S261299A-', first: 1 } } }] });
  const replanned = await withTransaction(f.pool, (client) => planPaperWrites(client, definitions));
  assert.deepEqual(replanned.problems, []);
  assert.deepEqual([paperConfirmation(replanned), replanned.unchanged], ['PAPERS 0 SLOTS 0', 20]);
  assert.deepEqual(replanned.summary[0].sections.READING, { filled: 20, substitutes: 1, gaps: [] });

  const { offeringId } = await run({ kind: 'publish' });
  const published = await statusOf();
  assert.equal(published.offeringId, offeringId);
  assert.ok(published.publishedAt);
  assert.equal((await run({ kind: 'publish' })).offeringId, offeringId, 'publishing an unchanged section keeps its publication');
  // The admin page reads the same status from the Bank snapshot, also when it travels from the server Bank.
  const snapshot = await readBankSnapshot(f.pool);
  assert.deepEqual(snapshot.papers, [published]);
  assert.deepEqual(restoreSnapshot(JSON.parse(JSON.stringify(exportSnapshot(snapshot)))).papers, [published]);
  await run({ kind: 'withdraw', reason: 'Rút để sửa câu bù' });
  assert.equal((await statusOf()).offeringId, null);
  assert.equal((await f.pool.query('SELECT reason FROM tsa.original_paper_withdrawals WHERE offering_id = $1', [offeringId])).rows[0].reason,
    'Rút để sửa câu bù');

  assert.equal(paperActionConfirmation(action({ kind: 'fill', ordinal: '20', versionId: reading[19].id })), 'FILL OWNER-PAPER-1 READING 20');
  assert.equal(paperActionConfirmation(action({ kind: 'withdraw', reason: 'Lý do' })), 'WITHDRAW OWNER-PAPER-1 READING');
  for (const bad of [{ kind: 'erase' }, { kind: 'fill', ordinal: 21, versionId: reading[0].id }, { kind: 'fill', ordinal: 1, versionId: 'x' },
    { kind: 'withdraw' }, { kind: 'publish', section: 'ART' }, { kind: 'publish', code: 'lower' }]) {
    assert.throws(() => action(bad), Error, JSON.stringify(bad));
  }
});

test('the owner puts a full test together from three papers and withdraws it, and the admin snapshot carries it', { timeout: 120_000 }, async (t) => {
  const f = await createSimulationFixture();
  t.after(() => f.close());
  const rows = (await f.pool.query('SELECT id, section::text AS section, content_hash FROM tsa.question_versions WHERE id = ANY($1::uuid[]) ORDER BY id',
    [f.questions.map((question) => question.versionId)])).rows;
  // One paper per section, so the full test takes each from a different paper.
  const codes = { MATH: 'FULL-MATH', READING: 'FULL-READING', SCIENCE: 'FULL-SCIENCE' };
  for (const [section, code] of Object.entries(codes)) {
    const paperId = randomUUID(), own = rows.filter((row) => row.section === section);
    await f.pool.query(`INSERT INTO tsa.original_papers(id,code,name,source_label,created_by) VALUES($1,$2,$3,'Nguồn thử nghiệm','test')`, [paperId, code, `Đề ${section}`]);
    await f.pool.query('INSERT INTO tsa.original_paper_sections(paper_id,section,question_count) VALUES($1,$2,$3)', [paperId, section, own.length]);
    for (const [index, row] of own.entries()) {
      await f.pool.query(`INSERT INTO tsa.original_paper_slots(id,paper_id,section,ordinal,source_number,question_version_id,content_hash,recorded_by)
        VALUES($1,$2,$3,$4,$4,$5,$6,'test')`, [randomUUID(), paperId, section, index + 1, row.id, row.content_hash]);
    }
  }
  const paperAction = (input) => withTransaction(f.pool, (client) => runPaperAction(client, parsePaperAction({ actor: 'owner-test', ...input })));
  const act = (input) => withTransaction(f.pool, (client) => runFullTestAction(client, parseFullTestAction({ actor: 'owner-test', ...input })));
  const add = { kind: 'full-add', name: 'Full đề 01', math: codes.MATH, reading: codes.READING, science: codes.SCIENCE };
  await assert.rejects(act(add), /Not published yet: MATH, READING, SCIENCE/);
  for (const [section, code] of Object.entries(codes)) await paperAction({ kind: 'publish', code, section });
  await assert.rejects(act({ ...add, math: 'NO-SUCH-PAPER' }), /No paper NO-SUCH-PAPER is registered/);
  const { fullTestId } = await act(add);
  const open = async () => withTransaction(f.pool, readFullTests);
  const [test] = await open();
  assert.deepEqual({ ...test, createdAt: null }, { id: fullTestId, name: 'Full đề 01', createdAt: null, missing: [],
    papers: { MATH: { code: 'FULL-MATH', name: 'Đề MATH' }, READING: { code: 'FULL-READING', name: 'Đề READING' }, SCIENCE: { code: 'FULL-SCIENCE', name: 'Đề SCIENCE' } } });
  await paperAction({ kind: 'withdraw', code: codes.READING, section: 'READING', reason: 'Sửa đề' });
  assert.deepEqual((await open())[0].missing, ['READING'], 'the owner sees why students no longer get it');
  const snapshot = await readBankSnapshot(f.pool);
  assert.deepEqual(snapshot.fullTests, await open());
  assert.deepEqual(restoreSnapshot(JSON.parse(JSON.stringify(exportSnapshot(snapshot)))).fullTests, await open());
  await act({ kind: 'full-remove', id: fullTestId, reason: 'Đổi đề' });
  assert.deepEqual(await open(), []);

  const phrase = (input) => fullTestConfirmation(parseFullTestAction({ actor: 'owner-test', ...input }));
  assert.match(phrase(add), /^FULL-ADD [0-9A-F]{8}$/);
  assert.notEqual(phrase(add), phrase({ ...add, name: 'Full đề 02' }), 'the phrase covers the name');
  assert.notEqual(phrase(add), phrase({ ...add, math: codes.SCIENCE }), 'the phrase covers the papers');
  assert.equal(phrase({ kind: 'full-remove', id: fullTestId, reason: 'Đổi đề' }), `FULL-REMOVE ${fullTestId}`);
  for (const bad of [{ kind: 'erase' }, { ...add, name: 'x' }, { ...add, science: 'lower' }, { kind: 'full-remove', id: 'x', reason: 'Đổi đề' },
    { kind: 'full-remove', id: fullTestId }]) assert.throws(() => parseFullTestAction({ actor: 'owner-test', ...bad }), Error, JSON.stringify(bad));
});
