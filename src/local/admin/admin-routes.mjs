// HTTP routes of the admin page, all under /local/admin/ (plus loopback-only /api/admin/live/*).
// Enforces fail-closed OWNER vs SUB_ADMIN RBAC, live-evaluated sub-admin permissions, TOTP 2FA, session controls,
// audit logging, and strict security headers.
import { ADMIN_USERNAME, OWNER_PERMISSIONS } from './admin-auth.mjs';
import { cleanPermissions, DEFAULT_SUB_ADMIN_PERMISSIONS } from './admin-accounts.mjs';
import { maskIpAddress } from './admin-audit.mjs';
import { buildAdminGeoCsv, GEO_ACCURACY_NOTE } from './admin-geoip.mjs';
import { resolveClientIp } from '../../http/client-ip.mjs';
import { generateQuestions, generationStatus, PROVIDERS } from './admin-generate.mjs';
import { precondition } from './shared-bank.mjs';
import { INBOX_FOLDERS, MAX_ARCHIVE_BYTES } from './admin-jobs.mjs';
import { MAX_MESSAGE_BYTES, MAX_PUBLIC_IMAGE_BYTES } from './ai-studio.mjs';
import { LIVE_STATUS_PATH, LIVE_PUBLISH_PATH } from './admin-publish.mjs';
import { coverageReport } from './bank-coverage.mjs';
import { listBackups } from '../database-backup.mjs';
import { summarizeLiveTags } from './live-publish-tags.mjs';
import { streamCsvFromReport } from '../exam-traffic.mjs';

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
const DRAFTS_SUBMIT_ROUTE = 'drafts/submit';
const MAX_LIVE_ADMIN_BODY_BYTES = 4 * 1024 * 1024;
// The live studio accepts two maximum images per message (MAX_PUBLIC_IMAGE_BYTES each), sent base64-encoded:
// the body limit must fit that plus the message text, or a largest valid message would be refused as too large.
const MAX_LIVE_STUDIO_SEND_BODY_BYTES = Math.ceil((MAX_PUBLIC_IMAGE_BYTES * 2) / 3) * 4 + 256 * 1024;
const BODY_LIMITS = Object.freeze({
  [FIGURE_ROUTE]: MAX_FIGURE_BODY_BYTES,
  [ARCHIVE_ROUTE]: MAX_ARCHIVE_BODY_BYTES,
  [STUDIO_SEND_ROUTE]: Math.ceil(MAX_MESSAGE_BYTES / 3) * 4 + 256 * 1024,
  [DRAFTS_SUBMIT_ROUTE]: MAX_LIVE_ADMIN_BODY_BYTES,
});
export const ADMIN_LIVE_BODY_LIMITS = Object.freeze({
  [STUDIO_SEND_ROUTE]: MAX_LIVE_STUDIO_SEND_BODY_BYTES,
  [DRAFTS_SUBMIT_ROUTE]: MAX_LIVE_ADMIN_BODY_BYTES,
});
export const ADMIN_LIVE_POST_BODY_LIMITS = Object.freeze(Object.fromEntries(
  Object.entries(ADMIN_LIVE_BODY_LIMITS).map(([route, limit]) => [`${ADMIN_ROUTE_PREFIX}${route}`, limit]),
));
const FIGURE_TYPES = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' });

const OWNER_ONLY_POST_ROUTES = new Set([
  'inbox/file', 'inbox/archive', 'inbox/figure', 'inbox/retry', 'inbox/run',
  'question/change', 'question/recheck', 'questions/bulk-change', 'pool/setup', 'publish', 'refresh', 'generate', 'papers/action', 'full-tests/action',
  'bulk-change', 'live-apply', 'maintenance', 'feedback/status', 'history/undo-latest', 'history/undo-reverse',
  'accounts/create', 'accounts/update', 'accounts/disable', 'accounts/enable', 'accounts/reset-password',
  'security/totp/setup', 'security/totp/verify', 'security/totp/disable',
  'sessions/revoke', 'sessions/revoke-all',
  'audit/geo-export/preview', 'audit/geo-export/download',
]);

const OWNER_ONLY_GET_ROUTES = new Set([
  'coverage', 'papers', 'inbox', 'accounts', 'sessions', 'audit', 'audit/geo-status', 'security/totp', 'maintenance', 'traffic', 'traffic.csv',
]);

// Owner-only account, two-factor and session management happen on the local PC; the live web never serves them.
const LIVE_WEB_HIDDEN_ROUTES = new Set(['accounts', 'sessions', 'security/totp']);
const isLiveWebHidden = (route) => LIVE_WEB_HIDDEN_ROUTES.has(route)
  || [...LIVE_WEB_HIDDEN_ROUTES].some((hidden) => route.startsWith(`${hidden}/`));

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
export const ADMIN_SECURITY_HEADERS = Object.freeze({
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
});
const HEADERS = Object.freeze({ 'content-type': 'application/json; charset=utf-8', ...ADMIN_SECURITY_HEADERS });

const json = (status, payload, extra = {}) => new Response(JSON.stringify(payload), { status, headers: { ...HEADERS, ...extra } });
const error = (status, code, message) => json(status, { error: code, ...(message ? { message } : {}) });
const forbiddenRole = (message = 'This action is restricted to AdminBao.') => error(403, 'ROLE_FORBIDDEN', message);

/**
 * A list row with what the AI studio recorded when it saved the version: the reviewer's verdict, and the level its
 * raters decided. The studio saves that level as the question's author label, so an AUTHOR level the raters decided
 * reads as AI-rated. Pure.
 */
export function withStudioRecord(summary, record) {
  if (!record) return summary;
  const rating = record.rating;
  const rated = rating?.level && summary.difficulty?.source === 'AUTHOR' && summary.difficulty.level === rating.level;
  return {
    ...summary,
    ...(record.verdict ? { aiReview: record.verdict } : {}),
    ...(record.author ? { author: record.author } : {}),
    ...(record.batchId ? { batchId: record.batchId } : {}),
    ...(record.generatedViaFreeApi ? { generatedViaFreeApi: true } : {}),
    ...(rated ? { difficulty: { level: rating.level, source: 'AI', confidence: rating.confidence ?? null } } : {}),
  };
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
const VERSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** The approved version a question id names: a version id itself, or the newest approved version of a Q-… or exchange id. */
export function approvedVersionOf(snapshot, named) {
  const value = typeof named === 'string' ? named.trim() : '';
  if (!value) return null;
  if (VERSION_ID.test(value)) return snapshot.detail(value)?.state === 'APPROVED' ? value : null;
  const wanted = value.toUpperCase();
  const matches = snapshot.summaries.filter((row) => row.state === 'APPROVED' && String(row.displayId).toUpperCase() === wanted);
  return matches.sort((a, b) => b.versionNo - a.versionNo)[0]?.versionId ?? null;
}

function resolveRole(session) {
  if (session?.role === 'OWNER' || session?.role === 'SUB_ADMIN') return session.role;
  // Legacy mock sessions in tests omit `role`: normalize ONLY for AdminBao, fail closed otherwise.
  if (session?.username === ADMIN_USERNAME) return 'OWNER';
  return null;
}

function resolvePermissions(session, role, accountStore) {
  if (role === 'OWNER') return OWNER_PERMISSIONS;
  if (role !== 'SUB_ADMIN') return null;
  if (accountStore) return accountStore.getLivePermissions(session.canonicalUsername ?? session.username);
  if (session?.permissions && typeof session.permissions === 'object') return cleanPermissions(session.permissions);
  return null;
}

function filterOverviewCounts(counts, includeHidden) {
  if (includeHidden) return counts;
  const filtered = {};
  for (const [sec, map] of Object.entries(counts ?? {})) {
    const copy = { ...map };
    delete copy.QUARANTINED;
    filtered[sec] = copy;
  }
  return filtered;
}

const VALID_AUDIT_SOURCES = new Set(['all', 'local', 'live']);
const VALID_AUDIT_IDENTITY = new Set(['all', 'verified', 'claimed_only']);
const VALID_AUDIT_CATEGORIES = new Set(['all', 'bank', 'auth', 'login', 'accounts', 'feedback', 'denied', 'other']);
const AUDIT_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseAuditQueryParams(url) {
  const rawLimit = url.searchParams.get('limit');
  const limit = rawLimit ? Number(rawLimit) : 100;
  if (!Number.isFinite(limit) || limit < 1) return { ok: false, message: 'limit must be a positive number.' };
  const source = url.searchParams.get('source') || 'all';
  if (!VALID_AUDIT_SOURCES.has(source)) return { ok: false, message: 'source must be all, local, or live.' };
  const identityType = url.searchParams.get('identityType') || 'all';
  if (!VALID_AUDIT_IDENTITY.has(identityType)) return { ok: false, message: 'identityType must be all, verified, or claimed_only.' };
  const category = url.searchParams.get('category') || 'all';
  if (!VALID_AUDIT_CATEGORIES.has(category)) return { ok: false, message: 'Invalid audit category.' };
  const from = url.searchParams.get('from') || '';
  const to = url.searchParams.get('to') || '';
  for (const [label, value] of [['from', from], ['to', to]]) {
    if (!value) continue;
    if (!AUDIT_DATE_PATTERN.test(value.trim()) && !Number.isFinite(Date.parse(value.trim()))) {
      return { ok: false, message: `${label} must be YYYY-MM-DD or an ISO timestamp.` };
    }
  }
  return {
    ok: true,
    filters: {
      limit: Math.min(500, Math.floor(limit)),
      account: url.searchParams.get('account') || '',
      identityType,
      outcome: url.searchParams.get('outcome') || '',
      action: url.searchParams.get('action') || '',
      category,
      source,
      host: url.searchParams.get('host') || '',
      from,
      to,
    },
  };
}

/**
 * One handler for every /local/admin/ path (and loopback-only /api/admin/live/*).
 */
export function createAdminRoutes({
  auth,
  jobs = null,
  studio = null,
  livePublish = null,
  bankSync = null,
  getSnapshot,
  refreshSnapshot = null,
  imageStore = null,
  contentMode,
  inboxDirectory,
  env = process.env,
  readOnly = false,
  liveAdminEnabled = false,
  host = null,
  source = null,
  accountStore = null,
  auditLog = null,
  geoLookup = null,
  geoStore = null,
  bodyLimits = BODY_LIMITS,
  feedbackStore = null,
  onLiveApply = null,
  getPendingLiveReload = null,
  getActiveExamSessions = null,
  getTrafficStats = null,
  trafficReporter = null,
  getLiveTrafficSummary = null,
  maintenance = null,
  livePublishTags = null,
  backupsDirectory = null,
  restoreBackup = null,
  onBankRestored = null,
} = {}) {
  if (!readOnly && !jobs) throw new TypeError('The writable admin routes need the admin jobs');

  const auditSource = source === 'live' || source === 'local' ? source : ((liveAdminEnabled || readOnly) ? 'live' : 'local');
  const configuredHost = typeof host === 'string' && host.trim() ? host.trim().slice(0, 128) : null;
  const resolveAuditHost = (request) => {
    if (configuredHost) return configuredHost;
    try { return new URL(request.url).host.slice(0, 128); } catch { return auditSource; }
  };
  const resolveTrustedClientIp = (request, context) => {
    if (typeof context?.clientIp === 'string' && context.clientIp) return context.clientIp;
    if (typeof context?.remoteAddress === 'string' && context.remoteAddress) {
      return resolveClientIp({
        remoteAddress: context.remoteAddress,
        forwardedFor: request?.headers?.get?.('x-forwarded-for') ?? undefined,
      });
    }
    return 'local';
  };

  let routeAuditWriteFailures = 0;
  let lastRouteAuditWriteError = null;
  const getAuditWriteStatus = () => {
    const storeStatus = typeof auditLog?.status === 'function' ? auditLog.status() : null;
    const failedCount = Math.max(storeStatus?.failedCount ?? 0, routeAuditWriteFailures);
    const lastError = storeStatus?.lastError ?? lastRouteAuditWriteError;
    return {
      writable: storeStatus?.writable ?? Boolean(auditLog),
      failedCount,
      lastError,
      lastSuccessAt: storeStatus?.lastSuccessAt ?? null,
    };
  };

  const audit = async (request, context, entry) => {
    if (!auditLog) return true;
    const rawIp = resolveTrustedClientIp(request, context);
    let region = entry.region ?? null;
    if (entry.action === 'AUTH_LOGIN' && geoLookup) {
      try {
        const geo = await geoLookup.lookup(rawIp);
        if (geo?.regionLabel) region = geo.regionLabel;
        if (geoStore && geoLookup.isEnrichmentEnabled()) {
          await geoStore.append({
            actor: entry.actor ?? null,
            claimedUsername: entry.claimedUsername ?? null,
            role: entry.role ?? null,
            host: resolveAuditHost(request),
            source: auditSource,
            outcome: entry.outcome ?? 'UNKNOWN',
            geoStatus: geo.geoStatus,
            precision: geo.precision,
            countryCode: geo.countryCode,
            countryName: geo.countryName,
            regionName: geo.regionName,
            regionLabel: geo.regionLabel,
          }).catch(() => {});
        }
      } catch {}
    }
    try {
      await auditLog.append({
        ip: maskIpAddress(rawIp),
        host: resolveAuditHost(request),
        source: auditSource,
        ...entry,
        ...(region ? { region } : {}),
      });
      return true;
    } catch (failure) {
      routeAuditWriteFailures += 1;
      lastRouteAuditWriteError = {
        at: new Date().toISOString(),
        code: typeof failure?.code === 'string' && failure.code ? failure.code : 'AUDIT_WRITE_FAILED',
        message: 'Audit log entry could not be saved.',
      };
      console.error('Admin audit write failed:', failure?.code ?? failure?.message ?? failure);
      return false;
    }
  };

  // Audit actions that change the Bank. The newest one is the only change a backup restore may undo, so nothing
  // later is ever lost; studio turns record no backup name, which simply leaves restore-undo unavailable for them.
  const BANK_CHANGE_ACTIONS = new Set([
    'PC_CHANGE', 'PC_BULKCHANGE', 'PC_PUBLISH', 'PC_PUBLISHVERSIONS', 'PC_CHECKANDIMPORTONE', 'PC_ENSUREPOOL', 'PC_SETUPPOOL',
    'QUESTION_PUBLISH', 'QUESTION_WITHHOLD', 'QUESTION_RESTORE', 'QUESTION_MOVE',
    'QUESTIONS_BULK_PUBLISH', 'QUESTIONS_BULK_WITHHOLD', 'QUESTIONS_BULK_RESTORE',
    'PUBLISH', 'STUDIO_PUBLISH', 'STUDIO_SAVE_DRAFTS', 'DRAFT_SUBMIT', 'INBOX_RUN', 'POOL_SETUP', 'UNDO_REVERSE',
  ]);
  const backupOf = (entry) => (entry?.detail && typeof entry.detail === 'object' && !Array.isArray(entry.detail)
    && typeof entry.detail.backup === 'string' && entry.detail.backup ? entry.detail.backup : null);
  const latestBankChange = async () => {
    if (!auditLog) return null;
    const items = await auditLog.list({ limit: 200 }).catch(() => []);
    return items.find((entry) => BANK_CHANGE_ACTIONS.has(entry.action)) ?? null;
  };
  const knownBackupNames = async () => (backupsDirectory
    ? new Set((await listBackups({ directory: backupsDirectory }).catch(() => [])).map((entry) => entry.name))
    : new Set());

  const syncStatus = async (owner) => {
    const status = await bankSync();
    return owner ? status : { ...status, affected: undefined, latestConflict: undefined };
  };
  const overview = async (session, role, permissions) => {
    const isOwner = role === 'OWNER';
    const sync = bankSync ? await syncStatus(isOwner) : null;
    const snapshot = getSnapshot();
    const canonicalUser = (session.canonicalUsername ?? session.username ?? 'adminbao').toLowerCase();
    const counts = filterOverviewCounts(snapshot.counts, isOwner || permissions?.canViewHiddenQuestions === true);
    const total = isOwner || permissions?.canViewHiddenQuestions === true
      ? snapshot.total
      : Object.values(counts).reduce((sum, sec) => sum + Object.values(sec).reduce((a, b) => a + b, 0), 0);
    const common = {
      contentMode,
      ...(sync ? { bankSync: sync } : {}),
      readAt: snapshot.readAt,
      total,
      counts,
      readOnly,
      liveAdminEnabled,
      role,
      username: session.username,
      displayName: session.displayName ?? session.username,
      permissions,
    };
    if (readOnly) {
      return {
        ...common,
        importTaxonomyId: null,
        jobs: { available: false, running: null },
        generation: { configured: false, model: null, providers: [] },
        canRefresh: false,
        ...(isOwner && getTrafficStats ? { traffic: getTrafficStats() } : {}),
        ...(isOwner ? { auditWriteStatus: getAuditWriteStatus() } : {}),
      };
    }
    if (!isOwner) {
      const studioEnabled = studio !== null && permissions?.canUseAiStudio === true;
      return {
        ...common,
        importTaxonomyId: null,
        jobs: { available: false, running: null },
        studio: studioEnabled,
        livePublish: false,
        generation: { configured: false, model: null, providers: [] },
        canRefresh: false,
        ...(permissions?.canViewFeedback && feedbackStore ? { feedbackNewCount: await feedbackStore.newCount() } : {}),
        ...(studioEnabled && studio?.openRouterFreeStatus
          ? { openRouterFree: await studio.openRouterFreeStatus(canonicalUser) }
          : {}),
      };
    }
    const freeStatus = studio?.openRouterFreeStatus ? await studio.openRouterFreeStatus(canonicalUser).catch(() => null) : null;
    const tagSummary = livePublishTags ? summarizeLiveTags(await livePublishTags.readAll().catch(() => [])) : null;
    const backupList = backupsDirectory ? await listBackups({ directory: backupsDirectory }).catch(() => []) : null;
    const latestChange = await latestBankChange();
    const latestBackup = latestChange ? backupOf(latestChange) : null;
    return {
      ...common,
      importTaxonomyId: snapshot.importTaxonomyId,
      jobs: jobs.status(),
      studio: studio !== null,
      livePublish: livePublish !== null,
      generation: liveAdminEnabled ? { configured: false, model: null, providers: [] } : await generationStatus(env),
      canRefresh: refreshSnapshot !== null,
      totpEnabled: accountStore?.isTotpEnabled() ?? false,
      ...(feedbackStore ? { feedbackNewCount: await feedbackStore.newCount() } : {}),
      ...(studio && !liveAdminEnabled ? { jev: await studio.jevStatus() } : {}),
      ...(freeStatus ? { openRouterFree: freeStatus } : {}),
      ...(liveAdminEnabled ? {
        pendingLiveReload: getPendingLiveReload ? getPendingLiveReload() : { count: 0, lastChangedAt: null },
        activeExamSessions: getActiveExamSessions ? await getActiveExamSessions() : 0,
        ...(maintenance ? { maintenance: maintenance.status() } : {}),
      } : {}),
      ...(getTrafficStats ? { traffic: getTrafficStats() } : {}),
      auditWriteStatus: getAuditWriteStatus(),
      health: {
        ...(getPendingLiveReload ? { pendingLiveReload: getPendingLiveReload() } : {}),
        ...(tagSummary ? { unrecheckedLivePublishes: [...tagSummary.values()].filter((summary) => summary.needsRecheck).length } : {}),
        ...(freeStatus ? { freeAiRemainingToday: freeStatus.remainingToday } : {}),
        ...(backupList ? { lastBackupAt: backupList[0] ? new Date(backupList[0].mtimeMs).toISOString() : null } : {}),
        ...(getActiveExamSessions ? { activeStudentSessions: await getActiveExamSessions() } : {}),
        ...(getAuditWriteStatus().failedCount > 0 ? { auditWriteFailures: getAuditWriteStatus().failedCount } : {}),
      },
      historyUndo: latestChange ? {
        at: latestChange.at,
        action: latestChange.action,
        backup: latestBackup,
        backupExists: !bankSync && latestBackup !== null && backupList !== null && backupList.some((entry) => entry.name === latestBackup),
      } : null,
    };
  };

  const sessionResponse = (payload, cookieFor, includeLiveCookie = false) => {
    const response = json(200, payload, { 'set-cookie': cookieFor() });
    if (livePublish && includeLiveCookie) response.headers.append('set-cookie', cookieFor('/api/admin/live/'));
    return response;
  };

  return async function handleAdmin(request, context = {}) {
    if (accountStore?.ready) await accountStore.ready;
    const url = new URL(request.url);
    const route = url.pathname.slice(ADMIN_ROUTE_PREFIX.length);
    const method = request.method;

    // Loopback-only live publish routes: strictly OWNER only.
    if (url.pathname === LIVE_STATUS_PATH || url.pathname === LIVE_PUBLISH_PATH) {
      if (readOnly || !livePublish) return error(404, 'NOT_FOUND');
      if (url.pathname === LIVE_STATUS_PATH && method === 'GET') {
        const liveSession = auth.session(request);
        if (!liveSession) return error(401, 'UNAUTHENTICATED');
        if (resolveRole(liveSession) !== 'OWNER') return forbiddenRole('Only AdminBao can check live publishing.');
        return json(200, await livePublish.status({ refresh: url.searchParams.get('refresh') === '1' }));
      }
      if (url.pathname === LIVE_PUBLISH_PATH && method === 'POST') {
        const liveSession = auth.mutation(request);
        if (!liveSession) return error(403, 'FORBIDDEN');
        if (resolveRole(liveSession) !== 'OWNER') return forbiddenRole('Only AdminBao can publish to live.');
        const body = await readBody(request);
        if (body.tooLarge) return error(413, 'PAYLOAD_TOO_LARGE');
        if (!body.ok) return error(400, 'INVALID_REQUEST');
        const result = livePublish.start(body.value);
        if (result.status === 202) {
          await audit(request, context, { actor: liveSession.username, role: 'OWNER', action: 'LIVE_PUBLISH', targetId: body.value?.mode ?? null, outcome: 'STARTED' });
          return json(202, { started: true });
        }
        return error(result.status, result.status === 409 ? 'BUSY' : 'INVALID_REQUEST', result.message);
      }
      return error(405, 'METHOD_NOT_ALLOWED');
    }

    if (route === 'session' && method === 'GET') {
      const session = auth.session(request);
      if (!session) return json(200, { authenticated: false });
      const role = resolveRole(session);
      const permissions = resolvePermissions(session, role, accountStore);
      if (!role || !permissions) return json(200, { authenticated: false });
      return json(200, {
        authenticated: true,
        username: session.username,
        canonicalUsername: session.canonicalUsername ?? session.username.toLowerCase(),
        displayName: session.displayName ?? session.username,
        role,
        csrf: session.csrf,
        permissions,
      });
    }

    if (route === 'login' && method === 'POST') {
      if (typeof auth.isTrustedOrigin === 'function' && !auth.isTrustedOrigin(request)) {
        await audit(request, context, {
          actor: null,
          claimedUsername: null,
          role: null,
          action: 'AUTH_LOGIN',
          outcome: 'ORIGIN_REJECTED',
          detail: { reason: 'ORIGIN_REJECTED' },
        });
        return error(403, 'ORIGIN_REJECTED');
      }
      const body = await readBody(request);
      if (body.tooLarge) return error(413, 'PAYLOAD_TOO_LARGE');
      if (!body.ok) return error(400, 'INVALID_REQUEST');
      const attemptUser = typeof body.value.username === 'string'
        ? body.value.username.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 64) || null
        : null;
      const clientIp = resolveTrustedClientIp(request, context);
      const result = auth.login(request, {
        username: body.value.username,
        password: body.value.password,
        totpCode: body.value.totpCode,
      }, clientIp);
      if (!result.ok) {
        if (result.code === 'ORIGIN_REJECTED') {
          await audit(request, context, {
            actor: null,
            claimedUsername: attemptUser,
            role: null,
            action: 'AUTH_LOGIN',
            outcome: 'ORIGIN_REJECTED',
            detail: { reason: 'ORIGIN_REJECTED' },
          });
          return error(403, 'ORIGIN_REJECTED');
        }
        if (result.code === 'LOCKED') {
          await audit(request, context, {
            actor: null,
            claimedUsername: attemptUser,
            role: null,
            action: 'AUTH_LOGIN',
            outcome: 'LOCKED',
            detail: {
              ...(result.lockScope ? { lockScope: result.lockScope } : {}),
              retryAfterSeconds: result.retryAfterSeconds,
            },
          });
          return json(429, { error: 'LOCKED', message: 'Too many wrong passwords. Try again later.' }, { 'retry-after': String(result.retryAfterSeconds) });
        }
        if (result.code === 'TOTP_REQUIRED' || result.code === 'INVALID_TOTP') {
          await audit(request, context, {
            actor: null,
            claimedUsername: attemptUser,
            role: null,
            action: 'AUTH_LOGIN',
            outcome: result.code,
            detail: { secondFactor: result.code === 'TOTP_REQUIRED' ? 'required' : 'invalid' },
          });
          return json(401, {
            error: result.code,
            totpRequired: true,
            message: result.code === 'TOTP_REQUIRED'
              ? 'Enter the 6-digit code from your authenticator app or a recovery code.'
              : 'Invalid authenticator or recovery code.',
          });
        }
        await audit(request, context, {
          actor: null,
          claimedUsername: attemptUser,
          role: null,
          action: 'AUTH_LOGIN',
          outcome: 'FAILED',
          detail: result.failureReason ? { reason: result.failureReason } : null,
        });
        return error(401, 'INVALID_CREDENTIALS', 'Wrong username or password.');
      }
      await audit(request, context, {
        actor: result.username,
        claimedUsername: attemptUser,
        role: result.role,
        action: 'AUTH_LOGIN',
        outcome: 'SUCCESS',
        detail: { secondFactor: result.secondFactor ?? 'none' },
      });
      return sessionResponse(
        {
          authenticated: true,
          username: result.username,
          canonicalUsername: result.canonicalUsername,
          displayName: result.displayName,
          role: result.role,
          csrf: result.csrf,
          permissions: result.permissions,
        },
        (cookiePath) => auth.cookie(result.token, result.expiresAt, cookiePath),
        result.role === 'OWNER',
      );
    }

    // Everything else needs the admin session; state changes also need the same origin and the CSRF header.
    const session = method === 'GET' ? auth.session(request) : auth.mutation(request);
    if (!session) return error(method === 'GET' ? 401 : 403, method === 'GET' ? 'UNAUTHENTICATED' : 'FORBIDDEN');
    const role = resolveRole(session);
    const permissions = resolvePermissions(session, role, accountStore);
    if (!role || !permissions) return forbiddenRole('Your account does not have active permissions.');
    const isOwner = role === 'OWNER';
    const canonicalUser = (session.canonicalUsername ?? session.username).toLowerCase();

    if (method === 'GET') {
      if (route === 'overview' && bankSync && url.searchParams.get('sync') === '1') return json(200, await syncStatus(isOwner));
      if (route === 'overview') return json(200, await overview(session, role, permissions));
      if (liveAdminEnabled && isLiveWebHidden(route)) return error(404, 'NOT_FOUND');

      if (OWNER_ONLY_GET_ROUTES.has(route) && !isOwner) {
        if (route === 'traffic' || route === 'traffic.csv' || route === 'audit') {
          await audit(request, context, { actor: session.username, role, action: `DENIED_${route.toUpperCase()}`, outcome: 'DENIED' });
        }
        return forbiddenRole();
      }

      if (route === 'questions') {
        if (!isOwner && !permissions.canViewBank) return forbiddenRole('Bank search is disabled for this contributor account.');
        const snapshot = getSnapshot();
        const rawItems = (isOwner || permissions.canViewHiddenQuestions)
          ? snapshot.summaries
          : snapshot.summaries.filter((summary) => summary.state !== 'QUARANTINED');
        const liveTags = livePublishTags ? summarizeLiveTags(await livePublishTags.readAll()) : null;
        const items = rawItems.map((summary) => {
          const withStudio = studio ? withStudioRecord(summary, studio.reviewOf(summary.versionId)) : summary;
          const liveTag = liveTags?.get(summary.versionId);
          return liveTag ? { ...withStudio, liveTag } : withStudio;
        });
        return json(200, { readAt: snapshot.readAt, items });
      }

      if (route === 'question') {
        if (!isOwner && !permissions.canViewBank) return forbiddenRole('Bank access is disabled for this contributor account.');
        const detail = getSnapshot().detail(url.searchParams.get('id'));
        if (!detail) return error(404, 'NOT_FOUND');
        if (!isOwner && detail.state === 'QUARANTINED' && !permissions.canViewHiddenQuestions) {
          return forbiddenRole('Hidden questions are restricted.');
        }
        if (!isOwner) {
          return json(200, {
            ...detail,
            ...(permissions.canViewAnswerKeys ? {} : { answerKey: null, explanation: [] }),
            sources: [],
            quarantineReason: null,
            studioRating: null,
          });
        }
        const liveTag = livePublishTags ? summarizeLiveTags(await livePublishTags.readAll()).get(detail.versionId) : undefined;
        return json(200, { ...detail, studioRating: studio?.ratingOf(detail.versionId) ?? null, ...(liveTag ? { liveTag } : {}) });
      }

      if (route === 'image') {
        if (!isOwner && !permissions.canViewBank && !permissions.canUseAiStudio) return forbiddenRole();
        const meta = getSnapshot().image(url.searchParams.get('id'));
        if (!meta || !imageStore) return error(404, 'NOT_FOUND');
        try {
          const object = await imageStore.read({ contentHash: meta.contentHash, mediaType: meta.mediaType, byteSize: meta.byteSize });
          return new Response(object.bytes, {
            status: 200,
            headers: {
              'content-type': meta.mediaType,
              ...ADMIN_SECURITY_HEADERS,
              'cache-control': 'private, max-age=300',
            },
          });
        } catch { return error(404, 'NOT_FOUND'); }
      }

      // Coverage and deficits drive the studio, so they exist only when writable (never on read-only public site).
      // The original papers: each section's gaps, substitutes and publication (changed through papers/action).
      if (!readOnly && route === 'papers') {
        const snapshot = getSnapshot();
        return json(200, { readAt: snapshot.readAt, papers: snapshot.papers ?? [], fullTests: snapshot.fullTests ?? [] });
      }
      if (!readOnly && route === 'coverage') {
        return studio ? studioCall(() => studio.coverage()) : json(200, { readAt: getSnapshot().readAt, sections: coverageReport(getSnapshot()) });
      }
      if (!readOnly && route === 'inbox') return json(200, await jobs.listInbox());

      if (!readOnly && accountStore && route === 'accounts') {
        return json(200, { accounts: accountStore.listAccounts(), defaultPermissions: DEFAULT_SUB_ADMIN_PERMISSIONS });
      }
      if (!readOnly && route === 'sessions') {
        return json(200, { items: auth.listSessions ? auth.listSessions(session.token) : [] });
      }
      if (route === 'audit') {
        const parsedQuery = parseAuditQueryParams(url);
        if (!parsedQuery.ok) return error(400, 'INVALID_REQUEST', parsedQuery.message);
        const filters = parsedQuery.filters;
        if (!auditLog) {
          return json(200, {
            items: [],
            totalMatched: 0,
            source: auditSource,
            host: resolveAuditHost(request),
            coverage: { complete: true, hasRotatedFile: false, rotatedHistoryPruned: false, truncatedByLimit: false, malformedLines: 0, readError: null, totalScanned: 0, earliestAt: null, latestAt: null, memoryDroppedCount: 0 },
            writeStatus: getAuditWriteStatus(),
          });
        }
        if (typeof auditLog.query === 'function') {
          try {
            const result = await auditLog.query(filters);
            return json(200, {
              items: result.items,
              totalMatched: result.totalMatched,
              source: auditSource,
              host: resolveAuditHost(request),
              coverage: result.coverage,
              writeStatus: getAuditWriteStatus(),
            });
          } catch (failure) {
            if (failure instanceof TypeError || failure instanceof RangeError) {
              return error(400, 'INVALID_REQUEST', failure.message);
            }
            throw failure;
          }
        }
        const rawItems = await auditLog.list({ limit: filters.limit });
        const items = rawItems.map((entry) => ({
          ...entry,
          ip: maskIpAddress(entry?.ip),
          host: entry?.host ?? resolveAuditHost(request),
          source: entry?.source ?? auditSource,
        }));
        return json(200, {
          items,
          totalMatched: items.length,
          source: auditSource,
          host: resolveAuditHost(request),
          coverage: { complete: true, hasRotatedFile: false, rotatedHistoryPruned: false, truncatedByLimit: false, malformedLines: 0, readError: null, totalScanned: items.length, earliestAt: items.at(-1)?.at ?? null, latestAt: items[0]?.at ?? null, memoryDroppedCount: 0 },
          writeStatus: getAuditWriteStatus(),
        });
      }
      if (route === 'audit/geo-status') {
        const geoStatus = geoLookup
          ? await geoLookup.status()
          : { enrichmentEnabled: false, exportEnabled: false, dbAvailable: false, dbPrecision: null, retentionDays: 30, accuracyNote: GEO_ACCURACY_NOTE };
        return json(200, {
          ...geoStatus,
          totpEnabled: accountStore?.isTotpEnabled() ?? false,
        });
      }
      if (!readOnly && accountStore && route === 'security/totp') {
        return json(200, { enabled: accountStore.isTotpEnabled(), recoveryRemaining: accountStore.recoveryRemainingCount() });
      }

      if (maintenance && route === 'maintenance') {
        const activity = await maintenance.readActivity({ waitForInFlight: false });
        return json(200, { ...maintenance.status(), activity });
      }
      if (route === 'traffic' || route === 'traffic.csv') {
        const requestedSource = url.searchParams.get('source') ?? 'auto';
        if (!['auto', 'local', 'live'].includes(requestedSource)) {
          return error(400, 'INVALID_REQUEST', 'source must be auto, local, or live.');
        }
        const query = {
          from: url.searchParams.get('from') || undefined,
          to: url.searchParams.get('to') || undefined,
          day: url.searchParams.get('day') || undefined,
          section: url.searchParams.get('section') || undefined,
          practiceMode: url.searchParams.get('practiceMode') || undefined,
        };
        const useLiveChannel = (requestedSource === 'live' && auditSource !== 'live')
          || (requestedSource === 'auto' && typeof getLiveTrafficSummary === 'function' && !trafficReporter);
        let reportPayload = null;
        if (useLiveChannel) {
          if (typeof getLiveTrafficSummary !== 'function') {
            return error(503, 'LIVE_TRAFFIC_UNAVAILABLE', 'Live exam traffic channel is not configured.');
          }
          const liveResult = await getLiveTrafficSummary(query);
          if (!liveResult?.ok || !liveResult.summary) {
            return error(liveResult?.code === 'INVALID_REQUEST' ? 400 : 503,
              liveResult?.code || 'LIVE_TRAFFIC_UNAVAILABLE',
              liveResult?.message || 'Live exam traffic summary is unavailable.');
          }
          reportPayload = { ...liveResult.summary, source: 'live' };
        } else {
          if (!trafficReporter) return error(404, 'NOT_FOUND');
          try {
            reportPayload = await trafficReporter.getReport({
              ...query,
              ...(requestedSource === 'local' ? { source: 'local' } : {}),
            });
          } catch (failure) {
            if (failure instanceof TypeError || failure instanceof RangeError) {
              return error(400, 'INVALID_REQUEST', failure.message);
            }
            throw failure;
          }
        }
        if (route === 'traffic') {
          return json(200, reportPayload);
        }
        const granularity = url.searchParams.get('granularity') || 'daily';
        if (granularity !== 'daily' && granularity !== 'hourly') {
          return error(400, 'INVALID_REQUEST', 'granularity must be daily or hourly.');
        }
        const dateTag = (granularity === 'hourly' ? reportPayload.filters?.day : `${reportPayload.filters?.from}-to-${reportPayload.filters?.to}`)
          ?.replace(/[^0-9A-Za-z_-]/g, '') || 'export';
        const stream = streamCsvFromReport(reportPayload, { granularity });
        return new Response(stream, {
          status: 200,
          headers: {
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': `attachment; filename="exam-traffic-${granularity}-${dateTag}.csv"`,
            ...ADMIN_SECURITY_HEADERS,
          },
        });
      }
      if (!readOnly && route === 'feedback') {
        if (!isOwner && !permissions.canViewFeedback) return forbiddenRole('Student feedback is restricted.');
        if (!feedbackStore) return json(200, { items: [], counts: { total: 0, NEW: 0, REVIEWED: 0, RESOLVED: 0 } });
        const status = url.searchParams.get('status') ?? '';
        const priority = url.searchParams.get('priority') ?? '';
        const scope = url.searchParams.get('scope') ?? '';
        return json(200, await feedbackStore.list({ status, priority, scope }));
      }
      if (!readOnly && route === 'drafts') {
        if (!isOwner && !permissions.canUseAiStudio && !permissions.canCreateManual) return forbiddenRole('Draft access is disabled for this account.');
        return json(200, { items: studio?.listDrafts ? await studio.listDrafts({ author: canonicalUser, isOwner }) : [] });
      }

      if (!readOnly && studio && route.startsWith('ai/')) {
        if (!isOwner && !permissions.canUseAiStudio) return forbiddenRole('AI Studio is disabled for this contributor account.');
        if (route === 'ai/catalog') {
          return studioCall(() => studio.catalog({
            fresh: isOwner && !liveAdminEnabled && url.searchParams.get('fresh') === '1',
            role,
          }));
        }
        if (route === 'ai/sessions') return studioCall(() => studio.list(isOwner ? {} : { owner: canonicalUser }));
        if (route === 'ai/session') {
          const chatId = url.searchParams.get('id');
          if (!isOwner) {
            try { if ((await studio.ownerOf(chatId)) !== canonicalUser) return forbiddenRole('You can only open your own chats.'); }
            catch (failure) { if (failure?.code === 'NOT_FOUND') return error(404, 'NOT_FOUND', failure.message); throw failure; }
          }
          return studioCall(() => studio.get(chatId));
        }
        if (route === 'ai/file') {
          const chatId = url.searchParams.get('session');
          if (!isOwner) {
            try { if ((await studio.ownerOf(chatId)) !== canonicalUser) return forbiddenRole('You can only view files from your own chats.'); }
            catch { return error(404, 'NOT_FOUND'); }
          }
          const name = url.searchParams.get('name') ?? '';
          const type = FIGURE_TYPES[(name.match(/\.[A-Za-z]+$/)?.[0] ?? '').toLowerCase()];
          const found = type ? await studio.file(chatId, { kind: url.searchParams.get('kind'), owner: url.searchParams.get('owner'), name }).catch(() => null) : null;
          if (!found) return error(404, 'NOT_FOUND');
          return new Response(found.bytes, {
            status: 200,
            headers: {
              'content-type': type,
              ...ADMIN_SECURITY_HEADERS,
              'cache-control': 'private, max-age=300',
              'content-security-policy': "default-src 'none'; sandbox",
            },
          });
        }
      }
      return error(404, 'NOT_FOUND');
    }

    if (method !== 'POST') return error(405, 'METHOD_NOT_ALLOWED');
    if (route === 'logout') {
      auth.logout(session);
      await audit(request, context, { actor: session.username, role, action: 'AUTH_LOGOUT', outcome: 'SUCCESS' });
      return sessionResponse({ authenticated: false }, auth.clearedCookie, true);
    }

    // Owner-only geographic login export works even on read-only live admin (requires fresh auth + confirmation).
    if (route === 'audit/geo-export/preview' || route === 'audit/geo-export/download') {
      if (!isOwner) {
        await audit(request, context, { actor: session.username, role, action: `DENIED_${route.toUpperCase()}`, outcome: 'DENIED' });
        return forbiddenRole();
      }
      if (!geoLookup || !geoStore || !geoLookup.isExportEnabled()) {
        return error(403, 'GEO_EXPORT_DISABLED', 'Geographic login export is disabled on this host.');
      }
      const geoBody = await readBody(request);
      if (geoBody.tooLarge) return error(413, 'PAYLOAD_TOO_LARGE');
      if (!geoBody.ok) return error(400, 'INVALID_REQUEST');
      const geoInput = geoBody.value;
      const clientIp = resolveTrustedClientIp(request, context);

      if (route === 'audit/geo-export/preview') {
        if (typeof auth.verifyOwnerCredentials !== 'function') {
          return error(503, 'REAUTH_UNAVAILABLE', 'Fresh owner authentication is unavailable.');
        }
        const reauth = auth.verifyOwnerCredentials(
          { password: geoInput.password, totpCode: geoInput.totpCode },
          clientIp,
        );
        if (!reauth.ok) {
          await audit(request, context, {
            actor: session.username,
            role,
            action: 'ADMIN_GEO_EXPORT_REAUTH',
            outcome: reauth.code,
            detail: { reason: reauth.code },
          });
          if (reauth.code === 'LOCKED') {
            return json(429, { error: 'LOCKED', message: 'Too many wrong attempts. Try again later.' }, { 'retry-after': String(reauth.retryAfterSeconds ?? 60) });
          }
          if (reauth.code === 'TOTP_REQUIRED' || reauth.code === 'INVALID_TOTP') {
            return json(401, {
              error: reauth.code,
              totpRequired: true,
              message: reauth.code === 'TOTP_REQUIRED'
                ? 'Enter your 6-digit authenticator code to preview geographic export.'
                : 'Invalid authenticator or recovery code.',
            });
          }
          return error(401, 'INVALID_CREDENTIALS', 'Fresh owner password verification failed.');
        }

        try {
          const filters = {
            from: typeof geoInput.from === 'string' ? geoInput.from : '',
            to: typeof geoInput.to === 'string' ? geoInput.to : '',
            account: typeof geoInput.account === 'string' ? geoInput.account : '',
            outcome: typeof geoInput.outcome === 'string' ? geoInput.outcome : '',
            source: typeof geoInput.source === 'string' ? geoInput.source : 'all',
          };
          const queryResult = await geoStore.query(filters);
          const geoStatus = await geoLookup.status();
          const issued = geoStore.issueExportToken({
            sessionToken: session.token,
            result: queryResult,
            filters,
          });
          await audit(request, context, {
            actor: session.username,
            role,
            action: 'ADMIN_GEO_EXPORT_PREVIEW',
            outcome: 'SUCCESS',
            detail: {
              from: queryResult.range.from,
              to: queryResult.range.to,
              rowCount: queryResult.rows.length,
              source: filters.source,
            },
          });
          return json(200, {
            ok: true,
            exportToken: issued.exportToken,
            expiresAt: issued.expiresAt,
            totalRows: queryResult.rows.length,
            totalMatched: queryResult.totalMatched,
            capped: queryResult.capped,
            range: queryResult.range,
            precision: geoStatus.dbPrecision ?? 'UNAVAILABLE',
            retentionDays: geoStatus.retentionDays,
            accuracyNote: geoStatus.accuracyNote,
            previewRows: queryResult.rows.slice(0, 25),
          });
        } catch (failure) {
          if (failure instanceof TypeError || failure instanceof RangeError) {
            return error(400, 'INVALID_REQUEST', failure.message);
          }
          throw failure;
        }
      }

      if (geoInput.confirm !== true) {
        return error(400, 'CONFIRMATION_REQUIRED', 'Explicit confirmation is required before downloading geographic CSV.');
      }
      const consumed = geoStore.consumeExportToken(geoInput.exportToken, session.token);
      if (!consumed) {
        return error(403, 'INVALID_EXPORT_TOKEN', 'Export preview token is missing, expired, or already used. Preview again.');
      }
      const csv = buildAdminGeoCsv(consumed.result.rows);
      const stamp = new Date().toISOString().slice(0, 10);
      await audit(request, context, {
        actor: session.username,
        role,
        action: 'ADMIN_GEO_EXPORT',
        outcome: 'SUCCESS',
        detail: {
          from: consumed.result.range.from,
          to: consumed.result.range.to,
          rowCount: consumed.result.rows.length,
          source: consumed.filters.source,
        },
      });
      return new Response(csv, {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="admin-login-geo-${stamp}.csv"`,
          ...ADMIN_SECURITY_HEADERS,
        },
      });
    }

    // Default public mode (when DEMO_LIVE_ADMIN_ENABLED is off): every write route is absent.
    if (readOnly) return error(404, 'NOT_FOUND');
    if (liveAdminEnabled && isLiveWebHidden(route)) return error(404, 'NOT_FOUND');

    // Enforce hard OWNER-only ceiling before touching any body or job.
    if (OWNER_ONLY_POST_ROUTES.has(route) && !isOwner) {
      await audit(request, context, { actor: session.username, role, action: `DENIED_${route.toUpperCase()}`, outcome: 'DENIED' });
      return forbiddenRole();
    }
    if (route.startsWith('ai/session/')) {
      const action = route.slice('ai/session/'.length);
      if (['publish', 'fill', 'review-drafts'].includes(action) && !isOwner) {
        await audit(request, context, { actor: session.username, role, action: `DENIED_AI_${action.toUpperCase()}`, outcome: 'DENIED' });
        return forbiddenRole('Only AdminBao can publish batches, queue gap-fills, or review Bank drafts.');
      }
      if (!isOwner && !permissions.canUseAiStudio) return forbiddenRole('AI Studio is disabled for this contributor account.');
    }
    if (route === 'drafts/submit' && !isOwner && !permissions.canUseAiStudio && !permissions.canCreateManual) {
      return forbiddenRole('Draft submission is disabled for this contributor account.');
    }

    const body = await readBody(request, bodyLimits[route] ?? MAX_BODY_BYTES);
    if (body.tooLarge) return error(413, 'PAYLOAD_TOO_LARGE');
    if (!body.ok) return error(400, 'INVALID_REQUEST');
    const input = body.value;
    const confirm = typeof input.confirm === 'string' ? input.confirm : undefined;

    if (accountStore && route === 'accounts/create') {
      try {
        const account = await accountStore.createAccount({
          username: input.username,
          displayName: input.displayName,
          password: input.password,
          permissions: input.permissions,
        });
        await audit(request, context, { actor: session.username, role, action: 'ACCOUNT_CREATE', targetId: account.canonicalUsername, outcome: 'SUCCESS' });
        return json(201, { account });
      } catch (failure) {
        if (failure?.message === 'ACCOUNT_EXISTS') return error(409, 'ACCOUNT_EXISTS', 'An account with that username already exists.');
        if (failure instanceof TypeError) return error(400, 'INVALID_REQUEST', failure.message);
        throw failure;
      }
    }
    if (accountStore && route === 'accounts/update') {
      try {
        const account = await accountStore.updateAccount(input.username, { displayName: input.displayName, permissions: input.permissions });
        if (!account) return error(404, 'NOT_FOUND', 'Contributor account not found.');
        await audit(request, context, { actor: session.username, role, action: 'ACCOUNT_UPDATE', targetId: account.canonicalUsername, outcome: 'SUCCESS',
          detail: { permissions: account.permissions } });
        return json(200, { account });
      } catch (failure) {
        if (failure instanceof TypeError) return error(400, 'INVALID_REQUEST', failure.message);
        throw failure;
      }
    }
    if (accountStore && (route === 'accounts/disable' || route === 'accounts/enable')) {
      const enable = route === 'accounts/enable';
      const account = await accountStore.setAccountActive(input.username, enable);
      if (!account) return error(404, 'NOT_FOUND', 'Contributor account not found.');
      if (!enable) auth.revokeUser?.(account.canonicalUsername);
      await audit(request, context, { actor: session.username, role, action: enable ? 'ACCOUNT_ENABLE' : 'ACCOUNT_DISABLE',
        targetId: account.canonicalUsername, outcome: 'SUCCESS' });
      return json(200, { account });
    }
    if (accountStore && route === 'accounts/reset-password') {
      try {
        const account = await accountStore.resetPassword(input.username, input.password);
        if (!account) return error(404, 'NOT_FOUND', 'Contributor account not found.');
        auth.revokeUser?.(account.canonicalUsername);
        await audit(request, context, { actor: session.username, role, action: 'ACCOUNT_RESET_PASSWORD', targetId: account.canonicalUsername, outcome: 'SUCCESS' });
        return json(200, { account });
      } catch (failure) {
        if (failure instanceof TypeError) return error(400, 'INVALID_REQUEST', failure.message);
        throw failure;
      }
    }
    if (accountStore && route === 'security/totp/setup') {
      const setup = accountStore.beginTotpSetup();
      await audit(request, context, { actor: session.username, role, action: 'TOTP_SETUP', outcome: 'SUCCESS' });
      return json(200, setup);
    }
    if (accountStore && route === 'security/totp/verify') {
      try {
        const enabled = await accountStore.verifyAndEnableTotp(input.code);
        await audit(request, context, { actor: session.username, role, action: 'TOTP_ENABLE', outcome: 'SUCCESS' });
        return json(200, enabled);
      } catch (failure) {
        if (failure instanceof TypeError) return error(400, 'INVALID_REQUEST', failure.message);
        throw failure;
      }
    }
    if (accountStore && route === 'security/totp/disable') {
      try {
        const disabled = await accountStore.disableTotp(input.password);
        await audit(request, context, { actor: session.username, role, action: 'TOTP_DISABLE', outcome: 'SUCCESS' });
        return json(200, disabled);
      } catch (failure) {
        if (failure instanceof TypeError) return error(400, 'INVALID_REQUEST', failure.message);
        throw failure;
      }
    }
    if (route === 'sessions/revoke') {
      let revoked = 0;
      if (typeof input.id === 'string' && input.id) revoked = auth.revokeSessionById?.(input.id) ? 1 : 0;
      else if (typeof input.username === 'string' && input.username) revoked = auth.revokeUser?.(input.username) ?? 0;
      await audit(request, context, { actor: session.username, role, action: 'SESSION_REVOKE', targetId: input.id || input.username || null, outcome: 'SUCCESS' });
      return json(200, { ok: true, revoked });
    }
    if (route === 'sessions/revoke-all') {
      const keepCurrent = input.keepCurrent === true;
      const revoked = auth.revokeAll ? auth.revokeAll({ exceptToken: keepCurrent ? session.token : null }) : 0;
      await audit(request, context, { actor: session.username, role, action: 'AUTH_REVOKE_ALL', outcome: 'SUCCESS', detail: { revoked, keepCurrent } });
      if (!keepCurrent) return sessionResponse({ ok: true, revoked, signedOut: true }, auth.clearedCookie, true);
      return json(200, { ok: true, revoked, signedOut: false });
    }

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
    if (route === 'papers/action') {
      const kind = typeof input.kind === 'string' ? input.kind : '';
      // A gap is filled with an approved version; the page may name it by the question's id (Q-…, an exchange id).
      let versionId = null;
      if (kind === 'fill') {
        versionId = approvedVersionOf(getSnapshot(), input.question);
        if (!versionId) {
          return json(200, { ok: false, code: 'UNKNOWN_QUESTION', confirmation: null,
            output: 'No approved question has this id. Use the version id or the id shown in All questions.' });
        }
      }
      const reason = typeof input.reason === 'string' ? input.reason : null;
      const result = await jobs.paper({ kind, paper: input.paper, section: section(input.section), ordinal: Number(input.ordinal),
        versionId, reason, confirm, actor: session.username });
      if (confirm && result.ok) {
        await audit(request, context, { actor: session.username, role, action: `PAPER_${kind.toUpperCase()}`,
          targetId: `${input.paper} ${input.section}`, outcome: 'SUCCESS',
          detail: { paper: input.paper, section: input.section, ordinal: kind === 'fill' ? String(Number(input.ordinal)) : null,
            versionId, reason, backup: result.backupName ?? null } });
      }
      return json(200, { ...result, versionId });
    }
    if (route === 'full-tests/action') {
      const kind = typeof input.kind === 'string' ? input.kind : '';
      const reason = typeof input.reason === 'string' ? input.reason : null;
      const before = kind === 'remove' ? (getSnapshot().fullTests ?? []).find((test) => test.id === input.id) : null;
      const result = await jobs.fullTest({ kind, name: input.name, math: input.math, reading: input.reading, science: input.science,
        id: input.id, reason, confirm, actor: session.username });
      if (confirm && result.ok) {
        await audit(request, context, { actor: session.username, role, action: `FULL_TEST_${kind.toUpperCase()}`,
          targetId: kind === 'add' ? input.name.trim() : before?.name ?? input.id, outcome: 'SUCCESS',
          detail: kind === 'add' ? { math: input.math, reading: input.reading, science: input.science, backup: result.backupName ?? null }
            : { fullTestId: input.id, reason, backup: result.backupName ?? null } });
      }
      return json(200, result);
    }
    const expected = bankSync && ['question/change', 'questions/bulk-change'].includes(route)
      ? precondition(getSnapshot(), route === 'question/change' ? { versionId: input.versionId } : { versionIds: input.versionIds }) : null;
    if (expected && confirm && input.expected !== expected) {
      return json(200, { ok: false, code: 'BANK_CONFLICT', output: 'Kho đề đã thay đổi. Vui lòng kiểm tra lại.' });
    }
    if (route === 'question/change') {
      const beforeChange = getSnapshot().detail(input.versionId ?? '') ?? null;
      const result = await jobs.change({
        versionId: input.versionId,
        action: input.action,
        section: input.section ?? null,
        reason: typeof input.reason === 'string' ? input.reason : null,
        confirm,
        actor: session.username,
      });
      if (confirm && result.ok) {
        await audit(request, context, { actor: session.username, role, action: `QUESTION_${String(input.action || 'CHANGE')}`,
          targetId: input.versionId ?? null, outcome: 'SUCCESS',
          detail: { section: input.section ?? null, reason: input.reason ?? null, displayId: beforeChange?.displayId ?? null,
            fromSection: beforeChange?.section ?? null, backup: result.backupName ?? null } });
      }
      return json(200, expected ? { ...result, expected } : result);
    }
    if (route === 'question/recheck') {
      // Mark one live-published question as rechecked on the PC: appends a RECHECK entry; the tag history stays.
      if (!livePublishTags) return error(404, 'NOT_FOUND');
      const versionId = typeof input.versionId === 'string' ? input.versionId : '';
      const known = getSnapshot().detail(versionId) ?? getSnapshot().summaries.find((summary) => summary.versionId === versionId);
      if (!known) return error(400, 'INVALID_VERSION', 'Unknown question version.');
      const rechecked = await livePublishTags.appendTags([{
        versionId, displayId: known.displayId ?? null, action: 'RECHECK', username: session.username, at: new Date().toISOString(),
      }]);
      if (rechecked?.ok === false) return error(409, rechecked.code, rechecked.output);
      await audit(request, context, { actor: session.username, role, action: 'QUESTION_RECHECK', targetId: versionId, outcome: 'SUCCESS' });
      return json(200, { ok: true });
    }
    if (route === 'questions/bulk-change') {
      const result = await jobs.bulkChange({
        versionIds: input.versionIds,
        action: input.action,
        reason: typeof input.reason === 'string' ? input.reason : null,
        keepOneOfTwins: input.keepOneOfTwins === true,
        confirm,
        actor: session.username,
      });
      if (confirm && result.ok) {
        await audit(request, context, {
          actor: session.username,
          role,
          action: `QUESTIONS_BULK_${String(input.action || 'CHANGE')}`,
          targetId: Array.isArray(input.versionIds) ? `${input.versionIds.length} versions` : null,
          outcome: 'SUCCESS',
          detail: { count: Array.isArray(input.versionIds) ? input.versionIds.length : 0, reason: input.reason ?? null, backup: result.backupName ?? null },
        });
      }
      return json(200, expected ? { ...result, expected } : result);
    }
    if (route === 'maintenance') {
      if (!maintenance) return error(404, 'NOT_FOUND');
      const action = typeof input.action === 'string' ? input.action : '';
      if (action === 'begin') {
        const result = await maintenance.begin({
          owner: `admin:${session.username}`,
          reason: typeof input.reason === 'string' ? input.reason : 'manual-maintenance',
          timeoutMs: input.timeoutMs,
        });
        if (!result.ok) {
          if (result.code === 'MAINTENANCE_ALREADY_ACTIVE') return error(409, result.code, result.message);
          if (result.code === 'ACTIVITY_UNAVAILABLE') return error(503, result.code, result.message);
          return error(400, result.code || 'INVALID_REQUEST', result.message);
        }
        await audit(request, context, { actor: session.username, role, action: 'MAINTENANCE_BEGIN', outcome: 'SUCCESS',
          detail: { owner: result.owner, reason: result.reason, deadlineAt: result.deadlineAt } });
        const { lockToken: _hidden, ...safeResult } = result;
        return json(200, safeResult);
      }
      if (action === 'cancel') {
        const result = await maintenance.cancel({
          force: true,
          reason: typeof input.reason === 'string' ? input.reason : 'admin-cancelled',
        });
        await audit(request, context, { actor: session.username, role, action: 'MAINTENANCE_CANCEL', outcome: 'SUCCESS',
          detail: { reason: result.reason ?? 'admin-cancelled' } });
        return json(200, result);
      }
      return error(400, 'INVALID_REQUEST', 'action must be begin or cancel.');
    }
    if (route === 'live-apply') {
      if (!liveAdminEnabled || typeof onLiveApply !== 'function') return error(404, 'NOT_FOUND');
      await audit(request, context, { actor: session.username, role, action: 'LIVE_APPLY', outcome: 'STARTED' });
      try {
        const outcome = await onLiveApply(input);
        if (outcome?.scheduled === false && outcome?.error === 'MAINTENANCE_ALREADY_ACTIVE') {
          return error(409, 'MAINTENANCE_ALREADY_ACTIVE', outcome.message || 'A maintenance window is already active.');
        }
        return json(202, { reloading: true, ...(outcome && typeof outcome === 'object' ? outcome : {}) });
      } catch (failure) {
        if (failure?.code === 'ACTIVITY_UNAVAILABLE') {
          return error(503, 'ACTIVITY_UNAVAILABLE', failure.message || 'Live student activity counts are unavailable.');
        }
        return error(500, 'LIVE_APPLY_FAILED', failure?.message || 'Could not apply live changes.');
      }
    }
    if (route === 'feedback/status') {
      if (!feedbackStore) return error(404, 'NOT_FOUND');
      try {
        const result = await feedbackStore.updateStatus({ id: input.id, status: input.status, actor: session.username });
        if (!result.ok) return error(404, 'NOT_FOUND', 'Feedback entry not found.');
        await audit(request, context, { actor: session.username, role, action: 'FEEDBACK_STATUS', targetId: input.id, outcome: 'SUCCESS', detail: { status: input.status } });
        return json(200, result);
      } catch (failure) {
        if (failure instanceof TypeError) return error(400, 'INVALID_REQUEST', failure.message);
        throw failure;
      }
    }
    if (route === DRAFTS_SUBMIT_ROUTE) {
      if (!studio) return error(404, 'NOT_FOUND');
      if (typeof input.sessionId === 'string' && typeof input.messageId === 'string') {
        if (!isOwner && !permissions.canUseAiStudio) return forbiddenRole('AI Studio is disabled for this contributor account.');
        if (!isOwner) {
          try { if ((await studio.ownerOf(input.sessionId)) !== canonicalUser) return forbiddenRole('You can only submit your own chats.'); }
          catch (failure) { if (failure?.code === 'NOT_FOUND') return error(404, 'NOT_FOUND', failure.message); throw failure; }
        }
        try {
          const result = await studio.publish(input.sessionId, { messageId: input.messageId, draftsOnly: true, allowEnsurePool: isOwner });
          await audit(request, context, { actor: session.username, role, action: 'DRAFT_SUBMIT', targetId: input.sessionId, outcome: 'SUCCESS' });
          return json(201, { ok: true, session: result });
        } catch (failure) {
          if (failure?.code === 'NOT_FOUND') return error(404, 'NOT_FOUND', failure.message);
          if (failure?.code === 'BUSY') return error(409, 'BUSY', failure.message);
          if (failure instanceof TypeError) return error(400, 'INVALID_REQUEST', failure.message);
          throw failure;
        }
      }
      if (!isOwner && !permissions.canCreateManual) return forbiddenRole('Manual question creation is disabled for this contributor account.');
      try {
        const result = await studio.submitManualDrafts({
          document: input.document,
          imageAttachment: input.imageAttachment ?? null,
          author: canonicalUser,
          authorRole: role,
          allowEnsurePool: isOwner,
        });
        await audit(request, context, { actor: session.username, role, action: 'DRAFT_SUBMIT', targetId: result.batchId, outcome: 'SUCCESS' });
        return json(201, result);
      } catch (failure) {
        if (failure?.code === 'NO_RETAINED_BANK') return error(409, 'NO_RETAINED_BANK', failure.message);
        if (failure instanceof TypeError) return error(400, 'INVALID_REQUEST', failure.message);
        throw failure;
      }
    }
    if (route === 'inbox/run') {
      const result = await jobs.inbox({ confirm });
      if (confirm && result.ok) await audit(request, context, { actor: session.username, role, action: 'INBOX_RUN', outcome: 'SUCCESS', detail: { backup: result.backupName ?? null } });
      return json(200, result);
    }
    if (route === 'pool/setup') {
      const result = await jobs.setupPool({ confirm });
      if (confirm && result.ok) await audit(request, context, { actor: session.username, role, action: 'POOL_SETUP', outcome: 'SUCCESS', detail: { backup: result.backupName ?? null } });
      return json(200, result);
    }
    if (route === 'publish') {
      const result = await jobs.publish({
        taxonomyVersionId: getSnapshot().importTaxonomyId,
        section: input.section ? section(input.section) ?? 'INVALID' : null,
        keepOneOfTwins: input.keepOneOfTwins === true,
        confirm,
        actor: session.username,
      });
      if (confirm && result.ok) await audit(request, context, { actor: session.username, role, action: 'PUBLISH', targetId: input.section ?? 'ALL', outcome: 'SUCCESS', detail: { backup: result.backupName ?? null } });
      return json(200, result);
    }
    if (route === 'history/undo-latest') {
      // Restore the backup taken right before the newest Bank change — by construction nothing later is lost.
      if (!jobs || !restoreBackup) return error(404, 'NOT_FOUND');
      if (jobs.status().running) return error(409, 'JOB_RUNNING', 'Another job is running. Wait for it to finish.');
      const latest = await latestBankChange();
      const backup = backupOf(latest);
      if (!latest || !backup) return error(409, 'NO_UNDOABLE_CHANGE', 'The newest change has no backup to restore.');
      if (input.backup !== backup) return error(409, 'NOT_LATEST_CHANGE', 'Only the newest change can be undone by restoring its backup.');
      if (!(await knownBackupNames()).has(backup)) return error(409, 'BACKUP_GONE', 'The backup taken before that change is gone.');
      try {
        await restoreBackup(backup);
        await onBankRestored?.();
      } catch (failure) {
        if (failure?.code === 'BACKUP_GONE') return error(409, 'BACKUP_GONE', 'The backup taken before that change is gone.');
        console.error('Undo restore failed:', failure?.message ?? failure);
        return error(500, 'UNDO_FAILED', 'The Bank could not be restored. Nothing was changed; try again.');
      }
      await audit(request, context, { actor: session.username, role, action: 'UNDO_RESTORE', targetId: backup, outcome: 'SUCCESS',
        detail: { backup, ofAction: latest.action, ofAt: latest.at } });
      return json(200, { ok: true });
    }
    if (route === 'history/undo-reverse') {
      // Older changes are undone through the reverse state change (publish <-> withhold, move -> move back).
      if (!jobs) return error(404, 'NOT_FOUND');
      const versionId = typeof input.versionId === 'string' ? input.versionId : '';
      const known = getSnapshot().detail(versionId) ?? getSnapshot().summaries.find((summary) => summary.versionId === versionId);
      if (!known) return error(400, 'INVALID_VERSION', 'Unknown question version.');
      const reverse = { PUBLISH: 'WITHHOLD', WITHHOLD: 'RESTORE', RESTORE: 'WITHHOLD' }[input.action];
      const isMove = input.action === 'MOVE';
      const section = isMove ? (typeof input.fromSection === 'string' ? input.fromSection : null) : null;
      if (!reverse && !isMove) return error(400, 'INVALID_ACTION', 'This change cannot be undone automatically.');
      if (isMove && (!section || section === known.section)) return error(400, 'INVALID_SECTION', 'The section to move back to is unknown.');
      const reason = 'Hoàn tác từ lịch sử thay đổi.';
      const runReverse = (confirmPhrase) => jobs.change({
        versionId, action: isMove ? 'MOVE' : reverse, section, reason, confirm: confirmPhrase, actor: session.username,
      });
      const dry = await runReverse(undefined);
      if (!dry.ok || !dry.confirmation) return json(200, dry);
      const done = await runReverse(dry.confirmation);
      if (done.ok) {
        await audit(request, context, { actor: session.username, role, action: 'UNDO_REVERSE', targetId: versionId, outcome: 'SUCCESS',
          detail: { ofAction: String(input.action || ''), ofAt: typeof input.ofAt === 'string' ? input.ofAt : null,
            displayId: known.displayId ?? null, backup: done.backupName ?? null } });
      }
      return json(200, done);
    }
    if (route === 'refresh') {
      if (!refreshSnapshot) return error(409, 'NO_RETAINED_BANK');
      await refreshSnapshot(isOwner ? input.acknowledge : undefined);
      return json(200, await overview(session, role, permissions));
    }
    if (studio && route.startsWith('ai/session/')) {
      const id = typeof input.id === 'string' ? input.id : '';
      const action = route.slice('ai/session/'.length);
      if (action === 'create') return studioCall(() => studio.create(input.settings ?? {}, { owner: canonicalUser, role }));
      if (!isOwner) {
        try { if ((await studio.ownerOf(id)) !== canonicalUser) return forbiddenRole('You can only modify your own chats.'); }
        catch (failure) { if (failure?.code === 'NOT_FOUND') return error(404, 'NOT_FOUND', failure.message); throw failure; }
      }
      if (action === 'settings') return studioCall(() => studio.update(id, input.settings ?? {}, { role }));
      if (action === 'delete') return studioCall(() => studio.remove(id));
      if (action === 'send') {
        return studioCall(() => studio.send(id, {
          text: input.text,
          attachments: Array.isArray(input.attachments) ? input.attachments : [],
          role,
          username: canonicalUser,
        }));
      }
      if (action === 'retry') return studioCall(() => studio.retry(id, { role, username: canonicalUser }));
      if (action === 'stop') return studioCall(() => studio.stop(id));
      if (action === 'edit-question') {
        return studioCall(() => studio.editQuestion(id, {
          messageId: input.messageId,
          questionId: input.questionId,
          patch: input.patch && typeof input.patch === 'object' ? input.patch : input,
        }));
      }
      if (action === 'publish') {
        const result = await studioCall(() => studio.publish(id, { messageId: input.messageId, draftsOnly: input.draftsOnly === true, allowEnsurePool: isOwner, actor: session.username }));
        if (result.status === 200) {
          await audit(request, context, { actor: session.username, role, action: input.draftsOnly ? 'STUDIO_SAVE_DRAFTS' : 'STUDIO_PUBLISH',
            targetId: id, outcome: 'SUCCESS' });
        }
        return result;
      }
      if (action === 'fill') return studioCall(() => studio.fill(id, { batches: input.batches, role, username: canonicalUser }));
      if (action === 'review-drafts') {
        return studioCall(() => studio.reviewDrafts(id, { section: input.section, limit: input.limit, role, username: canonicalUser }));
      }
      return error(404, 'NOT_FOUND');
    }
    if (route === 'generate') {
      if (liveAdminEnabled) return error(404, 'NOT_FOUND');
      if (!jobs.available) return error(409, 'NO_RETAINED_BANK', 'Rehearsal mode has no real Bank to import into.');
      const provider = PROVIDERS.includes(input.provider) ? input.provider : 'openai';
      const result = await generateQuestions({ section: section(input.section), topic: input.topic, count: Number(input.count),
        provider, inboxDirectory, env });
      return json(result.ok ? 200 : 400, result);
    }
    return error(404, 'NOT_FOUND');
  };
}
