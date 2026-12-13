// Append-only live-publish tags: every question changed on the live site (publish, bulk, withhold, move, restore)
// is tagged so the PC admin can recheck it after `npm run bank:pull-live`. The file is JSONL sibling state next to
// bank-generation.json (/var/lib/tsa/ on the server, .local/ on the PC); it is not part of the Bank cluster, so a
// Bank copy never carries tags by accident — the pull fetches and merges it explicitly. Local-only RECHECK entries
// mark a tag as rechecked; the tag history itself is never rewritten.
import { appendFile, chmod, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export const LIVE_PUBLISH_TAGS_FILENAME = 'live-publish-tags.jsonl';

export const LIVE_TAG_ACTIONS = Object.freeze(['GENERATE', 'PUBLISH', 'WITHHOLD', 'MOVE', 'RESTORE', 'RECHECK']);
const SECTIONS = new Set(['MATH', 'READING', 'SCIENCE']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** One validated tag entry in fixed field order (stable JSONL lines), or null when the entry is not usable. Pure. */
export function normalizeLiveTag(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (!UUID.test(entry.versionId ?? '') || !LIVE_TAG_ACTIONS.includes(entry.action)) return null;
  const at = typeof entry.at === 'string' ? entry.at : null;
  if (!at || !Number.isFinite(Date.parse(at))) return null;
  const username = typeof entry.username === 'string' ? entry.username.trim().slice(0, 64) : '';
  if (!username) return null;
  return {
    versionId: entry.versionId,
    displayId: typeof entry.displayId === 'string' && entry.displayId ? entry.displayId.slice(0, 64) : null,
    action: entry.action,
    username,
    at,
    ...(entry.generatedViaFreeApi === true ? { generatedViaFreeApi: true } : {}),
    ...(entry.bulk === true ? { bulk: true } : {}),
    ...(SECTIONS.has(entry.section) ? { section: entry.section } : {}),
  };
}

/** The identity of a tag line for merge de-duplication: the same change pulled twice merges to one line. Pure. */
export function liveTagKey(entry) {
  return [entry.versionId, entry.action, entry.username, entry.at, entry.section ?? ''].join('|');
}

/** Parse JSONL tag text into validated entries, skipping blank and broken lines. Pure. */
export function parseLivePublishTags(text) {
  const entries = [];
  for (const line of String(text ?? '').split('\n')) {
    if (!line.trim()) continue;
    try {
      const entry = normalizeLiveTag(JSON.parse(line));
      if (entry) entries.push(entry);
    } catch { /* ignore a truncated or foreign line */ }
  }
  return entries;
}

const byTimeThenKey = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : liveTagKey(a) < liveTagKey(b) ? -1 : liveTagKey(a) > liveTagKey(b) ? 1 : 0);

/**
 * Merge remote (live) tags into the local tag text without duplicates: the union by tag identity, oldest first.
 * Local RECHECK entries survive the merge, and merging the same remote text twice changes nothing. Pure.
 */
export function mergeLivePublishTagTexts(localText, remoteText) {
  const byKey = new Map();
  for (const entry of [...parseLivePublishTags(localText), ...parseLivePublishTags(remoteText)]) {
    if (!byKey.has(liveTagKey(entry))) byKey.set(liveTagKey(entry), entry);
  }
  const merged = [...byKey.values()].sort(byTimeThenKey);
  return merged.length ? `${merged.map((entry) => JSON.stringify(entry)).join('\n')}\n` : '';
}

/**
 * Per-version tag state for the admin list: the latest live change, and whether it still waits for a PC recheck
 * (a RECHECK at or after that change clears it; a newer live change queues it again). Pure.
 */
export function summarizeLiveTags(entries) {
  const byVersion = new Map();
  for (const raw of entries ?? []) {
    const entry = normalizeLiveTag(raw);
    if (!entry) continue;
    const current = byVersion.get(entry.versionId) ?? {};
    // Provenance belongs to the immutable version, even when a later job has no studio record.
    if (entry.generatedViaFreeApi) current.generatedViaFreeApi = true;
    if (entry.action === 'RECHECK') {
      if (!current.recheck || entry.at >= current.recheck.at) current.recheck = entry;
    } else if (!current.change || entry.at >= current.change.at) {
      current.change = entry;
    }
    byVersion.set(entry.versionId, current);
  }
  const summary = new Map();
  for (const [versionId, { change, recheck, generatedViaFreeApi }] of byVersion) {
    if (!change) continue;
    summary.set(versionId, {
      action: change.action,
      username: change.username,
      at: change.at,
      generatedViaFreeApi: generatedViaFreeApi === true,
      bulk: change.bulk === true,
      ...(change.section ? { section: change.section } : {}),
      needsRecheck: !(recheck && recheck.at >= change.at),
      recheckedAt: recheck?.at ?? null,
      recheckedBy: recheck?.username ?? null,
    });
  }
  return summary;
}

/**
 * The tag store backed by one JSONL file (0600, appends queued like the audit log). `now` stamps entries that
 * arrive without a time.
 */
export function createLivePublishTags({ filePath, now = () => new Date() } = {}) {
  let writeQueue = Promise.resolve();

  async function appendTags(entries) {
    const lines = (entries ?? []).map((entry) => normalizeLiveTag({ at: now().toISOString(), ...entry }))
      .filter(Boolean).map((entry) => `${JSON.stringify(entry)}\n`).join('');
    if (!lines) return [];
    const appended = parseLivePublishTags(lines);
    const next = writeQueue.then(async () => {
      await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
      await appendFile(filePath, lines, { mode: 0o600, encoding: 'utf8' });
      await chmod(filePath, 0o600).catch(() => {});
      return appended;
    });
    writeQueue = next.catch(() => {});
    return next;
  }

  async function readAll() {
    await writeQueue;
    const raw = await readFile(filePath, 'utf8').catch((error) => (error?.code === 'ENOENT' ? '' : Promise.reject(error)));
    return parseLivePublishTags(raw);
  }

  return Object.freeze({ filePath, appendTags, readAll });
}
