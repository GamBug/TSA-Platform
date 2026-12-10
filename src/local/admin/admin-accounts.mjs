// File-backed 0600 scrypt roster for OWNER (AdminBao) security state and SUB_ADMIN contributor accounts.
// Keeps an in-memory mirror so auth checks stay synchronous after `ready`, while serializing atomic 0600 writes.
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ADMIN_USERNAME, DEFAULT_PASSWORD_HASH, OWNER_CANONICAL, OWNER_PERMISSIONS, hashPassword,
  resolveOwnerPasswordHash, verifyPassword,
} from './admin-auth.mjs';
import {
  buildOtpauthUri, decryptTotpSecret, encodeQrMatrix, encryptTotpSecret, generateRecoveryCodes, generateTotpSecret,
  verifyRecoveryCode, verifyTotpCode,
} from './admin-totp.mjs';

export const ACCOUNTS_SCHEMA_VERSION = 'admin-accounts/1';
export const OWNER_USERNAME = ADMIN_USERNAME;
export const DEFAULT_OWNER_PASSWORD_HASH = DEFAULT_PASSWORD_HASH;
export { OWNER_CANONICAL, OWNER_PERMISSIONS };

const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{2,31}$/;
const SCRYPT_HASH_PATTERN = /^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$/i;
const MIN_SUBADMIN_PASSWORD = 10;
const MAX_PASSWORD_LENGTH = 200;
const MAX_DAILY_AI_LIMIT = 500;

export const DEFAULT_SUB_ADMIN_PERMISSIONS = Object.freeze({
  canUseAiStudio: true,
  canCreateManual: true,
  canViewBank: true,
  canViewAnswerKeys: false,
  canViewHiddenQuestions: false,
  canViewFeedback: false,
  dailyAiLimit: 20,
});

const PERMISSION_KEYS = Object.freeze([
  'canUseAiStudio',
  'canCreateManual',
  'canViewBank',
  'canViewAnswerKeys',
  'canViewHiddenQuestions',
  'canViewFeedback',
]);

/** Validate and normalize a sub-admin username. Returns `{ username, canonicalUsername }` or throws `TypeError`. */
export function normalizeUsername(value) {
  const username = typeof value === 'string' ? value.trim() : '';
  if (!USERNAME_PATTERN.test(username)) {
    throw new TypeError('Username must be 3-32 characters (letters, digits, dot, underscore, or hyphen, starting with a letter or digit).');
  }
  const canonicalUsername = username.toLowerCase();
  if (canonicalUsername === OWNER_CANONICAL) {
    throw new TypeError('That username is reserved for the site owner.');
  }
  return { username, canonicalUsername };
}

/** Validate a sub-admin password (10-200 chars, no NUL bytes). */
export function validateSubAdminPassword(password) {
  if (typeof password !== 'string' || password.includes('\0') || password.length < MIN_SUBADMIN_PASSWORD || password.length > MAX_PASSWORD_LENGTH) {
    throw new TypeError(`Password must be ${MIN_SUBADMIN_PASSWORD}-${MAX_PASSWORD_LENGTH} characters.`);
  }
  return password;
}

/** Normalize a display name; falls back to `fallback`. */
export function cleanDisplayName(value, fallback = '') {
  const raw = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  return (raw || fallback).slice(0, 80);
}

/** Sanitize per-sub-admin permission flags against `base`. Pure. */
export function cleanPermissions(input, base = DEFAULT_SUB_ADMIN_PERMISSIONS) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const next = { ...DEFAULT_SUB_ADMIN_PERMISSIONS, ...base };
  for (const key of PERMISSION_KEYS) {
    if (typeof source[key] === 'boolean') next[key] = source[key];
  }
  if (source.dailyAiLimit !== undefined) {
    const parsed = Number(source.dailyAiLimit);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > MAX_DAILY_AI_LIMIT) {
      throw new TypeError(`dailyAiLimit must be an integer from 0 through ${MAX_DAILY_AI_LIMIT}.`);
    }
    next.dailyAiLimit = parsed;
  }
  return Object.freeze(next);
}

export { resolveOwnerPasswordHash };

/** Parse optional `DEMO_SUBADMIN_USERNAME`/`DEMO_SUBADMIN_PASSWORD` and `DEMO_SUBADMIN_ACCOUNTS` JSON entries. */
function parseEnvSubAdmins(env) {
  const entries = [];
  if (typeof env.DEMO_SUBADMIN_USERNAME === 'string' && env.DEMO_SUBADMIN_USERNAME.trim()) {
    entries.push({
      username: env.DEMO_SUBADMIN_USERNAME.trim(),
      password: env.DEMO_SUBADMIN_PASSWORD,
      displayName: env.DEMO_SUBADMIN_DISPLAY_NAME,
    });
  }
  if (typeof env.DEMO_SUBADMIN_ACCOUNTS === 'string' && env.DEMO_SUBADMIN_ACCOUNTS.trim()) {
    let parsed;
    try { parsed = JSON.parse(env.DEMO_SUBADMIN_ACCOUNTS); }
    catch { throw new Error('DEMO_SUBADMIN_ACCOUNTS must be valid JSON.'); }
    if (!Array.isArray(parsed)) throw new Error('DEMO_SUBADMIN_ACCOUNTS must be a JSON array.');
    entries.push(...parsed);
  }
  return entries;
}

function emptyStore() {
  return {
    schemaVersion: ACCOUNTS_SCHEMA_VERSION,
    ownerSecurity: { totpSecretEnc: null, totpEnabled: false, totpLastStep: null, recoveryCodeHashes: [] },
    accounts: [],
  };
}

function publicAccount(account) {
  return Object.freeze({
    username: account.username,
    canonicalUsername: account.canonicalUsername,
    displayName: account.displayName,
    role: 'SUB_ADMIN',
    active: account.active,
    permissions: cleanPermissions(account.permissions),
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
    lastLoginAt: account.lastLoginAt ?? null,
  });
}

function normalizeLoadedStore(raw) {
  if (!raw || typeof raw !== 'object' || raw.schemaVersion !== ACCOUNTS_SCHEMA_VERSION) {
    throw new Error('Invalid admin-accounts store schema.');
  }
  const ownerSec = raw.ownerSecurity && typeof raw.ownerSecurity === 'object' ? raw.ownerSecurity : {};
  const accounts = [];
  const seen = new Set();
  for (const item of Array.isArray(raw.accounts) ? raw.accounts : []) {
    if (!item || typeof item !== 'object') continue;
    const { username, canonicalUsername } = normalizeUsername(item.username ?? item.canonicalUsername);
    if (seen.has(canonicalUsername) || !SCRYPT_HASH_PATTERN.test(String(item.passwordHash ?? ''))) continue;
    seen.add(canonicalUsername);
    accounts.push({
      username,
      canonicalUsername,
      displayName: cleanDisplayName(item.displayName, username),
      role: 'SUB_ADMIN',
      passwordHash: item.passwordHash,
      active: item.active !== false,
      permissions: { ...cleanPermissions(item.permissions) },
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date(0).toISOString(),
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date(0).toISOString(),
      lastLoginAt: typeof item.lastLoginAt === 'string' ? item.lastLoginAt : null,
    });
  }
  return {
    schemaVersion: ACCOUNTS_SCHEMA_VERSION,
    ownerSecurity: {
      totpSecretEnc: typeof ownerSec.totpSecretEnc === 'string' ? ownerSec.totpSecretEnc : null,
      totpEnabled: ownerSec.totpEnabled === true && typeof ownerSec.totpSecretEnc === 'string',
      totpLastStep: typeof ownerSec.totpLastStep === 'number' && Number.isInteger(ownerSec.totpLastStep) ? ownerSec.totpLastStep : null,
      recoveryCodeHashes: Array.isArray(ownerSec.recoveryCodeHashes)
        ? ownerSec.recoveryCodeHashes.filter((hash) => typeof hash === 'string' && hash.startsWith('scrypt:'))
        : [],
    },
    accounts,
  };
}

/**
 * Create the admin account store. Loads `filePath` (if provided) on `ready`, seeds missing `DEMO_SUBADMIN_*` accounts,
 * and persists every mutation atomically with mode `0600`.
 */
export function createAdminAccounts({
  filePath = null,
  env = process.env,
  passwordHash = null,
  requireExplicitOwnerPassword = false,
  now = () => Date.now(),
} = {}) {
  const ownerPasswordHash = resolveOwnerPasswordHash({ env, passwordHash, requireExplicitOwnerPassword });
  const wrapMaterial = (typeof env.DEMO_ADMIN_TOTP_KEY === 'string' && env.DEMO_ADMIN_TOTP_KEY) || ownerPasswordHash;
  let state = emptyStore();
  let pendingTotp = null; // { secretBase32, otpauthUri, createdAt }
  let writeQueue = Promise.resolve();
  const isoNow = () => new Date(now()).toISOString();

  function persist() {
    if (!filePath) return Promise.resolve();
    const snapshot = JSON.stringify(state, null, 2) + '\n';
    const next = writeQueue.then(async () => {
      await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
      const tmp = `${filePath}.${randomUUID()}.tmp`;
      await writeFile(tmp, snapshot, { mode: 0o600, encoding: 'utf8' });
      await chmod(tmp, 0o600);
      await rename(tmp, filePath);
    });
    writeQueue = next.catch(() => {});
    return next;
  }

  function applyEnvSeeds() {
    let changed = false;
    for (const seed of parseEnvSubAdmins(env)) {
      const { username, canonicalUsername } = normalizeUsername(seed?.username);
      if (state.accounts.some((account) => account.canonicalUsername === canonicalUsername)) continue;
      validateSubAdminPassword(seed?.password);
      const stamp = isoNow();
      state.accounts.push({
        username,
        canonicalUsername,
        displayName: cleanDisplayName(seed?.displayName, username),
        role: 'SUB_ADMIN',
        passwordHash: hashPassword(seed.password),
        active: seed?.active !== false,
        permissions: { ...cleanPermissions(seed?.permissions) },
        createdAt: stamp,
        updatedAt: stamp,
        lastLoginAt: null,
      });
      changed = true;
    }
    return changed;
  }

  const ready = (async () => {
    if (filePath) {
      const loaded = await readFile(filePath, 'utf8').catch((error) => (error?.code === 'ENOENT' ? null : Promise.reject(error)));
      if (loaded !== null) state = normalizeLoadedStore(JSON.parse(loaded));
    }
    if (applyEnvSeeds() && filePath) await persist();
  })();

  const findAccount = (canonical) => state.accounts.find((account) => account.canonicalUsername === canonical) ?? null;

  return Object.freeze({
    ready,
    ownerPasswordHash,
    isTotpEnabled: () => state.ownerSecurity.totpEnabled === true,
    recoveryRemainingCount: () => state.ownerSecurity.recoveryCodeHashes.length,

    /** Lookup for auth: returns `{ role, username, canonicalUsername, displayName, passwordHash, active, permissions }` or null. */
    findForAuth(rawUsername) {
      const canonical = typeof rawUsername === 'string' ? rawUsername.trim().toLowerCase() : '';
      if (!canonical) return null;
      if (canonical === OWNER_CANONICAL) {
        return {
          role: 'OWNER',
          username: OWNER_USERNAME,
          canonicalUsername: OWNER_CANONICAL,
          displayName: OWNER_USERNAME,
          passwordHash: ownerPasswordHash,
          active: true,
          permissions: OWNER_PERMISSIONS,
        };
      }
      const account = findAccount(canonical);
      if (!account) return null;
      return {
        role: 'SUB_ADMIN',
        username: account.username,
        canonicalUsername: account.canonicalUsername,
        displayName: account.displayName,
        passwordHash: account.passwordHash,
        active: account.active,
        permissions: cleanPermissions(account.permissions),
      };
    },

    /** Live-evaluated permissions for an active SUB_ADMIN (or OWNER), or null when missing/disabled. */
    getLivePermissions(canonicalUsername) {
      const canonical = String(canonicalUsername ?? '').toLowerCase();
      if (canonical === OWNER_CANONICAL) return OWNER_PERMISSIONS;
      const account = findAccount(canonical);
      if (!account || !account.active) return null;
      return cleanPermissions(account.permissions);
    },

    getAccount(canonicalUsername) {
      const account = findAccount(String(canonicalUsername ?? '').toLowerCase());
      return account ? publicAccount(account) : null;
    },

    listAccounts() {
      return state.accounts.map(publicAccount);
    },

    recordLogin(canonicalUsername) {
      if (canonicalUsername === OWNER_CANONICAL) return;
      const account = findAccount(canonicalUsername);
      if (!account) return;
      account.lastLoginAt = isoNow();
      void persist().catch(() => {});
    },

    /** Verify a 6-digit TOTP or single-use recovery code for AdminBao login. */
    verifyOwnerSecondFactor(code, timeMs = now()) {
      const sec = state.ownerSecurity;
      if (!sec.totpEnabled) return { ok: true, used: null };
      const clean = typeof code === 'string' ? code.trim() : '';
      if (!clean) return { ok: false, code: 'TOTP_REQUIRED' };
      let secretBase32;
      try {
        secretBase32 = decryptTotpSecret(sec.totpSecretEnc, wrapMaterial);
      } catch {
        return { ok: false, code: 'INVALID_TOTP' };
      }
      const totp = verifyTotpCode(secretBase32, clean, { timeMs, lastUsedStep: sec.totpLastStep });
      if (totp.ok) {
        sec.totpLastStep = totp.step;
        void persist().catch(() => {});
        return { ok: true, used: 'totp' };
      }
      const recovery = verifyRecoveryCode(clean, sec.recoveryCodeHashes);
      if (recovery.ok) {
        sec.recoveryCodeHashes = recovery.remainingHashes;
        void persist().catch(() => {});
        return { ok: true, used: 'recovery' };
      }
      return { ok: false, code: 'INVALID_TOTP' };
    },

    /** Begin TOTP setup for AdminBao; returns `{ secret, otpauthUri, qrMatrix }` without enabling until verified. */
    beginTotpSetup({ issuer = 'TSA Practice' } = {}) {
      const secretBase32 = generateTotpSecret();
      const otpauthUri = buildOtpauthUri({ secret: secretBase32, accountName: OWNER_USERNAME, issuer });
      const qrMatrix = encodeQrMatrix(otpauthUri);
      pendingTotp = { secretBase32, otpauthUri, createdAt: now() };
      return { secret: secretBase32, otpauthUri, qrMatrix };
    },

    /** Confirm TOTP setup with a valid 6-digit code; persists encrypted secret + 8 recovery hashes and returns recovery codes once. */
    async verifyAndEnableTotp(code) {
      if (!pendingTotp) throw new TypeError('Start two-factor setup before verifying a code.');
      const check = verifyTotpCode(pendingTotp.secretBase32, code, { timeMs: now() });
      if (!check.ok) throw new TypeError('The 6-digit verification code did not match.');
      const { codes, hashes } = generateRecoveryCodes(8);
      state.ownerSecurity = {
        totpSecretEnc: encryptTotpSecret(pendingTotp.secretBase32, wrapMaterial),
        totpEnabled: true,
        totpLastStep: check.step,
        recoveryCodeHashes: hashes,
      };
      pendingTotp = null;
      await persist();
      return { enabled: true, recoveryCodes: codes };
    },

    /** Disable TOTP 2FA after confirming AdminBao's current password. */
    async disableTotp(password) {
      if (typeof password !== 'string' || !verifyPassword(password, ownerPasswordHash)) {
        throw new TypeError('Current AdminBao password is required to disable 2FA.');
      }
      pendingTotp = null;
      state.ownerSecurity = { totpSecretEnc: null, totpEnabled: false, totpLastStep: null, recoveryCodeHashes: [] };
      await persist();
      return { enabled: false };
    },

    async createAccount({ username, displayName, password, permissions } = {}) {
      await ready;
      const normalized = normalizeUsername(username);
      if (findAccount(normalized.canonicalUsername)) {
        throw new Error('ACCOUNT_EXISTS');
      }
      validateSubAdminPassword(password);
      const stamp = isoNow();
      const account = {
        username: normalized.username,
        canonicalUsername: normalized.canonicalUsername,
        displayName: cleanDisplayName(displayName, normalized.username),
        role: 'SUB_ADMIN',
        passwordHash: hashPassword(password),
        active: true,
        permissions: { ...cleanPermissions(permissions) },
        createdAt: stamp,
        updatedAt: stamp,
        lastLoginAt: null,
      };
      state.accounts.push(account);
      await persist();
      return publicAccount(account);
    },

    async updateAccount(rawUsername, { displayName, permissions } = {}) {
      await ready;
      const canonical = String(rawUsername ?? '').trim().toLowerCase();
      const account = findAccount(canonical);
      if (!account) return null;
      if (displayName !== undefined) account.displayName = cleanDisplayName(displayName, account.username);
      if (permissions !== undefined) account.permissions = { ...cleanPermissions(permissions, account.permissions) };
      account.updatedAt = isoNow();
      await persist();
      return publicAccount(account);
    },

    async setAccountActive(rawUsername, active) {
      await ready;
      const canonical = String(rawUsername ?? '').trim().toLowerCase();
      const account = findAccount(canonical);
      if (!account) return null;
      account.active = active === true;
      account.updatedAt = isoNow();
      await persist();
      return publicAccount(account);
    },

    async resetPassword(rawUsername, newPassword) {
      await ready;
      const canonical = String(rawUsername ?? '').trim().toLowerCase();
      const account = findAccount(canonical);
      if (!account) return null;
      validateSubAdminPassword(newPassword);
      account.passwordHash = hashPassword(newPassword);
      account.updatedAt = isoNow();
      await persist();
      return publicAccount(account);
    },
  });
}
