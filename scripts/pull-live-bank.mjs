// Pull the live Bank (/var/lib/tsa/track-b and track-b-images) from the VPS into .local/,
// backing up any existing local Bank first and updating .local/live-bank-sync.json.
import { execFile, spawn } from 'node:child_process';
import { cp, lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  BANK_GENERATION_FILENAME,
  LOCAL_BANK_SYNC_FILENAME,
  writeLocalBankSync,
} from '../src/local/admin/live-sync.mjs';
import {
  LIVE_PUBLISH_TAGS_FILENAME,
  mergeLivePublishTagTexts,
  parseLivePublishTags,
} from '../src/local/admin/live-publish-tags.mjs';

const exec = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REMOTE_ROOT = '/var/lib/tsa';

async function defaultRun(file, args, { env = process.env } = {}) {
  const { stdout } = await exec(file, args, { cwd: ROOT, env, maxBuffer: 10 * 1024 * 1024 });
  return stdout.trim();
}

async function assertNoSymlinks(directory) {
  const stack = [directory];
  while (stack.length) {
    const current = stack.pop();
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const target = path.join(current, entry.name);
      const info = await lstat(target);
      if (info.isSymbolicLink()) {
        throw new Error(`Refused pulled file: symlink found at ${path.relative(directory, target)}`);
      }
      if (info.isDirectory()) stack.push(target);
    }
  }
}

async function defaultDownloadTar({ sshArgs, stage, env }) {
  await mkdir(stage, { recursive: true, mode: 0o700 });
  await new Promise((resolve, reject) => {
    const ssh = spawn('ssh', [...sshArgs, `sudo -n -u tsa tar -C ${REMOTE_ROOT} --exclude=postmaster.pid -cf - track-b track-b-images`], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const tar = spawn('tar', ['-C', stage, '--no-same-owner', '--no-same-permissions', '-xf', '-'], {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let sshErr = '';
    let tarErr = '';
    ssh.stderr.on('data', (chunk) => { sshErr += chunk.toString(); });
    tar.stderr.on('data', (chunk) => { tarErr += chunk.toString(); });
    ssh.stdout.pipe(tar.stdin);
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      ssh.kill('SIGTERM');
      tar.kill('SIGTERM');
      reject(err);
    };
    ssh.once('error', fail);
    tar.once('error', fail);
    let sshCode = null;
    let tarCode = null;
    const checkDone = () => {
      if (sshCode === null || tarCode === null || settled) return;
      settled = true;
      if (sshCode !== 0 || tarCode !== 0) {
        reject(new Error(`Remote Bank download failed (ssh=${sshCode}, tar=${tarCode}): ${sshErr || tarErr}`));
      } else {
        resolve();
      }
    };
    ssh.once('close', (code) => { sshCode = code ?? 1; checkDone(); });
    tar.once('close', (code) => { tarCode = code ?? 1; checkDone(); });
  });
}

function sshOptions(env) {
  const target = env.SSH_TARGET || 'vps';
  if (target.trim() !== target || !/^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(target)) {
    throw new Error('SSH_TARGET must be an SSH host alias or user@host.');
  }
  if (!env.SSH_AUTH_SOCK) throw new Error('No SSH agent is available. Start it and run ssh-add with your deploy key.');
  return {
    target,
    args: ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', 'ServerAliveInterval=10', '-o', 'ServerAliveCountMax=3', target],
  };
}

export async function pullLiveBank({
  root = ROOT,
  env = process.env,
  run = defaultRun,
  downloadTar = defaultDownloadTar,
  now = () => new Date(),
  report = console.log,
} = {}) {
  const localDir = path.join(root, '.local');
  const localBank = path.join(localDir, 'track-b');
  const localImages = path.join(localDir, 'track-b-images');
  const backupsDir = path.join(localDir, 'track-b-backups');
  const syncFile = path.join(localDir, LOCAL_BANK_SYNC_FILENAME);

  const pidExists = await lstat(path.join(localBank, 'postmaster.pid')).then(() => true, () => false);
  if (pidExists) {
    throw new Error('The local Bank is open (.local/track-b/postmaster.pid). Stop demo:uni and the Bank server first.');
  }

  const ssh = sshOptions(env);
  report(`Checking live Bank on ${ssh.target}…`);
  await run('ssh', [...ssh.args, 'true'], { env });
  const remoteOpen = await run('ssh', [...ssh.args, `sudo -n -u tsa test ! -e ${REMOTE_ROOT}/track-b/postmaster.pid && echo closed || echo open`], { env });
  if (remoteOpen.trim() !== 'closed') {
    throw new Error('Remote /var/lib/tsa/track-b is currently busy with an admin write. Try again in a few seconds.');
  }

  const rawGen = await run('ssh', [...ssh.args, `sudo -n -u tsa cat ${REMOTE_ROOT}/${BANK_GENERATION_FILENAME} 2>/dev/null || true`], { env });
  let remoteGen = { generation: 0, updatedAt: null, updatedBy: null };
  if (rawGen.trim()) {
    try {
      const parsed = JSON.parse(rawGen);
      if (Number.isSafeInteger(parsed?.generation) && parsed.generation >= 0) remoteGen = parsed;
    } catch {
      throw new Error('Remote bank-generation.json is unreadable.');
    }
  }

  // Live-publish tags ride along like the generation watermark: fetched separately (an older server may not
  // have the file yet) and merged into .local/ only after the Bank swap succeeds, so a failed pull cannot
  // leave local tags ahead of the local Bank.
  const remoteTags = await run('ssh', [...ssh.args, `sudo -n -u tsa cat ${REMOTE_ROOT}/${LIVE_PUBLISH_TAGS_FILENAME} 2>/dev/null || true`], { env });

  const stamp = now().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(2, 15);
  await mkdir(localDir, { recursive: true, mode: 0o700 });
  const stage = path.join(localDir, `pull-stage-${stamp}`);
  try {
    report('Downloading /var/lib/tsa/track-b and track-b-images…');
    await downloadTar({ sshArgs: ssh.args, stage, env });
    const stagedBank = path.join(stage, 'track-b');
    const stagedImages = path.join(stage, 'track-b-images');
    const marker = await lstat(path.join(stagedBank, '.tsa-track-b-cluster')).then((s) => s.isFile(), () => false);
    if (!marker) throw new Error('Downloaded track-b directory is missing .tsa-track-b-cluster.');
    await assertNoSymlinks(stagedBank);
    const imagesPresent = await lstat(stagedImages).then((s) => s.isDirectory(), () => false);
    if (imagesPresent) await assertNoSymlinks(stagedImages);

    const hasExistingBank = await lstat(localBank).then((s) => s.isDirectory(), () => false);
    if (hasExistingBank) {
      await mkdir(backupsDir, { recursive: true, mode: 0o700 });
      const backupTarget = path.join(backupsDir, `pre-pull-${stamp}`);
      report(`Backing up existing .local/track-b to ${path.relative(root, backupTarget)}…`);
      await cp(localBank, backupTarget, { recursive: true, verbatimSymlinks: false });
    }

    const prevBank = `${localBank}.pre-pull-${stamp}`;
    const prevImages = `${localImages}.pre-pull-${stamp}`;
    let movedBank = false;
    let movedImages = false;
    try {
      if (hasExistingBank) { await rename(localBank, prevBank); movedBank = true; }
      await rename(stagedBank, localBank);
      if (imagesPresent) {
        const hasImages = await lstat(localImages).then(() => true, () => false);
        if (hasImages) { await rename(localImages, prevImages); movedImages = true; }
        await rename(stagedImages, localImages);
      }
      if (movedBank) await rm(prevBank, { recursive: true, force: true });
      if (movedImages) await rm(prevImages, { recursive: true, force: true });
    } catch (swapError) {
      if (movedBank) await rm(localBank, { recursive: true, force: true }).catch(() => {});
      if (movedBank) await rename(prevBank, localBank).catch(() => {});
      if (movedImages) await rm(localImages, { recursive: true, force: true }).catch(() => {});
      if (movedImages) await rename(prevImages, localImages).catch(() => {});
      throw swapError;
    }

    const tagsFile = path.join(localDir, LIVE_PUBLISH_TAGS_FILENAME);
    const localTags = await readFile(tagsFile, 'utf8').catch((error) => (error?.code === 'ENOENT' ? '' : Promise.reject(error)));
    const mergedTags = mergeLivePublishTagTexts(localTags, remoteTags);
    const tagsPresent = await lstat(tagsFile).then(() => true, () => false);
    if (mergedTags !== localTags || !tagsPresent) {
      await writeFile(tagsFile, mergedTags, { encoding: 'utf8', mode: 0o600 });
    }
    const tagCount = parseLivePublishTags(mergedTags).length;
    const tagsAdded = tagCount - parseLivePublishTags(localTags).length;

    const synced = await writeLocalBankSync(syncFile, {
      generation: remoteGen.generation,
      syncedAt: now().toISOString(),
      remoteUpdatedAt: remoteGen.updatedAt ?? null,
      remoteUpdatedBy: remoteGen.updatedBy ?? null,
    });
    report(`Synced live Bank (generation ${synced.generation}, ${tagCount} live-publish tag${tagCount === 1 ? '' : 's'}).`);
    return { ok: true, generation: synced.generation, synced, tags: tagCount, tagsAdded };
  } finally {
    await rm(stage, { recursive: true, force: true }).catch(() => {});
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    await pullLiveBank();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
