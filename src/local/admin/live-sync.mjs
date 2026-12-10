// Live-vs-local Bank generation watermark and divergence guard.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const BANK_GENERATION_FILENAME = 'bank-generation.json';
export const LOCAL_BANK_SYNC_FILENAME = 'live-bank-sync.json';

const queues = new Map();

function enqueue(key, work) {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.then(work, work);
  queues.set(key, next);
  next.finally(() => {
    if (queues.get(key) === next) queues.delete(key);
  });
  return next;
}

async function writeAtomicJson(filePath, payload) {
  const dir = path.dirname(filePath);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  await rename(tmp, filePath);
}

/** Read a JSON watermark file, returning null when absent or unparseable. */
export async function readBankGeneration(filePath) {
  try {
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Number.isSafeInteger(parsed.generation) || parsed.generation < 0) return null;
    return parsed;
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    return null;
  }
}

/** Atomically overwrite a Bank generation watermark file. */
export async function writeBankGeneration(filePath, payload) {
  await writeAtomicJson(filePath, payload);
  return payload;
}

/** Atomically increment the live Bank generation watermark after a confirmed Bank write. */
export function bumpBankGeneration(filePath, {
  updatedBy = 'AdminBao',
  action = 'BANK_WRITE',
  reason = null,
  now = () => new Date(),
} = {}) {
  const resolved = path.resolve(filePath);
  return enqueue(resolved, async () => {
    const current = await readBankGeneration(resolved);
    const generation = (current?.generation ?? 0) + 1;
    const next = {
      generation,
      updatedAt: now().toISOString(),
      updatedBy: String(updatedBy || 'AdminBao'),
      action: String(action || 'BANK_WRITE'),
      ...(reason ? { reason: String(reason).slice(0, 200) } : {}),
    };
    await writeAtomicJson(resolved, next);
    return next;
  });
}

export async function readLocalBankSync(filePath) {
  try {
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Number.isSafeInteger(parsed.generation) || parsed.generation < 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function writeLocalBankSync(filePath, payload) {
  await writeAtomicJson(filePath, payload);
  return payload;
}

/**
 * Compare the remote VPS Bank generation watermark against the last local synced generation.
 * Refuses laptop uploads that would silently clobber newer edits made directly on live web. Pure.
 */
export function checkLiveBankDivergence({ remoteGeneration, localSynced, forceOverwriteLive = false } = {}) {
  const remoteGen = Number.isSafeInteger(remoteGeneration?.generation) ? remoteGeneration.generation : 0;
  const localGen = Number.isSafeInteger(localSynced?.generation) ? localSynced.generation : 0;
  if (remoteGen > localGen && !forceOverwriteLive) {
    const editor = remoteGeneration?.updatedBy ? ` by ${remoteGeneration.updatedBy}` : '';
    const when = remoteGeneration?.updatedAt ? ` at ${remoteGeneration.updatedAt}` : '';
    return {
      diverged: true,
      remoteGen,
      localGen,
      reason: `Live Bank on the server has newer web edits (generation ${remoteGen}${editor}${when} vs local synced ${localGen}). Run \`npm run bank:pull-live\` first to sync, or pass \`--force-overwrite-live\` to replace it.`,
    };
  }
  return { diverged: false, remoteGen, localGen, reason: null };
}
