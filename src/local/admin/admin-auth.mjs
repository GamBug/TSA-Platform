// Admin sessions and authentication for OWNER (AdminBao) and SUB_ADMIN contributors on one loopback origin.
// Enforces timing-safe scrypt verification, optional RFC 6238 TOTP 2FA, bounded per-IP and per-username sliding
// lockouts, 5-session-per-user cap, idle timeout, and explicit strong password enforcement in writable live mode.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { maskIpAddress } from './admin-audit.mjs';

export const ADMIN_USERNAME = 'AdminBao';
export const OWNER_CANONICAL = 'adminbao';
export const DEFAULT_PASSWORD_HASH = 'scrypt:9990d051c1f7ff8feee3f26044d52043:f2f9fa5e07ef5a238089e2e07c6aa797869524df708f60b1c6f01192df52e085';
export const ADMIN_SESSION_COOKIE = 'tsa_admin_session';

export const OWNER_PERMISSIONS = Object.freeze({
  canUseAiStudio: true,
  canCreateManual: true,
  canViewBank: true,
  canViewAnswerKeys: true,
  canViewHiddenQuestions: true,
  canViewFeedback: true,
  dailyAiLimit: null,
});

const SESSION_MILLISECONDS = 8 * 60 * 60 * 1000;
const LIVE_IDLE_MILLISECONDS = 2 * 60 * 60 * 1000;
const MAX_IP_FAILURES = 5;
const MAX_USER_FAILURES = 10;
const LOCKOUT_MILLISECONDS = 15 * 60 * 1000;
const MAX_LOCKOUT_KEYS = 5000;
const MAX_SESSIONS_PER_USER = 5;
const MIN_LIVE_OWNER_PASSWORD = 6;
const MAX_PASSWORD_LENGTH = 200;
const SCRYPT_HASH_PATTERN = /^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function hashPassword(password, salt = randomBytes(16)) {
  return `scrypt:${salt.toString('hex')}:${scryptSync(String(password), salt, 32).toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split(':');
  if (scheme !== 'scrypt' || !saltHex || !hashHex || typeof password !== 'string' || password.length > MAX_PASSWORD_LENGTH) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

/**
 * Resolve AdminBao's password hash from `passwordHash` or `env`. Refuses startup when `requireExplicitOwnerPassword`
 * is true unless a strong explicit `DEMO_ADMIN_PASSWORD` (>= 6 chars) or non-default `DEMO_ADMIN_PASSWORD_HASH` is set.
 */
export function resolveOwnerPasswordHash({ env = process.env, passwordHash = null, requireExplicitOwnerPassword = false } = {}) {
  if (typeof passwordHash === 'string' && passwordHash.length > 0) {
    if (!SCRYPT_HASH_PATTERN.test(passwordHash)) throw new Error('Explicit owner passwordHash must be a valid scrypt hash.');
    if (requireExplicitOwnerPassword && passwordHash.toLowerCase() === DEFAULT_PASSWORD_HASH) {
      throw new Error('Writable live admin cannot use the committed default AdminBao password hash.');
    }
    return passwordHash;
  }
  const rawPassword = typeof env.DEMO_ADMIN_PASSWORD === 'string' ? env.DEMO_ADMIN_PASSWORD : '';
  const rawHash = typeof env.DEMO_ADMIN_PASSWORD_HASH === 'string' ? env.DEMO_ADMIN_PASSWORD_HASH.trim() : '';
  if (requireExplicitOwnerPassword) {
    if (rawPassword) {
      if (rawPassword.includes('\0') || rawPassword.length < MIN_LIVE_OWNER_PASSWORD || rawPassword.length > MAX_PASSWORD_LENGTH) {
        throw new Error(`Writable live admin requires DEMO_ADMIN_PASSWORD to be ${MIN_LIVE_OWNER_PASSWORD}-${MAX_PASSWORD_LENGTH} characters.`);
      }
      return hashPassword(rawPassword);
    }
    if (rawHash) {
      if (!SCRYPT_HASH_PATTERN.test(rawHash) || rawHash.toLowerCase() === DEFAULT_PASSWORD_HASH) {
        throw new Error('Writable live admin requires a non-default scrypt DEMO_ADMIN_PASSWORD_HASH.');
      }
      return rawHash;
    }
    throw new Error('Writable live admin requires an explicit DEMO_ADMIN_PASSWORD or DEMO_ADMIN_PASSWORD_HASH.');
  }
  if (rawPassword) return hashPassword(rawPassword);
  if (rawHash && SCRYPT_HASH_PATTERN.test(rawHash)) return rawHash;
  return DEFAULT_PASSWORD_HASH;
}

function sameText(left, right) {
  const a = Buffer.from(String(left)), b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

function cookieValueFromHeaders(headers, name) {
  for (const part of (headers.get('cookie') ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

function setBounded(map, key, value, isExpired) {
  if (!map.has(key) && map.size >= MAX_LOCKOUT_KEYS) {
    for (const [k, v] of map) {
      if (isExpired(v)) map.delete(k);
    }
    if (map.size >= MAX_LOCKOUT_KEYS) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
  }
  map.set(key, value);
}

/**
 * Admin sessions for one loopback origin. Supports single-owner mode or a multi-account `accountStore`.
 */
export function createAdminAuth({
  trustedOrigin,
  env = process.env,
  passwordHash,
  now = Date.now,
  secureCookie = false,
  accountStore = null,
  liveAdminEnabled = false,
} = {}) {
  if (typeof trustedOrigin !== 'string' || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(trustedOrigin)) {
    throw new TypeError('The admin account exists only on a loopback http origin');
  }
  const ownerPasswordHash = accountStore
    ? accountStore.ownerPasswordHash
    : resolveOwnerPasswordHash({ env, passwordHash, requireExplicitOwnerPassword: liveAdminEnabled });
  if (liveAdminEnabled && ownerPasswordHash.toLowerCase() === DEFAULT_PASSWORD_HASH) {
    throw new Error('Writable live admin cannot use the committed default AdminBao password hash.');
  }
  const idleTimeoutMs = liveAdminEnabled ? LIVE_IDLE_MILLISECONDS : SESSION_MILLISECONDS;
  const sessions = new Map();
  // Bounded failure timestamps and lock ends per client IP ('ip:...') and canonical username ('user:...').
  const failures = new Map();
  const lockedUntil = new Map();

  const pruneLocks = (time) => {
    for (const [key, until] of lockedUntil) if (until <= time) lockedUntil.delete(key);
  };

  const recordFailure = (key, limit, time) => {
    const recent = [...(failures.get(key) ?? []).filter((at) => at > time - LOCKOUT_MILLISECONDS), time];
    if (recent.length >= limit) {
      failures.delete(key);
      setBounded(lockedUntil, key, time + LOCKOUT_MILLISECONDS, (until) => until <= time);
    } else {
      setBounded(failures, key, recent, (times) => times.length === 0 || times.at(-1) <= time - LOCKOUT_MILLISECONDS);
    }
  };

  const pruneExpiredSessions = (time) => {
    for (const [token, session] of sessions) {
      if (session.expiresAt <= time || time - session.lastSeenAt > idleTimeoutMs) {
        sessions.delete(token);
      }
    }
  };

  const fromLoopback = (request) => {
    try { return new URL(request.url).origin === trustedOrigin; } catch { return false; }
  };

  const isTrustedOrigin = (request) => fromLoopback(request) && request.headers.get('origin') === trustedOrigin;

  function currentFromHeaders(headers, { touch = true } = {}) {
    const token = cookieValueFromHeaders(headers, ADMIN_SESSION_COOKIE);
    if (!token || !TOKEN.test(token)) return null;
    const session = sessions.get(token);
    if (!session) return null;
    const time = now();
    if (session.expiresAt <= time || time - session.lastSeenAt > idleTimeoutMs) {
      sessions.delete(token);
      return null;
    }
    let permissions = OWNER_PERMISSIONS;
    if (accountStore) {
      permissions = accountStore.getLivePermissions(session.canonicalUsername);
      if (!permissions) {
        sessions.delete(token);
        return null;
      }
    }
    if (touch) session.lastSeenAt = time;
    return { ...session, token, permissions };
  }

  function current(request) {
    if (!fromLoopback(request)) return null;
    return currentFromHeaders(request.headers, { touch: true });
  }

  function revokeUser(rawUsername) {
    const canonical = String(rawUsername ?? '').trim().toLowerCase();
    if (!canonical) return 0;
    let removed = 0;
    for (const [token, session] of sessions) {
      if (session.canonicalUsername === canonical) {
        sessions.delete(token);
        removed += 1;
      }
    }
    return removed;
  }

  function revokeAll({ exceptToken = null } = {}) {
    let removed = 0;
    for (const token of [...sessions.keys()]) {
      if (exceptToken && token === exceptToken) continue;
      sessions.delete(token);
      removed += 1;
    }
    return removed;
  }

  function revokeSessionById(sessionId) {
    for (const [token, session] of sessions) {
      if (session.id === sessionId) {
        sessions.delete(token);
        return true;
      }
    }
    return false;
  }

  function listSessions(currentToken = null) {
    const time = now();
    pruneExpiredSessions(time);
    return [...sessions.entries()].map(([token, session]) => ({
      id: session.id,
      username: session.username,
      canonicalUsername: session.canonicalUsername,
      displayName: session.displayName,
      role: session.role,
      ip: maskIpAddress(session.ip),
      createdAt: new Date(session.createdAt).toISOString(),
      lastSeenAt: new Date(session.lastSeenAt).toISOString(),
      expiresAt: new Date(session.expiresAt).toISOString(),
      isCurrent: currentToken !== null && token === currentToken,
    }));
  }

  return Object.freeze({
    /** Whether `request` has the trusted loopback URL origin and Origin header. */
    isTrustedOrigin,
    /** The session of this request, or null. */
    session: current,
    /** The session of a state-changing request: same origin and the CSRF header of that session. */
    mutation(request) {
      const session = current(request);
      if (!session || request.headers.get('origin') !== trustedOrigin) return null;
      const csrf = request.headers.get('x-admin-csrf');
      return csrf && sameText(csrf, session.csrf) ? session : null;
    },
    /** Pre-body auth & CSRF check for mapped Headers without touching idle timestamp or reading body. */
    mutationHeaders(headers) {
      if (!headers || headers.get('origin') !== trustedOrigin) return null;
      const session = currentFromHeaders(headers, { touch: false });
      if (!session) return null;
      const csrf = headers.get('x-admin-csrf');
      return csrf && sameText(csrf, session.csrf) ? session : null;
    },
    /** Returns `{ ok, token, csrf, expiresAt, username, canonicalUsername, displayName, role, permissions, secondFactor }` or `{ ok: false, code, ... }`. */
    login(request, { username, password, totpCode } = {}, clientIp = null) {
      if (!isTrustedOrigin(request)) return { ok: false, code: 'ORIGIN_REJECTED' };
      const time = now();
      const client = typeof clientIp === 'string' && clientIp ? clientIp : 'local';
      const rawUser = typeof username === 'string' ? username.trim() : '';
      const canonical = rawUser.toLowerCase();
      pruneLocks(time);
      const ipLockEnd = lockedUntil.get(`ip:${client}`) ?? 0;
      const userLockEnd = canonical ? (lockedUntil.get(`user:${canonical}`) ?? 0) : 0;
      const lockEnd = Math.max(ipLockEnd, userLockEnd);
      if (lockEnd > time) {
        const lockScope = ipLockEnd > time && userLockEnd > time
          ? 'ip_and_user'
          : ipLockEnd > time ? 'ip' : 'user';
        return {
          ok: false,
          code: 'LOCKED',
          lockScope,
          retryAfterSeconds: Math.ceil((lockEnd - time) / 1000),
        };
      }

      const account = canonical
        ? (accountStore
          ? accountStore.findForAuth(canonical)
          : (canonical === OWNER_CANONICAL
            ? {
              role: 'OWNER',
              username: ADMIN_USERNAME,
              canonicalUsername: OWNER_CANONICAL,
              displayName: ADMIN_USERNAME,
              passwordHash: ownerPasswordHash,
              active: true,
              permissions: OWNER_PERMISSIONS,
            }
            : null))
        : null;

      // Always run scrypt verify even when username is missing or inactive to prevent timing side channels.
      const candidateHash = account?.passwordHash ?? DEFAULT_PASSWORD_HASH;
      const passwordMatches = typeof password === 'string' && verifyPassword(password, candidateHash);
      if (!account || !account.active || !passwordMatches) {
        recordFailure(`ip:${client}`, MAX_IP_FAILURES, time);
        if (canonical) recordFailure(`user:${canonical}`, MAX_USER_FAILURES, time);
        const failureReason = !account ? 'unknown_account' : !account.active ? 'account_disabled' : 'invalid_password';
        return { ok: false, code: 'INVALID_CREDENTIALS', failureReason };
      }

      let secondFactorUsed = 'none';
      if (account.role === 'OWNER' && accountStore?.isTotpEnabled()) {
        const secondFactor = accountStore.verifyOwnerSecondFactor(totpCode, time);
        if (!secondFactor.ok) {
          if (secondFactor.code === 'INVALID_TOTP') {
            recordFailure(`ip:${client}`, MAX_IP_FAILURES, time);
            recordFailure(`user:${canonical}`, MAX_USER_FAILURES, time);
          }
          return {
            ok: false,
            code: secondFactor.code,
            totpRequired: true,
            secondFactor: secondFactor.code === 'TOTP_REQUIRED' ? 'required' : 'invalid',
          };
        }
        secondFactorUsed = secondFactor.used ?? 'none';
      }

      failures.delete(`ip:${client}`);
      failures.delete(`user:${canonical}`);
      accountStore?.recordLogin(account.canonicalUsername);

      pruneExpiredSessions(time);
      const userSessions = [...sessions.entries()]
        .filter(([, s]) => s.canonicalUsername === account.canonicalUsername)
        .sort((a, b) => a[1].createdAt - b[1].createdAt);
      while (userSessions.length >= MAX_SESSIONS_PER_USER) {
        const [oldestToken] = userSessions.shift();
        sessions.delete(oldestToken);
      }

      const token = randomBytes(32).toString('base64url');
      const csrf = randomBytes(32).toString('base64url');
      const expiresAt = time + SESSION_MILLISECONDS;
      const maskedIp = maskIpAddress(client);
      sessions.set(token, {
        id: randomBytes(8).toString('hex'),
        username: account.username,
        canonicalUsername: account.canonicalUsername,
        displayName: account.displayName,
        role: account.role,
        csrf,
        ip: maskedIp,
        createdAt: time,
        lastSeenAt: time,
        expiresAt,
      });
      return {
        ok: true,
        token,
        csrf,
        expiresAt,
        username: account.username,
        canonicalUsername: account.canonicalUsername,
        displayName: account.displayName,
        role: account.role,
        permissions: account.permissions,
        secondFactor: secondFactorUsed,
      };
    },
    /** Verify AdminBao's password (and TOTP when enabled) for sensitive actions without creating a new session. */
    verifyOwnerCredentials({ password, totpCode } = {}, clientIp = null) {
      const time = now();
      const client = typeof clientIp === 'string' && clientIp ? clientIp : 'local';
      pruneLocks(time);
      const ipLockEnd = lockedUntil.get(`ip:${client}`) ?? 0;
      const userLockEnd = lockedUntil.get(`user:${ADMIN_USERNAME.toLowerCase()}`) ?? 0;
      const lockEnd = Math.max(ipLockEnd, userLockEnd);
      if (lockEnd > time) {
        return { ok: false, code: 'LOCKED', retryAfterSeconds: Math.ceil((lockEnd - time) / 1000) };
      }
      const ownerRecord = accountStore ? accountStore.findForAuth(OWNER_CANONICAL) : {
        username: ADMIN_USERNAME,
        role: 'OWNER',
        active: true,
        passwordHash: ownerPasswordHash,
      };
      const passwordMatches = typeof password === 'string' && password.length > 0 && ownerRecord?.active
        ? verifyPassword(password, ownerRecord.passwordHash)
        : false;
      if (!passwordMatches) {
        recordFailure(`ip:${client}`, MAX_IP_FAILURES, time);
        recordFailure(`user:${ADMIN_USERNAME.toLowerCase()}`, MAX_USER_FAILURES, time);
        return { ok: false, code: 'INVALID_CREDENTIALS' };
      }
      let secondFactorUsed = 'none';
      if (accountStore?.isTotpEnabled()) {
        const sf = accountStore.verifyOwnerSecondFactor(totpCode, time);
        if (!sf.ok) {
          if (sf.code === 'INVALID_TOTP') {
            recordFailure(`ip:${client}`, MAX_IP_FAILURES, time);
            recordFailure(`user:${ADMIN_USERNAME.toLowerCase()}`, MAX_USER_FAILURES, time);
          }
          return { ok: false, code: sf.code, totpRequired: true };
        }
        secondFactorUsed = sf.used ?? 'totp';
      }
      return { ok: true, secondFactor: secondFactorUsed };
    },
    logout(session) { if (session?.token) sessions.delete(session.token); },
    revokeUser,
    revokeAll,
    revokeSessionById,
    listSessions,
    cookie(token, expiresAt, cookiePath = '/local/admin/') {
      const maxAge = Math.max(0, Math.floor((expiresAt - now()) / 1000));
      return `${ADMIN_SESSION_COOKIE}=${token}; Path=${cookiePath}; Max-Age=${maxAge}; SameSite=Strict; HttpOnly${secureCookie ? '; Secure' : ''}`;
    },
    clearedCookie: (cookiePath = '/local/admin/') => `${ADMIN_SESSION_COOKIE}=; Path=${cookiePath}; Max-Age=0; SameSite=Strict; HttpOnly${secureCookie ? '; Secure' : ''}`,
  });
}
