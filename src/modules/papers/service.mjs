import { IdempotencyKeySchema } from '../../../packages/contracts/dist/internal.js';
import { PaperCatalogV1Schema, PaperCreationReceiptV1Schema, PaperScopeV1Schema } from '../../../packages/contracts/dist/paper-v1.js';
import { withTransaction } from '../database/pool.mjs';
import { BankCommandError, jsonDigest, reject, requireActor, UUID_PATTERN } from '../bank/common.mjs';

const ERROR_STATUS = Object.freeze({ VALIDATION_ERROR: 422, NOT_FOUND: 404, IDEMPOTENCY_CONFLICT: 409, FORM_UNAVAILABLE: 410 });

function record(value) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return null; }
  }
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

/** A section paper runs on the section-test protocol; the pre-made full test on the mixed full simulation. */
function protocolFor(scope) {
  return scope === 'FULL' ? { enableFullSimulation: true, enableMixedSimulation: true } : { enableClozeMatching: true };
}

function validateRate(createRate) {
  const { capacity, refillPerSecond } = createRate ?? {};
  if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 1_000
      || typeof refillPerSecond !== 'number' || !Number.isFinite(refillPerSecond)
      || refillPerSecond < 0.000001 || refillPerSecond > 1_000) {
    throw new TypeError('USER_CREATE rate configuration is invalid');
  }
  return Object.freeze({ capacity, refillPerSecond });
}

/** Published pre-made papers (ADR-017) and attempts on their sealed forms; every attempt then follows the frozen lifecycle. */
export function createPaperService({ examPool, identityService, createRate } = {}) {
  if (!examPool || typeof examPool.connect !== 'function') throw new TypeError('examPool is required');
  if (!identityService || typeof identityService.mayPerform !== 'function') throw new TypeError('identityService is required');
  const rate = validateRate(createRate);

  async function run(scope, userId, work) {
    try {
      return await withTransaction(examPool, async (client) => {
        await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [userId]);
        return work(client);
      }, { role: 'tsa_exam', ...protocolFor(scope) });
    } catch (error) {
      if (error instanceof BankCommandError) throw error;
      reject(503, 'TEMPORARILY_UNAVAILABLE');
    }
  }

  async function catalog(principal, rawScope) {
    const userId = requireActor(identityService, principal, 'candidate.attempt.read');
    const scope = PaperScopeV1Schema.safeParse(rawScope);
    if (!scope.success) reject(422, 'VALIDATION_ERROR');
    const value = await run(scope.data, userId, async (client) =>
      record((await (scope.data === 'FULL' ? client.query('SELECT tsa.exam_full_test_catalog() AS result')
        : client.query('SELECT tsa.exam_paper_catalog($1) AS result', [scope.data]))).rows[0]?.result));
    const parsed = PaperCatalogV1Schema.safeParse(value);
    if (!parsed.success) reject(503, 'TEMPORARILY_UNAVAILABLE');
    return parsed.data;
  }

  async function create(principal, key, offeringId, body) {
    const userId = requireActor(identityService, principal, 'candidate.attempt.read');
    if (!IdempotencyKeySchema.safeParse(key).success) reject(422, 'VALIDATION_ERROR');
    const scope = PaperScopeV1Schema.safeParse(body?.scope);
    if (!scope.success || Object.keys(body).length !== 1
        || (offeringId === 'full' ? scope.data !== 'FULL' : !UUID_PATTERN.test(offeringId))) reject(422, 'VALIDATION_ERROR');
    // The full test combined at random is retired (ADR-019); a page loaded before the change is told so.
    if (offeringId === 'full') reject(410, 'FORM_UNAVAILABLE');
    const requestHash = jsonDigest({ offeringId, scope: scope.data });
    const result = await run(scope.data, userId, async (client) => {
      const budget = record((await client.query('SELECT tsa.exam_consume_creation_budget($1::numeric,$2::numeric) AS result',
        [String(rate.capacity), String(rate.refillPerSecond)])).rows[0]?.result);
      if (!budget || typeof budget.allowed !== 'boolean') reject(503, 'TEMPORARILY_UNAVAILABLE');
      if (!budget.allowed) return { status: 'RATE_LIMITED', retryAfter: budget.retryAfter };
      return record((await client.query('SELECT tsa.exam_paper_attempt_create($1,$2,$3,$4::uuid) AS result',
        [key, requestHash, scope.data, offeringId])).rows[0]?.result);
    });
    if (result?.status === 'CREATED' || result?.status === 'REPLAY') {
      const receipt = PaperCreationReceiptV1Schema.safeParse(result.receipt);
      if (!receipt.success) reject(503, 'TEMPORARILY_UNAVAILABLE');
      return { status: 201, body: receipt.data, replayed: result.status === 'REPLAY' };
    }
    if (result?.status === 'ACTIVE' && UUID_PATTERN.test(result.attemptId)) {
      const error = new BankCommandError(409, 'CONCURRENT_ATTEMPT_EXISTS');
      error.details = { existingAttemptId: result.attemptId };
      throw error;
    }
    if (result?.status === 'RATE_LIMITED') {
      if (!Number.isSafeInteger(result.retryAfter) || result.retryAfter < 1) reject(503, 'TEMPORARILY_UNAVAILABLE');
      const error = new BankCommandError(429, 'RATE_LIMITED');
      error.details = { retryAfterSeconds: result.retryAfter };
      throw error;
    }
    if (result?.status === 'ERROR' && ERROR_STATUS[result.code]) reject(ERROR_STATUS[result.code], result.code);
    reject(503, 'TEMPORARILY_UNAVAILABLE');
  }

  return Object.freeze({ catalog, create });
}
