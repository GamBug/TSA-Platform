import path from 'node:path';

/**
 * Centralized secret environment variable scrubbing for child processes (agent CLIs, PostgreSQL tools, admin job
 * scripts, and live-publish commands).
 */
export const SECRET_ENV_KEYS = Object.freeze([
  'AI_ENDPOINT_KEY',
  'TRACK_B_DATA_DIRECTORY',
  'PGPASSWORD',
]);

export const SECRET_ENV_PREFIXES = Object.freeze([
  'DEMO_ADMIN_',
  'DEMO_SUBADMIN_',
  'OPENROUTER_',
  'JEV_',
  'OPENAI_',
]);

export const LIVE_PUBLISH_ALLOWLIST = Object.freeze([
  'PATH',
  'HOME',
  'LANG',
  'LC_ALL',
  'TZ',
  'TMPDIR',
  'USER',
  'LOGNAME',
  'SSH_AUTH_SOCK',
  'SSH_TARGET',
  'DEMO_BANK_SYNC',
  'PG_BIN',
]);

/** True when `name` matches any secret key or prefix (optionally checking extra case-insensitive prefixes). Pure. */
export function isSecretEnvKey(name, { extraKeys = [], extraPrefixes = [], caseInsensitivePrefixes = [] } = {}) {
  if (typeof name !== 'string' || !name) return false;
  if (SECRET_ENV_KEYS.includes(name) || extraKeys.includes(name)) return true;
  if (SECRET_ENV_PREFIXES.some((prefix) => name.startsWith(prefix))) return true;
  if (extraPrefixes.some((prefix) => name.startsWith(prefix))) return true;
  const lower = name.toLowerCase();
  return caseInsensitivePrefixes.some((prefix) => lower.startsWith(prefix.toLowerCase()));
}

/** Return a copy of `env` with all secret keys removed, except any explicitly listed in `keep`. Pure. */
export function scrubEnv(env = process.env, { keep = [], extraKeys = [], extraPrefixes = [], caseInsensitivePrefixes = [] } = {}) {
  const keepSet = new Set(keep);
  const clean = {};
  for (const [key, value] of Object.entries(env ?? {})) {
    if (value === undefined) continue;
    if (!keepSet.has(key) && isSecretEnvKey(key, { extraKeys, extraPrefixes, caseInsensitivePrefixes })) continue;
    clean[key] = value;
  }
  return clean;
}

/** Explicit minimal allowlist for `livePublish` (git, ssh, curl, release/upload scripts). Pure. */
export function livePublishEnv(env = process.env, { retained, imageStoreDirectory, pgBin } = {}) {
  const allowed = {};
  for (const key of LIVE_PUBLISH_ALLOWLIST) {
    if (typeof env?.[key] === 'string' && env[key].length > 0) allowed[key] = env[key];
  }
  if (retained) allowed.TRACK_B_DATA_DIRECTORY = retained;
  if (imageStoreDirectory) allowed.TSA_IMAGE_STORE_DIRECTORY = path.resolve(imageStoreDirectory);
  if (pgBin) allowed.PG_BIN = pgBin;
  return allowed;
}
