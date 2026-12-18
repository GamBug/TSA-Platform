// In-memory active-device capacity gate and static Vietnamese Waiting Room response builder.
// Zero database queries: active sessions, /healthz, /waiting-room.html, and admin routes always bypass.
import { createHash } from 'node:crypto';

export const DEFAULT_IDLE_TTL_MS = 20 * 60 * 1000;
export const DEFAULT_RETRY_AFTER_SECONDS = 20;
export const WAITING_ROOM_PATH = '/waiting-room.html';
const SESSION_COOKIE_NAME = 'tsa_local_session';
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * The waiting room's own Content-Security-Policy. The public pages allow scripts from the site only, which would block
 * the room's inline countdown and sleeping cat; this policy allows exactly those inline scripts by their hashes.
 */
export function waitingRoomContentSecurityPolicy(html) {
  const text = Buffer.isBuffer(html) ? html.toString('utf8') : String(html ?? '');
  const hashes = [...text.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(([, script]) => `'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`);
  return `default-src 'none'; script-src ${hashes.length ? hashes.join(' ') : "'none'"}; style-src 'unsafe-inline'; `
    + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
}

function headerValue(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) ?? '';
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return Array.isArray(v) ? v.join('; ') : String(v ?? '');
  }
  return '';
}

export function parseSessionCookie(cookieHeader) {
  if (typeof cookieHeader !== 'string' || !cookieHeader) return null;
  let found = null;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const key = part.slice(0, eq).trim();
    if (key !== SESSION_COOKIE_NAME) continue;
    const val = part.slice(eq + 1).trim();
    if (found !== null) return null; // duplicate cookies are rejected
    found = val;
  }
  return found && SESSION_TOKEN_PATTERN.test(found) ? found : null;
}

export function extractSessionCookieFromSetCookies(setCookies) {
  if (!Array.isArray(setCookies)) return null;
  for (const raw of setCookies) {
    if (typeof raw !== 'string') continue;
    const pair = raw.split(';', 1)[0];
    const eq = pair.indexOf('=');
    if (eq < 1) continue;
    if (pair.slice(0, eq).trim() !== SESSION_COOKIE_NAME) continue;
    const val = pair.slice(eq + 1).trim();
    if (SESSION_TOKEN_PATTERN.test(val)) return val;
  }
  return null;
}

export function createCapacityGate({
  maxActiveDevices = null,
  idleTtlMs = DEFAULT_IDLE_TTL_MS,
  maxKeys = null,
  retryAfterSeconds = DEFAULT_RETRY_AFTER_SECONDS,
  waitingRoomHtml = '',
  now = () => Date.now(),
  onWaitingRoomHit = null,
} = {}) {
  if (maxActiveDevices !== null && (!Number.isSafeInteger(maxActiveDevices) || maxActiveDevices < 1 || maxActiveDevices > 100_000)) {
    throw new RangeError('maxActiveDevices must be an integer from 1 through 100000');
  }
  if (!Number.isSafeInteger(idleTtlMs) || idleTtlMs < 1_000) {
    throw new RangeError('idleTtlMs must be at least 1000 ms');
  }
  if (!Number.isSafeInteger(retryAfterSeconds) || retryAfterSeconds < 1 || retryAfterSeconds > 3600) {
    throw new RangeError('retryAfterSeconds must be an integer from 1 through 3600');
  }
  const effectiveMaxKeys = maxKeys ?? Math.max(10_000, (maxActiveDevices ?? 100) * 4);
  const waitingRoomBuffer = Buffer.isBuffer(waitingRoomHtml)
    ? waitingRoomHtml
    : Buffer.from(String(waitingRoomHtml || '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Phòng chờ</title><body>Hệ thống đang bận, vui lòng thử lại sau.</body></html>'), 'utf8');

  const waitingRoomCsp = waitingRoomContentSecurityPolicy(waitingRoomBuffer);

  const sessions = new Map();
  let waitingRoomHits = 0;
  let admissionsClosed = false;

  function prune(currentTime = now()) {
    let removed = 0;
    for (const [token, lastSeen] of sessions) {
      if (currentTime - lastSeen >= idleTtlMs) {
        sessions.delete(token);
        removed += 1;
      }
    }
    return removed;
  }

  function registerSession(token) {
    if (!token || !SESSION_TOKEN_PATTERN.test(token)) return false;
    const currentTime = now();
    prune(currentTime);
    if (!sessions.has(token) && sessions.size >= effectiveMaxKeys) {
      // Evict oldest entry so memory remains strictly bounded.
      const oldest = sessions.keys().next().value;
      if (oldest !== undefined) sessions.delete(oldest);
    }
    // Re-insert so Map iteration order tracks most recently seen.
    sessions.delete(token);
    sessions.set(token, currentTime);
    return true;
  }

  function touchSession(token) {
    if (!token || !SESSION_TOKEN_PATTERN.test(token)) return false;
    const currentTime = now();
    const seen = sessions.get(token);
    if (seen === undefined) return false;
    if (currentTime - seen >= idleTtlMs) {
      sessions.delete(token);
      return false;
    }
    sessions.delete(token);
    sessions.set(token, currentTime);
    return true;
  }

  function isBypassPath(pathname, searchParams) {
    if (pathname === '/healthz' || pathname === WAITING_ROOM_PATH) return true;
    if (pathname === '/local/admin' || pathname.startsWith('/local/admin/') || pathname.startsWith('/api/admin/')) return true;
    if ((pathname === '/student/' || pathname === '/student' || pathname === '/student/index.html')
        && searchParams?.get('page') === 'admin') {
      return true;
    }
    return false;
  }

  function isHtmlEntry(method, pathname, headers) {
    if (method !== 'GET' && method !== 'HEAD') return false;
    if (pathname !== '/' && pathname !== '/index.html' && pathname !== '/student'
        && pathname !== '/student/' && pathname !== '/student/index.html') {
      return false;
    }
    const accept = headerValue(headers, 'accept').toLowerCase();
    return !accept || accept.includes('text/html') || accept.includes('*/*');
  }

  function checkRequest({ method = 'GET', url = '/', headers = {} } = {}) {
    const currentTime = now();
    prune(currentTime);

    let parsed;
    try { parsed = new URL(url, 'http://127.0.0.1'); } catch { return { allow: true }; }
    const pathname = parsed.pathname;
    if (isBypassPath(pathname, parsed.searchParams)) return { allow: true, bypass: true };

    const token = parseSessionCookie(headerValue(headers, 'cookie'));
    if (token && touchSession(token)) {
      return { allow: true, existingSession: true };
    }

    const overCapacity = maxActiveDevices !== null && sessions.size >= maxActiveDevices;
    if (!admissionsClosed && !overCapacity) return { allow: true };

    if (method === 'POST' && pathname === '/local-auth/guest') {
      waitingRoomHits += 1;
      if (typeof onWaitingRoomHit === 'function') {
        try { onWaitingRoomHit(currentTime); } catch {}
      }
      return {
        allow: false,
        status: 503,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Retry-After': String(retryAfterSeconds),
        },
        body: JSON.stringify({
          error: 'SITE_AT_CAPACITY',
          retryAfterSeconds,
          waitingRoomPath: WAITING_ROOM_PATH,
        }),
      };
    }

    if (isHtmlEntry(method, pathname, headers)) {
      waitingRoomHits += 1;
      if (typeof onWaitingRoomHit === 'function') {
        try { onWaitingRoomHit(currentTime); } catch {}
      }
      return {
        allow: false,
        status: 503,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': waitingRoomCsp,
          'Retry-After': String(retryAfterSeconds),
        },
        body: waitingRoomBuffer,
      };
    }

    return { allow: true };
  }

  function observeResponse({ method = 'GET', pathname = '/', status = 200, setCookies = [], requestHeaders = {} } = {}) {
    if (method !== 'POST' || pathname !== '/local-auth/guest') return;
    if (status === 201) {
      const issued = extractSessionCookieFromSetCookies(setCookies);
      if (issued) registerSession(issued);
      return;
    }
    if (status === 200) {
      const existing = parseSessionCookie(headerValue(requestHeaders, 'cookie'));
      if (existing) registerSession(existing);
    }
  }

  function stats() {
    prune();
    return {
      enabled: maxActiveDevices !== null,
      activeDevices: sessions.size,
      maxActiveDevices,
      waitingRoomHits,
    };
  }

  return Object.freeze({
    enabled: maxActiveDevices !== null,
    waitingRoomBuffer,
    waitingRoomCsp,
    checkRequest,
    observeResponse,
    registerSession,
    touchSession,
    prune,
    stats,
    setAdmissionsClosed(closed) { admissionsClosed = Boolean(closed); },
    isAdmissionsClosed: () => admissionsClosed,
  });
}
