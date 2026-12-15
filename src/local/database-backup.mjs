import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, mkdtemp, open, readdir, realpath, rename, rm, unlink } from 'node:fs/promises';
import os from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { startPersistentPostgres } from './postgres.mjs';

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

const EPOCH_PREFIX = 'epoch-';
const DEACTIVATED_PREFIX = 'deactivated-';

function isoStamp(now = Date.now()) {
  return new Date(now).toISOString().replace(/[:.]/g, '-');
}

function maxTimestampMs(...values) {
  let max = null;
  for (const value of values) {
    if (!value) continue;
    const ms = Date.parse(value);
    if (Number.isFinite(ms) && (max === null || ms > max)) max = ms;
  }
  return max;
}

/** Read committed student/session watermarks from an open PostgreSQL pool without modifying rows. */
export async function inspectServingWatermarks(pool) {
  const { rows: [counts] } = await pool.query(`
    SELECT
      (SELECT count(*)::integer FROM tsa.attempts) AS attempts,
      (SELECT count(*)::integer FROM tsa.attempts WHERE state = 'IN_PROGRESS') AS "activeAttempts",
      (SELECT count(*)::integer FROM tsa.attempts WHERE state = 'CREATED') AS reservations,
      (SELECT count(*)::integer FROM tsa.answers) AS answers,
      (SELECT count(*)::integer FROM tsa_private.local_auth_sessions) AS sessions,
      (SELECT count(*)::integer FROM tsa.score_runs) AS "scoreRuns",
      (SELECT count(*)::integer FROM tsa.result_releases) AS "resultReleases",
      (SELECT count(*)::integer FROM tsa.jobs WHERE kind = 'exam_grade_attempt' AND state IN ('QUEUED', 'RUNNING', 'FAILED_RETRYABLE')) AS "ungradedJobs",
      (SELECT max(created_at)::text FROM tsa.attempts) AS "maxAttemptCreatedAt",
      (SELECT max(saved_at)::text FROM tsa.answers) AS "maxAnswerSavedAt",
      (SELECT max(created_at)::text FROM tsa_private.local_auth_sessions) AS "maxSessionCreatedAt",
      (SELECT max(created_at)::text FROM tsa.score_runs) AS "maxScoreAt"
  `);
  let state = null;
  const { rows: [hasTable] } = await pool.query("SELECT to_regclass('tsa_private.serving_db_state') IS NOT NULL AS exists");
  if (hasTable?.exists) {
    state = (await pool.query(
      'SELECT epoch_id AS "epochId", bank_fingerprint AS "bankFingerprint", initialized_at::text AS "initializedAt", last_synced_at::text AS "lastSyncedAt" FROM tsa_private.serving_db_state WHERE singleton',
    )).rows[0] ?? null;
  }
  return {
    ...counts,
    epochId: state?.epochId ?? null,
    bankFingerprint: state?.bankFingerprint ?? null,
    initializedAt: state?.initializedAt ?? null,
    lastSyncedAt: state?.lastSyncedAt ?? null,
  };
}

/** True when `live` holds committed records or timestamps newer than `target`. Pure. */
export function hasNewerServingWrites(live, target) {
  if (!live || !target) return false;
  for (const field of ['attempts', 'answers', 'sessions', 'scoreRuns', 'resultReleases']) {
    if ((live[field] ?? 0) > (target[field] ?? 0)) return true;
  }
  for (const field of ['maxAttemptCreatedAt', 'maxAnswerSavedAt', 'maxSessionCreatedAt', 'maxScoreAt']) {
    const liveMs = maxTimestampMs(live[field]);
    const targetMs = maxTimestampMs(target[field]);
    if (liveMs !== null && (targetMs === null || liveMs > targetMs)) return true;
  }
  return false;
}

async function ensurePrivateArchiveDir(directory) {
  const root = resolve(directory);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const info = await lstat(root);
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0 || info.uid !== process.getuid()) {
    throw new Error('Archive directory must be private and owned by the current user');
  }
  return root;
}

async function pruneClosedEpochArchives(archiveDirectory, keepArchives) {
  if (!Number.isSafeInteger(keepArchives) || keepArchives < 1) return [];
  const dirents = await readdir(archiveDirectory, { withFileTypes: true }).catch((error) => (error.code === 'ENOENT' ? [] : Promise.reject(error)));
  const epochs = [];
  for (const dirent of dirents) {
    if (!dirent.name.startsWith(EPOCH_PREFIX) || dirent.isSymbolicLink()) continue;
    const info = await lstat(join(archiveDirectory, dirent.name)).catch(() => null);
    if (info?.isDirectory()) epochs.push({ name: dirent.name, mtimeMs: info.mtimeMs });
  }
  epochs.sort((a, b) => (b.mtimeMs - a.mtimeMs) || b.name.localeCompare(a.name));
  const removed = [];
  for (const expired of epochs.slice(keepArchives)) {
    await rm(join(archiveDirectory, expired.name), { recursive: true, force: false });
    removed.push(expired.name);
  }
  return removed;
}

/**
 * Planned drained epoch rotation (ADR-015 B.3): bounds serving-DB disk growth without
 * weakening `attempts_no_delete` or deleting rows in place. Requires confirmed 0 active
 * attempts, 0 reservations, 0 ungraded jobs, and a stopped postmaster.
 */
export async function rotateServingDbEpoch({
  servingDbDirectory,
  activityCounts,
  flushRollups = null,
  archiveDirectory = `${resolve(servingDbDirectory)}-epochs`,
  keepArchives = 3,
} = {}) {
  if (typeof servingDbDirectory !== 'string' || !servingDbDirectory) {
    throw new TypeError('servingDbDirectory is required');
  }
  if (!activityCounts || activityCounts.available !== true
      || activityCounts.activeAttempts !== 0 || activityCounts.reservations !== 0 || activityCounts.ungradedJobs !== 0) {
    const failure = new Error('Refusing serving-DB epoch rotation until maintenance drain confirms zero active/ungraded work.');
    failure.code = 'DRAIN_REQUIRED';
    throw failure;
  }
  const source = resolve(servingDbDirectory);
  const pid = await lstat(join(source, 'postmaster.pid')).catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)));
  if (pid) throw new Error('Serving PostgreSQL is still running; stop it under maintenance lock before rotating epoch.');
  if (typeof flushRollups === 'function') await flushRollups();
  const root = await ensurePrivateArchiveDir(archiveDirectory);
  const archivedPath = join(root, `${EPOCH_PREFIX}${isoStamp()}-${randomUUID().slice(0, 8)}`);
  await rename(source, archivedPath);
  await chmod(archivedPath, 0o700);
  const pruned = await pruneClosedEpochArchives(root, keepArchives);
  return Object.freeze({ archivedPath, pruned });
}

/**
 * Archive an intact serving DB before disabling persistent mode (ADR-015 B.6).
 * Refuses if maintenance drain has not confirmed 0 active attempts, 0 reservations, and 0 ungraded jobs.
 */
export async function deactivateServingDb({
  servingDbDirectory,
  activityCounts,
  archiveDirectory = `${resolve(servingDbDirectory)}-epochs`,
} = {}) {
  if (typeof servingDbDirectory !== 'string' || !servingDbDirectory) {
    throw new TypeError('servingDbDirectory is required');
  }
  if (!activityCounts || activityCounts.available !== true
      || activityCounts.activeAttempts !== 0 || activityCounts.reservations !== 0 || activityCounts.ungradedJobs !== 0) {
    const failure = new Error('Refusing to deactivate persistent serving DB before maintenance drain confirms zero active/ungraded work.');
    failure.code = 'DRAIN_REQUIRED';
    throw failure;
  }
  const source = resolve(servingDbDirectory);
  const pid = await lstat(join(source, 'postmaster.pid')).catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)));
  if (pid) throw new Error('Serving PostgreSQL is still running; stop it before deactivating persistent mode.');
  const root = await ensurePrivateArchiveDir(archiveDirectory);
  const archivedPath = join(root, `${DEACTIVATED_PREFIX}${isoStamp()}-${randomUUID().slice(0, 8)}`);
  await rename(source, archivedPath);
  await chmod(archivedPath, 0o700);
  return Object.freeze({ archivedPath });
}

/**
 * Reconcile and restore a serving-DB backup safely (ADR-015 B.6 / Phase 1 Step 5):
 * freezes writes, inspects live and backup watermarks in isolation, refuses restoring an
 * older dump over newer live writes unless reconciled/archived first, and verifies the result.
 */
export async function reconcileAndRestoreServingBackup({
  servingDbDirectory,
  backupArchive,
  freezeWrites,
  pgBin = process.env.PG_BIN,
  archiveBeforeRestore = false,
  receiptsWatermark = null,
} = {}) {
  if (typeof servingDbDirectory !== 'string' || !servingDbDirectory) throw new TypeError('servingDbDirectory is required');
  if (typeof backupArchive !== 'string' || !backupArchive) throw new TypeError('backupArchive is required');
  if (typeof freezeWrites !== 'function') throw new TypeError('freezeWrites callback is required');
  const archiveInfo = await lstat(backupArchive).catch(() => null);
  if (!archiveInfo?.isFile() || archiveInfo.isSymbolicLink()) throw new Error('Backup archive is missing');

  await freezeWrites();

  const target = resolve(servingDbDirectory);
  const targetMarker = await lstat(join(target, '.tsa-track-b-cluster')).catch(() => null);
  let liveWatermark = null;
  if (targetMarker?.isFile()) {
    const liveDb = await startPersistentPostgres(target, { pgBin, transient: true });
    try { liveWatermark = await inspectServingWatermarks(liveDb.ownerPool); }
    finally { await liveDb.stop(); }
  }

  // Inspect the candidate backup in a disposable temp cluster with matching roles from backup folder if present.
  const scratch = await mkdtemp(join(os.tmpdir(), 'tsa-restore-probe-'));
  let archiveWatermark;
  try {
    const probeCluster = join(scratch, 'cluster');
    const probeDb = await startPersistentPostgres(probeCluster, { pgBin, transient: true });
    try {
      await probeDb.closeOwnerPool();
      const rolesFile = join(dirname(resolve(backupArchive)), 'roles.sql');
      const rolesInfo = await lstat(rolesFile).catch(() => null);
      if (rolesInfo?.isFile()) {
        const { readFile, writeFile } = await import('node:fs/promises');
        const binDir = pgBin ? resolve(pgBin) : await run('pg_config', ['--bindir'], { PATH: process.env.PATH ?? '/usr/bin:/bin', LANG: 'C.UTF-8' });
        const roleSql = (await readFile(rolesFile, 'utf8'))
          .replace(/^CREATE ROLE tsa_local_owner;$/m, '-- owner exists')
          .replace(/^(GRANT .*?) GRANTED BY "?[A-Za-z_][A-Za-z0-9_$]*"?;$/gm, '$1;');
        const roleImport = join(scratch, 'roles-import.sql');
        await writeFile(roleImport, roleSql, { flag: 'wx', mode: 0o600 });
        const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', LANG: 'C.UTF-8' };
        await run(join(binDir, 'psql'), ['--host', probeDb.connectionConfig.host, '--port', String(probeDb.connectionConfig.port),
          '--username', probeDb.connectionConfig.user, '--no-password', '--dbname', 'postgres', '--no-psqlrc', '--quiet',
          '--set', 'ON_ERROR_STOP=1', '--single-transaction', '--file', roleImport], env);
      }
      await restoreLocalDatabase({ connectionConfig: probeDb.connectionConfig, archive: backupArchive, pgBin });
    } finally {
      await probeDb.stop();
    }
    const reopened = await startPersistentPostgres(probeCluster, { pgBin, transient: true });
    try { archiveWatermark = await inspectServingWatermarks(reopened.ownerPool); }
    finally { await reopened.stop(); }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }

  const receiptsNewer = receiptsWatermark?.latestCreatedAt
    && (maxTimestampMs(receiptsWatermark.latestCreatedAt) > (maxTimestampMs(archiveWatermark.maxAttemptCreatedAt, archiveWatermark.maxSessionCreatedAt) ?? -1));
  const newerLive = hasNewerServingWrites(liveWatermark, archiveWatermark) || Boolean(receiptsNewer);
  if (newerLive && !archiveBeforeRestore) {
    const failure = new Error('Refusing to restore an older backup over newer live writes without reconciling/archiving first.');
    failure.code = 'NEWER_LIVE_WRITES';
    failure.liveWatermark = liveWatermark;
    failure.archiveWatermark = archiveWatermark;
    throw failure;
  }

  let archivedNewerPath = null;
  if (newerLive && targetMarker?.isFile()) {
    const reconcileRoot = await ensurePrivateArchiveDir(`${target}-reconciled`);
    archivedNewerPath = join(reconcileRoot, `before-restore-${isoStamp()}-${randomUUID().slice(0, 8)}`);
    await rename(target, archivedNewerPath);
    await chmod(archivedNewerPath, 0o700);
  }

  const targetDb = await startPersistentPostgres(target, { pgBin, transient: true });
  let restoredWatermark;
  try {
    await targetDb.closeOwnerPool();
    const rolesFile = join(dirname(resolve(backupArchive)), 'roles.sql');
    const rolesInfo = await lstat(rolesFile).catch(() => null);
    if (!targetMarker?.isFile() || newerLive) {
      if (rolesInfo?.isFile()) {
        const { readFile, writeFile } = await import('node:fs/promises');
        const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', LANG: 'C.UTF-8' };
        const binDir = pgBin ? resolve(pgBin) : await run('pg_config', ['--bindir'], env);
        const roleScratch = await mkdtemp(join(os.tmpdir(), 'tsa-restore-roles-'));
        try {
          const roleSql = (await readFile(rolesFile, 'utf8'))
            .replace(/^CREATE ROLE tsa_local_owner;$/m, '-- owner exists')
            .replace(/^(GRANT .*?) GRANTED BY "?[A-Za-z_][A-Za-z0-9_$]*"?;$/gm, '$1;');
          const roleImport = join(roleScratch, 'roles-import.sql');
          await writeFile(roleImport, roleSql, { flag: 'wx', mode: 0o600 });
          await run(join(binDir, 'psql'), ['--host', targetDb.connectionConfig.host, '--port', String(targetDb.connectionConfig.port),
            '--username', targetDb.connectionConfig.user, '--no-password', '--dbname', 'postgres', '--no-psqlrc', '--quiet',
            '--set', 'ON_ERROR_STOP=1', '--single-transaction', '--file', roleImport], env);
        } finally {
          await rm(roleScratch, { recursive: true, force: true });
        }
      }
    }
    await restoreLocalDatabase({ connectionConfig: targetDb.connectionConfig, archive: backupArchive, pgBin });
    await targetDb.stop();
    const verifyDb = await startPersistentPostgres(target, { pgBin, transient: true });
    try { restoredWatermark = await inspectServingWatermarks(verifyDb.ownerPool); }
    finally { await verifyDb.stop(); }
  } catch (error) {
    await targetDb.stop().catch(() => {});
    throw error;
  }

  return Object.freeze({
    restoredWatermark,
    archiveWatermark,
    liveWatermark,
    archivedNewerPath,
  });
}
