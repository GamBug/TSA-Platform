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

const run = promisify(execFile);

const pgBinaries = async () => (process.env.PG_BIN ? resolve(process.env.PG_BIN) : (await run('pg_config', ['--bindir'])).stdout.trim());

const READ_VERSIONS = `SELECT v.id::text, tsa.bank_question_selection_allowed(v.id) AS allowed,
  (SELECT count(*)::int FROM tsa.question_taxonomy x WHERE x.question_version_id = v.id) AS taxonomy
  FROM tsa.question_versions v ORDER BY v.id`;
const READ_INSPECTIONS = 'SELECT asset_version_id::text AS id FROM tsa_private.asset_inspections ORDER BY 1';

test('a serving copy takes in a Bank version approved after it was made, with its taxonomy and inspected images', { timeout: 180_000 }, async (t) => {
  const f = await createImageFixture(t);
  const config = f.harness.database.connectionConfig;
  const directory = await mkdtemp(join(tmpdir(), 'tsa-serving-sync-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  // The serving copy is a copy of the Bank as it stood before the image questions were approved.
  const bin = await pgBinaries();
  const connection = ['--host', config.host, '--port', String(config.port), '--username', config.user, '--no-password'];
  const env = { ...process.env, ...(config.password ? { PGPASSWORD: config.password } : {}) };
  const archive = join(directory, 'bank.dump');
  await run(join(bin, 'pg_dump'), [...connection, '--dbname', config.database, '--format', 'custom', '--file', archive], { env });
  await f.pool.query('CREATE DATABASE serving_copy');
  await run(join(bin, 'pg_restore'), [...connection, '--dbname', 'serving_copy', '--exit-on-error', archive], { env });
  const serving = createDatabasePool({ ...config, database: 'serving_copy' }, { applicationName: 'tsa-serving-sync-test', max: 2 });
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
