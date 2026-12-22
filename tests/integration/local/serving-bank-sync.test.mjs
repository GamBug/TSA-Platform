import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { computeBankFingerprint, syncBankIntoServingDb } from '../../../src/local/serving-bank-sync.mjs';
import { createDatabasePool } from '../../../src/modules/database/pool.mjs';
import { createImageFixture } from '../student-runtime/image-fixture.mjs';
import { createSimulationFixture } from '../student-runtime/simulation-fixture.mjs';

const run = promisify(execFile);

const pgBinaries = async () => (process.env.PG_BIN ? resolve(process.env.PG_BIN) : (await run('pg_config', ['--bindir'])).stdout.trim());

const READ_VERSIONS = `SELECT v.id::text, tsa.bank_question_selection_allowed(v.id) AS allowed,
  (SELECT count(*)::int FROM tsa.question_taxonomy x WHERE x.question_version_id = v.id) AS taxonomy
  FROM tsa.question_versions v ORDER BY v.id`;
const READ_INSPECTIONS = 'SELECT asset_version_id::text AS id FROM tsa_private.asset_inspections ORDER BY 1';
const READ_OFFERINGS = 'SELECT id::text, paper_id::text, section, versions, content_hash FROM tsa.original_paper_current_offerings ORDER BY id';

/** A serving database restored from the fixture Bank as it stands now. */
async function copyBank(t, f) {
  const config = f.harness.database.connectionConfig;
  const directory = await mkdtemp(join(tmpdir(), 'tsa-serving-sync-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bin = await pgBinaries();
  const connection = ['--host', config.host, '--port', String(config.port), '--username', config.user, '--no-password'];
  const env = { ...process.env, ...(config.password ? { PGPASSWORD: config.password } : {}) };
  const archive = join(directory, 'bank.dump');
  await run(join(bin, 'pg_dump'), [...connection, '--dbname', config.database, '--format', 'custom', '--file', archive], { env });
  await f.pool.query('CREATE DATABASE serving_copy');
  await run(join(bin, 'pg_restore'), [...connection, '--dbname', 'serving_copy', '--exit-on-error', archive], { env });
  return createDatabasePool({ ...config, database: 'serving_copy' }, { applicationName: 'tsa-serving-sync-test', max: 2 });
}

test('a serving copy takes in a Bank version approved after it was made, with its taxonomy and inspected images', { timeout: 180_000 }, async (t) => {
  const f = await createImageFixture(t);
  // The serving copy is a copy of the Bank as it stood before the image questions were approved.
  const serving = await copyBank(t, f);
  try {
    const copiedVersions = new Set((await serving.query('SELECT id::text FROM tsa.question_versions')).rows.map((row) => row.id));
    const fingerprint = await computeBankFingerprint(f.pool);
    await f.approveImage({ total: 2 });
    assert.notEqual(await computeBankFingerprint(f.pool), fingerprint);

    const bank = { versions: (await f.pool.query(READ_VERSIONS)).rows, inspections: (await f.pool.query(READ_INSPECTIONS)).rows };
    const added = bank.versions.filter((row) => !copiedVersions.has(row.id));
    assert.equal(added.length, 1, 'one question version was written after the copy');
    assert.ok(added[0].taxonomy > 1, 'the new version has several taxonomy rows');
    assert.ok(bank.inspections.length > (await serving.query(READ_INSPECTIONS)).rows.length, 'the Bank inspected images after the copy');
    assert.equal(bank.versions.filter((row) => row.allowed).length, 2, 'both image questions are selectable in the Bank');

    const result = await syncBankIntoServingDb({ servingOwnerPool: serving, sourceOwnerPool: f.pool });
    assert.equal(result.insertedQuestionVersions, 1);
    assert.deepEqual((await serving.query(READ_VERSIONS)).rows, bank.versions, 'the copy selects exactly what the Bank selects');
    assert.deepEqual((await serving.query(READ_INSPECTIONS)).rows, bank.inspections);
    assert.equal(await computeBankFingerprint(serving), await computeBankFingerprint(f.pool));

    // A second sync changes nothing.
    assert.equal((await syncBankIntoServingDb({ servingOwnerPool: serving, sourceOwnerPool: f.pool })).insertedQuestionVersions, 0);
  } finally {
    await serving.end();
  }
});

test('a serving copy takes in a pre-made paper section published and withdrawn after it was made', { timeout: 180_000 }, async (t) => {
  const f = await createSimulationFixture();
  t.after(() => f.close());
  const reading = (await f.pool.query(`SELECT id, content_hash FROM tsa.question_versions WHERE id = ANY($1::uuid[]) AND section = 'READING' ORDER BY id`,
    [f.questions.map((question) => question.versionId)])).rows;
  const paperId = '0b7f3c1e-5d2a-4e8b-9c61-2f4a7d9e0b13';
  await f.pool.query(`INSERT INTO tsa.original_papers(id,code,name,source_label,created_by) VALUES($1,'SYNC-PAPER','Đề đồng bộ','Nguồn thử nghiệm','test')`, [paperId]);
  await f.pool.query(`INSERT INTO tsa.original_paper_sections(paper_id,section,question_count) VALUES($1,'READING',20)`, [paperId]);
  assert.equal(reading.length, 20);
  for (const [index, row] of reading.entries()) {
    await f.pool.query(`INSERT INTO tsa.original_paper_slots(id,paper_id,section,ordinal,source_number,question_version_id,content_hash,recorded_by)
      VALUES(gen_random_uuid(),$1,'READING',$2,$2,$3,$4,'test')`, [paperId, index + 1, row.id, row.content_hash]);
  }
  const serving = await copyBank(t, f);
  try {
    const fingerprint = await computeBankFingerprint(f.pool);
    const offeringId = (await f.pool.query(`SELECT tsa_private.original_paper_publish($1,'READING','test') AS id`, [paperId])).rows[0].id;
    assert.notEqual(await computeBankFingerprint(f.pool), fingerprint, 'publishing a paper section changes the Bank fingerprint');
    assert.equal((await syncBankIntoServingDb({ servingOwnerPool: serving, sourceOwnerPool: f.pool })).insertedPaperOfferings, 1);
    assert.deepEqual((await serving.query(READ_OFFERINGS)).rows, (await f.pool.query(READ_OFFERINGS)).rows);
    assert.equal((await serving.query(READ_OFFERINGS)).rows[0].id, offeringId);
    assert.equal(await computeBankFingerprint(serving), await computeBankFingerprint(f.pool));

    await f.pool.query(`SELECT tsa_private.original_paper_withdraw($1,'Rút thử','test')`, [offeringId]);
    assert.equal((await syncBankIntoServingDb({ servingOwnerPool: serving, sourceOwnerPool: f.pool })).insertedPaperOfferings, 0);
    assert.deepEqual((await serving.query(READ_OFFERINGS)).rows, [], 'the withdrawal reaches the serving copy');
    assert.equal(await computeBankFingerprint(serving), await computeBankFingerprint(f.pool));
  } finally {
    await serving.end();
  }
});

test('a serving copy takes in a full test the owner put together and its withdrawal', { timeout: 180_000 }, async (t) => {
  const f = await createSimulationFixture();
  t.after(() => f.close());
  const rows = (await f.pool.query('SELECT id, section::text AS section, content_hash FROM tsa.question_versions WHERE id = ANY($1::uuid[]) ORDER BY id',
    [f.questions.map((question) => question.versionId)])).rows;
  const paperId = '5c1d9a42-7e36-4b0f-8a25-93d6e4f1b7c8';
  await f.pool.query(`INSERT INTO tsa.original_papers(id,code,name,source_label,created_by) VALUES($1,'SYNC-FULL','Đề đồng bộ','Nguồn thử nghiệm','test')`, [paperId]);
  for (const [section, count] of [['MATH', 40], ['READING', 20], ['SCIENCE', 40]]) {
    await f.pool.query('INSERT INTO tsa.original_paper_sections(paper_id,section,question_count) VALUES($1,$2,$3)', [paperId, section, count]);
    const own = rows.filter((row) => row.section === section);
    assert.equal(own.length, count);
    for (const [index, row] of own.entries()) {
      await f.pool.query(`INSERT INTO tsa.original_paper_slots(id,paper_id,section,ordinal,source_number,question_version_id,content_hash,recorded_by)
        VALUES(gen_random_uuid(),$1,$2,$3,$3,$4,$5,'test')`, [paperId, section, index + 1, row.id, row.content_hash]);
    }
    await f.pool.query('SELECT tsa_private.original_paper_publish($1,$2,$3)', [paperId, section, 'test']);
  }
  const READ_FULL_TESTS = 'SELECT id::text, name, math_paper_id::text FROM tsa.original_paper_current_full_tests ORDER BY id';
  const serving = await copyBank(t, f);
  try {
    const fingerprint = await computeBankFingerprint(f.pool);
    const id = (await f.pool.query("SELECT tsa_private.original_paper_full_test_add('Full đề 01',$1,$1,$1,'test') AS id", [paperId])).rows[0].id;
    assert.notEqual(await computeBankFingerprint(f.pool), fingerprint, 'a new full test changes the Bank fingerprint');
    await syncBankIntoServingDb({ servingOwnerPool: serving, sourceOwnerPool: f.pool });
    assert.deepEqual((await serving.query(READ_FULL_TESTS)).rows, [{ id, name: 'Full đề 01', math_paper_id: paperId }]);
    assert.equal(await computeBankFingerprint(serving), await computeBankFingerprint(f.pool));

    await f.pool.query("SELECT tsa_private.original_paper_full_test_withdraw($1,'Rút thử','test')", [id]);
    await syncBankIntoServingDb({ servingOwnerPool: serving, sourceOwnerPool: f.pool });
    assert.deepEqual((await serving.query(READ_FULL_TESTS)).rows, [], 'the withdrawal reaches the serving copy');
    assert.equal(await computeBankFingerprint(serving), await computeBankFingerprint(f.pool));
  } finally {
    await serving.end();
  }
});
