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
const LOCAL = path.join(ROOT, '.local');
const LOG = path.join(LOCAL, 'publish-log.jsonl');
const LOCK = path.join(LOCAL, 'publish-live.lock');
const LOCAL_SYNC = path.join(LOCAL, LOCAL_BANK_SYNC_FILENAME);
const REMOTE_GENERATION = `/var/lib/tsa/${BANK_GENERATION_FILENAME}`;
const SHA = /^[0-9a-f]{40}$/;
export const PUBLISH_CONFIRMATION = 'PUBLISH TO LIVE';
export const PUBLISH_WARNING = 'Publishing restarts the public demo and clears all guest attempts in progress.';

/** `run` with the caller's `env` for every command that names none, so no command falls back to this process's environment. */
const withCallerEnv = (run, env) => (file, args, options = {}) => run(file, args, { env, ...options });

export async function runPublishCommand(file, args, { env = process.env } = {}) {
  try {
    const { stdout } = await exec(file, args, { cwd: ROOT, env, maxBuffer: 1024 * 1024 });
    return stdout.trim();
  } catch (error) {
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
  const args = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', 'ServerAliveInterval=10',
    '-o', 'ServerAliveCountMax=3', target];
  return { target, args, call: (...command) => run('ssh', [...args, ...command], { env }) };
}

async function readLiveRelease(ssh, env, run) {
  if (!env.SSH_AUTH_SOCK) throw new Error('No SSH agent is available. Start it and run ssh-add with your deploy key.');
  let current;
  try {
    await ssh.call('true');
    current = await ssh.call('readlink /opt/tsa-platform/current');
  } catch {
    throw new Error('Cannot read the live release over SSH. Run ssh-add with your deploy key and check the SSH alias.');
  }
  const release = current.split('/').at(-1);
  if (current !== RELEASES + '/' + release || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(release)) {
    throw new Error('The live release link is outside the expected releases directory.');
  }
  let commit = await ssh.call('cat /opt/tsa-platform/current/.tsa-release-commit 2>/dev/null || true');
  if (!commit) {
    // Older releases used git describe. Resolve an exact local tag or the abbreviated commit.
    commit = await run('git', ['rev-parse', '--verify', 'refs/tags/' + release + '^{commit}']).catch(() => '');
    const hash = /(?:^|-)g?([0-9a-f]{7,40})$/.exec(release)?.[1];
    if (!commit && hash) commit = await run('git', ['rev-parse', '--verify', hash + '^{commit}']).catch(() => '');
  }
  return { release, commit: SHA.test(commit) ? commit : null };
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

/** The live release and the last publish. `readLog` reads .local/publish-log.jsonl; it is injectable for tests. */
export async function livePublishStatus({ env = process.env, run = runPublishCommand, readLog = () => readFile(LOG, 'utf8') } = {}) {
  run = withCallerEnv(run, env);
  const log = await readLog().catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const lastPublish = log.trim() ? JSON.parse(log.trim().split('\n').at(-1)) : null;
  try {
    const live = await readLiveRelease(sshFor(run, env), env, run);
    return { live, lastPublish, statusError: null };
  } catch (error) {
    return { live: null, lastPublish, statusError: error.message };
  }
}

async function health(run, env) {
  const body = await run('curl', ['--fail', '--silent', '--show-error', '--max-time', '5', ORIGIN + '/healthz'], { env });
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
  const remote = await ssh.call('ls -1 /opt/tsa-platform/releases');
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

async function readRemoteGenerationDefault(ssh) {
  const raw = await ssh.call(`sudo -n -u tsa cat ${REMOTE_GENERATION} 2>/dev/null || true`);
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && Number.isSafeInteger(parsed.generation) ? parsed : null;
  } catch {
    throw new Error('Remote bank-generation.json could not be parsed.');
  }
}

export async function publishLive({
  dryRun = false, rollback = false, forceOverwriteLive = false, confirm = async () => '', env = process.env,
  run = runPublishCommand, now = () => new Date(), pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  snapshot = async (options) => (await import('./live-publish-snapshot.mjs')).snapshotBank(options),
  lock = acquireLock, record = recordPublish, report = () => {},
  readRemoteGeneration,
  readLocalSync = () => readLocalBankSync(LOCAL_SYNC),
  writeLocalSync = (entry) => writeLocalBankSync(LOCAL_SYNC, entry),
} = {}) {
  run = withCallerEnv(run, env);
  if (dryRun && rollback) throw new Error('--rollback requires a confirmed publish.');
  const ssh = sshFor(run, env);
  const unlock = await lock();
  let entry, installedBank = false, releaseStarted = false;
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
    previous = await readLiveRelease(ssh, env, run);
    try { await health(run, env); }
    catch { throw new Error('Public /healthz failed. Restore the current demo before publishing.'); }
    shared = env.DEMO_BANK_SYNC === 'true' || (await ssh.call('sudo -n -u tsa test ! -e /var/lib/tsa/bank-sync-enabled || echo shared')).trim() === 'shared';
    const remoteGeneration = shared ? null : await (readRemoteGeneration ? readRemoteGeneration(ssh) : readRemoteGenerationDefault(ssh));
    const localSynced = shared ? null : await readLocalSync();
    const divergence = checkLiveBankDivergence({ remoteGeneration, localSynced, forceOverwriteLive });
    if (!shared && divergence.diverged) {
      throw new Error(divergence.reason);
    }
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
      return { result: 'dry-run', commit, release, counts: copy.counts };
    }
    if (await confirm(PUBLISH_WARNING, PUBLISH_CONFIRMATION) !== PUBLISH_CONFIRMATION) {
      throw new Error('Publish cancelled: the confirmation phrase did not match.');
    }
    await requireClean();
    if (commit !== await head()) throw new Error('HEAD changed during preflight. Run the check again.');
    const current = await readLiveRelease(ssh, env, run);
    if (current.release !== previous.release || current.commit !== previous.commit) throw new Error('The live release changed during preflight. Run the check again.');
    entry = { at: date.toISOString(), commit, release, counts: copy.counts, result: 'failed' };
    const shellEnv = { ...env, SSH_TARGET: ssh.target };
    if (changeCode) {
      report('Deploying code release ' + release + '.');
      await run('git', ['tag', release, commit]);
      releaseStarted = true;
      await run('bash', ['infra/server/release.sh', release], { env: shellEnv });
    }
    if (!shared) {
      report('Uploading and switching the Bank.');
      await run('bash', ['infra/server/upload-bank.sh'], {
        env: { ...shellEnv, BANK_SOURCE: copy.bank, BANK_IMAGE_SOURCE: copy.images },
      });
      installedBank = true;
    }
    report('Waiting for public /healthz and running the public smoke test.');
    await waitForHealth(run, env, pause);
    await run(process.execPath, ['scripts/verify-public-live.mjs', ORIGIN, '--skip-load'], { env });
    if (!shared) await writeLocalSync({
      generation: remoteGeneration?.generation ?? 0,
      syncedAt: date.toISOString(),
      release,
      commit,
    }).catch(() => report('Could not update .local/live-bank-sync.json.'));
    entry.result = 'published';
    report('Published and verified ' + release + '.');
    return entry;
  } catch (error) {
    // A disconnected upload may have switched the Bank. Only automate rollback
    // after the upload acknowledges both directories.
    const commands = [
      ...(installedBank ? [[BANK_ROLLBACK]] : []),
      ...(releaseStarted ? [codeRollback(previous.release)] : []),
    ];
    if (commands.length) {
      report(installedBank ? 'Rollback commands (run in this order):' : 'Check the live Bank state before restoring the previous code:');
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
