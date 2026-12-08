// HTTP routes of the admin page, all under /local/admin/. The loopback demo serves every route; the public demo serves
// them read-only (`readOnly`): sign-in, sign-out and the GET views of the Bank, nothing that changes or imports.
import { generateQuestions, generationStatus, PROVIDERS } from './admin-generate.mjs';
import { INBOX_FOLDERS, MAX_ARCHIVE_BYTES } from './admin-jobs.mjs';
import { MAX_MESSAGE_BYTES } from './ai-studio.mjs';
import { LIVE_STATUS_PATH, LIVE_PUBLISH_PATH } from './admin-publish.mjs';
import { coverageReport } from './bank-coverage.mjs';

export const ADMIN_ROUTE_PREFIX = '/local/admin/';
const MAX_BODY_BYTES = 1024 * 1024;
// A figure arrives base64-encoded (4 bytes for every 3), up to the image library's 2 MiB.
const MAX_FIGURE_BODY_BYTES = 3 * 1024 * 1024;
// A ZIP of answers and figures is base64-encoded too, up to MAX_ARCHIVE_BYTES.
const MAX_ARCHIVE_BODY_BYTES = Math.ceil(MAX_ARCHIVE_BYTES / 3) * 4 + 1024;
const FIGURE_ROUTE = 'inbox/figure';
const ARCHIVE_ROUTE = 'inbox/archive';
// A chat message carries its attachments base64-encoded.
const STUDIO_SEND_ROUTE = 'ai/session/send';
const BODY_LIMITS = Object.freeze({ [FIGURE_ROUTE]: MAX_FIGURE_BODY_BYTES, [ARCHIVE_ROUTE]: MAX_ARCHIVE_BODY_BYTES,
  [STUDIO_SEND_ROUTE]: Math.ceil(MAX_MESSAGE_BYTES / 3) * 4 + 256 * 1024 });
const FIGURE_TYPES = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' });

/** The AI studio's answer for one call: its value, or a readable error with a status. */
async function studioCall(work) {
  try { return json(200, await work()); }
  catch (failure) {
    if (failure?.code === 'NOT_FOUND') return error(404, 'NOT_FOUND', failure.message);
    if (failure?.code === 'BUSY') return error(409, 'BUSY', failure.message);
    if (failure instanceof TypeError) return error(400, 'INVALID_REQUEST', failure.message);
    console.error('AI studio request failed:', failure);
    return error(500, 'STUDIO_FAILED', 'The AI studio could not do that. Try again; if it keeps failing, restart the demo.');
  }
}
export const ADMIN_POST_BODY_LIMITS = Object.freeze(Object.fromEntries(Object.entries(BODY_LIMITS).map(([route, limit]) => [`${ADMIN_ROUTE_PREFIX}${route}`, limit])));
const HEADERS = Object.freeze({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });

const json = (status, payload, extra = {}) => new Response(JSON.stringify(payload), { status, headers: { ...HEADERS, ...extra } });
const error = (status, code, message) => json(status, { error: code, ...(message ? { message } : {}) });

/**
 * A list row with what the AI studio recorded when it saved the version: the reviewer's verdict, and the level its
 * raters decided. The studio saves that level as the question's author label, so an AUTHOR level the raters decided
 * reads as AI-rated. Pure.
 */
export function withStudioRecord(summary, record) {
  if (!record) return summary;
  const rating = record.rating;
  const rated = rating?.level && summary.difficulty?.source === 'AUTHOR' && summary.difficulty.level === rating.level;
  return { ...summary, ...(record.verdict ? { aiReview: record.verdict } : {}),
    ...(rated ? { difficulty: { level: rating.level, source: 'AI', confidence: rating.confidence ?? null } } : {}) };
}

async function readBody(request, limit = MAX_BODY_BYTES) {
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') return { ok: false };
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > limit) return { tooLarge: true };
  try {
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return value && typeof value === 'object' && !Array.isArray(value) ? { ok: true, value } : { ok: false };
  } catch { return { ok: false }; }
}

const section = (value) => (Object.hasOwn(INBOX_FOLDERS, value) ? value : null);

/**
 * One handler for every /local/admin/ path. `getSnapshot()` returns the current Bank snapshot; `refreshSnapshot()`
 * re-reads it from the retained Bank (null in rehearsal). `imageStore` reads library images for the question view.
 */
export function createAdminRoutes({ auth, jobs = null, studio = null, livePublish = null, getSnapshot, refreshSnapshot = null, imageStore = null, contentMode,
  inboxDirectory, env = process.env, readOnly = false }) {
  if (!readOnly && !jobs) throw new TypeError('The writable admin routes need the admin jobs');
  const overview = async () => {
    const snapshot = getSnapshot();
    const common = { contentMode, readAt: snapshot.readAt, total: snapshot.total, counts: snapshot.counts, readOnly };
    if (readOnly) return { ...common, importTaxonomyId: null, jobs: { available: false, running: null },
      generation: { configured: false, model: null, providers: [] }, canRefresh: false };
    return { ...common, importTaxonomyId: snapshot.importTaxonomyId, jobs: jobs.status(), studio: studio !== null, livePublish: livePublish !== null,
      generation: await generationStatus(env), canRefresh: refreshSnapshot !== null, ...(studio ? { jev: await studio.jevStatus() } : {}) };
  };
  const sessionResponse = (payload, cookieFor) => {
    const response = json(200, payload, { 'set-cookie': cookieFor() });
    if (livePublish) response.headers.append('set-cookie', cookieFor('/api/admin/live/'));
    return response;
  };

  return async function handleAdmin(request, context = {}) {
    const url = new URL(request.url);
    const route = url.pathname.slice(ADMIN_ROUTE_PREFIX.length);
    const method = request.method;

    if (url.pathname === LIVE_STATUS_PATH || url.pathname === LIVE_PUBLISH_PATH) {
      if (readOnly || !livePublish) return error(404, 'NOT_FOUND');
      if (url.pathname === LIVE_STATUS_PATH && method === 'GET') {
        if (!auth.session(request)) return error(401, 'UNAUTHENTICATED');
        return json(200, await livePublish.status({ refresh: url.searchParams.get('refresh') === '1' }));
      }
      if (url.pathname === LIVE_PUBLISH_PATH && method === 'POST') {
        if (!auth.mutation(request)) return error(403, 'FORBIDDEN');
        const body = await readBody(request);
        if (body.tooLarge) return error(413, 'PAYLOAD_TOO_LARGE');
        if (!body.ok) return error(400, 'INVALID_REQUEST');
        const result = livePublish.start(body.value);
        if (result.status === 202) return json(202, { started: true });
        return error(result.status, result.status === 409 ? 'BUSY' : 'INVALID_REQUEST', result.message);
      }
      return error(405, 'METHOD_NOT_ALLOWED');
    }

    if (route === 'session' && method === 'GET') {
      const session = auth.session(request);
      return json(200, session ? { authenticated: true, username: session.username, csrf: session.csrf } : { authenticated: false });
    }
    if (route === 'login' && method === 'POST') {
      const body = await readBody(request);
      if (body.tooLarge) return error(413, 'PAYLOAD_TOO_LARGE');
      if (!body.ok) return error(400, 'INVALID_REQUEST');
      const result = auth.login(request, { username: body.value.username, password: body.value.password }, context.clientIp);
      if (!result.ok) {
        if (result.code === 'LOCKED') return json(429, { error: 'LOCKED', message: 'Too many wrong passwords. Try again later.' }, { 'retry-after': String(result.retryAfterSeconds) });
        if (result.code === 'ORIGIN_REJECTED') return error(403, 'ORIGIN_REJECTED');
        return error(401, 'INVALID_CREDENTIALS', 'Wrong username or password.');
      }
      return sessionResponse({ authenticated: true, csrf: result.csrf }, (cookiePath) => auth.cookie(result.token, result.expiresAt, cookiePath));
    }

    // Everything else needs the admin session; state changes also need the same origin and the CSRF header.
    const session = method === 'GET' ? auth.session(request) : auth.mutation(request);
    if (!session) return error(method === 'GET' ? 401 : 403, method === 'GET' ? 'UNAUTHENTICATED' : 'FORBIDDEN');

    if (method === 'GET') {
      if (route === 'overview') return json(200, await overview());
      if (route === 'questions') {
        const items = studio ? getSnapshot().summaries.map((summary) => withStudioRecord(summary, studio.reviewOf(summary.versionId))) : getSnapshot().summaries;
        return json(200, { readAt: getSnapshot().readAt, items });
      }
      // Coverage and deficits drive the studio, so they exist only where the studio can run (never on the public site).
      if (!readOnly && route === 'coverage') {
        return studio ? studioCall(() => studio.coverage()) : json(200, { readAt: getSnapshot().readAt, sections: coverageReport(getSnapshot()) });
      }
      if (!readOnly && studio && route === 'ai/catalog') return studioCall(() => studio.catalog({ fresh: url.searchParams.get('fresh') === '1' }));
      if (!readOnly && studio && route === 'ai/sessions') return studioCall(() => studio.list());
      if (!readOnly && studio && route === 'ai/session') return studioCall(() => studio.get(url.searchParams.get('id')));
      if (!readOnly && studio && route === 'ai/file') {
        const name = url.searchParams.get('name') ?? '';
        const type = FIGURE_TYPES[(name.match(/\.[A-Za-z]+$/)?.[0] ?? '').toLowerCase()];
        const found = type ? await studio.file(url.searchParams.get('session'), { kind: url.searchParams.get('kind'), owner: url.searchParams.get('owner'), name }).catch(() => null) : null;
        if (!found) return error(404, 'NOT_FOUND');
        return new Response(found.bytes, { status: 200, headers: { 'content-type': type, 'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff',
          'content-security-policy': "default-src 'none'; sandbox" } });
      }
      if (route === 'question') {
        const detail = getSnapshot().detail(url.searchParams.get('id'));
        return detail ? json(200, { ...detail, studioRating: studio?.ratingOf(detail.versionId) ?? null }) : error(404, 'NOT_FOUND');
      }
      if (route === 'image') {
        const meta = getSnapshot().image(url.searchParams.get('id'));
        if (!meta || !imageStore) return error(404, 'NOT_FOUND');
        try {
          const object = await imageStore.read({ contentHash: meta.contentHash, mediaType: meta.mediaType, byteSize: meta.byteSize });
          return new Response(object.bytes, { status: 200, headers: { 'content-type': meta.mediaType, 'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff' } });
        } catch { return error(404, 'NOT_FOUND'); }
      }
      if (route === 'inbox' && !readOnly) return json(200, await jobs.listInbox());
      return error(404, 'NOT_FOUND');
    }

    if (method !== 'POST') return error(405, 'METHOD_NOT_ALLOWED');
    if (route === 'logout') {
      auth.logout(session);
      return sessionResponse({ authenticated: false }, auth.clearedCookie);
    }
    // The public site only shows the Bank: every route that writes, imports, publishes or generates is absent there.
    if (readOnly) return error(404, 'NOT_FOUND');
    const body = await readBody(request, BODY_LIMITS[route] ?? MAX_BODY_BYTES);
    if (body.tooLarge) return error(413, 'PAYLOAD_TOO_LARGE');
    if (!body.ok) return error(400, 'INVALID_REQUEST');
    const input = body.value;
    const confirm = typeof input.confirm === 'string' ? input.confirm : undefined;

    if (route === 'inbox/file') {
      if (!jobs.available) return error(409, 'NO_RETAINED_BANK', 'Rehearsal mode has no real Bank to import into.');
      const result = await jobs.saveInboxFile({ section: section(input.section), fileName: input.fileName, text: input.text });
      return result.ok ? json(201, result) : error(400, result.code);
    }
    if (route === ARCHIVE_ROUTE) {
      if (!jobs.available) return error(409, 'NO_RETAINED_BANK', 'Rehearsal mode has no real Bank to import into.');
      const result = await jobs.saveArchive({ section: section(input.section), base64: input.base64 });
      return result.ok ? json(201, result) : error(400, result.code, result.message);
    }
    if (route === FIGURE_ROUTE || route === 'inbox/retry') {
      if (!jobs.available) return error(409, 'NO_RETAINED_BANK', 'Rehearsal mode has no real Bank to import into.');
      const result = route === FIGURE_ROUTE
        ? await jobs.saveFigure({ section: section(input.section), fileName: input.fileName, base64: input.base64 })
        : await jobs.retryRejected({ section: section(input.section), name: input.name });
      return result.ok ? json(201, result) : error(400, result.code);
    }
    if (route === 'question/change') {
      return json(200, await jobs.change({ versionId: input.versionId, action: input.action, section: input.section ?? null,
        reason: typeof input.reason === 'string' ? input.reason : null, confirm }));
    }
    if (route === 'inbox/run') return json(200, await jobs.inbox({ confirm }));
    if (route === 'pool/setup') return json(200, await jobs.setupPool({ confirm }));
    if (route === 'publish') {
      return json(200, await jobs.publish({ taxonomyVersionId: getSnapshot().importTaxonomyId,
        section: input.section ? section(input.section) ?? 'INVALID' : null, keepOneOfTwins: input.keepOneOfTwins === true, confirm }));
    }
    if (route === 'refresh') {
      if (!refreshSnapshot) return error(409, 'NO_RETAINED_BANK');
      await refreshSnapshot();
      return json(200, await overview());
    }
    if (studio && route.startsWith('ai/session/')) {
      const id = typeof input.id === 'string' ? input.id : '';
      const action = route.slice('ai/session/'.length);
      if (action === 'create') return studioCall(() => studio.create(input.settings ?? {}));
      if (action === 'settings') return studioCall(() => studio.update(id, input.settings ?? {}));
      if (action === 'delete') return studioCall(() => studio.remove(id));
      if (action === 'send') return studioCall(() => studio.send(id, { text: input.text, attachments: Array.isArray(input.attachments) ? input.attachments : [] }));
      if (action === 'retry') return studioCall(() => studio.retry(id));
      if (action === 'stop') return studioCall(() => studio.stop(id));
      if (action === 'publish') return studioCall(() => studio.publish(id, { messageId: input.messageId, draftsOnly: input.draftsOnly === true }));
      if (action === 'fill') return studioCall(() => studio.fill(id, { batches: input.batches }));
      if (action === 'review-drafts') return studioCall(() => studio.reviewDrafts(id, { section: input.section, limit: input.limit }));
      return error(404, 'NOT_FOUND');
    }
    if (route === 'generate') {
      if (!jobs.available) return error(409, 'NO_RETAINED_BANK', 'Rehearsal mode has no real Bank to import into.');
      const provider = PROVIDERS.includes(input.provider) ? input.provider : 'openai';
      const result = await generateQuestions({ section: section(input.section), topic: input.topic, count: Number(input.count),
        provider, inboxDirectory, env });
      return json(result.ok ? 200 : 400, result);
    }
    return error(404, 'NOT_FOUND');
  };
}
