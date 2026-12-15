import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createDatabasePool, withTransaction } from '../modules/database/pool.mjs';
import { startPersistentPostgres } from './postgres.mjs';
import { findPracticePool } from './practice-pool.mjs';
import { DEMO_SECTIONS, planDemoOfferings, readStock } from './uni-demo-seed.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MARKER = '.tsa-track-b-cluster';
const MARKER_CONTENT = 'track-b-local-cluster/1\n';

async function inspectBank(pool, directory) {
  return withTransaction(pool, async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout = '60s'");
    const { rows: [settings] } = await client.query(
      "SELECT current_setting('data_directory') AS directory, current_setting('server_version') AS version");
    if (await realpath(settings.directory) !== directory || !/^18\.(?:[6-9]|[1-9]\d+)\b/.test(settings.version)) {
      throw new Error('The Bank socket does not belong to the requested PostgreSQL 18.6 cluster.');
    }
    const external = await client.query("SELECT 1 FROM pg_tablespace WHERE pg_tablespace_location(oid) <> ''");
    if (external.rowCount) throw new Error('The Bank uses external tablespaces. Move them into the cluster before publishing.');
    const { rows: migrations } = await client.query('SELECT version, checksum FROM tsa_meta.schema_migrations ORDER BY version');
    const migrationDirectory = path.join(ROOT, 'db/migrations');
    const available = new Set(await readdir(migrationDirectory));
    for (const { version, checksum } of migrations) {
      if (!available.has(version)) throw new Error('The Bank has migrations absent from this checkout. Switch to matching code.');
      const contents = await readFile(path.join(migrationDirectory, version));
      if ('sha256:' + createHash('sha256').update(contents).digest('hex') !== checksum) {
        throw new Error('The Bank migration checksums differ from this checkout.');
      }
    }
    const stock = await readStock(client);
    const practicePool = await findPracticePool(client);
    const plan = planDemoOfferings({ ...stock, practicePoolTaxonomyIds: practicePool ? [practicePool] : [] });
    const missing = plan.sectionPractice.filter(({ offered }) => !offered).map(({ section }) => section);
    if (!plan.fullSimulation.offered) missing.push('full simulation');
    if (missing.length) throw new Error('Published Bank cannot offer: ' + missing.join(', ') + '.');
    const counts = Object.fromEntries(DEMO_SECTIONS.map((section) => [section, plan.published[section] + plan.practicePool.published[section]]));
    return { counts, standard: plan.published, practicePool: plan.practicePool.published,
      versions: stock.versions.map(({ id }) => id), workflow: stock.workflow, migrations };
  });
}

async function openBank(directory, pgBin) {
  const pid = await readFile(path.join(directory, 'postmaster.pid'), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (pid === null) {
    const database = await startPersistentPostgres(directory, { pgBin, transient: true });
    return { ...database, wasClosed: true };
  }
  const [, dataPath, , port, host] = pid.split('\n');
  if (dataPath !== directory || !host?.startsWith('/') || !/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) {
    throw new Error('The open Bank does not have a usable local PostgreSQL socket.');
  }
  const connectionConfig = { host, port: Number(port), user: 'tsa_local_owner', database: 'postgres' };
  const ownerPool = createDatabasePool(connectionConfig, { max: 1, connectionTimeoutMillis: 2000 });
  // Closing this handle never stops the launcher that owns the source.
  return { connectionConfig, ownerPool, stop: () => ownerPool.end(), wasClosed: false };
}

async function copyClosedBank(source, bank) {
  const lockPath = source + '.track-b-start.lock';
  const lock = await open(lockPath, 'wx', 0o600);
  try {
    if ((await readdir(source)).includes('postmaster.pid')) throw new Error('The Bank started during preflight. Run the check again.');
    await cp(source, bank, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true, force: false, errorOnExist: true });
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

export async function snapshotBank({ run, env, onStock = () => {} }) {
  const source = await realpath(path.resolve(env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local/track-b')));
  const images = path.resolve(env.TSA_IMAGE_STORE_DIRECTORY ?? path.join(ROOT, '.local/track-b-images'));
  const sourceInfo = await lstat(source);
  if (!sourceInfo.isDirectory() || sourceInfo.uid !== process.getuid() || (sourceInfo.mode & 0o077) !== 0
      || await readFile(path.join(source, MARKER), 'utf8') !== MARKER_CONTENT || !(await lstat(images)).isDirectory()) {
    throw new Error('An owned Track B Bank and image store are required.');
  }
  if (!(await lstat(path.join(source, 'pg_wal'))).isDirectory()) {
    throw new Error('The Bank uses an external WAL directory. Move it into the cluster before publishing.');
  }
  const backups = source + '-backups';
  await mkdir(backups, { mode: 0o700, recursive: true });
  const info = await lstat(backups);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077) !== 0) {
    throw new Error('The Bank backup folder must be private and owned.');
  }
  const pgEnv = { PATH: env.PATH ?? '/usr/bin:/bin', LANG: 'C.UTF-8' };
  const pgBin = path.resolve(env.PG_BIN ?? await run('pg_config', ['--bindir'], { env: pgEnv }));
  const original = await openBank(source, pgBin);
  let folder, bank, imageCopy, sourceStock;
  try {
    try {
      sourceStock = await inspectBank(original.ownerPool, source);
      onStock(sourceStock.counts);
      folder = await mkdtemp(path.join(backups, 'publish-'));
      bank = path.join(folder, 'track-b');
      imageCopy = path.join(folder, 'track-b-images');
      if (!original.wasClosed) {
        const { host, port, user } = original.connectionConfig;
        await run(path.join(pgBin, 'pg_basebackup'), ['--host', host, '--port', String(port), '--username', user,
          '--no-password', '--pgdata', bank, '--wal-method=stream', '--checkpoint=fast'], { env: pgEnv });
        await run(path.join(pgBin, 'pg_verifybackup'), [bank], { env: pgEnv });
        await writeFile(path.join(bank, MARKER), MARKER_CONTENT, { mode: 0o600 });
      }
    } finally {
      await original.stop();
    }
    if (original.wasClosed) await copyClosedBank(source, bank);
    // Library objects are immutable. Copy after the database snapshot so image
    // bytes committed during the backup can also be included.
    await cp(images, imageCopy, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true });
    const check = await startPersistentPostgres(bank, { pgBin, transient: true });
    try {
      const verified = await inspectBank(check.ownerPool, bank);
      if (!isDeepStrictEqual(verified, sourceStock)) throw new Error('Bank inventory changed during snapshot. Run the check again.');
    } finally {
      await check.stop();
    }
    return { bank, images: imageCopy, counts: sourceStock.counts, standard: sourceStock.standard, practicePool: sourceStock.practicePool };
  } catch (error) {
    if (folder && !error.cleanupError && !(await lstat(path.join(bank, 'postmaster.pid')).catch(() => null))) {
      await rm(folder, { recursive: true, force: true });
    }
    throw error;
  }
}
