import { spawn } from 'node:child_process';
import { chmod, lstat, mkdir, mkdtemp, open, readdir, realpath, rm, unlink } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

export const DEFAULT_BACKUP_KEEP_LAST = 20;
export const DEFAULT_BACKUP_KEEP_DAYS = 7;
const BACKUP_PREFIX = 'before-start-';
const DAY_MS = 86_400_000;

function parseRetentionCount(raw, fallback, minimum) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= minimum ? parsed : fallback;
}

/**
 * Decide which `before-start-*` directories to keep vs remove under rolling retention:
 * keep the newest `keepLast`, plus the newest 1 per UTC day for the last `keepDays` days,
 * and never remove `excludeName` or any entry that is not a plain `before-start-*` directory. Pure.
 */
export function planBackupRetention(entries, {
  keepLast = DEFAULT_BACKUP_KEEP_LAST,
  keepDays = DEFAULT_BACKUP_KEEP_DAYS,
  now = Date.now(),
  excludeName = null,
} = {}) {
  const candidates = entries
    .filter((entry) => entry && entry.isDirectory && !entry.isSymbolicLink && entry.name.startsWith(BACKUP_PREFIX))
    .sort((a, b) => (b.mtimeMs - a.mtimeMs) || b.name.localeCompare(a.name));

  const kept = new Set();
  if (excludeName) kept.add(excludeName);
  for (const entry of candidates.slice(0, Math.max(1, keepLast))) kept.add(entry.name);

  if (keepDays > 0) {
    const cutoff = now - keepDays * DAY_MS;
    const seenDays = new Set();
    for (const entry of candidates) {
      if (entry.mtimeMs < cutoff) continue;
      const day = new Date(entry.mtimeMs).toISOString().slice(0, 10);
      if (!seenDays.has(day)) {
        seenDays.add(day);
        kept.add(entry.name);
      }
    }
  }

  return {
    keep: candidates.filter((entry) => kept.has(entry.name)).map((entry) => entry.name),
    remove: candidates.filter((entry) => !kept.has(entry.name)).map((entry) => entry.name),
  };
}

/** Prune expired `before-start-*` backup folders inside `directory` without following symlinks. */
export async function pruneOldBackups({
  directory,
  keepLast = DEFAULT_BACKUP_KEEP_LAST,
  keepDays = DEFAULT_BACKUP_KEEP_DAYS,
  now = Date.now(),
  excludeName = null,
} = {}) {
  const root = resolve(directory);
  const dirents = await readdir(root, { withFileTypes: true }).catch((error) => (error.code === 'ENOENT' ? [] : Promise.reject(error)));
  const entries = [];
  for (const dirent of dirents) {
    if (!dirent.name.startsWith(BACKUP_PREFIX)) continue;
    const target = join(root, dirent.name);
    const info = await lstat(target).catch(() => null);
    if (!info) continue;
    entries.push({
      name: dirent.name,
      mtimeMs: info.mtimeMs,
      isDirectory: info.isDirectory(),
      isSymbolicLink: info.isSymbolicLink(),
    });
  }
  const plan = planBackupRetention(entries, { keepLast, keepDays, now, excludeName });
  for (const name of plan.remove) {
    await rm(join(root, name), { recursive: true, force: false });
  }
  return plan;
}

/** List the `before-start-*` backup folders in `directory`, newest first; an absent directory lists as empty. */
export async function listBackups({ directory } = {}) {
  const root = resolve(directory);
  const dirents = await readdir(root, { withFileTypes: true }).catch((error) => (error.code === 'ENOENT' ? [] : Promise.reject(error)));
  const entries = [];
  for (const dirent of dirents) {
    if (!dirent.name.startsWith(BACKUP_PREFIX) || dirent.isSymbolicLink()) continue;
    const info = await lstat(join(root, dirent.name)).catch(() => null);
    if (!info?.isDirectory()) continue;
    entries.push({ name: dirent.name, mtimeMs: info.mtimeMs });
  }
  return entries.sort((a, b) => (b.mtimeMs - a.mtimeMs) || b.name.localeCompare(a.name));
}

function run(binary, args, env) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(binary, args, { env, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let output = '';
    let settled = false;
    let forcedStop;
    const finish = (error) => {
      if (settled) return;
      settled = true; clearTimeout(timer); clearTimeout(forcedStop);
      if (error) reject(error); else resolveResult(output.trim());
    };
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true; child.kill('SIGTERM');
      forcedStop = setTimeout(() => child.kill('SIGKILL'), 1000);
    }, 30000);
    child.stdout.on('data', (bytes) => { if (output.length < 4096) output += bytes.toString(); });
    // Database diagnostics may include private object names.
    child.stderr.resume();
    child.once('error', () => finish(new Error('Local database backup executable is unavailable')));
    child.once('close', (code) => finish(timedOut ? new Error('Local database backup timed out')
      : code === 0 ? null : new Error('Local database backup failed')));
  });
}

/** Back up an owned local cluster before migration or bootstrap data changes. */
export async function backupLocalDatabase({
  connectionConfig,
  directory,
  pgBin = process.env.PG_BIN,
  keepLast = parseRetentionCount(process.env.TSA_BACKUP_KEEP_LAST, DEFAULT_BACKUP_KEEP_LAST, 1),
  keepDays = parseRetentionCount(process.env.TSA_BACKUP_KEEP_DAYS, DEFAULT_BACKUP_KEEP_DAYS, 0),
}) {
  if (!connectionConfig || !String(connectionConfig.host).startsWith('/') || connectionConfig.database !== 'postgres') {
    throw new TypeError('An owned Unix-socket development database is required');
  }
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', LANG: 'C.UTF-8' };
  const binaries = pgBin ? resolve(pgBin) : await run('pg_config', ['--bindir'], env);
  const root = resolve(directory);
  try { await mkdir(root, { mode: 0o700 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  const info = await lstat(root);
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0
      || info.uid !== process.getuid() || await realpath(root) !== root) throw new Error('Local backup directory must be private and owned');
  const folder = await mkdtemp(join(root, 'before-start-'));
  await chmod(folder, 0o700);
  const archive = join(folder, 'database.dump');
  const roles = join(folder, 'roles.sql');
  const args = ['--host', connectionConfig.host, '--port', String(connectionConfig.port),
    '--username', connectionConfig.user, '--dbname', connectionConfig.database];
  try {
    for (const file of [archive, roles]) { const handle = await open(file, 'wx', 0o600); await handle.close(); }
    await run(join(binaries, 'pg_dump'), [...args, '--format=custom', '--file', archive], env);
    await run(join(binaries, 'pg_dumpall'), ['--host', connectionConfig.host, '--port', String(connectionConfig.port),
      '--username', connectionConfig.user, '--roles-only', '--no-role-passwords', '--file', roles], env);
    await pruneOldBackups({ directory: root, keepLast, keepDays, excludeName: basename(folder) }).catch(() => {});
    return Object.freeze({ directory: folder, archive, roles });
  } catch (error) {
    await Promise.allSettled([unlink(archive), unlink(roles)]);
    throw error;
  }
}

/**
 * Restore one backup archive into the owned cluster it was taken from: other client backends on the database are
 * terminated first, then `pg_restore --clean` replaces every object. Roles are untouched (they already exist here).
 */
export async function restoreLocalDatabase({ connectionConfig, archive, pgBin = process.env.PG_BIN } = {}) {
  if (!connectionConfig || !String(connectionConfig.host).startsWith('/') || connectionConfig.database !== 'postgres') {
    throw new TypeError('An owned Unix-socket development database is required');
  }
  if (typeof archive !== 'string' || !archive) throw new TypeError('A backup archive path is required');
  const info = await lstat(archive).catch(() => null);
  if (!info?.isFile() || info.isSymbolicLink()) throw new Error('The backup archive is gone');
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', LANG: 'C.UTF-8' };
  const binaries = pgBin ? resolve(pgBin) : await run('pg_config', ['--bindir'], env);
  const connection = ['--host', connectionConfig.host, '--port', String(connectionConfig.port),
    '--username', connectionConfig.user, '--no-password'];
  await run(join(binaries, 'psql'), [...connection, '--dbname', 'postgres', '--no-psqlrc', '--quiet',
    '--set', 'ON_ERROR_STOP=1', '--command',
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'postgres' AND pid <> pg_backend_pid() AND backend_type = 'client backend'"], env)
    .catch(() => {});
  await run(join(binaries, 'pg_restore'), [...connection, '--dbname', 'postgres',
    '--clean', '--if-exists', '--exit-on-error', archive], env);
  return Object.freeze({ archive });
}
