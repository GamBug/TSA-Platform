// Lightweight server-side exam attempt lifecycle traffic recorder and hourly aggregator (Tasks E & F, ADR-015).
// Records committed attempt transitions only (never per-answer saves), excludes rehearsals/smoke runs by explicit
// origin, deduplicates by attempt/transition key, isolates reporting failures/backpressure off the student path,
// enforces 30-day event and 12-month hourly retention, and exposes zero personal data.
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { appendFile, chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const TRAFFIC_SCHEMA_VERSION = 'exam-traffic/1';
export const TRAFFIC_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;
export const EVENT_RETENTION_DAYS = 30;
export const HOURLY_RETENTION_MONTHS = 12;
export const DEFAULT_MAX_PENDING_EVENTS = 2048;
export const DEFAULT_FLUSH_INTERVAL_MS = 250;
export const DEFAULT_STALE_AFTER_MS = 15 * 60 * 1000;
export const DEFAULT_RECONCILE_INTERVAL_MS = 60 * 1000;

export const TRAFFIC_SECTIONS = Object.freeze(['MATH', 'READING', 'SCIENCE', 'FULL']);
export const TRAFFIC_PRACTICE_MODES = Object.freeze([
  'FULL_SIMULATION',
  'SECTION_PRACTICE',
  'NUMERIC_PRACTICE',
  'TOPIC_PRACTICE',
  'STANDARD_PRACTICE',
]);
export const TRAFFIC_TRANSITIONS = Object.freeze(['RESERVE', 'START', 'SUBMIT', 'TIMEOUT', 'CANCEL', 'INVALIDATE']);
const EXCLUDED_ORIGIN_LABELS = new Set(['rehearsal', 'smoke', 'benchmark']);
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

function emptyCohort() {
  return { started: 0, submitted: 0, timedOut: 0, invalidated: 0, pending: 0 };
}

function emptyCounts() {
  return {
    reservations: 0,
    starts: 0,
    submissions: 0,
    timeouts: 0,
    cancellations: 0,
    invalidations: 0,
    peakConcurrent: 0,
    waitingRoomHits: null,
    cohort: emptyCohort(),
  };
}

/** Format UTC epoch milliseconds as YYYY-MM-DD in Asia/Ho_Chi_Minh (+07:00). */
export function toVnDateString(ms) {
  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Return hour of day (0..23) in Asia/Ho_Chi_Minh (+07:00). */
export function toVnHour(ms) {
  return new Date(ms + VN_OFFSET_MS).getUTCHours();
}

/** Return the UTC epoch millisecond start of a Vietnam local YYYY-MM-DD date. */
export function vnDateStartUtcMs(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = DATE_PATTERN.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMidnight = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const check = new Date(utcMidnight);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return utcMidnight - VN_OFFSET_MS;
}

/** Add `deltaDays` to a YYYY-MM-DD Vietnam local date string. */
export function addVnDays(dateStr, deltaDays) {
  const startMs = vnDateStartUtcMs(dateStr);
  if (startMs === null) return null;
  return toVnDateString(startMs + deltaDays * DAY_MS);
}

/** Floor epoch ms to its UTC hour bucket ISO string (e.g. 2026-12-14T17:00:00.000Z). */
export function utcHourIso(ms) {
  return new Date(Math.floor(ms / HOUR_MS) * HOUR_MS).toISOString();
}

/** Subtract `months` calendar months in UTC, clamping day-of-month (e.g. Feb 29 -> Feb 28). */
export function subtractCalendarMonthsUtcMs(ms, months = HOURLY_RETENTION_MONTHS) {
  const d = new Date(ms);
  const targetYear = d.getUTCFullYear() - Math.floor(months / 12);
  const remMonths = months % 12;
  let year = targetYear;
  let month = d.getUTCMonth() - remMonths;
  if (month < 0) {
    year -= 1;
    month += 12;
  }
  const daysInTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(d.getUTCDate(), daysInTargetMonth);
  return Date.UTC(year, month, day, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
}

/** Normalize a section filter or event value. */
export function normalizeTrafficSection(value, { allowAll = false } = {}) {
  if (value === undefined || value === null || value === '') return allowAll ? 'ALL' : null;
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (allowAll && upper === 'ALL') return 'ALL';
  return TRAFFIC_SECTIONS.includes(upper) ? upper : null;
}

/** Normalize a practiceMode filter or event value. */
export function normalizePracticeMode(value, { allowAll = false } = {}) {
  if (value === undefined || value === null || value === '') return allowAll ? 'ALL' : null;
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (allowAll && upper === 'ALL') return 'ALL';
  if (upper === 'SECTION_TEST') return 'SECTION_PRACTICE';
  return TRAFFIC_PRACTICE_MODES.includes(upper) ? upper : null;
}

/** Derive section and practiceMode from a PostgreSQL blueprint/form row. */
export function classifyAttemptDimension({ schemaVersion, profileKind, topicPractice, isShort, section } = {}) {
  const secUpper = typeof section === 'string' ? section.trim().toUpperCase() : '';
  if (schemaVersion === 'blueprint/5' || schemaVersion === 'blueprint/3' || profileKind === 'FULL_SIMULATION') {
    return { section: 'FULL', practiceMode: 'FULL_SIMULATION' };
  }
  const resolvedSection = ['MATH', 'READING', 'SCIENCE'].includes(secUpper) ? secUpper : 'MATH';
  if (schemaVersion === 'blueprint/4') {
    return { section: resolvedSection, practiceMode: 'SECTION_PRACTICE' };
  }
  if (schemaVersion === 'blueprint/2') {
    return { section: resolvedSection, practiceMode: 'NUMERIC_PRACTICE' };
  }
  if (topicPractice === true) {
    return { section: resolvedSection, practiceMode: 'TOPIC_PRACTICE' };
  }
  if (isShort === true) {
    return { section: resolvedSection, practiceMode: 'STANDARD_PRACTICE' };
  }
  return { section: resolvedSection, practiceMode: 'STANDARD_PRACTICE' };
}

/**
 * Compute exact peak concurrent open intervals `[startMs, endMs)` inside `[windowStartMs, windowEndMs)`.
 * Excludes the closing instant: at identical timestamps, closes (-1) are processed BEFORE starts (+1).
 * Pure function.
 */
export function computePeakConcurrent(intervals, windowStartMs, windowEndMs) {
  if (!Array.isArray(intervals) || intervals.length === 0 || windowEndMs <= windowStartMs) return 0;
  const points = [];
  for (const item of intervals) {
    if (!item || typeof item.startMs !== 'number' || !Number.isFinite(item.startMs)) continue;
    const rawEnd = typeof item.endMs === 'number' && Number.isFinite(item.endMs) ? item.endMs : windowEndMs;
    const s = Math.max(item.startMs, windowStartMs);
    const e = Math.min(rawEnd, windowEndMs);
    if (s < e) {
      points.push([s, 1], [e, -1]);
    }
  }
  if (points.length === 0) return 0;
  // Close (-1) BEFORE start (+1) at equal timestamps so close/start ties do not inflate concurrency.
  points.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  let active = 0;
  let peak = 0;
  for (const [, delta] of points) {
    active += delta;
    if (active > peak) peak = active;
  }
  return peak;
}

/** Formula-safe CSV cell serializer (neutralizes =, +, -, @, tab, CR prefixes). */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  const raw = String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ');
  const safe = FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  return /[,"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function parseInstantMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

function normalizeExcludedOrigins(excludedOrigins) {
  const set = new Set();
  if (typeof excludedOrigins === 'string') {
    for (const part of excludedOrigins.split(',')) {
      const trimmed = part.trim().toLowerCase();
      if (trimmed) set.add(trimmed);
    }
  } else if (Array.isArray(excludedOrigins) || excludedOrigins instanceof Set) {
    for (const entry of excludedOrigins) {
      if (typeof entry === 'string' && entry.trim()) set.add(entry.trim().toLowerCase());
    }
  }
  return set;
}

function sanitizeReason(reason) {
  if (typeof reason !== 'string') return null;
  const cleaned = reason.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 64);
  return cleaned || null;
}

function filterKeyFor(section, practiceMode) {
  if (section === 'ALL' && practiceMode === 'ALL') return 'ALL|ALL';
  if (section !== 'ALL' && practiceMode === 'ALL') return `SECTION|${section}`;
  if (section === 'ALL' && practiceMode !== 'ALL') return `MODE|${practiceMode}`;
  return `${section}|${practiceMode}`;
}

function matchingDimensionKeys(section, practiceMode) {
  const keys = ['ALL|ALL', `SECTION|${section}`, `MODE|${practiceMode}`, `${section}|${practiceMode}`];
  return keys;
}

function createHourBucket(hourUtc) {
  return {
    hourUtc,
    totals: emptyCounts(),
    byDimension: {},
    peaks: {},
    status: 'OK',
    shedCount: 0,
    writeFailures: 0,
    reason: null,
  };
}

function ensureDimension(bucket, dimKey) {
  if (!bucket.byDimension[dimKey]) {
    bucket.byDimension[dimKey] = {
      reservations: 0,
      starts: 0,
      submissions: 0,
      timeouts: 0,
      cancellations: 0,
      invalidations: 0,
      peakConcurrent: 0,
      cohort: emptyCohort(),
    };
  }
  return bucket.byDimension[dimKey];
}

function cloneCohort(cohort) {
  return {
    started: cohort?.started ?? 0,
    submitted: cohort?.submitted ?? 0,
    timedOut: cohort?.timedOut ?? 0,
    invalidated: cohort?.invalidated ?? 0,
    pending: cohort?.pending ?? 0,
  };
}

function addCohort(target, delta) {
  if (!delta) return;
  target.started += delta.started ?? 0;
  target.submitted += delta.submitted ?? 0;
  target.timedOut += delta.timedOut ?? 0;
  target.invalidated += delta.invalidated ?? 0;
  target.pending += delta.pending ?? 0;
}

/**
 * Create a lightweight, failure-isolated exam traffic tracker and hourly rollup store.
 * When `fileDirectory` is null, runs purely in-memory for isolated unit tests.
 */
export function createExamTrafficTracker({
  fileDirectory = null,
  enabled = true,
  excludeRehearsalMode = false,
  excludedOrigins = null,
  excludeOriginSecret = null,
  waitingRoomMeasured = true,
  maxPendingEvents = DEFAULT_MAX_PENDING_EVENTS,
  flushIntervalMs = DEFAULT_FLUSH_INTERVAL_MS,
  staleAfterMs = DEFAULT_STALE_AFTER_MS,
  reconcileReader = null,
  now = () => Date.now(),
  persistOverride = null,
} = {}) {
  if (!Number.isSafeInteger(maxPendingEvents) || maxPendingEvents < 1 || maxPendingEvents > 100_000) {
    throw new RangeError('maxPendingEvents must be an integer from 1 through 100000');
  }

  let isEnabled = Boolean(enabled);
  const excludedOriginSet = normalizeExcludedOrigins(excludedOrigins);
  const exclusionSecretBuf = typeof excludeOriginSecret === 'string' && excludeOriginSecret.trim().length > 0
    ? Buffer.from(excludeOriginSecret.trim(), 'utf8')
    : null;
  const eventsFile = fileDirectory ? path.join(fileDirectory, 'exam-traffic-events.jsonl') : null;
  const rollupsFile = fileDirectory ? path.join(fileDirectory, 'exam-traffic-rollups.json') : null;

  let initialized = false;
  let closed = false;
  let collectionStartedAtMs = null;
  let lastRefreshAtMs = null;
  let lastReconciledAtMs = null;
  let lastReconciledWatermark = null;
  let lastHeartbeatAtMs = null;
  let totalShedEvents = 0;
  let totalWriteFailures = 0;
  let reconcileFailed = false;
  let lastReconcileError = null;
  let rollupsDirty = false;
  let flushTimer = null;
  let writeChain = Promise.resolve();
  let reconcileInFlight = null;

  // Bounded in-memory event index for 30-day deduplication & exact sweep-line concurrency.
  const attempts = new Map(); // attemptId -> AttemptRecord
  const excludedAttempts = new Map(); // attemptId -> expiresAtMs
  const hours = new Map(); // hourUtcIso -> HourBucket
  const pendingQueue = []; // queued events waiting to be appended to JSONL
  const pendingEventKeys = new Set(); // deduplicate queued transitions before disk flush

  function ensureInitializedMeta(atMs = now(), { allowEarlierStart = false } = {}) {
    if (collectionStartedAtMs === null || (allowEarlierStart && atMs < collectionStartedAtMs)) {
      collectionStartedAtMs = atMs;
      rollupsDirty = true;
    }
    if (lastHeartbeatAtMs === null) {
      lastHeartbeatAtMs = atMs;
    }
  }

  function getOrCreateHour(hourUtc) {
    let bucket = hours.get(hourUtc);
    if (!bucket) {
      bucket = createHourBucket(hourUtc);
      if (waitingRoomMeasured) bucket.totals.waitingRoomHits = 0;
      hours.set(hourUtc, bucket);
    }
    return bucket;
  }

  function hasValidExclusionToken(token) {
    // Without a configured secret, origin labels are client-controlled and cannot be trusted: count the attempt.
    if (!exclusionSecretBuf) return false;
    if (typeof token !== 'string' || !token) return false;
    const supplied = Buffer.from(token, 'utf8');
    return supplied.length === exclusionSecretBuf.length && timingSafeEqual(supplied, exclusionSecretBuf);
  }

  function isExcludedOrigin(origin, originToken = null) {
    if (excludeRehearsalMode) return true;
    if (typeof origin !== 'string' || !origin.trim()) return false;
    const normalized = origin.trim().toLowerCase();
    if (EXCLUDED_ORIGIN_LABELS.has(normalized)) return hasValidExclusionToken(originToken);
    return excludedOriginSet.has(normalized);
  }

  function recordExcluded(attemptId, atMs = now()) {
    if (typeof attemptId !== 'string' || !attemptId) return;
    excludedAttempts.set(attemptId, atMs + EVENT_RETENTION_DAYS * DAY_MS);
    if (excludedAttempts.size > 20_000) {
      const oldest = excludedAttempts.keys().next().value;
      if (oldest !== undefined) excludedAttempts.delete(oldest);
    }
    rollupsDirty = true;
  }

  function refreshPeakForAttempt(attempt, refNowMs = now()) {
    if (!attempt || attempt.startedAtMs === null || attempt.excluded) return;
    const startHourMs = Math.floor(attempt.startedAtMs / HOUR_MS) * HOUR_MS;
    const endMs = attempt.closedAtMs !== null ? attempt.closedAtMs : Math.max(attempt.startedAtMs, refNowMs);
    const endHourMs = Math.floor(Math.max(attempt.startedAtMs, endMs - 1) / HOUR_MS) * HOUR_MS;
    const matching = [];
    for (const candidate of attempts.values()) {
      if (candidate.excluded || candidate.startedAtMs === null) continue;
      matching.push(candidate);
    }
    for (let hMs = startHourMs; hMs <= endHourMs; hMs += HOUR_MS) {
      const hIso = new Date(hMs).toISOString();
      const bucket = getOrCreateHour(hIso);
      const hEnd = hMs + HOUR_MS;
      const allIntervals = [];
      const byFilter = new Map();
      for (const item of matching) {
        const s = item.startedAtMs;
        const e = item.closedAtMs !== null ? item.closedAtMs : Math.max(s, refNowMs);
        if (s < hEnd && e > hMs) {
          const interval = { startMs: s, endMs: e };
          allIntervals.push(interval);
          for (const key of matchingDimensionKeys(item.section, item.practiceMode)) {
            let arr = byFilter.get(key);
            if (!arr) { arr = []; byFilter.set(key, arr); }
            arr.push(interval);
          }
        }
      }
      bucket.peaks = {};
      for (const [key, list] of byFilter.entries()) {
        const peak = computePeakConcurrent(list, hMs, hEnd);
        if (peak > 0) bucket.peaks[key] = peak;
      }
      bucket.totals.peakConcurrent = bucket.peaks['ALL|ALL'] ?? 0;
      const dimKey = `${attempt.section}|${attempt.practiceMode}`;
      if (bucket.byDimension[dimKey]) {
        bucket.byDimension[dimKey].peakConcurrent = bucket.peaks[dimKey] ?? 0;
      }
      rollupsDirty = true;
    }
  }

  function applyTransitionToMemory(event, { persistEvent = true } = {}) {
    const attemptId = typeof event?.attemptId === 'string' ? event.attemptId.trim() : '';
    const transition = typeof event?.transition === 'string' ? event.transition.trim().toUpperCase() : '';
    if (!attemptId || !TRAFFIC_TRANSITIONS.includes(transition)) return { recorded: false, reason: 'INVALID_EVENT' };
    const atMs = parseInstantMs(event.at) ?? now();

    if (isExcludedOrigin(event.origin, event.originToken)) {
      recordExcluded(attemptId, atMs);
      return { recorded: false, excluded: true };
    }
    if (excludedAttempts.has(attemptId)) {
      return { recorded: false, excluded: true };
    }

    ensureInitializedMeta(atMs, { allowEarlierStart: true });

    let record = attempts.get(attemptId);
    const incomingSection = normalizeTrafficSection(event.section);
    const incomingMode = normalizePracticeMode(event.practiceMode);

    if (!record) {
      record = {
        attemptId,
        section: incomingSection ?? 'MATH',
        practiceMode: incomingMode ?? 'STANDARD_PRACTICE',
        reservedAtMs: null,
        startedAtMs: null,
        closedAtMs: null,
        outcome: null,
        reason: null,
        transitions: new Set(),
        excluded: false,
      };
      attempts.set(attemptId, record);
    } else {
      if (incomingSection && !record.transitions.has('RESERVE') && !record.transitions.has('START')) {
        record.section = incomingSection;
      } else if (incomingSection && event.authoritativeDimension) {
        record.section = incomingSection;
      }
      if (incomingMode && !record.transitions.has('RESERVE') && !record.transitions.has('START')) {
        record.practiceMode = incomingMode;
      } else if (incomingMode && event.authoritativeDimension) {
        record.practiceMode = incomingMode;
      }
    }

    const eventKey = `${attemptId}:${transition}`;
    if (record.transitions.has(transition)) {
      return { recorded: false, duplicate: true, eventKey };
    }
    // Enforce single closure outcome on the lifecycle: SUBMIT/TIMEOUT/CANCEL cannot duplicate each other.
    if (['SUBMIT', 'TIMEOUT', 'CANCEL'].includes(transition) && record.closedAtMs !== null) {
      return { recorded: false, duplicate: true, eventKey };
    }

    record.transitions.add(transition);
    const hourIso = utcHourIso(atMs);
    const bucket = getOrCreateHour(hourIso);
    const dimKey = `${record.section}|${record.practiceMode}`;
    const dim = ensureDimension(bucket, dimKey);

    if (transition === 'RESERVE') {
      record.reservedAtMs = atMs;
      bucket.totals.reservations += 1;
      dim.reservations += 1;
    } else if (transition === 'START') {
      record.startedAtMs = atMs;
      bucket.totals.starts += 1;
      bucket.totals.cohort.started += 1;
      bucket.totals.cohort.pending += 1;
      dim.starts += 1;
      dim.cohort.started += 1;
      dim.cohort.pending += 1;
      refreshPeakForAttempt(record, atMs);
    } else if (transition === 'SUBMIT' || transition === 'TIMEOUT' || transition === 'INVALIDATE') {
      const wasClosed = record.closedAtMs !== null;
      if (!wasClosed) {
        record.closedAtMs = atMs;
        record.outcome = transition;
      }
      record.reason = sanitizeReason(event.reason) ?? record.reason;
      if (transition === 'SUBMIT') {
        bucket.totals.submissions += 1;
        dim.submissions += 1;
      } else if (transition === 'TIMEOUT') {
        bucket.totals.timeouts += 1;
        dim.timeouts += 1;
      } else {
        bucket.totals.invalidations += 1;
        dim.invalidations += 1;
      }
      if (!wasClosed && record.startedAtMs !== null) {
        const startBucket = getOrCreateHour(utcHourIso(record.startedAtMs));
        const startDim = ensureDimension(startBucket, dimKey);
        startBucket.totals.cohort.pending = Math.max(0, startBucket.totals.cohort.pending - 1);
        startDim.cohort.pending = Math.max(0, startDim.cohort.pending - 1);
        if (transition === 'SUBMIT') {
          startBucket.totals.cohort.submitted += 1;
          startDim.cohort.submitted += 1;
        } else if (transition === 'TIMEOUT') {
          startBucket.totals.cohort.timedOut += 1;
          startDim.cohort.timedOut += 1;
        } else {
          startBucket.totals.cohort.invalidated += 1;
          startDim.cohort.invalidated += 1;
        }
        refreshPeakForAttempt(record, atMs);
      }
    } else if (transition === 'CANCEL') {
      record.closedAtMs = atMs;
      record.outcome = 'CANCEL';
      record.reason = sanitizeReason(event.reason);
      bucket.totals.cancellations += 1;
      dim.cancellations += 1;
    }

    lastRefreshAtMs = now();
    lastHeartbeatAtMs = lastRefreshAtMs;
    rollupsDirty = true;

    if (persistEvent && eventsFile && !pendingEventKeys.has(eventKey)) {
      pendingEventKeys.add(eventKey);
      pendingQueue.push({
        eventKey,
        attemptId,
        transition,
        at: new Date(atMs).toISOString(),
        section: record.section,
        practiceMode: record.practiceMode,
        ...(record.reason ? { reason: record.reason } : {}),
      });
      scheduleFlush();
    }

    return { recorded: true, eventKey };
  }

  function scheduleFlush() {
    if (closed || !fileDirectory || flushTimer !== null) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flush().catch(() => {});
    }, flushIntervalMs);
    flushTimer.unref?.();
  }

  function serializeState() {
    const serializedHours = {};
    for (const [k, v] of [...hours.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      serializedHours[k] = v;
    }
    const serializedExcluded = {};
    const currentNow = now();
    for (const [id, exp] of excludedAttempts.entries()) {
      if (exp > currentNow) serializedExcluded[id] = exp;
    }
    return {
      schemaVersion: TRAFFIC_SCHEMA_VERSION,
      collectionStartedAt: collectionStartedAtMs !== null ? new Date(collectionStartedAtMs).toISOString() : null,
      lastRefreshAt: lastRefreshAtMs !== null ? new Date(lastRefreshAtMs).toISOString() : null,
      lastReconciledAt: lastReconciledAtMs !== null ? new Date(lastReconciledAtMs).toISOString() : null,
      lastReconciledWatermark,
      lastHeartbeatAt: lastHeartbeatAtMs !== null ? new Date(lastHeartbeatAtMs).toISOString() : null,
      totalShedEvents,
      totalWriteFailures,
      excludedAttempts: serializedExcluded,
      hours: serializedHours,
    };
  }

  async function writeFileAtomic(targetPath, content) {
    if (typeof persistOverride === 'function') {
      return persistOverride('writeAtomic', targetPath, content);
    }
    await mkdir(path.dirname(targetPath), { recursive: true, mode: 0o700 });
    const tmp = `${targetPath}.tmp-${randomUUID()}`;
    await writeFile(tmp, content, { mode: 0o600, encoding: 'utf8' });
    await chmod(tmp, 0o600).catch(() => {});
    await rename(tmp, targetPath);
    await chmod(targetPath, 0o600).catch(() => {});
  }

  async function appendLines(targetPath, content) {
    if (typeof persistOverride === 'function') {
      return persistOverride('append', targetPath, content);
    }
    await mkdir(path.dirname(targetPath), { recursive: true, mode: 0o700 });
    await appendFile(targetPath, content, { mode: 0o600, encoding: 'utf8' });
    await chmod(targetPath, 0o600).catch(() => {});
  }

  /** Load persisted 30-day events and 12-month hourly rollups from disk (idempotent). */
  async function init() {
    if (initialized) return;
    initialized = true;
    if (!fileDirectory) {
      ensureInitializedMeta(now());
      return;
    }
    try {
      const rawRollups = await readFile(rollupsFile, 'utf8').catch((err) => (err?.code === 'ENOENT' ? null : Promise.reject(err)));
      if (rawRollups) {
        const parsed = JSON.parse(rawRollups);
        if (parsed && typeof parsed === 'object') {
          collectionStartedAtMs = parseInstantMs(parsed.collectionStartedAt);
          lastRefreshAtMs = parseInstantMs(parsed.lastRefreshAt);
          lastReconciledAtMs = parseInstantMs(parsed.lastReconciledAt);
          lastReconciledWatermark = typeof parsed.lastReconciledWatermark === 'string' ? parsed.lastReconciledWatermark : null;
          lastHeartbeatAtMs = parseInstantMs(parsed.lastHeartbeatAt);
          totalShedEvents = Number.isSafeInteger(parsed.totalShedEvents) ? parsed.totalShedEvents : 0;
          totalWriteFailures = Number.isSafeInteger(parsed.totalWriteFailures) ? parsed.totalWriteFailures : 0;
          if (parsed.excludedAttempts && typeof parsed.excludedAttempts === 'object') {
            for (const [id, exp] of Object.entries(parsed.excludedAttempts)) {
              if (typeof exp === 'number' && Number.isFinite(exp)) excludedAttempts.set(id, exp);
            }
          }
          if (parsed.hours && typeof parsed.hours === 'object') {
            for (const [hIso, bucket] of Object.entries(parsed.hours)) {
              if (bucket && typeof bucket === 'object') hours.set(hIso, bucket);
            }
          }
        }
      }
      const rawEvents = await readFile(eventsFile, 'utf8').catch((err) => (err?.code === 'ENOENT' ? '' : Promise.reject(err)));
      if (rawEvents) {
        for (const line of rawEvents.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          let parsed;
          try { parsed = JSON.parse(trimmed); } catch { continue; }
          if (!parsed || typeof parsed.attemptId !== 'string' || typeof parsed.transition !== 'string') continue;
          const atMs = parseInstantMs(parsed.at);
          if (atMs === null) continue;
          // Populate in-memory attempt map without incrementing rollups again (rollups are already persisted,
          // unless rollups file was absent in which case rebuild rollups from the event log!).
          if (!rawRollups) {
            applyTransitionToMemory(parsed, { persistEvent: false });
          } else {
            let record = attempts.get(parsed.attemptId);
            if (!record) {
              record = {
                attemptId: parsed.attemptId,
                section: normalizeTrafficSection(parsed.section) ?? 'MATH',
                practiceMode: normalizePracticeMode(parsed.practiceMode) ?? 'STANDARD_PRACTICE',
                reservedAtMs: null,
                startedAtMs: null,
                closedAtMs: null,
                outcome: null,
                reason: null,
                transitions: new Set(),
                excluded: false,
              };
              attempts.set(parsed.attemptId, record);
            }
            const t = parsed.transition.toUpperCase();
            record.transitions.add(t);
            if (t === 'RESERVE') record.reservedAtMs = atMs;
            else if (t === 'START') record.startedAtMs = atMs;
            else if (t === 'SUBMIT' || t === 'TIMEOUT' || t === 'CANCEL' || t === 'INVALIDATE') {
              if (record.closedAtMs === null) {
                record.closedAtMs = atMs;
                record.outcome = t;
              }
              record.reason = sanitizeReason(parsed.reason) ?? record.reason;
            }
          }
        }
      }
      const currentNow = now();
      // Detect un-reconciled server downtime gap between previous heartbeat and startup if > 1 full UTC hour elapsed.
      if (lastHeartbeatAtMs !== null) {
        const prevHourMs = Math.floor(lastHeartbeatAtMs / HOUR_MS) * HOUR_MS;
        const currHourMs = Math.floor(currentNow / HOUR_MS) * HOUR_MS;
        for (let hMs = prevHourMs + HOUR_MS; hMs < currHourMs; hMs += HOUR_MS) {
          const hIso = new Date(hMs).toISOString();
          if (!hours.has(hIso)) {
            const gapBucket = getOrCreateHour(hIso);
            gapBucket.status = 'MISSING';
            gapBucket.reason = 'DOWNTIME_UNRECONCILED';
            rollupsDirty = true;
          }
        }
      }
      ensureInitializedMeta(currentNow);
      lastHeartbeatAtMs = currentNow;
      await pruneRetention(currentNow);
    } catch {
      totalWriteFailures += 1;
    }
  }

  /**
   * Record one committed attempt lifecycle transition synchronously/non-blockingly.
   * Never throws, never blocks HTTP responses, and sheds under queue backpressure.
   */
  function recordTransition(event) {
    try {
      if (!isEnabled || closed || excludeRehearsalMode) return { recorded: false, disabled: true };
      const attemptId = typeof event?.attemptId === 'string' ? event.attemptId.trim() : '';
      const transition = typeof event?.transition === 'string' ? event.transition.trim().toUpperCase() : '';
      if (!attemptId || !TRAFFIC_TRANSITIONS.includes(transition)) return { recorded: false, reason: 'INVALID_EVENT' };
      const atMs = parseInstantMs(event.at) ?? now();
      ensureInitializedMeta(atMs, { allowEarlierStart: true });

      if (isExcludedOrigin(event.origin, event.originToken)) {
        recordExcluded(attemptId, atMs);
        return { recorded: false, excluded: true };
      }
      if (excludedAttempts.has(attemptId)) {
        return { recorded: false, excluded: true };
      }

      if (pendingQueue.length >= maxPendingEvents) {
        totalShedEvents += 1;
        const bucket = getOrCreateHour(utcHourIso(atMs));
        bucket.status = 'SHED';
        bucket.shedCount += 1;
        bucket.reason = 'BACKPRESSURE_SHED';
        rollupsDirty = true;
        return { recorded: false, shed: true };
      }

      return applyTransitionToMemory(event, { persistEvent: true });
    } catch {
      totalWriteFailures += 1;
      return { recorded: false, failed: true };
    }
  }

  /** Record one measured waiting-room rejection hit (from capacityGate). Never throws. */
  function recordWaitingRoomHit(at = now()) {
    try {
      if (!isEnabled || closed || excludeRehearsalMode) return false;
      const atMs = parseInstantMs(at) ?? now();
      ensureInitializedMeta(atMs, { allowEarlierStart: true });
      const bucket = getOrCreateHour(utcHourIso(atMs));
      bucket.totals.waitingRoomHits = (bucket.totals.waitingRoomHits ?? 0) + 1;
      lastRefreshAtMs = now();
      rollupsDirty = true;
      scheduleFlush();
      return true;
    } catch {
      return false;
    }
  }

  /** Flush queued events and updated rollups to disk. Failures are isolated and surfaced as degraded/stale. */
  async function flush() {
    if (!fileDirectory) return { ok: true, flushedEvents: 0 };
    const task = writeChain.then(async () => {
      const batch = pendingQueue.splice(0, pendingQueue.length);
      for (const item of batch) pendingEventKeys.delete(item.eventKey);
      let flushedEvents = 0;
      if (batch.length > 0 && eventsFile) {
        const payload = `${batch.map((entry) => JSON.stringify(entry)).join('\n')}\n`;
        try {
          await appendLines(eventsFile, payload);
          flushedEvents = batch.length;
        } catch {
          totalWriteFailures += 1;
          for (const item of batch) {
            const hIso = utcHourIso(parseInstantMs(item.at) ?? now());
            const bucket = getOrCreateHour(hIso);
            bucket.status = 'MISSING';
            bucket.writeFailures += 1;
            bucket.reason = 'STORAGE_ERROR';
          }
          rollupsDirty = true;
        }
      }
      if (rollupsDirty && rollupsFile) {
        try {
          await writeFileAtomic(rollupsFile, `${JSON.stringify(serializeState())}\n`);
          rollupsDirty = false;
        } catch {
          totalWriteFailures += 1;
        }
      }
      return { ok: totalWriteFailures === 0, flushedEvents };
    });
    writeChain = task.catch(() => {});
    return task;
  }

  /** Enforce 30-day event retention and 12-month hourly rollup retention without losing aggregate rollups. */
  async function pruneRetention(nowMs = now()) {
    ensureInitializedMeta(nowMs);
    if (pendingQueue.length > 0) {
      await flush();
    }
    const eventCutoffMs = nowMs - EVENT_RETENTION_DAYS * DAY_MS;
    const hourlyCutoffMs = subtractCalendarMonthsUtcMs(nowMs, HOURLY_RETENTION_MONTHS);

    // Materialize hourly peakConcurrent values before purging old raw attempt intervals.
    const purgedAttemptIds = [];
    for (const [attemptId, record] of attempts.entries()) {
      const refMs = record.closedAtMs ?? record.startedAtMs ?? record.reservedAtMs;
      if (refMs !== null && refMs < eventCutoffMs && (record.closedAtMs !== null || record.startedAtMs === null)) {
        if (record.startedAtMs !== null) refreshPeakForAttempt(record, nowMs);
        purgedAttemptIds.push(attemptId);
      }
    }
    const purgedSet = new Set(purgedAttemptIds);
    for (const id of purgedAttemptIds) {
      attempts.delete(id);
    }
    if (purgedSet.size > 0 && pendingQueue.length > 0) {
      for (let i = pendingQueue.length - 1; i >= 0; i -= 1) {
        if (purgedSet.has(pendingQueue[i].attemptId)) {
          pendingEventKeys.delete(pendingQueue[i].eventKey);
          pendingQueue.splice(i, 1);
        }
      }
    }

    for (const [id, exp] of excludedAttempts.entries()) {
      if (exp <= nowMs) excludedAttempts.delete(id);
    }

    let purgedHours = 0;
    for (const [hourIso] of hours.entries()) {
      const hMs = Date.parse(hourIso);
      if (Number.isFinite(hMs) && (hMs + HOUR_MS) <= hourlyCutoffMs) {
        hours.delete(hourIso);
        purgedHours += 1;
        rollupsDirty = true;
      }
    }

    if (purgedAttemptIds.length > 0 && eventsFile) {
      const remainingLines = [];
      for (const record of attempts.values()) {
        if (record.reservedAtMs !== null) {
          remainingLines.push(JSON.stringify({
            eventKey: `${record.attemptId}:RESERVE`,
            attemptId: record.attemptId,
            transition: 'RESERVE',
            at: new Date(record.reservedAtMs).toISOString(),
            section: record.section,
            practiceMode: record.practiceMode,
          }));
        }
        if (record.startedAtMs !== null) {
          remainingLines.push(JSON.stringify({
            eventKey: `${record.attemptId}:START`,
            attemptId: record.attemptId,
            transition: 'START',
            at: new Date(record.startedAtMs).toISOString(),
            section: record.section,
            practiceMode: record.practiceMode,
          }));
        }
        if (record.closedAtMs !== null && record.outcome) {
          remainingLines.push(JSON.stringify({
            eventKey: `${record.attemptId}:${record.outcome}`,
            attemptId: record.attemptId,
            transition: record.outcome,
            at: new Date(record.closedAtMs).toISOString(),
            section: record.section,
            practiceMode: record.practiceMode,
            ...(record.reason ? { reason: record.reason } : {}),
          }));
        }
      }
      const task = writeChain.then(async () => {
        try {
          await writeFileAtomic(eventsFile, remainingLines.length ? `${remainingLines.join('\n')}\n` : '');
        } catch {
          totalWriteFailures += 1;
        }
      });
      writeChain = task.catch(() => {});
      await task;
    }

    if (rollupsDirty) {
      await flush();
    }
    return { purgedAttempts: purgedAttemptIds.length, purgedHours };
  }

  /**
   * Reconcile committed lifecycle transitions from the authoritative serving database (`reconcileReader`).
   * Idempotent across restarts and retries; backfills missed/shed transitions without duplicates.
   */
  async function reconcileFromDatabase({ since = undefined } = {}) {
    if (!isEnabled || excludeRehearsalMode || typeof reconcileReader !== 'function') {
      return { ok: true, reconciled: 0, skipped: true };
    }
    if (reconcileInFlight) return reconcileInFlight;
    reconcileInFlight = (async () => {
      try {
        const currentNow = now();
        const eventWindowStart = new Date(currentNow - EVENT_RETENTION_DAYS * DAY_MS).toISOString();
        const effectiveSince = since !== undefined
          ? since
          : (lastReconciledWatermark && Date.parse(lastReconciledWatermark) > Date.parse(eventWindowStart)
            ? new Date(Date.parse(lastReconciledWatermark) - 5 * 60 * 1000).toISOString()
            : eventWindowStart);
        const rows = await reconcileReader(effectiveSince);
        let applied = 0;
        let maxWatermark = lastReconciledWatermark;
        const touchedHours = new Set();

        for (const row of Array.isArray(rows) ? rows : []) {
          if (!row || typeof row.attemptId !== 'string') continue;
          if (excludedAttempts.has(row.attemptId)) continue;
          const dim = classifyAttemptDimension(row);
          if (row.createdAt) {
            const res = applyTransitionToMemory({
              attemptId: row.attemptId,
              transition: 'RESERVE',
              at: row.createdAt,
              section: dim.section,
              practiceMode: dim.practiceMode,
              authoritativeDimension: true,
            }, { persistEvent: true });
            if (res.recorded) applied += 1;
            const cMs = parseInstantMs(row.createdAt);
            if (cMs !== null) touchedHours.add(utcHourIso(cMs));
          }
          if (row.startedAt) {
            const res = applyTransitionToMemory({
              attemptId: row.attemptId,
              transition: 'START',
              at: row.startedAt,
              section: dim.section,
              practiceMode: dim.practiceMode,
              authoritativeDimension: true,
            }, { persistEvent: true });
            if (res.recorded) applied += 1;
            const sMs = parseInstantMs(row.startedAt);
            if (sMs !== null) touchedHours.add(utcHourIso(sMs));
          }
          if (row.closedAt) {
            let transition = null;
            if (row.state === 'SUBMITTED' || (row.state === 'GRADED' && row.terminalReason === 'EXPLICIT_SUBMIT')) {
              transition = 'SUBMIT';
            } else if (row.state === 'EXPIRED' || (row.state === 'GRADED' && row.terminalReason === 'DEADLINE')) {
              transition = 'TIMEOUT';
            } else if (row.state === 'CANCELLED') {
              transition = 'CANCEL';
            } else if (row.state === 'INVALIDATED') {
              transition = 'INVALIDATE';
            }
            if (transition) {
              const res = applyTransitionToMemory({
                attemptId: row.attemptId,
                transition,
                at: row.closedAt,
                section: dim.section,
                practiceMode: dim.practiceMode,
                reason: row.cancellationReason ?? row.terminalReason ?? null,
                authoritativeDimension: true,
              }, { persistEvent: true });
              if (res.recorded) applied += 1;
              const clMs = parseInstantMs(row.closedAt);
              if (clMs !== null) touchedHours.add(utcHourIso(clMs));
            }
          }
          if (row.updatedAt && (!maxWatermark || Date.parse(row.updatedAt) > Date.parse(maxWatermark))) {
            maxWatermark = row.updatedAt;
          }
        }

        // Mark previously SHED or DOWNTIME_UNRECONCILED hours within the reconciled window as OK now that DB caught up.
        const sinceMs = parseInstantMs(effectiveSince);
        for (const [hIso, bucket] of hours.entries()) {
          const hMs = Date.parse(hIso);
          if (sinceMs !== null && hMs + HOUR_MS <= sinceMs) continue;
          if (bucket.status === 'SHED' || (bucket.status === 'MISSING' && bucket.reason === 'DOWNTIME_UNRECONCILED')) {
            bucket.status = 'OK';
            bucket.reason = null;
            rollupsDirty = true;
          }
        }
        for (const hIso of touchedHours) {
          const bucket = hours.get(hIso);
          if (bucket && bucket.status === 'SHED') {
            bucket.status = 'OK';
            bucket.reason = null;
            rollupsDirty = true;
          }
        }

        lastReconciledAtMs = currentNow;
        lastReconciledWatermark = maxWatermark;
        lastRefreshAtMs = currentNow;
        lastHeartbeatAtMs = currentNow;
        reconcileFailed = false;
        lastReconcileError = null;
        await flush();
        return { ok: true, reconciled: applied };
      } catch (error) {
        reconcileFailed = true;
        lastReconcileError = sanitizeReason(error?.message ?? 'RECONCILE_FAILED');
        return { ok: false, reconciled: 0, error: lastReconcileError };
      } finally {
        reconcileInFlight = null;
      }
    })();
    return reconcileInFlight;
  }

  function setEnabled(nextEnabled, { reason = 'REPORTING_DISABLED' } = {}) {
    const prev = isEnabled;
    isEnabled = Boolean(nextEnabled);
    if (prev && !isEnabled) {
      const bucket = getOrCreateHour(utcHourIso(now()));
      bucket.status = 'MISSING';
      bucket.reason = sanitizeReason(reason) ?? 'REPORTING_DISABLED';
      rollupsDirty = true;
    } else if (!prev && isEnabled) {
      lastHeartbeatAtMs = now();
      rollupsDirty = true;
    }
    return isEnabled;
  }

  function markMissingInterval(atMs, reason = 'REPORTING_GAP') {
    const bucket = getOrCreateHour(utcHourIso(atMs));
    bucket.status = 'MISSING';
    bucket.reason = sanitizeReason(reason) ?? 'REPORTING_GAP';
    rollupsDirty = true;
  }

  function extractHourMetrics(hMs, section, practiceMode, nowMs, matchingAttempts) {
    const hIso = new Date(hMs).toISOString();
    const hEnd = hMs + HOUR_MS;
    const collectionFloorHourMs = collectionStartedAtMs !== null
      ? Math.floor(collectionStartedAtMs / HOUR_MS) * HOUR_MS
      : Math.floor(nowMs / HOUR_MS) * HOUR_MS;

    if (hMs >= Math.floor(nowMs / HOUR_MS) * HOUR_MS + HOUR_MS) {
      return {
        hourUtc: hIso,
        dataStatus: 'FUTURE',
        reservations: null,
        starts: null,
        submissions: null,
        timeouts: null,
        cancellations: null,
        invalidations: null,
        peakConcurrent: null,
        waitingRoomHits: null,
        cohort: { started: null, submitted: null, timedOut: null, invalidated: null, pending: null },
        shedCount: 0,
        reason: null,
      };
    }

    if (hMs < collectionFloorHourMs) {
      return {
        hourUtc: hIso,
        dataStatus: 'BEFORE_COLLECTION',
        reservations: null,
        starts: null,
        submissions: null,
        timeouts: null,
        cancellations: null,
        invalidations: null,
        peakConcurrent: null,
        waitingRoomHits: null,
        cohort: { started: null, submitted: null, timedOut: null, invalidated: null, pending: null },
        shedCount: 0,
        reason: 'BEFORE_COLLECTION',
      };
    }

    const bucket = hours.get(hIso);
    let counts = emptyCounts();
    if (bucket) {
      if (section === 'ALL' && practiceMode === 'ALL') {
        counts = {
          reservations: bucket.totals.reservations,
          starts: bucket.totals.starts,
          submissions: bucket.totals.submissions,
          timeouts: bucket.totals.timeouts,
          cancellations: bucket.totals.cancellations,
          invalidations: bucket.totals.invalidations,
          peakConcurrent: bucket.peaks['ALL|ALL'] ?? bucket.totals.peakConcurrent ?? 0,
          waitingRoomHits: bucket.totals.waitingRoomHits,
          cohort: cloneCohort(bucket.totals.cohort),
        };
      } else {
        for (const [dimKey, dim] of Object.entries(bucket.byDimension)) {
          const [dimSec, dimMode] = dimKey.split('|');
          if (section !== 'ALL' && dimSec !== section) continue;
          if (practiceMode !== 'ALL' && dimMode !== practiceMode) continue;
          counts.reservations += dim.reservations;
          counts.starts += dim.starts;
          counts.submissions += dim.submissions;
          counts.timeouts += dim.timeouts;
          counts.cancellations += dim.cancellations;
          counts.invalidations += dim.invalidations;
          addCohort(counts.cohort, dim.cohort);
        }
        counts.peakConcurrent = bucket.peaks[filterKeyFor(section, practiceMode)] ?? 0;
        counts.waitingRoomHits = bucket.totals.waitingRoomHits;
      }
    } else if (waitingRoomMeasured) {
      counts.waitingRoomHits = 0;
    }

    // Use exact sweep-line over retained 30-day events when the hour overlaps the 30-day event window.
    const retentionFloorMs = nowMs - EVENT_RETENTION_DAYS * DAY_MS;
    if (hEnd > retentionFloorMs && matchingAttempts.length > 0) {
      const clampedEnd = Math.min(hEnd, nowMs);
      const intervals = [];
      for (const item of matchingAttempts) {
        const s = item.startedAtMs;
        const e = item.closedAtMs !== null ? item.closedAtMs : nowMs;
        if (s < clampedEnd && e > hMs) intervals.push({ startMs: s, endMs: e });
      }
      const exactPeak = computePeakConcurrent(intervals, hMs, clampedEnd);
      // If the hour straddles the 30-day retention cutoff, preserve any precomputed peak from purged events.
      counts.peakConcurrent = hMs >= retentionFloorMs
        ? exactPeak
        : Math.max(counts.peakConcurrent, exactPeak);
    }

    const dataStatus = bucket?.status === 'SHED'
      ? 'SHED'
      : bucket?.status === 'MISSING'
        ? 'MISSING'
        : 'OK';

    return {
      hourUtc: hIso,
      dataStatus,
      ...counts,
      shedCount: bucket?.shedCount ?? 0,
      reason: bucket?.reason ?? null,
    };
  }

  function summarizeRange(startMs, endMs, section, practiceMode, nowMs, matchingAttempts) {
    let reservations = 0;
    let starts = 0;
    let submissions = 0;
    let timeouts = 0;
    let cancellations = 0;
    let invalidations = 0;
    let peakConcurrent = 0;
    let waitingRoomHits = 0;
    let hasMeasuredWaiting = false;
    const cohort = emptyCohort();
    let okHours = 0;
    let missingHours = 0;
    let shedHours = 0;
    let uncollectedHours = 0;
    let futureHours = 0;

    const hourItems = [];
    for (let hMs = startMs; hMs < endMs; hMs += HOUR_MS) {
      const m = extractHourMetrics(hMs, section, practiceMode, nowMs, matchingAttempts);
      hourItems.push(m);
      if (m.dataStatus === 'BEFORE_COLLECTION') {
        uncollectedHours += 1;
        continue;
      }
      if (m.dataStatus === 'FUTURE') {
        futureHours += 1;
        continue;
      }
      if (m.dataStatus === 'SHED') shedHours += 1;
      else if (m.dataStatus === 'MISSING') missingHours += 1;
      else okHours += 1;

      reservations += m.reservations ?? 0;
      starts += m.starts ?? 0;
      submissions += m.submissions ?? 0;
      timeouts += m.timeouts ?? 0;
      cancellations += m.cancellations ?? 0;
      invalidations += m.invalidations ?? 0;
      if ((m.peakConcurrent ?? 0) > peakConcurrent) peakConcurrent = m.peakConcurrent;
      if (m.waitingRoomHits !== null) {
        hasMeasuredWaiting = true;
        waitingRoomHits += m.waitingRoomHits;
      }
      addCohort(cohort, m.cohort);
    }

    const totalHours = hourItems.length;
    let dataStatus = 'OK';
    if (totalHours > 0 && uncollectedHours + futureHours === totalHours) {
      dataStatus = futureHours === totalHours ? 'FUTURE' : 'BEFORE_COLLECTION';
    } else if (okHours === 0 && shedHours > 0 && missingHours === 0) {
      dataStatus = 'SHED';
    } else if (okHours === 0 && missingHours > 0 && shedHours === 0) {
      dataStatus = 'MISSING';
    } else if (missingHours > 0 || shedHours > 0 || uncollectedHours > 0) {
      dataStatus = 'PARTIAL';
    }

    const emptyAll = dataStatus === 'BEFORE_COLLECTION' || dataStatus === 'FUTURE';
    return {
      summary: {
        reservations: emptyAll ? null : reservations,
        starts: emptyAll ? null : starts,
        submissions: emptyAll ? null : submissions,
        timeouts: emptyAll ? null : timeouts,
        cancellations: emptyAll ? null : cancellations,
        invalidations: emptyAll ? null : invalidations,
        peakConcurrent: emptyAll ? null : peakConcurrent,
        waitingRoomHits: emptyAll || !hasMeasuredWaiting ? null : waitingRoomHits,
        cohort: emptyAll
          ? { started: null, submitted: null, timedOut: null, invalidated: null, pending: null }
          : cohort,
        dataStatus,
        missingHours,
        shedHours,
        uncollectedHours,
      },
      hourItems,
    };
  }

  function validateQueryFilters({ from, to, day, section = 'ALL', practiceMode = 'ALL', nowMs = now() } = {}) {
    const todayVn = toVnDateString(nowMs);
    const resolvedTo = to ?? todayVn;
    const resolvedFrom = from ?? addVnDays(resolvedTo, -29);
    const resolvedDay = day ?? resolvedTo;

    const fromMs = vnDateStartUtcMs(resolvedFrom);
    const toStartMs = vnDateStartUtcMs(resolvedTo);
    const dayStartMs = vnDateStartUtcMs(resolvedDay);
    if (fromMs === null || toStartMs === null || dayStartMs === null) {
      throw new TypeError('from, to, and day must be valid YYYY-MM-DD dates');
    }
    if (fromMs > toStartMs) {
      throw new TypeError('from date must not be after to date');
    }
    const daySpan = Math.round((toStartMs - fromMs) / DAY_MS) + 1;
    if (daySpan > 366) {
      throw new RangeError('Date range cannot exceed 366 days');
    }
    const normalizedSection = normalizeTrafficSection(section, { allowAll: true });
    if (!normalizedSection) {
      throw new TypeError('section must be ALL, MATH, READING, SCIENCE, or FULL');
    }
    const normalizedMode = normalizePracticeMode(practiceMode, { allowAll: true });
    if (!normalizedMode) {
      throw new TypeError('practiceMode must be ALL, FULL_SIMULATION, SECTION_PRACTICE, NUMERIC_PRACTICE, TOPIC_PRACTICE, or STANDARD_PRACTICE');
    }
    return {
      todayVn,
      from: resolvedFrom,
      to: resolvedTo,
      day: resolvedDay,
      fromMs,
      toEndMs: toStartMs + DAY_MS,
      dayStartMs,
      dayEndMs: dayStartMs + DAY_MS,
      daySpan,
      section: normalizedSection,
      practiceMode: normalizedMode,
    };
  }

  /**
   * Build the aggregate traffic report without personal data.
   * All calendar and hourly buckets display Asia/Ho_Chi_Minh (+07:00).
   */
  function queryReport(options = {}) {
    const nowMs = options.nowMs ?? now();
    ensureInitializedMeta(nowMs);
    const filters = validateQueryFilters({ ...options, nowMs });

    const matchingAttempts = [];
    for (const item of attempts.values()) {
      if (item.excluded || item.startedAtMs === null) continue;
      if (filters.section !== 'ALL' && item.section !== filters.section) continue;
      if (filters.practiceMode !== 'ALL' && item.practiceMode !== filters.practiceMode) continue;
      matchingAttempts.push(item);
    }

    const overall = summarizeRange(filters.fromMs, filters.toEndMs, filters.section, filters.practiceMode, nowMs, matchingAttempts);

    // Calendar cells (one per Vietnam local date in [from, to]).
    const calendar = [];
    for (let i = 0; i < filters.daySpan; i += 1) {
      const dStart = filters.fromMs + i * DAY_MS;
      const dEnd = dStart + DAY_MS;
      const dateStr = toVnDateString(dStart);
      const daySummary = summarizeRange(dStart, dEnd, filters.section, filters.practiceMode, nowMs, matchingAttempts).summary;
      calendar.push({
        date: dateStr,
        starts: daySummary.starts,
        reservations: daySummary.reservations,
        submissions: daySummary.submissions,
        timeouts: daySummary.timeouts,
        cancellations: daySummary.cancellations,
        invalidations: daySummary.invalidations,
        peakConcurrent: daySummary.peakConcurrent,
        waitingRoomHits: daySummary.waitingRoomHits,
        cohort: daySummary.cohort,
        dataStatus: daySummary.dataStatus,
        gapHours: daySummary.missingHours,
        shedHours: daySummary.shedHours,
      });
    }

    // Selected day hourly drill-down (24 Vietnam hours 00..23).
    const dayRange = summarizeRange(filters.dayStartMs, filters.dayEndMs, filters.section, filters.practiceMode, nowMs, matchingAttempts);
    const hourRows = dayRange.hourItems.map((h) => {
      const vnHour = toVnHour(Date.parse(h.hourUtc));
      return {
        hour: vnHour,
        hourUtc: h.hourUtc,
        label: `${String(vnHour).padStart(2, '0')}:00`,
        reservations: h.reservations,
        starts: h.starts,
        submissions: h.submissions,
        timeouts: h.timeouts,
        cancellations: h.cancellations,
        invalidations: h.invalidations,
        peakConcurrent: h.peakConcurrent,
        waitingRoomHits: h.waitingRoomHits,
        cohort: h.cohort,
        dataStatus: h.dataStatus,
        shedCount: h.shedCount,
      };
    });

    const quietHours = hourRows
      .filter((h) => h.dataStatus === 'OK')
      .map((h) => ({ hour: h.hour, label: h.label, peakConcurrent: h.peakConcurrent ?? 0, starts: h.starts ?? 0 }))
      .sort((a, b) => (a.peakConcurrent - b.peakConcurrent) || (a.starts - b.starts) || (a.hour - b.hour))
      .slice(0, 6);

    // 7-day and 30-day comparisons ending on `filters.to`.
    const buildComparison = (days) => {
      const curEnd = filters.toEndMs;
      const curStart = curEnd - days * DAY_MS;
      const prevEnd = curStart;
      const prevStart = prevEnd - days * DAY_MS;
      const cur = summarizeRange(curStart, curEnd, filters.section, filters.practiceMode, nowMs, matchingAttempts).summary;
      const prev = summarizeRange(prevStart, prevEnd, filters.section, filters.practiceMode, nowMs, matchingAttempts).summary;
      const delta = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : null);
      return {
        from: toVnDateString(curStart),
        to: filters.to,
        starts: cur.starts,
        submissions: cur.submissions,
        timeouts: cur.timeouts,
        peakConcurrent: cur.peakConcurrent,
        waitingRoomHits: cur.waitingRoomHits,
        dataStatus: cur.dataStatus,
        previous: {
          from: toVnDateString(prevStart),
          to: toVnDateString(prevEnd - DAY_MS),
          starts: prev.starts,
          submissions: prev.submissions,
          timeouts: prev.timeouts,
          peakConcurrent: prev.peakConcurrent,
          waitingRoomHits: prev.waitingRoomHits,
          dataStatus: prev.dataStatus,
        },
        deltas: {
          starts: delta(cur.starts, prev.starts),
          submissions: delta(cur.submissions, prev.submissions),
          timeouts: delta(cur.timeouts, prev.timeouts),
          peakConcurrent: delta(cur.peakConcurrent, prev.peakConcurrent),
        },
      };
    };

    // Contiguous MISSING / SHED gaps inside [from, to].
    const gaps = [];
    for (const h of overall.hourItems) {
      if (h.dataStatus !== 'MISSING' && h.dataStatus !== 'SHED') continue;
      const hStartMs = Date.parse(h.hourUtc);
      const nextIso = new Date(hStartMs + HOUR_MS).toISOString();
      const prevGap = gaps.at(-1);
      if (prevGap && prevGap.toHourUtc === h.hourUtc && prevGap.status === h.dataStatus && prevGap.reason === h.reason) {
        prevGap.toHourUtc = nextIso;
        prevGap.shedCount += h.shedCount ?? 0;
      } else {
        gaps.push({
          fromHourUtc: h.hourUtc,
          toHourUtc: nextIso,
          status: h.dataStatus,
          shedCount: h.shedCount ?? 0,
          reason: h.reason ?? (h.dataStatus === 'SHED' ? 'BACKPRESSURE_SHED' : 'MISSING_INTERVAL'),
        });
      }
    }

    const staleByAge = isEnabled && !excludeRehearsalMode && lastHeartbeatAtMs !== null && (nowMs - lastHeartbeatAtMs) > staleAfterMs;
    const stale = totalWriteFailures > 0 || reconcileFailed || staleByAge;
    const staleReason = totalWriteFailures > 0
      ? 'STORAGE_ERROR'
      : reconcileFailed
        ? (lastReconcileError ?? 'RECONCILE_FAILED')
        : staleByAge
          ? 'STALE_HEARTBEAT'
          : null;

    return {
      schemaVersion: TRAFFIC_SCHEMA_VERSION,
      source: options.source === 'local' ? 'local' : 'live',
      timezone: TRAFFIC_TIMEZONE,
      generatedAt: new Date(nowMs).toISOString(),
      lastRefreshAt: lastRefreshAtMs !== null ? new Date(lastRefreshAtMs).toISOString() : new Date(nowMs).toISOString(),
      collectionStartedAt: collectionStartedAtMs !== null ? new Date(collectionStartedAtMs).toISOString() : new Date(nowMs).toISOString(),
      reporting: {
        enabled: isEnabled && !excludeRehearsalMode,
        excludedRehearsal: excludeRehearsalMode,
        degraded: totalWriteFailures > 0 || reconcileFailed || totalShedEvents > 0,
        stale,
        staleReason,
        shedEvents: totalShedEvents,
        writeFailures: totalWriteFailures,
        eventRetentionDays: EVENT_RETENTION_DAYS,
        hourlyRetentionMonths: HOURLY_RETENTION_MONTHS,
        waitingRoomMeasured,
        openAttemptsNote: 'Open attempts reflect started unclosed exam intervals and do not prove active online presence.',
      },
      filters: {
        from: filters.from,
        to: filters.to,
        day: filters.day,
        section: filters.section,
        practiceMode: filters.practiceMode,
      },
      totals: overall.summary,
      comparisons: {
        last7Days: buildComparison(7),
        last30Days: buildComparison(30),
      },
      calendar,
      dayDetail: {
        date: filters.day,
        totals: dayRange.summary,
        hours: hourRows,
        quietHours,
      },
      gaps,
    };
  }

  /**
   * Stream formula-safe UTF-8 aggregate CSV rows on demand (daily calendar or hourly drill-down).
   * Contains zero personal data (no attempt IDs, user IDs, IPs, answers, or keys).
   */
  function streamCsv({ from, to, day, section = 'ALL', practiceMode = 'ALL', granularity = 'daily', nowMs = now() } = {}) {
    if (granularity !== 'daily' && granularity !== 'hourly') {
      throw new TypeError('granularity must be daily or hourly');
    }
    const report = queryReport({ from, to, day, section, practiceMode, nowMs });
    return streamCsvFromReport(report, { granularity });
  }

  function heartbeat(atMs = now()) {
    if (!isEnabled || closed || excludeRehearsalMode) return;
    ensureInitializedMeta(atMs);
    if (atMs > lastHeartbeatAtMs) {
      lastHeartbeatAtMs = atMs;
      rollupsDirty = true;
    }
  }

  async function close() {
    closed = true;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    await flush().catch(() => {});
  }

  return Object.freeze({
    init,
    recordTransition,
    markExcludedAttempt: (attemptId) => recordExcluded(attemptId, now()),
    recordWaitingRoomHit,
    markMissingInterval,
    heartbeat,
    setEnabled,
    isEnabled: () => isEnabled && !excludeRehearsalMode,
    flush,
    pruneRetention,
    reconcileFromDatabase,
    queryReport,
    streamCsv,
    close,
    stats: () => ({
      initialized,
      enabled: isEnabled && !excludeRehearsalMode,
      attemptsTracked: attempts.size,
      hoursTracked: hours.size,
      pendingQueue: pendingQueue.length,
      totalShedEvents,
      totalWriteFailures,
    }),
  });
}

/**
 * Stream formula-safe UTF-8 aggregate CSV rows on demand from any aggregate report payload.
 * Contains zero personal data.
 */
export function streamCsvFromReport(report, { granularity = 'daily' } = {}) {
  if (granularity !== 'daily' && granularity !== 'hourly') {
    throw new TypeError('granularity must be daily or hourly');
  }
  const encoder = new TextEncoder();
  const lines = [];
  if (granularity === 'hourly') {
    lines.push([
      'date_vn', 'hour_vn', 'hour_utc', 'section', 'practice_mode', 'data_status',
      'reservations', 'starts', 'submissions', 'timeouts', 'cancellations', 'invalidations',
      'peak_concurrent_open', 'waiting_room_hits',
      'cohort_started', 'cohort_submitted', 'cohort_timed_out', 'cohort_invalidated', 'cohort_pending',
      'shed_count',
    ].map(csvCell).join(','));
    for (const row of report?.dayDetail?.hours ?? []) {
      lines.push([
        report.dayDetail.date, row.label, row.hourUtc, report.filters.section, report.filters.practiceMode, row.dataStatus,
        row.reservations, row.starts, row.submissions, row.timeouts, row.cancellations, row.invalidations,
        row.peakConcurrent, row.waitingRoomHits,
        row.cohort?.started, row.cohort?.submitted, row.cohort?.timedOut, row.cohort?.invalidated, row.cohort?.pending,
        row.shedCount,
      ].map(csvCell).join(','));
    }
  } else {
    lines.push([
      'date_vn', 'section', 'practice_mode', 'data_status',
      'reservations', 'starts', 'submissions', 'timeouts', 'cancellations', 'invalidations',
      'peak_concurrent_open', 'waiting_room_hits',
      'cohort_started', 'cohort_submitted', 'cohort_timed_out', 'cohort_invalidated', 'cohort_pending',
      'gap_hours', 'shed_hours',
    ].map(csvCell).join(','));
    for (const row of report?.calendar ?? []) {
      lines.push([
        row.date, report.filters.section, report.filters.practiceMode, row.dataStatus,
        row.reservations, row.starts, row.submissions, row.timeouts, row.cancellations, row.invalidations,
        row.peakConcurrent, row.waitingRoomHits,
        row.cohort?.started, row.cohort?.submitted, row.cohort?.timedOut, row.cohort?.invalidated, row.cohort?.pending,
        row.gapHours, row.shedHours,
      ].map(csvCell).join(','));
    }
  }

  let index = 0;
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('\uFEFF'));
    },
    pull(controller) {
      if (index >= lines.length) {
        controller.close();
        return;
      }
      const chunk = lines.slice(index, index + 64).join('\r\n') + '\r\n';
      index += 64;
      controller.enqueue(encoder.encode(chunk));
    },
  });
}
