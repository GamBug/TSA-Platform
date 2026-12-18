#!/usr/bin/env node
// Bring a Bank's schema up to this checkout's migrations, backing the Bank up first when anything is pending.
//   npm run bank:migrate [-- --data-directory <dir>]     (default TRACK_B_DATA_DIRECTORY, else .local/track-b)
// The server deploy runs it with the new release before restarting the service: the persistent serving copy reads the
// shared Bank with the new code, so the Bank must already have that code's schema. A Bank that holds migrations this
// checkout does not have is newer than the code; the script refuses it rather than deploy old code over it.
import { access, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { backupLocalDatabase } from '../src/local/database-backup.mjs';
import { startPersistentPostgres } from '../src/local/postgres.mjs';
import { migrate } from '../src/modules/database/migrate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const exists = (file) => access(file).then(() => true, () => false);

export async function migrateBank({ dataDirectory = process.env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b'),
  pgBin, log = console.log } = {}) {
  const directory = path.resolve(dataDirectory);
  if (directory === path.join(ROOT, '.local', 'track-b') && await exists(path.join(ROOT, '.local', 'bank-sync-enabled'))) {
    throw new Error('Shared-Bank mode: the VPS Bank is authoritative and is migrated by the server deploy.');
  }
  // Opening a path without a Bank would initialise a new empty cluster there.
  if (!await exists(path.join(directory, '.tsa-track-b-cluster'))) throw new Error(`No Bank cluster was found at ${directory}`);
  const onDisk = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).sort();
  const database = await startPersistentPostgres(directory, { pgBin });
  try {
    const ledger = (await database.ownerPool.query("SELECT to_regclass('tsa_meta.schema_migrations') IS NOT NULL AS present")).rows[0].present;
    const applied = ledger ? (await database.ownerPool.query('SELECT version FROM tsa_meta.schema_migrations')).rows.map((row) => row.version) : [];
    const unknown = applied.filter((version) => !onDisk.includes(version));
    if (unknown.length) throw new Error(`The Bank has migrations this code does not have (${unknown.join(', ')}); deploy newer code.`);
    const pending = onDisk.filter((version) => !applied.includes(version));
    if (!pending.length) { log(`Bank schema is current (${applied.length} migrations).`); return { pending, backup: null, applied: [] }; }
    log(`Backing up the Bank before ${pending.length} migration(s): ${pending.join(', ')}.`);
    const backup = await backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${directory}-backups`, pgBin });
    const result = await migrate(database.ownerPool);
    log(`Applied ${result.applied.join(', ')}. Backup: ${path.basename(backup.directory)}.`);
    return { pending, backup, applied: result.applied };
  } finally {
    await database.stop();
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const options = {};
  if (args.length === 2 && args[0] === '--data-directory') options.dataDirectory = args[1];
  else if (args.length) { process.stderr.write('Usage: npm run bank:migrate [-- --data-directory <dir>]\n'); process.exit(2); }
  migrateBank(options).catch((error) => { process.stderr.write(`Bank migration failed: ${error.message}\n`); process.exitCode = 1; });
}
