// Append-only, 0600, size-bounded JSONL audit log for admin authentication, account changes, and Bank actions.
// Never records passwords, session tokens, CSRF tokens, OTP codes, or API keys.
import { appendFile, chmod, mkdir, readFile, rename, stat } from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const REDACTED_KEYS = /pass|token|secret|csrf|totp|recovery|key|auth|cookie/i;

function sanitizeDetail(detail) {
  if (detail === undefined || detail === null) return null;
  if (typeof detail === 'string') return detail.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 240) || null;
  if (typeof detail !== 'object' || Array.isArray(detail)) return null;
  const clean = {};
  for (const [key, value] of Object.entries(detail)) {
    if (REDACTED_KEYS.test(key)) continue;
    if (typeof value === 'string') clean[key] = value.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 160);
    else if (typeof value === 'number' || typeof value === 'boolean') clean[key] = value;
    else if (Array.isArray(value)) clean[key] = value.filter((item) => typeof item === 'string').slice(0, 16);
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

/**
 * Create an append-only audit log backed by `filePath` (or in-memory ring buffer when `filePath` is null).
 */
export function createAdminAudit({
  filePath = null,
  maxBytes = DEFAULT_MAX_BYTES,
  now = () => new Date(),
} = {}) {
  const memory = [];
  let writeQueue = Promise.resolve();

  function buildEntry({ actor = null, role = null, ip = 'local', action, targetId = null, outcome = 'SUCCESS', detail = null } = {}) {
    return {
      at: now().toISOString(),
      actor: typeof actor === 'string' && actor.trim() ? actor.trim().slice(0, 64) : null,
      role: typeof role === 'string' ? role : null,
      ip: typeof ip === 'string' && ip ? ip.slice(0, 64) : 'local',
      action: String(action || 'UNKNOWN').slice(0, 64),
      targetId: typeof targetId === 'string' && targetId ? targetId.slice(0, 128) : null,
      outcome: String(outcome || 'SUCCESS').slice(0, 32),
      detail: sanitizeDetail(detail),
    };
  }

  function append(input) {
    const entry = buildEntry(input);
    memory.push(entry);
    if (memory.length > 500) memory.shift();
    if (!filePath) return Promise.resolve(entry);
    const line = `${JSON.stringify(entry)}\n`;
    const next = writeQueue.then(async () => {
      await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
      const info = await stat(filePath).catch(() => null);
      if (info && info.size + Buffer.byteLength(line) > maxBytes) {
        await rename(filePath, `${filePath}.1`).catch(() => {});
      }
      await appendFile(filePath, line, { mode: 0o600, encoding: 'utf8' });
      await chmod(filePath, 0o600);
      return entry;
    });
    writeQueue = next.catch(() => {});
    return next;
  }

  async function list({ limit = 100 } = {}) {
    const capped = Math.max(1, Math.min(200, Number(limit) || 100));
    await writeQueue;
    if (!filePath) return [...memory].reverse().slice(0, capped);
    const raw = await readFile(filePath, 'utf8').catch((error) => (error?.code === 'ENOENT' ? '' : Promise.reject(error)));
    if (!raw.trim()) return [];
    const lines = raw.trim().split('\n');
    const items = [];
    for (let i = lines.length - 1; i >= 0 && items.length < capped; i -= 1) {
      try {
        const parsed = JSON.parse(lines[i]);
        if (parsed && typeof parsed === 'object') items.push(parsed);
      } catch { /* ignore truncated tail line */ }
    }
    return items;
  }

  return Object.freeze({ append, list });
}
