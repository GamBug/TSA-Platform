import { randomUUID } from 'node:crypto';
import { createPaperService } from '../modules/papers/service.mjs';
import { BankCommandError, UUID_PATTERN } from '../modules/bank/common.mjs';

const MAX_BODY_BYTES = 1024;
const CREATE_PATH = /^\/api\/v6\/papers\/([^/]+)\/attempts$/;

function reply(status, value, requestId, headers = {}) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', vary: 'Origin', 'x-request-id': requestId, ...headers } });
}

async function readBody(request) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') ?? '')) throw new BankCommandError(422, 'VALIDATION_ERROR');
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) throw new BankCommandError(413, 'PAYLOAD_TOO_LARGE');
  try {
    const value = JSON.parse(text);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new BankCommandError(422, 'VALIDATION_ERROR');
    return value;
  } catch (error) {
    if (error instanceof BankCommandError) throw error;
    throw new BankCommandError(400, 'MALFORMED_JSON');
  }
}

/** `GET /api/v6/papers?scope=` and `POST /api/v6/papers/{offeringId}/attempts` (ADR-017). */
export function createPaperHandler({ examPool, identityService, trustedOrigin, createRate, onWorkEnqueued = null, onAttemptLifecycle = null }) {
  const service = createPaperService({ examPool, identityService, createRate });
  return async (request) => {
    const requestId = randomUUID();
    try {
      const url = new URL(request.url);
      const host = request.headers.get('host');
      const origin = request.headers.get('origin');
      if (url.origin !== trustedOrigin || (host && host.toLowerCase() !== new URL(trustedOrigin).host.toLowerCase())
          || (origin && origin !== trustedOrigin)) throw new BankCommandError(403, 'FORBIDDEN');
      const principal = await identityService.authenticate(request);
      if (!principal) throw new BankCommandError(401, 'UNAUTHENTICATED');
      if (!identityService.mayPerform(principal, 'candidate.attempt.read')) throw new BankCommandError(403, 'FORBIDDEN');
      if (url.pathname === '/api/v6/papers' && request.method === 'GET') {
        const scopes = url.searchParams.getAll('scope');
        if (scopes.length !== 1 || [...url.searchParams.keys()].some((name) => name !== 'scope')) throw new BankCommandError(422, 'VALIDATION_ERROR');
        return reply(200, await service.catalog(principal, scopes[0]), requestId);
      }
      const match = url.pathname.match(CREATE_PATH);
      if (!match || request.method !== 'POST' || url.search) throw new BankCommandError(405, 'METHOD_NOT_ALLOWED');
      const current = await identityService.validateMutation(request);
      if (!current || current.userId !== principal.userId) throw new BankCommandError(403, 'CSRF_FAILED');
      const result = await service.create(current, request.headers.get('idempotency-key'), decodeURIComponent(match[1]), await readBody(request));
      if (typeof onWorkEnqueued === 'function') {
        try { onWorkEnqueued('active'); } catch {}
      }
      if (typeof onAttemptLifecycle === 'function' && !result.replayed) {
        try {
          const full = result.body.scope === 'FULL';
          onAttemptLifecycle({ attemptId: result.body.attemptId, transition: 'RESERVE', at: new Date().toISOString(),
            section: full ? 'FULL' : result.body.scope, practiceMode: full ? 'FULL_SIMULATION' : 'SECTION_PRACTICE',
            origin: request.headers.get('x-tsa-traffic-origin') || request.headers.get('origin') || null,
            originToken: request.headers.get('x-tsa-traffic-token') || null });
        } catch {}
      }
      return reply(result.status, result.body, requestId);
    } catch (error) {
      const known = error instanceof BankCommandError && [400, 401, 403, 404, 405, 409, 410, 413, 422, 429, 503].includes(error.status);
      const code = known ? error.code : 'TEMPORARILY_UNAVAILABLE';
      const details = {};
      if (UUID_PATTERN.test(error.details?.existingAttemptId)) details.existingAttemptId = error.details.existingAttemptId;
      if (Number.isSafeInteger(error.details?.retryAfterSeconds)) details.retryAfterSeconds = error.details.retryAfterSeconds;
      const headers = details.retryAfterSeconds ? { 'retry-after': String(details.retryAfterSeconds) } : {};
      return reply(known ? error.status : 503, { error: { code, message: 'The request could not be completed', requestId, details } }, requestId, headers);
    }
  };
}
