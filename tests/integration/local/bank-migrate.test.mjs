import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { migrateBank } from '../../../scripts/bank-migrate.mjs';
import { startPersistentPostgres } from '../../../src/local/postgres.mjs';
import { migrate } from '../../../src/modules/database/migrate.mjs';

const MIGRATIONS = fileURLToPath(new URL('../../../db/migrations/', import.meta.url));

test('bank:migrate backs a Bank up and brings it to the code schema, and refuses a missing or newer Bank', { timeout: 300_000 }, async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'tsa-bank-migrate-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bank = path.join(root, 'track-b');
  const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).sort();
  const older = path.join(root, 'older-migrations');
  await mkdir(older);
  for (const name of files.slice(0, -1)) await copyFile(path.join(MIGRATIONS, name), path.join(older, name));

  // A Bank one migration behind the code, as the live Bank was after a code-only release.
  let database = await startPersistentPostgres(bank, { transient: true });
  try { await migrate(database.ownerPool, { directory: older }); } finally { await database.stop(); }

  const lines = [];
  const first = await migrateBank({ dataDirectory: bank, log: (line) => lines.push(line) });
  assert.deepEqual(first.pending, [files.at(-1)]);
  assert.deepEqual(first.applied, [files.at(-1)]);
  assert.ok(first.backup?.archive, 'the Bank was backed up before the migration');
  assert.deepEqual(await readdir(`${bank}-backups`), [path.basename(first.backup.directory)]);

  const second = await migrateBank({ dataDirectory: bank, log: (line) => lines.push(line) });
  assert.deepEqual([second.pending, second.backup], [[], null]);
  assert.match(lines.at(-1), /Bank schema is current/);
  assert.equal((await readdir(`${bank}-backups`)).length, 1, 'a current Bank is not backed up again');

  await assert.rejects(migrateBank({ dataDirectory: path.join(root, 'nothing-here'), log: () => {} }), /No Bank cluster was found/);

  database = await startPersistentPostgres(bank, { transient: true });
  try {
    await database.ownerPool.query(`INSERT INTO tsa_meta.schema_migrations (version, checksum) VALUES ('999_from_newer_code.sql', $1)`,
      [`sha256:${'0'.repeat(64)}`]);
  } finally { await database.stop(); }
  await assert.rejects(migrateBank({ dataDirectory: bank, log: () => {} }), /migrations this code does not have \(999_from_newer_code\.sql\)/);
});
