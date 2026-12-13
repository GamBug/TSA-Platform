// Fail-closed OpenRouter Free provider (:free models and openrouter/free auto-router only).
// Uses a dedicated OPENROUTER_FREE_API_KEY ($0-limit key), validates every pricing field against zero before
// allowing any pinned :free model, reserves daily global and per-user quota synchronously before fetch(), and trips a
// persisted cost circuit breaker if OpenRouter ever reports usage.cost > 0.
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { OWNER_CANONICAL } from './admin-auth.mjs';

export const OPENROUTER_FREE_PROVIDER_ID = 'openrouter-free';
export const OPENROUTER_FREE_LABEL = 'Free AI (OpenRouter)';
export const OPENROUTER_FREE_ROUTER_MODEL = 'openrouter/free';
export const OPENROUTER_FREE_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const OPENROUTER_FREE_MODELS_URL = 'https://openrouter.ai/api/v1/models';
export const OPENROUTER_FREE_ENV = Object.freeze([
  'OPENROUTER_FREE_API_KEY',
  'OPENROUTER_FREE_DAILY_LIMIT',
  'OPENROUTER_FREE_USER_DAILY_LIMIT',
  'OPENROUTER_FREE_ALLOW_SHARED_KEY',
]);
export const OPENROUTER_FREE_DEFAULT_DAILY_LIMIT = 45;
export const OPENROUTER_FREE_DEFAULT_USER_DAILY_LIMIT = 15;
export const OPENROUTER_FREE_CATALOG_TTL_MS = 10 * 60 * 1000;
export const OPENROUTER_FREE_RATE_LIMIT_MESSAGE = 'Daily free AI limit reached — try again tomorrow or create questions manually.';
export const OPENROUTER_FREE_QUALITY_WARNING = Object.freeze({
  en: 'Live web uses Free OpenRouter AI — model accuracy varies. Carefully check every formula, explanation, and answer key before publishing.',
  vi: 'Trang web trực tuyến dùng AI miễn phí (OpenRouter Free) — chất lượng có thể chưa ổn định. Bắt buộc kiểm tra kỹ đề bài, công thức, lời giải và đáp án trước khi xuất bản!',
});

/** The two prices the live catalog lists for every free model; any further price it adds must be zero too. */
export const REQUIRED_PRICING_FIELDS = Object.freeze(['prompt', 'completion']);

const ZERO_PRICE_PATTERN = /^0(?:\.0+)?$/;
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const FALLBACK_STATUSES = new Set([404, 429, 503]);
const KEY_REFUSED_STATUSES = new Set([401, 402, 403]);
const MAX_LIMIT = 10_000;
const defaultCatalogCache = { entry: null };

const canonicalUser = (username) => {
  const value = typeof username === 'string' ? username.trim().toLowerCase() : '';
  return value || 'unknown';
};

/**
 * True only when `value` is an explicit zero price (`"0"`, `"0.0"`, or numeric `0`).
 * Rejects `null`, `undefined`, `""`, `false`, `-0`, scientific notation, and any non-zero amount. Pure.
 */
export function isZeroPrice(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value === 0 && !Object.is(value, -0);
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return ZERO_PRICE_PATTERN.test(trimmed);
}

/**
 * True when `pricing` is a plain object that lists `prompt` and `completion` and every price it lists is explicitly
 * zero. OpenRouter leaves out the prices that do not apply to a model (checked against the real catalog). Pure.
 */
export function isZeroPricing(pricing) {
  if (!pricing || typeof pricing !== 'object' || Array.isArray(pricing)) return false;
  for (const field of REQUIRED_PRICING_FIELDS) {
    if (!Object.hasOwn(pricing, field) || !isZeroPrice(pricing[field])) return false;
  }
  for (const value of Object.values(pricing)) {
    if (!isZeroPrice(value)) return false;
  }
  return true;
}

/**
 * Resolve the dedicated OpenRouter Free API key. On public/live web (`isPublic: true`),
 * `OPENROUTER_FREE_ALLOW_SHARED_KEY` is always ignored so the paid `OPENROUTER_API_KEY` is never read. Pure.
 */
export function resolveOpenRouterFreeKey(env = process.env, { isPublic = false } = {}) {
  const dedicated = typeof env?.OPENROUTER_FREE_API_KEY === 'string' ? env.OPENROUTER_FREE_API_KEY.trim() : '';
  if (dedicated) return { configured: true, key: dedicated, usingSharedKey: false };
  if (!isPublic && env?.OPENROUTER_FREE_ALLOW_SHARED_KEY === 'true') {
    const shared = typeof env?.OPENROUTER_API_KEY === 'string' ? env.OPENROUTER_API_KEY.trim() : '';
    if (shared) return { configured: true, key: shared, usingSharedKey: true };
  }
  return { configured: false, key: null, usingSharedKey: false };
}

/**
 * Fail-closed check for whether `modelId` is permitted under the free-only policy.
 * `'openrouter/free'` is always allowed; any other model must end with `':free'` AND exist in a fresh, verified
 * `liveCatalog` with zero pricing across every pricing field. Pure.
 */
export function isAllowedFreeModel(modelId, liveCatalog = null) {
  if (typeof modelId !== 'string') return false;
  const trimmed = modelId.trim();
  if (trimmed === OPENROUTER_FREE_ROUTER_MODEL) return true;
  if (!trimmed.endsWith(':free')) return false;
  let models = null;
  if (Array.isArray(liveCatalog)) {
    models = liveCatalog;
  } else if (liveCatalog && typeof liveCatalog === 'object') {
    if (liveCatalog.verified === false || liveCatalog.stale === true) return false;
    models = Array.isArray(liveCatalog.models) ? liveCatalog.models : null;
  }
  if (!models) return false;
  const found = models.find((entry) => entry?.id === trimmed);
  return Boolean(found && isZeroPricing(found.pricing));
}

const autoRouterEntry = () => ({
  id: OPENROUTER_FREE_ROUTER_MODEL,
  label: 'OpenRouter Free (Auto)',
  efforts: [],
  contextLength: null,
  pricing: Object.fromEntries(REQUIRED_PRICING_FIELDS.map((field) => [field, '0'])),
});

/** Clear the module-level free-model catalog cache (used in tests). */
export function resetFreeModelsCache() {
  defaultCatalogCache.entry = null;
}

/**
 * Fetch and cache OpenRouter models verified to have `$0` across all pricing fields.
 * Fails closed to `['openrouter/free']` (`verified: false, stale: true`) whenever the catalog cannot be fetched.
 */
export async function fetchFreeModels({
  fetchImpl = fetch,
  cacheTtlMs = OPENROUTER_FREE_CATALOG_TTL_MS,
  now = () => Date.now(),
  force = false,
  cache = defaultCatalogCache,
} = {}) {
  const timestamp = now();
  if (!force && cache?.entry && timestamp - cache.entry.at < cacheTtlMs) {
    return { ...cache.entry.result, fromCache: true };
  }
  try {
    const response = await fetchImpl(OPENROUTER_FREE_MODELS_URL, {
      method: 'GET',
      signal: AbortSignal.timeout(15_000),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload?.data)) throw new TypeError('Invalid OpenRouter models payload');

    const filtered = payload.data
      .filter((item) => typeof item?.id === 'string'
        && (item.id === OPENROUTER_FREE_ROUTER_MODEL || item.id.endsWith(':free'))
        // Perplexity Decider requires the Decisions API and cannot return a chat completion.
        && !item.id.startsWith('perplexity/pplx-decider-')
        && isZeroPricing(item.pricing))
      .map((item) => ({
        id: item.id,
        label: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : item.id,
        efforts: [],
        contextLength: typeof item.context_length === 'number' && Number.isFinite(item.context_length) ? item.context_length : null,
        pricing: item.pricing,
      }));

    const router = filtered.find((item) => item.id === OPENROUTER_FREE_ROUTER_MODEL) ?? autoRouterEntry();
    const models = [router, ...filtered.filter((item) => item.id !== OPENROUTER_FREE_ROUTER_MODEL)];
    const result = { models, verified: true, stale: false, error: null };
    if (cache) cache.entry = { at: timestamp, result };
    return { ...result, fromCache: false };
  } catch (error) {
    return {
      models: [autoRouterEntry()],
      verified: false,
      stale: true,
      fromCache: false,
      error: error?.message || 'Could not load free model list from OpenRouter.',
    };
  }
}

function parseLimit(raw, fallback, name) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return { value: fallback, problem: null };
  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) return { value: 0, problem: `${name} must be a non-negative integer; free AI is paused.` };
  return { value: Math.min(MAX_LIMIT, Number(trimmed)), problem: null };
}

/**
 * Atomic persisted daily quota ledger and cost circuit breaker (`openrouter-free-usage.json`).
 * `reserve(username)` checks `circuitTripped`, global `dailyLimit`, and `perUserDailyLimit` and increments counters
 * synchronously before any `fetch()` can run, preventing concurrent quota bypasses.
 */
export function createFreeUsageLedger({
  filePath = null,
  env = process.env,
  dailyLimit,
  perUserDailyLimit,
  now = () => new Date(),
} = {}) {
  const globalCfg = typeof dailyLimit === 'number' && Number.isInteger(dailyLimit) && dailyLimit >= 0
    ? { value: dailyLimit, problem: null }
    : parseLimit(env?.OPENROUTER_FREE_DAILY_LIMIT, OPENROUTER_FREE_DEFAULT_DAILY_LIMIT, 'OPENROUTER_FREE_DAILY_LIMIT');
  const userCfg = typeof perUserDailyLimit === 'number' && Number.isInteger(perUserDailyLimit) && perUserDailyLimit >= 0
    ? { value: perUserDailyLimit, problem: null }
    : parseLimit(env?.OPENROUTER_FREE_USER_DAILY_LIMIT, OPENROUTER_FREE_DEFAULT_USER_DAILY_LIMIT, 'OPENROUTER_FREE_USER_DAILY_LIMIT');
  const limitProblem = globalCfg.problem ?? userCfg.problem;

  const dayKey = () => now().toISOString().slice(0, 10);
  const state = {
    day: dayKey(),
    callsToday: 0,
    byUser: {},
    // What OpenRouter reported for today's calls (usage.cost, in dollars); anything above 0 also trips the breaker.
    costToday: 0,
    circuitTripped: false,
    circuitReason: null,
    circuitTrippedAt: null,
    lastModel: null,
    lastAt: null,
  };
  let ledgerProblem = null;

  const rolloverIfNeeded = () => {
    const today = dayKey();
    if (state.day !== today) {
      state.day = today;
      state.callsToday = 0;
      state.byUser = {};
      state.costToday = 0;
    }
  };

  const ready = filePath ? readFile(filePath, 'utf8').then((text) => {
    const stored = JSON.parse(text);
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)
      || typeof stored.day !== 'string'
      || !Number.isInteger(stored.callsToday) || stored.callsToday < 0
      || !stored.byUser || typeof stored.byUser !== 'object' || Array.isArray(stored.byUser)) {
      throw new TypeError('Invalid free usage ledger');
    }
    state.day = stored.day;
    state.callsToday = stored.callsToday;
    state.byUser = Object.fromEntries(
      Object.entries(stored.byUser).filter(([, count]) => Number.isInteger(count) && count >= 0),
    );
    state.costToday = Number.isFinite(stored.costToday) && stored.costToday >= 0 ? stored.costToday : 0;
    state.circuitTripped = stored.circuitTripped === true;
    state.circuitReason = typeof stored.circuitReason === 'string' ? stored.circuitReason : null;
    state.circuitTrippedAt = typeof stored.circuitTrippedAt === 'string' ? stored.circuitTrippedAt : null;
    state.lastModel = typeof stored.lastModel === 'string' ? stored.lastModel : null;
    state.lastAt = typeof stored.lastAt === 'string' ? stored.lastAt : null;
    rolloverIfNeeded();
  }).catch((error) => {
    if (error?.code !== 'ENOENT') {
      ledgerProblem = 'Free AI usage ledger could not be read; fix or remove openrouter-free-usage.json.';
    }
  }) : Promise.resolve();

  let writing = Promise.resolve();
  const persist = () => {
    if (!filePath) return writing;
    const snapshot = JSON.stringify({
      day: state.day,
      callsToday: state.callsToday,
      byUser: { ...state.byUser },
      costToday: state.costToday,
      circuitTripped: state.circuitTripped,
      circuitReason: state.circuitReason,
      circuitTrippedAt: state.circuitTrippedAt,
      lastModel: state.lastModel,
      lastAt: state.lastAt,
    }, null, 2);
    writing = writing.then(async () => {
      await mkdir(path.dirname(filePath), { recursive: true });
      const temp = `${filePath}.${randomUUID()}.tmp`;
      await writeFile(temp, `${snapshot}\n`, { encoding: 'utf8', mode: 0o600 });
      await rename(temp, filePath);
      await chmod(filePath, 0o600).catch(() => {});
    }).catch(() => {});
    return writing;
  };

  return Object.freeze({
    ready,
    async reserve(username) {
      await ready;
      // Critical section: zero awaits between check and counter increment so concurrent callers cannot exceed limits.
      rolloverIfNeeded();
      if (ledgerProblem || limitProblem) {
        return { ok: false, reason: 'LEDGER_ERROR', message: ledgerProblem ?? limitProblem };
      }
      if (state.circuitTripped) {
        return { ok: false, reason: 'CIRCUIT_TRIPPED', message: 'Free AI is paused because a non-zero cost was detected.' };
      }
      const user = canonicalUser(username);
      const exempt = user === OWNER_CANONICAL;
      if (!exempt && state.callsToday >= globalCfg.value) {
        return { ok: false, reason: 'DAILY_LIMIT', message: OPENROUTER_FREE_RATE_LIMIT_MESSAGE };
      }
      const userCalls = state.byUser[user] ?? 0;
      if (!exempt && userCalls >= userCfg.value) {
        return { ok: false, reason: 'USER_DAILY_LIMIT', message: OPENROUTER_FREE_RATE_LIMIT_MESSAGE };
      }
      state.callsToday += 1;
      state.byUser[user] = userCalls + 1;
      state.lastAt = now().toISOString();
      const writeDone = persist();
      await writeDone;
      return { ok: true, callsToday: state.callsToday, userCallsToday: state.byUser[user] };
    },
    async recordCost(cost) {
      await ready;
      if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) return;
      rolloverIfNeeded();
      state.costToday += cost;
      await persist();
    },
    async tripCircuit(reason) {
      await ready;
      state.circuitTripped = true;
      state.circuitReason = String(reason ?? 'Non-zero cost reported').slice(0, 300);
      state.circuitTrippedAt = now().toISOString();
      await persist();
    },
    async recordModel(modelId) {
      await ready;
      if (typeof modelId === 'string' && modelId.trim()) {
        state.lastModel = modelId.trim().slice(0, 160);
        state.lastAt = now().toISOString();
        await persist();
      }
    },
    async status(username = null) {
      await ready;
      rolloverIfNeeded();
      const user = username ? canonicalUser(username) : null;
      return {
        day: state.day,
        exempt: user === OWNER_CANONICAL,
        callsToday: state.callsToday,
        dailyLimit: globalCfg.value,
        userCallsToday: user ? (state.byUser[user] ?? 0) : 0,
        userDailyLimit: userCfg.value,
        costToday: state.costToday,
        circuitTripped: state.circuitTripped,
        circuitReason: state.circuitReason,
        circuitTrippedAt: state.circuitTrippedAt,
        lastModel: state.lastModel,
        lastAt: state.lastAt,
        problem: ledgerProblem ?? limitProblem,
      };
    },
  });
}

const imageFiles = (attachments) => (attachments ?? []).filter((file) => IMAGE_EXTENSIONS.has(path.extname(file).toLowerCase()));

/**
 * Execute one fail-closed OpenRouter Free chat completion call.
 * - Rejects non-`:free` models and models with non-zero pricing in the live catalog.
 * - Falls back to `'openrouter/free'` when the live catalog is unloaded/stale (for `:free` slugs) or once on 404/429/503.
 * - Never sets `error.retry = true` (prevents retry amplification on free tier limits).
 */
export async function askOpenRouterFree({
  prompt,
  attachments = [],
  model = null,
  env = process.env,
  fetchImpl = fetch,
  signal = null,
  timeoutMs = 120_000,
  ledger = null,
  username,
  isPublic = false,
  catalog = null,
} = {}) {
  const keyInfo = resolveOpenRouterFreeKey(env, { isPublic });
  if (!keyInfo.configured) {
    return {
      ok: false,
      error: {
        kind: 'NOT_INSTALLED',
        retry: false,
        message: 'Free OpenRouter AI is not configured (OPENROUTER_FREE_API_KEY is missing).',
      },
    };
  }

  const requested = typeof model === 'string' && model.trim() ? model.trim() : OPENROUTER_FREE_ROUTER_MODEL;
  if (requested !== OPENROUTER_FREE_ROUTER_MODEL && !requested.endsWith(':free')) {
    return {
      ok: false,
      error: {
        kind: 'FAILED',
        retry: false,
        message: 'Only free OpenRouter models (openrouter/free or :free) are allowed.',
      },
    };
  }

  const liveCatalog = catalog ?? (requested === OPENROUTER_FREE_ROUTER_MODEL
    ? { models: [autoRouterEntry()], verified: true, stale: false }
    : await fetchFreeModels({ fetchImpl }));

  let effectiveModel = requested;
  if (requested !== OPENROUTER_FREE_ROUTER_MODEL) {
    if (liveCatalog?.verified && !liveCatalog?.stale) {
      if (!isAllowedFreeModel(requested, liveCatalog)) {
        return {
          ok: false,
          error: {
            kind: 'FAILED',
            retry: false,
            message: `Model ${requested} is not verified as $0 across all pricing fields and cannot be used.`,
          },
        };
      }
    } else {
      // Catalog unavailable/stale: fail closed to the auto-router rather than trusting an unverified model ID.
      effectiveModel = OPENROUTER_FREE_ROUTER_MODEL;
    }
  }

  const parts = [{ type: 'text', text: String(prompt ?? '') }];
  for (const file of imageFiles(attachments)) {
    const extension = path.extname(file).slice(1).toLowerCase().replace('jpg', 'jpeg');
    const bytes = await readFile(file);
    parts.push({ type: 'image_url', image_url: { url: `data:image/${extension};base64,${bytes.toString('base64')}` } });
  }

  const sendOnce = async (targetModel) => {
    if (signal?.aborted) {
      return { ok: false, error: { kind: 'STOPPED', retry: false, message: 'Stopped.' } };
    }
    if (ledger) {
      const slot = await ledger.reserve(username);
      if (!slot.ok) {
        return {
          ok: false,
          error: {
            kind: slot.reason === 'LEDGER_ERROR' ? 'FAILED' : 'LIMIT',
            retry: false,
            message: slot.message,
          },
        };
      }
    }

    const timeout = AbortSignal.timeout(timeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let response;
    try {
      response = await fetchImpl(OPENROUTER_FREE_URL, {
        method: 'POST',
        signal: requestSignal,
        headers: {
          authorization: `Bearer ${keyInfo.key}`,
          'content-type': 'application/json',
          'http-referer': 'https://tsa.smartnovi.tech',
          'x-title': 'TSA Practice Studio',
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [{ role: 'user', content: parts }],
        }),
      });
    } catch {
      return {
        ok: false,
        error: signal?.aborted
          ? { kind: 'STOPPED', retry: false, message: 'Stopped.' }
          : { kind: 'BUSY', retry: false, message: 'Free OpenRouter AI could not be reached.' },
      };
    }

    const body = await response.json().catch(() => null);
    const reportedCost = body?.usage?.cost;
    await ledger?.recordCost(reportedCost);
    if (typeof reportedCost === 'number' && Number.isFinite(reportedCost) && reportedCost > 0) {
      await ledger?.tripCircuit(`Non-zero cost $${reportedCost} reported by ${body?.model ?? targetModel}`);
      return {
        ok: false,
        error: {
          kind: 'LIMIT',
          retry: false,
          message: 'Free AI paused because OpenRouter reported a non-zero cost.',
        },
      };
    }

    if (!response.ok) {
      if (KEY_REFUSED_STATUSES.has(response.status)) {
        return {
          ok: false,
          error: {
            kind: 'SIGNED_OUT',
            retry: false,
            message: 'Free OpenRouter API key was refused or has reached its free credit cap.',
          },
        };
      }
      if (FALLBACK_STATUSES.has(response.status)) {
        return {
          ok: false,
          fallbackEligible: true,
          error: {
            kind: response.status === 429 ? 'LIMIT' : 'BUSY',
            retry: false,
            message: response.status === 429
              ? OPENROUTER_FREE_RATE_LIMIT_MESSAGE
              : `Free OpenRouter AI is temporarily unavailable (HTTP ${response.status}).`,
          },
        };
      }
      return {
        ok: false,
        error: {
          kind: 'FAILED',
          retry: false,
          message: `Free OpenRouter AI could not finish (HTTP ${response.status}).`,
        },
      };
    }

    const text = String(body?.choices?.[0]?.message?.content ?? '');
    if (!text.trim()) {
      return {
        ok: false,
        error: {
          kind: 'EMPTY',
          retry: false,
          message: 'Free OpenRouter AI returned an empty answer.',
        },
      };
    }

    const modelUsed = typeof body?.model === 'string' && body.model.trim() ? body.model.trim() : targetModel;
    await ledger?.recordModel(modelUsed);
    return { ok: true, text, modelUsed };
  };

  const first = await sendOnce(effectiveModel);
  if (!first.ok && first.fallbackEligible && effectiveModel !== OPENROUTER_FREE_ROUTER_MODEL && !signal?.aborted) {
    return sendOnce(OPENROUTER_FREE_ROUTER_MODEL);
  }
  return first;
}
