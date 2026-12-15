import { randomUUID } from 'node:crypto';

export const MAINTENANCE_STATES = Object.freeze(['open', 'draining', 'locked']);
export const DEFAULT_DRAIN_TIMEOUT_MS = 10 * 60 * 1000;
export const DEFAULT_LOCK_HOLD_TIMEOUT_MS = 2 * 60 * 1000;
export const DEFAULT_IN_FLIGHT_WAIT_TIMEOUT_MS = 15_000;
export const DEFAULT_DRAIN_POLL_MS = 250;

/**
 * Coordinates planned maintenance windows for a running demo server.
 *
 * Lifecycle:
 *   open -> draining (new admissions blocked; in-flight admissions drain; active attempts/saves/submissions continue)
 *        -> locked   (confirmed 0 active attempts, 0 reservations, 0 ungraded jobs, 0 in-flight starts/admissions)
 *        -> open     (on cancel, drain timeout, lock hold timeout, or failed restart)
 *
 * Note: This protects planned restarts only; it cannot protect against sudden crashes (SIGKILL, OOM, power loss).
 */
export function createMaintenanceController({
  getActivityCounts,
  onAdmissionsChange = null,
  now = () => Date.now(),
  defaultDrainTimeoutMs = DEFAULT_DRAIN_TIMEOUT_MS,
  defaultLockHoldTimeoutMs = DEFAULT_LOCK_HOLD_TIMEOUT_MS,
  inFlightTimeoutMs = DEFAULT_IN_FLIGHT_WAIT_TIMEOUT_MS,
} = {}) {
  if (typeof getActivityCounts !== 'function') {
    throw new TypeError('getActivityCounts function is required');
  }
  if (onAdmissionsChange !== null && typeof onAdmissionsChange !== 'function') {
    throw new TypeError('onAdmissionsChange must be a function or null');
  }

  let state = 'open';
  let lockToken = null;
  let owner = null;
  let reason = null;
  let startedAt = null;
  let deadlineAt = null;
  let inFlightAdmissions = 0;
  let inFlightStarts = 0;
  let safetyTimer = null;
  let lastOutcome = null;
  let disposed = false;

  const settledWaiters = new Set();
  const stateChangeWaiters = new Set();

  function notifySettled() {
    for (const waiter of settledWaiters) {
      if (inFlightAdmissions === 0 && (!waiter.includeStarts || inFlightStarts === 0)) {
        settledWaiters.delete(waiter);
        waiter.resolve();
      }
    }
  }

  function notifyStateChange() {
    for (const resolve of stateChangeWaiters) {
      stateChangeWaiters.delete(resolve);
      resolve();
    }
  }

  function clearSafetyTimer() {
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
  }

  function scheduleSafetyTimer(ms, expectedToken, timeoutReason) {
    clearSafetyTimer();
    if (disposed || !Number.isSafeInteger(ms) || ms <= 0) return;
    deadlineAt = new Date(now() + ms).toISOString();
    safetyTimer = setTimeout(() => {
      safetyTimer = null;
      if (!disposed && lockToken === expectedToken) {
        void cancel({ lockToken: expectedToken, reason: timeoutReason, isTimeout: true });
      }
    }, ms);
    safetyTimer.unref?.();
  }

  function waitForInFlight({ includeStarts = true, timeoutMs = inFlightTimeoutMs } = {}) {
    if (inFlightAdmissions === 0 && (!includeStarts || inFlightStarts === 0)) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      let timer = null;
      const waiter = {
        includeStarts,
        resolve: () => {
          if (timer !== null) clearTimeout(timer);
          resolve();
        },
      };
      settledWaiters.add(waiter);
      timer = setTimeout(() => {
        settledWaiters.delete(waiter);
        reject(new Error('In-flight admission requests did not settle before timeout.'));
      }, timeoutMs);
      timer.unref?.();
    });
  }

  function waitForPollOrWake(ms) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        stateChangeWaiters.delete(finish);
        resolve();
      };
      const timer = setTimeout(finish, ms);
      timer.unref?.();
      stateChangeWaiters.add(finish);
    });
  }

  function normalizeCounts(raw) {
    const measuredAt = new Date(now()).toISOString();
    if (!raw || typeof raw !== 'object' || raw.available !== true) {
      return {
        available: false,
        activeAttempts: null,
        reservations: null,
        ungradedJobs: null,
        totalActive: null,
        inFlightAdmissions,
        inFlightStarts,
        maintenanceState: state,
        owner,
        persistentServingDb: raw?.persistentServingDb === true,
        measuredAt,
        source: 'tsa-demo',
        reason: typeof raw?.reason === 'string' && raw.reason
          ? raw.reason
          : 'Live student activity counts are unavailable.',
      };
    }
    const activeAttempts = raw.activeAttempts;
    const reservations = raw.reservations;
    const ungradedJobs = raw.ungradedJobs ?? 0;
    if (!Number.isSafeInteger(activeAttempts) || activeAttempts < 0
        || !Number.isSafeInteger(reservations) || reservations < 0
        || !Number.isSafeInteger(ungradedJobs) || ungradedJobs < 0) {
      return {
        available: false,
        activeAttempts: null,
        reservations: null,
        ungradedJobs: null,
        totalActive: null,
        inFlightAdmissions,
        inFlightStarts,
        maintenanceState: state,
        owner,
        persistentServingDb: raw.persistentServingDb === true,
        measuredAt,
        source: 'tsa-demo',
        reason: 'Live student activity counts returned invalid values.',
      };
    }
    return {
      available: true,
      activeAttempts,
      reservations,
      ungradedJobs,
      totalActive: activeAttempts + reservations + ungradedJobs,
      inFlightAdmissions,
      inFlightStarts,
      maintenanceState: state,
      owner,
      persistentServingDb: raw.persistentServingDb === true,
      measuredAt,
      source: 'tsa-demo',
      reason: null,
    };
  }

  async function readActivity({ waitForInFlight: wait = true } = {}) {
    if (wait) {
      try {
        await waitForInFlight({ includeStarts: true });
      } catch (error) {
        return {
          available: false,
          activeAttempts: null,
          reservations: null,
          ungradedJobs: null,
          totalActive: null,
          inFlightAdmissions,
          inFlightStarts,
          maintenanceState: state,
          owner,
          persistentServingDb: false,
          measuredAt: new Date(now()).toISOString(),
          source: 'tsa-demo',
          reason: error.message,
        };
      }
    }
    try {
      const raw = await getActivityCounts();
      return normalizeCounts(raw);
    } catch (error) {
      return normalizeCounts({ available: false, reason: error?.message || 'Activity query failed.' });
    }
  }

  async function runAdmission(fn) {
    if (disposed || state !== 'open') {
      return { allowed: false, code: 'MAINTENANCE_ACTIVE', state };
    }
    inFlightAdmissions += 1;
    try {
      return { allowed: true, result: await fn() };
    } finally {
      inFlightAdmissions -= 1;
      notifySettled();
    }
  }

  async function runStartTransition(fn) {
    if (disposed || state === 'locked') {
      return { allowed: false, code: 'MAINTENANCE_LOCKED', state };
    }
    inFlightStarts += 1;
    try {
      return { allowed: true, result: await fn() };
    } finally {
      inFlightStarts -= 1;
      notifySettled();
    }
  }

  function validateTimeout(value, fallback) {
    if (value === undefined || value === null) return fallback;
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 24 * 60 * 60 * 1000) {
      return null;
    }
    return parsed;
  }

  async function begin({
    owner: nextOwner = 'maintenance',
    reason: nextReason = 'planned-restart',
    timeoutMs,
  } = {}) {
    if (disposed) {
      return { ok: false, code: 'DISPOSED', message: 'Maintenance controller is closed.', state };
    }
    const effectiveTimeout = validateTimeout(timeoutMs, defaultDrainTimeoutMs);
    if (effectiveTimeout === null) {
      return { ok: false, code: 'INVALID_TIMEOUT', message: 'timeoutMs must be a positive integer.', state };
    }
    if (state !== 'open') {
      return {
        ok: false,
        code: 'MAINTENANCE_ALREADY_ACTIVE',
        message: `Maintenance is already active (${state}, owner=${owner ?? 'unknown'}).`,
        state,
        owner,
        reason,
        startedAt,
        deadlineAt,
      };
    }

    const token = randomUUID();
    const cleanOwner = typeof nextOwner === 'string' && nextOwner.trim() ? nextOwner.trim().slice(0, 64) : 'maintenance';
    const cleanReason = typeof nextReason === 'string' && nextReason.trim() ? nextReason.trim().slice(0, 200) : 'planned-restart';

    state = 'draining';
    lockToken = token;
    owner = cleanOwner;
    reason = cleanReason;
    startedAt = new Date(now()).toISOString();
    onAdmissionsChange?.(true);
    scheduleSafetyTimer(effectiveTimeout, token, 'drain-timeout');
    notifyStateChange();

    const activity = await readActivity({ waitForInFlight: true });
    if (lockToken !== token || state === 'open') {
      return {
        ok: false,
        code: 'MAINTENANCE_CANCELLED',
        message: 'Maintenance was cancelled before entering drain.',
        state,
        activity,
      };
    }
    if (!activity.available) {
      await cancel({ lockToken: token, reason: 'activity-unavailable' });
      return {
        ok: false,
        code: 'ACTIVITY_UNAVAILABLE',
        message: activity.reason,
        state,
        activity,
      };
    }
    return {
      ok: true,
      available: true,
      state,
      lockToken: token,
      owner,
      reason,
      startedAt,
      deadlineAt,
      activity,
    };
  }

  async function lock({ lockToken: token, holdMs } = {}) {
    if (disposed) {
      return { ok: false, code: 'DISPOSED', message: 'Maintenance controller is closed.', state };
    }
    const effectiveHold = validateTimeout(holdMs, defaultLockHoldTimeoutMs);
    if (effectiveHold === null) {
      return { ok: false, code: 'INVALID_TIMEOUT', message: 'holdMs must be a positive integer.', state };
    }
    if (state === 'open' || !token || token !== lockToken) {
      return {
        ok: false,
        code: 'LOCK_MISMATCH',
        message: 'Maintenance lock is not held by the supplied token.',
        state,
      };
    }

    const previousState = state;
    // Atomically block start transitions before waiting for in-flight requests and querying PostgreSQL.
    state = 'locked';
    try {
      await waitForInFlight({ includeStarts: true });
    } catch (error) {
      if (lockToken === token && state === 'locked') {
        state = previousState === 'locked' ? 'draining' : previousState;
      }
      return {
        ok: false,
        code: lockToken !== token ? 'MAINTENANCE_CANCELLED' : 'IN_FLIGHT_TIMEOUT',
        message: error.message,
        state,
      };
    }

    if (lockToken !== token) {
      return { ok: false, code: 'MAINTENANCE_CANCELLED', message: 'Maintenance was cancelled.', state };
    }

    const activity = await readActivity({ waitForInFlight: false });
    if (lockToken !== token) {
      return { ok: false, code: 'MAINTENANCE_CANCELLED', message: 'Maintenance was cancelled.', state };
    }
    if (!activity.available) {
      state = previousState === 'locked' ? 'draining' : previousState;
      return {
        ok: false,
        code: 'ACTIVITY_UNAVAILABLE',
        message: activity.reason,
        state,
        activity,
      };
    }
    if (activity.totalActive > 0) {
      state = previousState === 'locked' ? 'draining' : previousState;
      return {
        ok: false,
        code: 'ACTIVE_WORK',
        message: `Cannot lock for restart: ${activity.activeAttempts} active attempt(s), ${activity.reservations} reservation(s), ${activity.ungradedJobs} ungraded job(s).`,
        state,
        activity,
      };
    }

    scheduleSafetyTimer(effectiveHold, token, 'lock-hold-timeout');
    return {
      ok: true,
      available: true,
      state: 'locked',
      lockToken: token,
      owner,
      reason,
      startedAt,
      deadlineAt,
      activity,
    };
  }

  async function cancel({
    lockToken: token = null,
    force = false,
    reason: cancelReason = 'cancelled',
    isTimeout = false,
  } = {}) {
    if (state === 'open') {
      return { ok: true, state: 'open', alreadyOpen: true };
    }
    if (!force && (!token || token !== lockToken)) {
      return {
        ok: false,
        code: 'LOCK_MISMATCH',
        message: 'Maintenance lock token does not match.',
        state,
      };
    }
    const previousOwner = owner;
    clearSafetyTimer();
    state = 'open';
    lockToken = null;
    owner = null;
    reason = null;
    startedAt = null;
    deadlineAt = null;
    lastOutcome = {
      at: new Date(now()).toISOString(),
      action: isTimeout ? 'TIMEOUT' : 'CANCEL',
      outcome: 'REOPENED',
      owner: previousOwner,
      reason: typeof cancelReason === 'string' && cancelReason.trim() ? cancelReason.trim().slice(0, 200) : 'cancelled',
    };
    onAdmissionsChange?.(false);
    notifyStateChange();
    return {
      ok: true,
      state: 'open',
      reopened: true,
      reason: lastOutcome.reason,
    };
  }

  async function drainAndLock({
    lockToken: token,
    timeoutMs = defaultDrainTimeoutMs,
    pollIntervalMs = DEFAULT_DRAIN_POLL_MS,
    holdMs = defaultLockHoldTimeoutMs,
  } = {}) {
    const effectiveTimeout = validateTimeout(timeoutMs, defaultDrainTimeoutMs);
    if (effectiveTimeout === null) {
      return { ok: false, code: 'INVALID_TIMEOUT', message: 'timeoutMs must be a positive integer.', state };
    }
    const deadline = now() + effectiveTimeout;
    let lastActivity = null;
    while (true) {
      if (disposed || state === 'open' || lockToken !== token) {
        return {
          ok: false,
          code: lastOutcome?.action === 'TIMEOUT' ? 'DRAIN_TIMEOUT' : 'MAINTENANCE_CANCELLED',
          message: 'Maintenance window was cancelled or expired while draining.',
          state,
          activity: lastActivity,
        };
      }
      // Peek activity while still in 'draining' so poll ticks do not flap state to 'locked'
      // and reject legitimate reserved-attempt starts while student work is still active.
      const peek = await readActivity({ waitForInFlight: false });
      if (disposed || state === 'open' || lockToken !== token) {
        return {
          ok: false,
          code: lastOutcome?.action === 'TIMEOUT' ? 'DRAIN_TIMEOUT' : 'MAINTENANCE_CANCELLED',
          message: 'Maintenance window was cancelled or expired while draining.',
          state,
          activity: lastActivity,
        };
      }
      if (!peek.available) {
        if (lockToken === token) {
          await cancel({ lockToken: token, reason: 'ACTIVITY_UNAVAILABLE' });
        }
        return {
          ok: false,
          code: 'ACTIVITY_UNAVAILABLE',
          message: peek.reason,
          state,
          activity: peek,
        };
      }
      if (peek.totalActive > 0) {
        lastActivity = peek;
        const remaining = deadline - now();
        if (remaining <= 0) break;
        await waitForPollOrWake(Math.min(pollIntervalMs, remaining));
        continue;
      }
      const locked = await lock({ lockToken: token, holdMs });
      if (locked.ok) return locked;
      if (locked.code !== 'ACTIVE_WORK') {
        if (lockToken === token) {
          await cancel({ lockToken: token, reason: locked.code || 'drain-aborted' });
        }
        return locked;
      }
      lastActivity = locked.activity;
      const remaining = deadline - now();
      if (remaining <= 0) break;
      await waitForPollOrWake(Math.min(pollIntervalMs, remaining));
    }
    if (lockToken === token) {
      await cancel({ lockToken: token, reason: 'drain-timeout', isTimeout: true });
    }
    return {
      ok: false,
      code: 'DRAIN_TIMEOUT',
      message: 'Maintenance drain timed out before active student work finished.',
      state,
      activity: lastActivity,
    };
  }

  function status() {
    return {
      state,
      owner,
      reason,
      startedAt,
      deadlineAt,
      inFlightAdmissions,
      inFlightStarts,
      lastOutcome,
    };
  }

  async function handleSocketRequest(request) {
    const op = request?.op;
    if (op === 'activity') return readActivity({ waitForInFlight: true });
    if (op === 'status') {
      const activity = await readActivity({ waitForInFlight: false });
      return { ...status(), activity };
    }
    if (op === 'begin') {
      return begin({ owner: request.owner, reason: request.reason, timeoutMs: request.timeoutMs });
    }
    if (op === 'lock') {
      return lock({ lockToken: request.lockToken, holdMs: request.holdMs });
    }
    if (op === 'cancel') {
      return cancel({ lockToken: request.lockToken, force: request.force === true, reason: request.reason });
    }
    return { ok: false, code: 'UNKNOWN_OP', message: 'Unknown maintenance operation.' };
  }

  function dispose() {
    disposed = true;
    clearSafetyTimer();
    notifySettled();
    notifyStateChange();
  }

  return Object.freeze({
    isOpen: () => state === 'open' && !disposed,
    isLocked: () => state === 'locked' && !disposed,
    status,
    readActivity,
    runAdmission,
    runStartTransition,
    begin,
    lock,
    cancel,
    drainAndLock,
    handleSocketRequest,
    dispose,
  });
}
