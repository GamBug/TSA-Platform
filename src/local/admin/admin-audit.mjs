// Append-only, 0600, size-bounded JSONL audit log for admin authentication, account changes, and Bank actions.
// Never records passwords, session tokens, CSRF tokens, OTP codes, API keys, or raw IP addresses.
import { appendFile, chmod, mkdir, readFile, rename, stat } from 'node:fs/promises';
import { isIP } from 'node:net';
import path from 'node:path';

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const REDACTED_KEYS = /pass|token|secret|csrf|totp|recovery|key|auth|cookie|rawip|clientip/i;
const SECRET_VALUE_PATTERN = /(scrypt:[0-9a-f:]+|Bearer\s+\S+|sk-[A-Za-z0-9_-]{8,})/gi;

export const AUDIT_BANK_CHANGE_ACTIONS = new Set([
  'QUESTION_PUBLISH', 'QUESTION_WITHHOLD', 'QUESTION_RESTORE', 'QUESTION_MOVE',
  'QUESTIONS_BULK_PUBLISH', 'QUESTIONS_BULK_WITHHOLD', 'QUESTIONS_BULK_RESTORE',
  'PUBLISH', 'STUDIO_PUBLISH', 'STUDIO_SAVE_DRAFTS', 'DRAFT_SUBMIT', 'INBOX_RUN', 'POOL_SETUP', 'UNDO_REVERSE',
  'PAPER_FILL', 'PAPER_PUBLISH', 'PAPER_WITHDRAW', 'FULL_TEST_ADD', 'FULL_TEST_REMOVE',
]);

function cleanShortText(value, maxLen) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
  return cleaned || null;
}

function expandIpv6(address) {
  const lower = address.toLowerCase();
  if (!lower.includes('::')) return lower.split(':').map((g) => g.replace(/^0+(?=.)/, '') || '0');
  const [head, tail = ''] = lower.split('::');
  const headGroups = head === '' ? [] : head.split(':');
  const tailGroups = tail === '' ? [] : tail.split(':');
  const missing = 8 - headGroups.length - tailGroups.length;
  if (missing < 0) return null;
  return [...headGroups, ...Array(missing).fill('0'), ...tailGroups]
    .map((g) => g.replace(/^0+(?=.)/, '') || '0');
}

function maskIpv4(address) {
  const octets = address.split('.');
  if (octets.length !== 4) return 'unknown';
  return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
}

/**
 * Mask raw IP addresses after permitted processing (e.g. rate limiting / lockout).
 * IPv4 -> /24; IPv6 -> /48; IPv4-mapped IPv6 -> IPv4 /24; preserves 'local' and 'unknown'.
 */
export function maskIpAddress(rawIp) {
  if (rawIp === undefined || rawIp === null) return 'local';
  let clean = String(rawIp).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!clean) return 'local';
  if (clean === 'local' || clean === 'unknown' || clean === 'masked') return clean;

  // Strip optional port on IPv4:port or [IPv6]:port before masking.
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(clean);
  if (bracketed) clean = bracketed[1];
  else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(clean)) clean = clean.slice(0, clean.lastIndexOf(':'));

  const maskedV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.0\/24$/.exec(clean);
  if (maskedV4 && maskedV4.slice(1).every((n) => Number(n) <= 255)) return clean;

  if (clean.endsWith('/48') || clean.endsWith('/64')) {
    const base = clean.slice(0, -3);
    if (isIP(base) === 6) {
      const groups = expandIpv6(base);
      if (groups && groups.length >= 3) return `${groups.slice(0, 3).join(':')}::/48`;
    }
  }

  const version = isIP(clean);
  if (version === 4) return maskIpv4(clean);
  if (version === 6) {
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(clean);
    if (mapped && isIP(mapped[1]) === 4) return maskIpv4(mapped[1]);
    const groups = expandIpv6(clean);
    if (groups && groups.length >= 3) return `${groups.slice(0, 3).join(':')}::/48`;
  }
  return 'unknown';
}

function scrubStringValue(value, maxLen) {
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(SECRET_VALUE_PATTERN, '[REDACTED]').trim();
  return cleaned.slice(0, maxLen);
}

function sanitizeDetail(detail) {
  if (detail === undefined || detail === null) return null;
  if (typeof detail === 'string') return scrubStringValue(detail, 240) || null;
  if (typeof detail !== 'object' || Array.isArray(detail)) return null;
  const clean = {};
  for (const [key, value] of Object.entries(detail)) {
    if (REDACTED_KEYS.test(key)) continue;
    if (typeof value === 'string') clean[key] = scrubStringValue(value, 160);
    else if (typeof value === 'number' || typeof value === 'boolean') clean[key] = value;
    else if (Array.isArray(value)) {
      clean[key] = value.filter((item) => typeof item === 'string').map((item) => scrubStringValue(item, 80)).slice(0, 16);
    }
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

function cleanRole(role) {
  if (role === 'OWNER' || role === 'SUB_ADMIN') return role;
  return null;
}

function cleanSource(source, fallback = null) {
  if (source === 'local' || source === 'live') return source;
  return fallback === 'local' || fallback === 'live' ? fallback : null;
}

function parseTimeBound(value, endOfDay = false) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const dateMatch = DATE_PATTERN.exec(trimmed);
  if (dateMatch) {
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);
    const utcMidnight = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
    const check = new Date(utcMidnight);
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
      throw new RangeError('Invalid date filter');
    }
    const vnStart = utcMidnight - VN_OFFSET_MS;
    return endOfDay ? vnStart + DAY_MS - 1 : vnStart;
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) throw new RangeError('Invalid timestamp filter');
  return parsed;
}

export function categoryOfAuditEntry(entry) {
  const action = String(entry?.action ?? '');
  if (AUDIT_BANK_CHANGE_ACTIONS.has(action)) return 'bank';
  if ((action.startsWith('AUTH_') && action !== 'AUTH_REVOKE_ALL') || action.startsWith('TOTP_')) return 'auth';
  if (action.startsWith('ACCOUNT_') || action === 'AUTH_REVOKE_ALL' || action === 'SESSION_REVOKE') return 'accounts';
  if (action === 'FEEDBACK_STATUS') return 'feedback';
  if (action.startsWith('DENIED_')) return 'denied';
  return 'other';
}

function safeErrorMessage(error) {
  const code = typeof error?.code === 'string' && error.code ? error.code : 'WRITE_FAILED';
  return `Audit log persistence failed (${code}).`;
}

/**
 * Create an append-only audit log backed by `filePath` (or in-memory ring buffer when `filePath` is null).
 */
export function createAdminAudit({
  filePath = null,
  maxBytes = DEFAULT_MAX_BYTES,
  now = () => new Date(),
  defaultHost = null,
  defaultSource = 'local',
} = {}) {
  const memory = [];
  let memoryDroppedCount = 0;
  let writeQueue = Promise.resolve();
  let writeFailureCount = 0;
  let lastWriteError = null;
  let lastWriteSuccessAt = null;
  const fallbackHost = cleanShortText(defaultHost, 128);
  const fallbackSource = cleanSource(defaultSource, 'local');

  function buildEntry({
    actor = null,
    claimedUsername = null,
    role = null,
    ip = 'local',
    host = fallbackHost,
    source = fallbackSource,
    region = null,
    action,
    targetId = null,
    outcome = 'SUCCESS',
    detail = null,
  } = {}) {
    const cleanRegion = cleanShortText(region, 120);
    return {
      at: now().toISOString(),
      actor: cleanShortText(actor, 64),
      claimedUsername: cleanShortText(claimedUsername, 64),
      role: cleanRole(role),
      ip: maskIpAddress(ip),
      host: cleanShortText(host, 128) ?? fallbackHost,
      source: cleanSource(source, fallbackSource),
      ...(cleanRegion ? { region: cleanRegion } : {}),
      action: String(action || 'UNKNOWN').slice(0, 64),
      targetId: cleanShortText(targetId, 128),
      outcome: String(outcome || 'SUCCESS').slice(0, 32),
      detail: sanitizeDetail(detail),
    };
  }

  function normalizeLoadedEntry(parsed) {
    const cleanRegion = cleanShortText(parsed.region, 120);
    return {
      at: typeof parsed.at === 'string' ? parsed.at : '',
      actor: cleanShortText(parsed.actor, 64),
      claimedUsername: cleanShortText(parsed.claimedUsername, 64),
      role: cleanRole(parsed.role),
      ip: maskIpAddress(parsed.ip),
      host: cleanShortText(parsed.host, 128) ?? fallbackHost,
      source: cleanSource(parsed.source, fallbackSource),
      ...(cleanRegion ? { region: cleanRegion } : {}),
      action: String(parsed.action || 'UNKNOWN').slice(0, 64),
      targetId: cleanShortText(parsed.targetId, 128),
      outcome: String(parsed.outcome || 'SUCCESS').slice(0, 32),
      detail: sanitizeDetail(parsed.detail),
    };
  }

  function append(input) {
    const entry = buildEntry(input);
    if (!filePath) {
      memory.push(entry);
      if (memory.length > 500) {
        memory.shift();
        memoryDroppedCount += 1;
      }
      lastWriteSuccessAt = entry.at;
      return Promise.resolve(entry);
    }
    const line = `${JSON.stringify(entry)}\n`;
    const next = writeQueue.then(async () => {
      try {
        await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
        const info = await stat(filePath).catch((error) => (error?.code === 'ENOENT' ? null : Promise.reject(error)));
        if (info && info.size + Buffer.byteLength(line) > maxBytes) {
          await rename(filePath, `${filePath}.1`).catch((error) => (error?.code === 'ENOENT' ? null : Promise.reject(error)));
        }
        await appendFile(filePath, line, { mode: 0o600, encoding: 'utf8' });
        await chmod(filePath, 0o600);
        lastWriteSuccessAt = entry.at;
        return entry;
      } catch (error) {
        writeFailureCount += 1;
        lastWriteError = {
          at: now().toISOString(),
          code: typeof error?.code === 'string' && error.code ? error.code : 'WRITE_FAILED',
          message: safeErrorMessage(error),
        };
        throw error;
      }
    });
    writeQueue = next.catch(() => {});
    return next;
  }

  async function readFileEntries(targetPath) {
    const raw = await readFile(targetPath, 'utf8').catch((error) => (error?.code === 'ENOENT' ? null : Promise.reject(error)));
    if (raw === null) return { exists: false, entries: [], malformedLines: 0 };
    if (!raw.trim()) return { exists: true, entries: [], malformedLines: 0 };
    const lines = raw.trim().split('\n');
    const entries = [];
    let malformedLines = 0;
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (!lines[i].trim()) continue;
      try {
        const parsed = JSON.parse(lines[i]);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) entries.push(normalizeLoadedEntry(parsed));
        else malformedLines += 1;
      } catch {
        malformedLines += 1;
      }
    }
    return { exists: true, entries, malformedLines };
  }

  function status() {
    return {
      writable: Boolean(filePath),
      failedCount: writeFailureCount,
      lastError: lastWriteError,
      lastSuccessAt: lastWriteSuccessAt,
    };
  }

  async function query({
    limit = 100,
    account = '',
    identityType = 'all',
    outcome = '',
    action = '',
    category = 'all',
    source = 'all',
    host = '',
    from = '',
    to = '',
  } = {}) {
    const capped = Math.max(1, Math.min(500, Number(limit) || 100));
    const fromMs = parseTimeBound(from, false);
    const toMs = parseTimeBound(to, true);
    if (fromMs !== null && toMs !== null && fromMs > toMs) {
      throw new RangeError('from must not be after to');
    }
    const accountNeedle = typeof account === 'string' ? account.trim().toLowerCase() : '';
    const outcomeList = typeof outcome === 'string' && outcome.trim()
      ? new Set(outcome.split(',').map((item) => item.trim().toUpperCase()).filter(Boolean))
      : null;
    const actionNeedle = typeof action === 'string' ? action.trim().toUpperCase() : '';
    const hostNeedle = typeof host === 'string' ? host.trim().toLowerCase() : '';
    const normalizedIdentity = ['all', 'verified', 'claimed_only'].includes(identityType) ? identityType : 'all';
    const normalizedSource = ['all', 'local', 'live'].includes(source) ? source : 'all';
    const normalizedCategory = ['all', 'bank', 'auth', 'login', 'accounts', 'feedback', 'denied', 'other'].includes(category)
      ? category
      : 'all';

    await writeQueue;

    let allEntries = [];
    let hasRotatedFile = false;
    let malformedLines = 0;
    let readError = null;

    if (!filePath) {
      allEntries = [...memory].reverse();
    } else {
      try {
        const active = await readFileEntries(filePath);
        const rotated = await readFileEntries(`${filePath}.1`);
        hasRotatedFile = rotated.exists;
        malformedLines = active.malformedLines + rotated.malformedLines;
        allEntries = [...active.entries, ...rotated.entries];
      } catch (error) {
        readError = {
          code: typeof error?.code === 'string' && error.code ? error.code : 'READ_FAILED',
          message: 'Audit log could not be read completely.',
        };
      }
    }

    let earliestAt = null;
    let latestAt = null;
    for (const entry of allEntries) {
      if (!entry.at) continue;
      if (latestAt === null || entry.at > latestAt) latestAt = entry.at;
      if (earliestAt === null || entry.at < earliestAt) earliestAt = entry.at;
    }

    const matched = allEntries.filter((entry) => {
      if (accountNeedle) {
        const actorMatch = entry.actor?.toLowerCase().includes(accountNeedle) ?? false;
        const claimedMatch = entry.claimedUsername?.toLowerCase().includes(accountNeedle) ?? false;
        if (!actorMatch && !claimedMatch) return false;
      }
      if (normalizedIdentity === 'verified' && !entry.actor) return false;
      if (normalizedIdentity === 'claimed_only' && (entry.actor || !entry.claimedUsername)) return false;
      if (outcomeList && !outcomeList.has(entry.outcome.toUpperCase())) return false;
      if (actionNeedle && entry.action.toUpperCase() !== actionNeedle) return false;
      if (normalizedCategory === 'login' && entry.action !== 'AUTH_LOGIN') return false;
      if (normalizedCategory !== 'all' && normalizedCategory !== 'login' && categoryOfAuditEntry(entry) !== normalizedCategory) return false;
      if (normalizedSource !== 'all' && entry.source !== normalizedSource) return false;
      if (hostNeedle && !(entry.host?.toLowerCase().includes(hostNeedle) ?? false)) return false;
      if (fromMs !== null || toMs !== null) {
        const entryMs = Date.parse(entry.at);
        if (!Number.isFinite(entryMs)) return false;
        if (fromMs !== null && entryMs < fromMs) return false;
        if (toMs !== null && entryMs > toMs) return false;
      }
      return true;
    });

    const items = matched.slice(0, capped);
    const truncatedByLimit = matched.length > capped;
    const rotatedHistoryPruned = hasRotatedFile;
    const complete = !hasRotatedFile
      && !truncatedByLimit
      && malformedLines === 0
      && readError === null
      && writeFailureCount === 0
      && memoryDroppedCount === 0;

    return {
      items,
      totalMatched: matched.length,
      coverage: {
        complete,
        hasRotatedFile,
        rotatedHistoryPruned,
        truncatedByLimit,
        malformedLines,
        readError,
        totalScanned: allEntries.length,
        earliestAt,
        latestAt,
        memoryDroppedCount,
      },
      writeStatus: status(),
    };
  }

  async function list({ limit = 100 } = {}) {
    const capped = Math.max(1, Math.min(200, Number(limit) || 100));
    const result = await query({ limit: capped });
    return result.items;
  }

  return Object.freeze({ append, list, query, status });
}
