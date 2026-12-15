import { execFile } from 'node:child_process';
import { appendFile, lstat, mkdir, open, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  BANK_GENERATION_FILENAME,
  checkLiveBankDivergence,
  LOCAL_BANK_SYNC_FILENAME,
  readLocalBankSync,
  writeLocalBankSync,
} from './admin/live-sync.mjs';

const exec = promisify(execFile);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://tsa.smartnovi.tech';
const RELEASES = '/opt/tsa-platform/releases';
const CURRENT = '/opt/tsa-platform/current';
const REMOTE_BANK = '/var/lib/tsa/track-b';
const LOCAL = path.join(ROOT, '.local');
const LOG = path.join(LOCAL, 'publish-log.jsonl');
const LOCK = path.join(LOCAL, 'publish-live.lock');
const LOCAL_SYNC = path.join(LOCAL, LOCAL_BANK_SYNC_FILENAME);
const LOCAL_BANK_SYNC_MARKER = path.join(LOCAL, 'bank-sync-enabled');
const REMOTE_GENERATION = `/var/lib/tsa/${BANK_GENERATION_FILENAME}`;
const SHA = /^[0-9a-f]{40}$/;
export const PUBLISH_CONFIRMATION = 'PUBLISH TO LIVE';
export const PUBLISH_WARNING = 'Publishing restarts the public demo and clears all guest attempts in progress.';
export const ACTIVITY_MAX_AGE_MS = 60_000;
export const SSH_PROBE_TIMEOUT_MS = 15_000;
export const DEFAULT_MAINTENANCE_DRAIN_TIMEOUT_MS = 120_000;
export const DEFAULT_MAINTENANCE_DRAIN_POLL_MS = 1_000;
export const DEFAULT_MAINTENANCE_LOCK_HOLD_MS = 180_000;
const LOCK_TOKEN = /^[A-Za-z0-9_-]{8,64}$/;

/** `run` with the caller's `env` for every command that names none, so no command falls back to this process's environment. */
const withCallerEnv = (run, env) => (file, args, options = {}) => run(file, args, { env, ...options });

function parsePositiveInt(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export async function runPublishCommand(file, args, { env = process.env, timeout } = {}) {
  try {
    const { stdout } = await exec(file, args, {
      cwd: ROOT,
      env,
      maxBuffer: 1024 * 1024,
      ...(timeout ? { timeout } : {}),
    });
    return stdout.trim();
  } catch (error) {
    if (error?.killed || error?.signal === 'SIGTERM' || error?.code === 'ETIMEDOUT') {
      throw new Error(path.basename(file) + ' timed out (' + (args[0] ?? 'startup') + ').');
    }
    // Keep the tail of the command's own output: the server scripts print their recovery instructions there.
    const detail = [error.stdout, error.stderr].filter(Boolean).join('\n').trim().split('\n').slice(-20).join('\n');
    throw new Error(path.basename(file) + ' failed (' + (args[0] ?? 'startup') + ')' + (detail ? ':\n' + detail : ''));
  }
}

function sshFor(run, env) {
  const target = env.SSH_TARGET || 'vps';
  if (target.trim() !== target || !/^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(target)) {
    throw new Error('SSH_TARGET must be an SSH host alias or user@host.');
  }
  const probeTimeout = parsePositiveInt(env.TSA_SSH_PROBE_TIMEOUT_MS, SSH_PROBE_TIMEOUT_MS);
  const args = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', 'ServerAliveInterval=10',
    '-o', 'ServerAliveCountMax=3', target];
  return {
    target,
    args,
    probe: (...command) => run('ssh', [...args, ...command], { env, timeout: probeTimeout }),
    call: (...command) => run('ssh', [...args, ...command], { env }),
  };
}

async function readLiveRelease(ssh, env, run) {
  if (!env.SSH_AUTH_SOCK) throw new Error('No SSH agent is available. Start it and run ssh-add with your deploy key.');
  let current;
  try {
    await ssh.probe('true');
    current = await ssh.probe('readlink /opt/tsa-platform/current');
  } catch (error) {
    if (/timed out/i.test(error?.message ?? '')) throw error;
    throw new Error('Cannot read the live release over SSH. Run ssh-add with your deploy key and check the SSH alias.');
  }
  const release = current.split('/').at(-1);
  if (current !== RELEASES + '/' + release || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(release)) {
    throw new Error('The live release link is outside the expected releases directory.');
  }
  let commit = await ssh.probe('cat /opt/tsa-platform/current/.tsa-release-commit 2>/dev/null || true');
  if (!commit) {
    // Older releases used git describe. Resolve an exact local tag or the abbreviated commit.
    commit = await run('git', ['rev-parse', '--verify', 'refs/tags/' + release + '^{commit}']).catch(() => '');
    const hash = /(?:^|-)g?([0-9a-f]{7,40})$/.exec(release)?.[1];
    if (!commit && hash) commit = await run('git', ['rev-parse', '--verify', hash + '^{commit}']).catch(() => '');
  }
  return { release, commit: SHA.test(commit) ? commit : null };
}

async function readRemoteTargetDefault(ssh) {
  const raw = await ssh.probe(
    "sudo -n -u tsa sh -c 'if [ -f /var/lib/tsa/track-b/.tsa-track-b-cluster ]; then echo ok; else echo missing; fi'",
  );
  const value = raw.trim();
  if (value === 'ok') return { valid: true, error: null };
  if (value === 'missing') return { valid: false, error: 'Wrong target: missing /var/lib/tsa/track-b/.tsa-track-b-cluster.' };
  return { valid: false, error: 'Wrong target: could not verify /var/lib/tsa/track-b/.tsa-track-b-cluster.' };
}

async function readRemoteAuthorityDefault(ssh) {
  const raw = await ssh.probe(
    "sudo -n -u tsa sh -c 'if [ -e /var/lib/tsa/bank-sync-enabled ]; then m=shared; else m=standalone; fi; if [ -S /var/lib/tsa/bank.sock ]; then s=socket; else s=nosock; fi; echo \"$m:$s\"'",
  );
  const value = raw.trim();
  if (value === 'shared:socket') return { mode: 'shared', markerPresent: true, socketPresent: true };
  if (value === 'shared:nosock') return { mode: 'shared', markerPresent: true, socketPresent: false };
  if (value === 'standalone:nosock') return { mode: 'standalone', markerPresent: false, socketPresent: false };
  if (value === 'standalone:socket') return { mode: 'standalone', markerPresent: false, socketPresent: true };
  return { mode: 'unknown', markerPresent: null, socketPresent: null };
}

async function readLocalMarkerDefault(env) {
  const markerPath = env?.TRACK_B_DATA_DIRECTORY
    ? path.join(path.dirname(path.resolve(env.TRACK_B_DATA_DIRECTORY)), 'bank-sync-enabled')
    : LOCAL_BANK_SYNC_MARKER;
  const info = await lstat(markerPath).catch((error) => {
    if (error?.code === 'ENOENT') return null;
    throw error;
  });
  if (!info) return { present: false, corrupt: false };
  if (info.isSymbolicLink() || !info.isFile()) return { present: false, corrupt: true };
  return { present: true, corrupt: false };
}

function localSyncPath(env) {
  return env?.TRACK_B_DATA_DIRECTORY
    ? path.join(path.dirname(path.resolve(env.TRACK_B_DATA_DIRECTORY)), LOCAL_BANK_SYNC_FILENAME)
    : LOCAL_SYNC;
}

async function readLocalSyncState(readLocalSync, env) {
  if (readLocalSync) {
    const data = await readLocalSync();
    return { data, corrupt: false };
  }
  try {
    const raw = await readFile(localSyncPath(env), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Number.isSafeInteger(parsed.generation) || parsed.generation < 0) {
      return { data: null, corrupt: true };
    }
    return { data: parsed, corrupt: false };
  } catch (error) {
    if (error?.code === 'ENOENT') return { data: null, corrupt: false };
    return { data: null, corrupt: true };
  }
}

async function readReplicaSyncDefault(target, env) {
  const stateDir = env?.TRACK_B_DATA_DIRECTORY
    ? path.dirname(path.resolve(env.TRACK_B_DATA_DIRECTORY))
    : LOCAL;
  const dir = path.join(stateDir, 'bank-sync', target);
  const snapshotPath = path.join(dir, 'snapshot.json');
  const outboxPath = path.join(dir, 'outbox.json');
  let corrupt = false;
  let snapshotPresent = false;
  let lastRefreshAt = null;
  let revision = null;
  let pending = 0;
  let conflicts = 0;
  let affected = [];

  try {
    const raw = await readFile(snapshotPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.revision !== 'string' || !parsed.revision) {
      corrupt = true;
    } else {
      snapshotPresent = true;
      revision = parsed.revision;
      lastRefreshAt = typeof parsed.at === 'string' && Number.isFinite(Date.parse(parsed.at)) ? parsed.at : null;
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') corrupt = true;
  }

  try {
    const raw = await readFile(outboxPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.pending) || !Array.isArray(parsed.conflicts)) {
      corrupt = true;
    } else {
      pending = parsed.pending.length;
      conflicts = parsed.conflicts.length;
      affected = parsed.conflicts.slice(-5).map((item) => item?.request?.args?.only
        ?? item?.request?.args?.versionId
        ?? item?.request?.args?.versionIds?.[0]
        ?? item?.request?.op
        ?? 'unknown');
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') corrupt = true;
  }

  return { present: snapshotPresent, lastRefreshAt, revision, pending, conflicts, affected, corrupt };
}

async function readRemoteGenerationDefault(ssh) {
  const raw = await ssh.probe(`sudo -n -u tsa cat ${REMOTE_GENERATION} 2>/dev/null || true`);
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Number.isSafeInteger(parsed.generation) || parsed.generation < 0) {
      throw new Error('Remote bank-generation.json could not be parsed.');
    }
    return parsed;
  } catch {
    throw new Error('Remote bank-generation.json could not be parsed.');
  }
}

async function readRemoteBackupDefault(ssh, { now, maxAgeSeconds }) {
  const raw = await ssh.probe(
    "sudo -n -u tsa sh -c 'best_ts=0; best_name=\"\"; if [ -d /var/lib/tsa/track-b-backups ]; then for d in /var/lib/tsa/track-b-backups/before-start-* /var/lib/tsa/track-b-backups/shared-* /var/lib/tsa/track-b-backups/pre-*; do [ -d \"$d\" ] || continue; if [ -s \"$d/database.dump\" ] || [ -f \"$d/.tsa-track-b-cluster\" ] || [ -f \"$d/track-b/.tsa-track-b-cluster\" ]; then ts=$(stat -c \"%Y\" \"$d\" 2>/dev/null || echo 0); if [ \"$ts\" -gt \"$best_ts\" ]; then best_ts=$ts; best_name=$(basename \"$d\"); fi; fi; done; fi; if [ -z \"$best_name\" ] && [ -f /var/lib/tsa/track-b.previous/.tsa-track-b-cluster ]; then best_ts=$(stat -c \"%Y\" /var/lib/tsa/track-b.previous 2>/dev/null || echo 0); best_name=\"track-b.previous\"; fi; if [ -n \"$best_name\" ] && [ \"$best_ts\" -gt 0 ]; then echo \"$best_name $best_ts\"; else echo NONE; fi'",
  );
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'NONE') {
    return {
      available: false,
      latestName: null,
      latestAt: null,
      ageSeconds: null,
      maxAgeSeconds,
      stale: false,
      reason: trimmed === 'NONE'
        ? 'No verified Bank backup found on target under /var/lib/tsa/track-b-backups.'
        : 'Could not verify Bank backup evidence on target.',
    };
  }
  const match = /^([A-Za-z0-9._-]+)\s+(\d+)$/.exec(trimmed);
  if (!match) {
    return {
      available: false,
      latestName: null,
      latestAt: null,
      ageSeconds: null,
      maxAgeSeconds,
      stale: false,
      reason: 'Remote Bank backup status could not be parsed.',
    };
  }
  const latestName = match[1];
  const mtimeSeconds = Number(match[2]);
  const nowSeconds = Math.floor(now().getTime() / 1000);
  if (!Number.isSafeInteger(mtimeSeconds) || mtimeSeconds <= 0 || mtimeSeconds > nowSeconds + 300) {
    return {
      available: false,
      latestName: null,
      latestAt: null,
      ageSeconds: null,
      maxAgeSeconds,
      stale: false,
      reason: 'Remote Bank backup timestamp is invalid.',
    };
  }
  const ageSeconds = Math.max(0, nowSeconds - mtimeSeconds);
  const stale = maxAgeSeconds !== null && ageSeconds > maxAgeSeconds;
  return {
    available: true,
    latestName,
    latestAt: new Date(mtimeSeconds * 1000).toISOString(),
    ageSeconds,
    maxAgeSeconds,
    stale,
    reason: stale ? `Latest remote Bank backup (${latestName}) exceeds max age (${ageSeconds}s > ${maxAgeSeconds}s).` : null,
  };
}

/**
 * Parse and validate the remote activity payload coordinated with Task C.
 * Fails closed whenever counts are absent, unparseable, negative, or stale.
 */
export function parseRemoteActivity(raw, { now = () => new Date(), maxAgeMs = ACTIVITY_MAX_AGE_MS } = {}) {
  const unavailable = (reason) => ({
    available: false,
    reliable: false,
    activeAttempts: null,
    reservations: null,
    ungradedJobs: null,
    totalActive: null,
    maintenanceState: null,
    measuredAt: null,
    persistentServingDb: false,
    source: null,
    reason,
  });
  let parsed = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) {
      return unavailable('Live student activity counts are unavailable from the target (requires Task C maintenance signal).');
    }
    try { parsed = JSON.parse(raw); }
    catch { return unavailable('Live student activity payload could not be parsed.'); }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return unavailable('Live student activity payload is invalid.');
  }
  if (parsed.available !== true) {
    return unavailable(typeof parsed.reason === 'string' && parsed.reason
      ? parsed.reason
      : 'Live student activity counts are unavailable on the target.');
  }
  const activeAttempts = parsed.activeAttempts;
  const reservations = parsed.reservations;
  const ungradedJobs = parsed.ungradedJobs ?? 0;
  if (!Number.isSafeInteger(activeAttempts) || activeAttempts < 0
      || !Number.isSafeInteger(reservations) || reservations < 0
      || !Number.isSafeInteger(ungradedJobs) || ungradedJobs < 0) {
    return unavailable('Live student activity counts must be non-negative integers.');
  }
  const measuredMs = typeof parsed.measuredAt === 'string' ? Date.parse(parsed.measuredAt) : Number.NaN;
  const ageMs = now().getTime() - measuredMs;
  if (!Number.isFinite(measuredMs) || ageMs > maxAgeMs || ageMs < -30_000) {
    return unavailable('Live student activity counts are stale or missing a valid timestamp.');
  }
  return {
    available: true,
    reliable: true,
    activeAttempts,
    reservations,
    ungradedJobs,
    totalActive: activeAttempts + reservations + ungradedJobs,
    maintenanceState: typeof parsed.maintenanceState === 'string' ? parsed.maintenanceState : 'open',
    measuredAt: new Date(measuredMs).toISOString(),
    persistentServingDb: parsed.persistentServingDb === true,
    source: typeof parsed.source === 'string' ? parsed.source : 'remote',
    reason: null,
  };
}

async function readRemoteActivityDefault(ssh, { now, maxAgeMs }) {
  const raw = await ssh.probe(
    'sudo -n -u tsa /opt/node/bin/node /opt/tsa-platform/current/scripts/bank-activity.mjs 2>/dev/null || true',
  );
  return parseRemoteActivity(raw, { now, maxAgeMs });
}

function parseMaintenanceJson(raw, fallbackMessage) {
  if (!raw || typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, code: 'ACTIVITY_UNAVAILABLE', message: fallbackMessage };
  }
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { return { ok: false, code: 'ACTIVITY_UNAVAILABLE', message: 'Maintenance response from target could not be parsed.' }; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, code: 'ACTIVITY_UNAVAILABLE', message: 'Maintenance response from target is invalid.' };
  }
  return parsed;
}

async function beginRemoteMaintenanceDefault(ssh, { timeoutMs, reason = 'publish-live' }) {
  const safeReason = /^[A-Za-z0-9._-]+$/.test(reason) ? reason : 'publish-live';
  const raw = await ssh.probe(
    `sudo -n -u tsa /opt/node/bin/node /opt/tsa-platform/current/scripts/bank-activity.mjs begin --owner publish-live --timeout-ms ${timeoutMs} --reason ${safeReason} 2>/dev/null || true`,
  );
  return parseMaintenanceJson(raw, 'Could not enter maintenance window on target (missing or unavailable bank-activity signal).');
}

async function lockRemoteMaintenanceDefault(ssh, { lockToken, holdMs }) {
  if (!LOCK_TOKEN.test(lockToken)) throw new Error('Invalid maintenance lock token.');
  const raw = await ssh.probe(
    `sudo -n -u tsa /opt/node/bin/node /opt/tsa-platform/current/scripts/bank-activity.mjs lock --token ${lockToken} --hold-ms ${holdMs} 2>/dev/null || true`,
  );
  return parseMaintenanceJson(raw, 'Could not confirm maintenance lock on target.');
}

async function cancelRemoteMaintenanceDefault(ssh, { lockToken, reason = 'publish-aborted' }) {
  if (!LOCK_TOKEN.test(lockToken)) return { ok: false };
  const safeReason = /^[A-Za-z0-9._-]+$/.test(reason) ? reason : 'publish-aborted';
  const raw = await ssh.probe(
    `sudo -n -u tsa /opt/node/bin/node /opt/tsa-platform/current/scripts/bank-activity.mjs cancel --token ${lockToken} --reason ${safeReason} 2>/dev/null || true`,
  );
  return parseMaintenanceJson(raw, 'Could not cancel maintenance window on target.');
}

async function acquireAndDrainMaintenance({
  ssh,
  now,
  pause,
  report,
  drainTimeoutMs,
  drainPollMs,
  lockHoldMs,
  beginRemoteMaintenance,
  lockRemoteMaintenance,
  cancelRemoteMaintenance,
}) {
  const beginFn = beginRemoteMaintenance ?? beginRemoteMaintenanceDefault;
  const lockFn = lockRemoteMaintenance ?? lockRemoteMaintenanceDefault;
  const cancelFn = cancelRemoteMaintenance ?? cancelRemoteMaintenanceDefault;
  const began = await beginFn(ssh, { timeoutMs: drainTimeoutMs, reason: 'publish-live' });
  if (!began || began.ok !== true || !LOCK_TOKEN.test(began.lockToken ?? '')) {
    throw new Error(began?.message || began?.reason || 'Could not acquire remote maintenance lock before publish.');
  }
  const lockToken = began.lockToken;
  const deadline = now().getTime() + drainTimeoutMs;
  report('Entered remote maintenance window; draining active student work before restart.');
  try {
    while (true) {
      const locked = await lockFn(ssh, { lockToken, holdMs: lockHoldMs });
      if (locked?.ok === true && locked.state === 'locked') {
        const activity = parseRemoteActivity(locked.activity, { now });
        if (!activity.reliable || activity.totalActive !== 0) {
          throw new Error(activity.reason || 'Remote maintenance lock reported unexpected active student work.');
        }
        return lockToken;
      }
      if (locked?.code !== 'ACTIVE_WORK') {
        throw new Error(locked?.message || locked?.reason || 'Remote maintenance lock recheck failed before restart.');
      }
      const remaining = deadline - now().getTime();
      if (remaining <= 0) {
        throw new Error('Maintenance drain timed out before active student work finished.');
      }
      await pause(Math.min(drainPollMs, remaining));
    }
  } catch (error) {
    await cancelFn(ssh, { lockToken, reason: 'drain-aborted' }).catch(() => {});
    throw error;
  }
}

function evaluateAuthority({ env, localMarker, remoteAuthority, healthy }) {
  const envSync = env.DEMO_BANK_SYNC;
  if (envSync !== undefined && envSync !== 'true' && envSync !== 'false') {
    return {
      mode: 'conflict',
      localMode: 'unknown',
      remoteMode: remoteAuthority.mode,
      localMarkerPresent: localMarker.present,
      remoteMarkerPresent: remoteAuthority.markerPresent,
      remoteSocketPresent: remoteAuthority.socketPresent,
      consistent: false,
      reason: 'DEMO_BANK_SYNC must be true or false when set.',
    };
  }
  if (localMarker.corrupt) {
    return {
      mode: 'conflict',
      localMode: 'unknown',
      remoteMode: remoteAuthority.mode,
      localMarkerPresent: false,
      remoteMarkerPresent: remoteAuthority.markerPresent,
      remoteSocketPresent: remoteAuthority.socketPresent,
      consistent: false,
      reason: 'Local .local/bank-sync-enabled marker is invalid.',
    };
  }
  const localMode = envSync === 'true' ? 'shared'
    : envSync === 'false' ? 'standalone'
    : (localMarker.present ? 'shared' : 'standalone');
  const base = {
    localMode,
    remoteMode: remoteAuthority.mode,
    localMarkerPresent: localMarker.present,
    remoteMarkerPresent: remoteAuthority.markerPresent,
    remoteSocketPresent: remoteAuthority.socketPresent,
  };
  if (remoteAuthority.mode === 'unknown') {
    return { ...base, mode: 'unknown', consistent: false, reason: 'Remote Bank authority mode could not be determined.' };
  }
  if (remoteAuthority.mode === 'standalone' && remoteAuthority.socketPresent === true) {
    return { ...base, mode: 'conflict', consistent: false, reason: 'Inconsistent remote authority: /var/lib/tsa/bank.sock exists without /var/lib/tsa/bank-sync-enabled.' };
  }
  if (remoteAuthority.mode === 'shared' && remoteAuthority.socketPresent === false && healthy) {
    return { ...base, mode: 'conflict', consistent: false, reason: 'Inconsistent remote authority: /var/lib/tsa/bank-sync-enabled exists, but /var/lib/tsa/bank.sock is missing.' };
  }
  if (envSync === 'false' && localMarker.present) {
    return { ...base, mode: 'conflict', consistent: false, reason: 'DEMO_BANK_SYNC=false conflicts with local .local/bank-sync-enabled marker.' };
  }
  if ((envSync === 'true' || localMarker.present) && remoteAuthority.mode === 'standalone') {
    return { ...base, mode: 'conflict', consistent: false, reason: 'Local PC expects shared Bank mode, but remote /var/lib/tsa/bank-sync-enabled is missing.' };
  }
  if (envSync === 'false' && remoteAuthority.mode === 'shared') {
    return { ...base, mode: 'conflict', consistent: false, reason: 'DEMO_BANK_SYNC=false conflicts with remote shared Bank marker /var/lib/tsa/bank-sync-enabled.' };
  }
  if (remoteAuthority.mode === 'shared') {
    return { ...base, mode: 'shared', consistent: true, reason: null };
  }
  return { ...base, mode: 'standalone', consistent: true, reason: null };
}

function buildRestartImpact({ authority, codeChanged, activity }) {
  if (authority.mode === 'unknown' || authority.mode === 'conflict') {
    return {
      mode: authority.mode,
      bankReplaced: false,
      restartsService: true,
      clearsGuestAttempts: true,
      summary: 'Restart impact unknown until Bank authority mismatch is resolved.',
    };
  }
  if (authority.mode === 'shared') {
    if (codeChanged === false) {
      return {
        mode: 'shared',
        bankReplaced: false,
        restartsService: false,
        clearsGuestAttempts: false,
        summary: 'Code matches live release; shared Bank stays on server and no restart is needed.',
      };
    }
    const clearsGuestAttempts = activity.persistentServingDb !== true;
    return {
      mode: 'shared',
      bankReplaced: false,
      restartsService: true,
      clearsGuestAttempts,
      summary: clearsGuestAttempts
        ? 'Code-only release restarts tsa-demo.service; shared Bank, images and receipts stay on server, active guest attempts clear unless drained.'
        : 'Code-only release restarts tsa-demo.service; shared Bank, images, receipts and persistent serving attempts are preserved.',
    };
  }
  const clearsGuestAttempts = activity.persistentServingDb !== true;
  return {
    mode: 'standalone',
    bankReplaced: true,
    restartsService: true,
    clearsGuestAttempts,
    summary: 'Standalone release replaces the server Bank and restarts tsa-demo.service; guest attempts clear on restart.',
  };
}

function formatAge(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) return 'unavailable';
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86_400)}d ago`;
}

async function acquireLock() {
  await mkdir(LOCAL, { mode: 0o700, recursive: true });
  const info = await lstat(LOCAL);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077) !== 0) {
    throw new Error('The .local publish directory must be private and owned by the current user.');
  }
  const lock = await open(LOCK, 'wx', 0o600).catch((error) => {
    if (error.code === 'EEXIST') throw new Error('A publish check is already running or left a lock in .local.');
    throw error;
  });
  return async () => {
    await lock.close();
    await unlink(LOCK);
  };
}

async function recordPublish(entry) {
  await appendFile(LOG, JSON.stringify(entry) + '\n', { mode: 0o600 });
}

async function health(run, env) {
  const probeTimeout = parsePositiveInt(env.TSA_SSH_PROBE_TIMEOUT_MS, SSH_PROBE_TIMEOUT_MS);
  const body = await run('curl', ['--fail', '--silent', '--show-error', '--max-time', '5', ORIGIN + '/healthz'], { env, timeout: probeTimeout });
  if (JSON.parse(body)?.ok !== true) throw new Error('Unexpected health response.');
}

async function waitForHealth(run, env, pause) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try { await health(run, env); return; }
    catch { if (attempt < 29) await pause(2000); }
  }
  throw new Error('Public /healthz did not become ready.');
}

async function nextRelease(run, ssh, date) {
  const prefix = 'demo-' + date.toISOString().slice(2, 10).replaceAll('-', '') + '-rc';
  const local = await run('git', ['tag', '--list', prefix + '*']);
  const remote = await ssh.probe('ls -1 /opt/tsa-platform/releases');
  const used = new Set((local + '\n' + remote).split('\n'));
  let number = 1;
  while (used.has(prefix + number)) number += 1;
  return prefix + number;
}

function codeRollback(previous) {
  const target = RELEASES + '/' + previous;
  return ['sudo', '-n', 'test', '-d', target, '&&',
    'sudo', '-n', 'ln', '-sfn', target, CURRENT, '&&', 'sudo', '-n', 'systemctl', 'restart', 'tsa-demo'];
}

const BANK_ROLLBACK = 'cd /var/lib/tsa && sudo -n test -d track-b.previous && sudo -n test -d track-b-images.previous'
  + ' && sudo -n systemctl stop tsa-demo && sudo -n rm -rf track-b track-b-images'
  + ' && sudo -n mv track-b.previous track-b && sudo -n mv track-b-images.previous track-b-images && sudo -n systemctl start tsa-demo';

async function inspectPreflight({
  env,
  run,
  now,
  forceOverwriteLive = false,
  readRemoteTarget,
  readRemoteAuthority,
  readRemoteGeneration,
  readRemoteBackup,
  readRemoteActivity,
  readLocalMarker,
  readLocalSync,
  readReplicaSync,
  requireHealth = true,
} = {}) {
  const ssh = sshFor(run, env);
  const live = await readLiveRelease(ssh, env, run);

  let healthy = false;
  let healthError = null;
  try {
    await health(run, env);
    healthy = true;
  } catch (error) {
    healthError = error.message;
  }

  const targetState = await (readRemoteTarget ? readRemoteTarget(ssh) : readRemoteTargetDefault(ssh));
  const remoteAuthority = await (readRemoteAuthority ? readRemoteAuthority(ssh) : readRemoteAuthorityDefault(ssh));
  const localMarker = await (readLocalMarker ? readLocalMarker() : readLocalMarkerDefault(env));
  const authority = evaluateAuthority({ env, localMarker, remoteAuthority, healthy });

  let remoteGeneration = null;
  let generationError = null;
  try {
    remoteGeneration = await (readRemoteGeneration ? readRemoteGeneration(ssh) : readRemoteGenerationDefault(ssh));
  } catch (error) {
    generationError = error.message;
  }

  const localSyncState = await readLocalSyncState(readLocalSync, env);
  const replicaState = readReplicaSync ? await readReplicaSync(ssh.target) : await readReplicaSyncDefault(ssh.target, env);

  const maxBackupAgeSeconds = env.DEMO_MAX_BACKUP_AGE_SECONDS !== undefined && env.DEMO_MAX_BACKUP_AGE_SECONDS !== ''
    ? parsePositiveInt(env.DEMO_MAX_BACKUP_AGE_SECONDS, null)
    : null;
  const backup = await (readRemoteBackup
    ? readRemoteBackup(ssh, { now, maxAgeSeconds: maxBackupAgeSeconds })
    : readRemoteBackupDefault(ssh, { now, maxAgeSeconds: maxBackupAgeSeconds }));

  const activity = await (readRemoteActivity
    ? readRemoteActivity(ssh, { now, maxAgeMs: ACTIVITY_MAX_AGE_MS })
    : readRemoteActivityDefault(ssh, { now, maxAgeMs: ACTIVITY_MAX_AGE_MS }));

  const headCommit = await run('git', ['rev-parse', '--verify', 'HEAD^{commit}']).catch(() => '');
  const commit = SHA.test(headCommit) ? headCommit : null;
  const codeChanged = commit !== null ? live.commit !== commit : null;
  const date = now();
  const plannedRelease = codeChanged === true
    ? await nextRelease(run, ssh, date).catch(() => null)
    : live.release;

  const blockers = [];
  if (requireHealth && !healthy) {
    blockers.push({ code: 'PUBLIC_HEALTH_FAILED', message: healthError || 'Public /healthz failed. Restore the current demo before publishing.' });
  }
  if (!targetState.valid) {
    blockers.push({ code: 'WRONG_TARGET', message: targetState.error || 'Target Bank cluster check failed.' });
  }
  if (!authority.consistent) {
    blockers.push({
      code: authority.mode === 'unknown' ? 'AUTHORITY_UNKNOWN' : 'AUTHORITY_INCONSISTENT',
      message: authority.reason,
    });
  }
  if (generationError) {
    blockers.push({ code: 'GENERATION_UNREADABLE', message: generationError });
  }

  let sync;
  if (authority.mode === 'shared') {
    let stale = false;
    let reason = null;
    if (replicaState.corrupt) {
      stale = true;
      reason = 'Local PC Bank replica files are corrupt or unreadable.';
      blockers.push({ code: 'CORRUPT_REPLICA_STATE', message: reason });
    } else if (replicaState.conflicts > 0) {
      reason = `${replicaState.conflicts} unresolved Bank conflict(s) in PC outbox. Review them before releasing.`;
      blockers.push({ code: 'SYNC_CONFLICTS', message: reason });
    } else if (replicaState.pending > 0) {
      reason = `${replicaState.pending} pending Bank edit(s) in PC outbox. Wait for sync before releasing.`;
      blockers.push({ code: 'SYNC_PENDING', message: reason });
    } else if (!replicaState.present && (authority.localMarkerPresent || env.DEMO_BANK_SYNC === 'true') && (remoteGeneration?.generation ?? 0) > 0) {
      stale = true;
      reason = 'Local PC shared Bank replica has no initial snapshot refresh yet.';
      blockers.push({ code: 'STALE_PC_REPLICA', message: reason });
    } else if (replicaState.present && remoteGeneration?.updatedAt) {
      const snapMs = replicaState.lastRefreshAt ? Date.parse(replicaState.lastRefreshAt) : Number.NaN;
      const remoteMs = Date.parse(remoteGeneration.updatedAt);
      if (!Number.isFinite(snapMs) || (Number.isFinite(remoteMs) && snapMs < remoteMs)) {
        stale = true;
        reason = 'Local PC shared Bank replica is older than the latest live Bank edit; refresh before releasing.';
        blockers.push({ code: 'STALE_PC_REPLICA', message: reason });
      }
    }
    sync = {
      lastRefreshAt: replicaState.lastRefreshAt,
      pendingQueue: replicaState.pending,
      conflicts: replicaState.conflicts,
      affected: replicaState.affected,
      revision: replicaState.revision,
      localGeneration: null,
      remoteGeneration: remoteGeneration?.generation ?? null,
      stale,
      reason,
    };
  } else {
    let stale = false;
    let reason = null;
    if (localSyncState.corrupt) {
      stale = true;
      reason = 'Local .local/live-bank-sync.json marker is corrupt or unreadable.';
      blockers.push({ code: 'CORRUPT_LOCAL_SYNC', message: reason });
    } else {
      const divergence = checkLiveBankDivergence({
        remoteGeneration,
        localSynced: localSyncState.data,
        forceOverwriteLive,
      });
      if (divergence.diverged) {
        stale = true;
        reason = divergence.reason;
        blockers.push({ code: 'STALE_LOCAL_BANK', message: divergence.reason });
      }
    }
    sync = {
      lastRefreshAt: localSyncState.data?.syncedAt ?? null,
      pendingQueue: 0,
      conflicts: 0,
      affected: [],
      revision: null,
      localGeneration: localSyncState.data?.generation ?? 0,
      remoteGeneration: remoteGeneration?.generation ?? 0,
      stale,
      reason,
    };
  }

  if (!backup.available) {
    blockers.push({ code: 'BACKUP_MISSING', message: backup.reason || 'Missing backup evidence on target.' });
  } else if (backup.stale) {
    blockers.push({ code: 'BACKUP_STALE', message: backup.reason });
  }

  if (!activity.reliable) {
    blockers.push({ code: 'ACTIVITY_UNAVAILABLE', message: activity.reason || 'Unavailable activity counts on target.' });
  } else if (activity.totalActive > 0) {
    blockers.push({
      code: 'ACTIVE_ATTEMPTS',
      message: `Unsafe release blocked: ${activity.activeAttempts} active attempt(s), ${activity.reservations} reservation(s), and ${activity.ungradedJobs} ungraded job(s) on target.`,
    });
  }

  const restartImpact = buildRestartImpact({ authority, codeChanged, activity });
  return {
    ssh,
    target: {
      sshTarget: ssh.target,
      origin: ORIGIN,
      bankPath: REMOTE_BANK,
      valid: targetState.valid,
      error: targetState.error,
    },
    live,
    planned: {
      commit,
      release: plannedRelease,
      codeChanged,
    },
    authority,
    sync,
    backup,
    activity,
    restartImpact,
    remoteGeneration,
    blockers,
    canPublish: blockers.length === 0,
  };
}

function formatPreviewLines(preview) {
  const lines = [
    `Target: ${preview.target.sshTarget} (${preview.target.origin}, ${preview.target.bankPath})`,
    `Release: live=${preview.live.release} (${preview.live.commit ?? 'unknown'}) -> planned=${preview.planned.release ?? 'unknown'} (${preview.planned.codeChanged ? 'code changes' : 'unchanged'})`,
    `Authority: ${preview.authority.mode} (local=${preview.authority.localMode}, remote=${preview.authority.remoteMode}, consistent=${preview.authority.consistent})`,
    `Last successful refresh: ${preview.sync.lastRefreshAt ?? 'none recorded'}`,
    `Queue / conflicts: pending=${preview.sync.pendingQueue}, conflicts=${preview.sync.conflicts}`,
    `Backup age: ${preview.backup.available ? `${preview.backup.latestName} (${formatAge(preview.backup.ageSeconds)})` : `missing (${preview.backup.reason})`}`,
    `Active attempts: ${preview.activity.reliable ? `${preview.activity.activeAttempts} in-progress, ${preview.activity.reservations} reserved, ${preview.activity.ungradedJobs} ungraded` : `unavailable (${preview.activity.reason})`}`,
    `Restart impact: ${preview.restartImpact.summary}`,
  ];
  for (const blocker of preview.blockers) {
    lines.push(`BLOCKED [${blocker.code}]: ${blocker.message}`);
  }
  return lines;
}

/** The live release, preflight safeguard preview, and the last publish. */
export async function livePublishStatus({
  env = process.env,
  run = runPublishCommand,
  now = () => new Date(),
  readLog = () => readFile(LOG, 'utf8'),
  readRemoteTarget,
  readRemoteAuthority,
  readRemoteGeneration,
  readRemoteBackup,
  readRemoteActivity,
  readLocalMarker,
  readLocalSync,
  readReplicaSync,
} = {}) {
  run = withCallerEnv(run, env);
  const log = await readLog().catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const lastPublish = log.trim() ? JSON.parse(log.trim().split('\n').at(-1)) : null;
  try {
    const preview = await inspectPreflight({
      env,
      run,
      now,
      readRemoteTarget,
      readRemoteAuthority,
      readRemoteGeneration,
      readRemoteBackup,
      readRemoteActivity,
      readLocalMarker,
      readLocalSync,
      readReplicaSync,
      requireHealth: false,
    });
    return {
      target: preview.target,
      live: preview.live,
      planned: preview.planned,
      lastPublish,
      authority: preview.authority,
      sync: preview.sync,
      backup: preview.backup,
      activity: preview.activity,
      restartImpact: preview.restartImpact,
      blockers: preview.blockers,
      canPublish: preview.canPublish,
      statusError: null,
    };
  } catch (error) {
    return {
      target: { sshTarget: env.SSH_TARGET || 'vps', origin: ORIGIN, bankPath: REMOTE_BANK, valid: false, error: error.message },
      live: null,
      planned: null,
      lastPublish,
      authority: null,
      sync: null,
      backup: null,
      activity: null,
      restartImpact: null,
      blockers: [{ code: 'STATUS_ERROR', message: error.message }],
      canPublish: false,
      statusError: error.message,
    };
  }
}

export async function publishLive({
  dryRun = false, rollback = false, forceOverwriteLive = false, confirm = async () => '', env = process.env,
  run = runPublishCommand, now = () => new Date(), pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  snapshot = async (options) => (await import('./live-publish-snapshot.mjs')).snapshotBank(options),
  lock = acquireLock, record = recordPublish, report = () => {},
  readRemoteTarget,
  readRemoteAuthority,
  readRemoteGeneration,
  readRemoteBackup,
  readRemoteActivity,
  readLocalMarker,
  readLocalSync,
  readReplicaSync,
  writeLocalSync,
  beginRemoteMaintenance,
  lockRemoteMaintenance,
  cancelRemoteMaintenance,
  drainTimeoutMs = parsePositiveInt(env.DEMO_MAINTENANCE_DRAIN_TIMEOUT_MS, DEFAULT_MAINTENANCE_DRAIN_TIMEOUT_MS),
  drainPollMs = parsePositiveInt(env.DEMO_MAINTENANCE_DRAIN_POLL_MS, DEFAULT_MAINTENANCE_DRAIN_POLL_MS),
  lockHoldMs = DEFAULT_MAINTENANCE_LOCK_HOLD_MS,
} = {}) {
  run = withCallerEnv(run, env);
  if (dryRun && rollback) throw new Error('--rollback requires a confirmed publish.');
  const ssh = sshFor(run, env);
  const unlock = await lock();
  let entry, installedBank = false, releaseStarted = false, activeLockToken = null;
  let previous, shared = false;
  try {
    report('Checking Git, SSH and public /healthz.');
    const requireClean = async () => {
      if (await run('git', ['status', '--porcelain', '--untracked-files=all'])) {
        throw new Error('Commit or move all working tree changes before publishing.');
      }
    };
    await requireClean();
    const head = () => run('git', ['rev-parse', '--verify', 'HEAD^{commit}']);
    const commit = await head();
    if (!SHA.test(commit)) throw new Error('Could not identify the committed local release.');

    const preview = await inspectPreflight({
      env,
      run,
      now,
      forceOverwriteLive,
      readRemoteTarget,
      readRemoteAuthority,
      readRemoteGeneration,
      readRemoteBackup,
      readRemoteActivity,
      readLocalMarker,
      readLocalSync,
      readReplicaSync,
      requireHealth: true,
    });
    previous = preview.live;
    for (const line of formatPreviewLines(preview)) report(line);
    if (!preview.canPublish) {
      throw new Error(preview.blockers.map((blocker) => blocker.message).join('\n'));
    }

    shared = preview.authority.mode === 'shared';
    const remoteGeneration = preview.remoteGeneration;
    report('Live release: ' + previous.release + '. Local commit: ' + commit + '.');
    const date = now();
    const changeCode = previous.commit !== commit;
    const release = changeCode ? await nextRelease(run, ssh, date) : previous.release;
    const copy = shared ? { counts: null } : await snapshot({ run, env, onStock: (counts) => {
      report('Preflight passed. Published Bank counts: ' + JSON.stringify(counts) + '.');
      report('Creating a consistent Bank and image snapshot.');
    } });
    if (shared) report('Code only. The shared Bank stays on the server.');
    else report('Snapshot verified: ' + JSON.stringify(copy.counts) + '.');
    if (dryRun) {
      report(changeCode ? 'Would deploy ' + release + ' for ' + commit + '.' : 'Code already matches ' + release + '.');
      if (!shared) report('Would upload the snapshot, switch the Bank, restart, and verify the public demo.');
      return { result: 'dry-run', commit, release, counts: copy.counts, preview };
    }
    if (await confirm(PUBLISH_WARNING, PUBLISH_CONFIRMATION) !== PUBLISH_CONFIRMATION) {
      throw new Error('Publish cancelled: the confirmation phrase did not match.');
    }
    await requireClean();
    if (commit !== await head()) throw new Error('HEAD changed during preflight. Run the check again.');
    const current = await readLiveRelease(ssh, env, run);
    if (current.release !== previous.release || current.commit !== previous.commit) throw new Error('The live release changed during preflight. Run the check again.');

    const needsRestart = changeCode || !shared;
    if (needsRestart) {
      activeLockToken = await acquireAndDrainMaintenance({
        ssh,
        now,
        pause,
        report,
        drainTimeoutMs,
        drainPollMs,
        lockHoldMs,
        beginRemoteMaintenance,
        lockRemoteMaintenance,
        cancelRemoteMaintenance,
      });

      const recheck = await inspectPreflight({
        env,
        run,
        now,
        forceOverwriteLive,
        readRemoteTarget,
        readRemoteAuthority,
        readRemoteGeneration,
        readRemoteBackup,
        readRemoteActivity,
        readLocalMarker,
        readLocalSync,
        readReplicaSync,
        requireHealth: true,
      });
      if (!recheck.canPublish) {
        throw new Error(recheck.blockers.map((blocker) => blocker.message).join('\n'));
      }
    }

    entry = { at: date.toISOString(), commit, release, counts: copy.counts, result: 'failed' };
    const shellEnv = { ...env, SSH_TARGET: ssh.target };
    if (changeCode) {
      report('Deploying code release ' + release + '.');
      await run('git', ['tag', release, commit]);
      releaseStarted = true;
      await run('bash', ['infra/server/release.sh', release], {
        env: { ...shellEnv, TSA_MAINTENANCE_TOKEN: activeLockToken },
      });
      activeLockToken = null;
      if (!shared) {
        await waitForHealth(run, env, pause);
        activeLockToken = await acquireAndDrainMaintenance({
          ssh,
          now,
          pause,
          report,
          drainTimeoutMs,
          drainPollMs,
          lockHoldMs,
          beginRemoteMaintenance,
          lockRemoteMaintenance,
          cancelRemoteMaintenance,
        });
      }
    }
    if (!shared) {
      report('Uploading and switching the Bank.');
      await run('bash', ['infra/server/upload-bank.sh'], {
        env: {
          ...shellEnv,
          BANK_SOURCE: copy.bank,
          BANK_IMAGE_SOURCE: copy.images,
          ...(activeLockToken ? { TSA_MAINTENANCE_TOKEN: activeLockToken } : {}),
          ...(forceOverwriteLive ? { FORCE_OVERWRITE_LIVE: '1' } : {}),
        },
      });
      activeLockToken = null;
      installedBank = true;
    }
    report('Waiting for public /healthz and running the public smoke test.');
    await waitForHealth(run, env, pause);
    await run(process.execPath, ['scripts/verify-public-live.mjs', ORIGIN, '--skip-load'], { env });
    if (!shared) await (writeLocalSync ?? ((entry) => writeLocalBankSync(localSyncPath(env), entry)))({
      generation: remoteGeneration?.generation ?? 0,
      syncedAt: date.toISOString(),
      release,
      commit,
    }).catch(() => report('Could not update .local/live-bank-sync.json.'));
    entry.result = 'published';
    report('Published and verified ' + release + '.');
    return entry;
  } catch (error) {
    if (activeLockToken) {
      const cancelFn = cancelRemoteMaintenance ?? cancelRemoteMaintenanceDefault;
      const cancelled = await cancelFn(ssh, { lockToken: activeLockToken, reason: 'publish-aborted' }).catch(() => ({ ok: false }));
      if (cancelled?.ok) {
        report('Cancelled maintenance window and reopened student admissions.');
      } else {
        report('Could not confirm remote maintenance cancellation; verify /local/admin/maintenance or restart status.');
      }
      activeLockToken = null;
    }
    // A disconnected upload may have switched the Bank. Only automate rollback
    // after the upload acknowledges both directories.
    const commands = [
      ...(installedBank ? [[BANK_ROLLBACK]] : []),
      ...(releaseStarted ? [codeRollback(previous.release)] : []),
    ];
    if (commands.length) {
      report(installedBank
        ? 'Rollback commands (run in this order):'
        : shared
          ? 'Shared Bank stays on the server; code rollback command:'
          : 'Check the live Bank state before restoring the previous code:');
      for (const command of commands) report('ssh ' + ssh.args.join(' ') + " '" + command.join(' ') + "'");
      if (rollback && (installedBank || (releaseStarted && shared))) {
        try {
          for (const command of commands) await ssh.call(...command);
          entry.result = 'rolled-back';
          report('Rollback commands completed.');
        } catch {
          entry.result = 'rollback-failed';
          report('Rollback stopped on an error. Check the live service before retrying.');
        }
      }
    }
    throw error;
  } finally {
    try {
      if (entry) await record(entry).catch(() => report('Could not append .local/publish-log.jsonl. Save the console result.'));
    } finally {
      await unlock();
    }
  }
}
