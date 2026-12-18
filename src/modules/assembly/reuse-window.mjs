// The reuse window of ADR-016: a new practice test avoids the questions of the candidate's last N attempts, trying
// N, N-1, ..., 0 when stock runs short. null keeps the original lifetime rule (never serve a question twice).
export const DEFAULT_REUSE_WINDOW = 3;
export const MAX_REUSE_WINDOW = 20;

/** Throws unless `value` is null or an integer from 0 through MAX_REUSE_WINDOW. */
export function assertReuseWindow(value) {
  if (value !== null && !(Number.isSafeInteger(value) && value >= 0 && value <= MAX_REUSE_WINDOW)) {
    throw new TypeError(`reuseWindowAttempts must be null or an integer from 0 through ${MAX_REUSE_WINDOW}`);
  }
  return value;
}

/** Parse an environment value: unset or empty gives `fallback`, "lifetime" gives null, else 0-20 attempts. */
export function parseReuseWindow(value, { name = 'DEMO_REUSE_WINDOW', fallback = DEFAULT_REUSE_WINDOW } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === 'lifetime') return null;
  if (!/^\d{1,2}$/.test(String(value)) || Number(value) > MAX_REUSE_WINDOW) {
    throw new Error(`${name} must be "lifetime" or an integer from 0 through ${MAX_REUSE_WINDOW}`);
  }
  return Number(value);
}

/** The transaction setting for tsa.reuse_window_attempts: empty (lifetime) unless a NEW_ONLY test uses a window. */
export function reuseWindowSetting(reuseMode, window) {
  return reuseMode === 'NEW_ONLY' && window !== null && window !== undefined ? String(window) : '';
}
