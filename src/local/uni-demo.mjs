import { parseReuseWindow } from '../modules/assembly/reuse-window.mjs';
import { installDemoPreparation } from './demo-preparation.mjs';
// University demo runtime. The demo always runs on a disposable copy of a source
// Bank: the source is backed up first and is never migrated, seeded or written.
// Students receive published versions only; see uni-demo-seed.mjs.
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdtemp, readdir, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalImageStore } from '../modules/media/local-image-store.mjs';
import { backupLocalDatabase, restoreLocalDatabase } from './database-backup.mjs';
import { resolveServingPgSettingsFromEnv, startPersistentPostgres, validatePgSettings, validateTrackBDataPath } from './postgres.mjs';
import { computeBankFingerprint, syncBankIntoServingDb, upsertServingDbState } from './serving-bank-sync.mjs';
import { createTrackBRuntime, PUBLIC_DEMO_DEFAULT_GUEST_POOL, PUBLIC_DEMO_DEFAULT_GUESTS_PER_HOUR } from './track-b.mjs';
import { applyPublicDemoSpeedups } from './public-demo-speedups.mjs';
import { createCapacityGate } from '../http/capacity-gate.mjs';
import { createExamTrafficTracker } from './exam-traffic.mjs';
import {
  createMaintenanceController,
  DEFAULT_DRAIN_POLL_MS,
  DEFAULT_DRAIN_TIMEOUT_MS,
} from './maintenance.mjs';
import { DEMO_SECTIONS, seedUniDemoOfferings } from './uni-demo-seed.mjs';
import { createAdminAccounts } from './admin/admin-accounts.mjs';
import { createAdminAudit } from './admin/admin-audit.mjs';
import { createAdminGeoLookup, createAdminGeoStore } from './admin/admin-geoip.mjs';
import { createAdminAuth, resolveOwnerPasswordHash } from './admin/admin-auth.mjs';
import { readBankSnapshot } from './admin/admin-bank.mjs';
import { goldRatingsToHide } from './difficulty-store.mjs';
import { createBankAuthority } from './admin/shared-bank.mjs';
import { createBankReplica } from './admin/bank-replica.mjs';
import { serveBank, sshBank } from './admin/bank-channel.mjs';
import { createAdminJobs } from './admin/admin-jobs.mjs';
import { createAiStudio } from './admin/ai-studio.mjs';
import { BANK_GENERATION_FILENAME, bumpBankGeneration } from './admin/live-sync.mjs';
import { createLivePublishTags, LIVE_PUBLISH_TAGS_FILENAME } from './admin/live-publish-tags.mjs';
import { livePublishEnv, scrubEnv } from './admin/secret-env.mjs';
import { createStudentFeedbackHandler, createStudentFeedbackStore, FEEDBACK_PATH, matchSnapshotQuestion } from './student-feedback.mjs';
import {
  ADMIN_LIVE_BODY_LIMITS,
  ADMIN_LIVE_POST_BODY_LIMITS,
  ADMIN_POST_BODY_LIMITS,
  ADMIN_ROUTE_PREFIX,
  createAdminRoutes,
} from './admin/admin-routes.mjs';
import { LIVE_STATUS_PATH, LIVE_PUBLISH_PATH, createLivePublishJob } from './admin/admin-publish.mjs';

export const UNI_DEMO_DEFAULT_PORT = 4180;
export const UNI_DEMO_MODES = Object.freeze(['PUBLISHED', 'REHEARSAL']);
export const PUBLIC_DEMO_GUEST_PATH = '/local-auth/guest';
export const ADMIN_PAGE_PATH = '/student/?page=admin';
const ADMIN_UNAVAILABLE = () => Response.json({ error: 'ADMIN_UNAVAILABLE' }, { status: 503, headers: { 'cache-control': 'no-store' } });
const DEMO_OWNER_ROLE = 'tsa_local_owner';
const TOOL_TIMEOUT_MS = 60_000;
const MAX_CREDIT_LENGTH = 500;
const SUPPORT_EMAIL_PATTERN = /^[^\s@<>'"]+@[^\s@<>'"]+\.[^\s@<>'"]+$/;

export function sanitizeSupportConfig({ email = null, zaloUrl = null } = {}) {
  let cleanEmail = null;
  if (typeof email === 'string') {
    const trimmed = email.trim();
    if (trimmed.length >= 3 && trimmed.length <= 200 && !/[\u0000-\u001f\u007f]/.test(trimmed) && SUPPORT_EMAIL_PATTERN.test(trimmed)) {
      cleanEmail = trimmed;
    }
  }
  let cleanZaloUrl = null;
  if (typeof zaloUrl === 'string') {
    const trimmed = zaloUrl.trim();
    if (trimmed.length >= 10 && trimmed.length <= 300 && !/[\u0000-\u001f\u007f]/.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'https:' && (parsed.hostname === 'zalo.me' || parsed.hostname.endsWith('.zalo.me'))) {
          cleanZaloUrl = parsed.toString();
        }
      } catch {}
    }
  }
  if (!cleanEmail && !cleanZaloUrl) return null;
  return Object.freeze({ email: cleanEmail, zaloUrl: cleanZaloUrl });
}

const REHEARSAL_CREDIT = Object.freeze({
  vi: 'Câu hỏi tổng hợp do dự án tự biên soạn để diễn tập; không phải câu hỏi từ bộ đề mẫu.',
  en: 'Original synthetic questions written by the project for rehearsal; not corpus items.',
});
const EMPTY_CREDIT = Object.freeze({
  vi: 'Chưa có câu hỏi nào được phê duyệt và xuất bản.',
  en: 'No question has been approved and published yet.',
});

function toolEnvironment() {
  return { PATH: process.env.PATH ?? '/usr/bin:/bin', LANG: 'C.UTF-8' };
}

function runTool(binary, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { env: toolEnvironment(), stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let stdout = '', diagnostics = '', timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, TOOL_TIMEOUT_MS);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text) => { if (stdout.length < 4096) stdout += text; });
    // Restore diagnostics can name private objects: kept on the error for the caller, never printed here.
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (text) => { diagnostics = (diagnostics + text).slice(-2048); });
    child.once('error', () => { clearTimeout(timer); reject(new Error(`${path.basename(binary)} is unavailable`)); });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && !timedOut) { resolve(stdout.trim()); return; }
      reject(Object.assign(new Error(`${path.basename(binary)} ${timedOut ? 'timed out' : 'failed'}`), { diagnostics }));
    });
  });
}

async function resolveBinDirectory(pgBin) {
  return path.resolve(pgBin ?? process.env.PG_BIN ?? await runTool('pg_config', ['--bindir']));
}

function connectionArguments(config) {
  return ['--host', config.host, '--port', String(config.port), '--username', config.user, '--no-password'];
}

/** Back up an existing private Bank cluster without changing its schema or data. */
export async function exportBankArchive({ dataDirectory, pgBin, transient = process.env.DEMO_TRANSIENT_LOW_MEM !== 'false' } = {}) {
  if (typeof dataDirectory !== 'string' || dataDirectory.length === 0) throw new TypeError('A source Bank data directory is required');
  const absolute = path.resolve(dataDirectory);
  // Opening a missing path would initialize a new empty cluster there.
  const info = await lstat(absolute).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error));
  const marker = info?.isDirectory() ? await lstat(path.join(absolute, '.tsa-track-b-cluster')).catch(() => null) : null;
  if (!marker?.isFile()) throw new Error(`No private Bank data was found at ${absolute}`);
  const database = await startPersistentPostgres(absolute, { pgBin, transient });
  try {
    return await backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${absolute}-backups`, pgBin });
  } finally {
    await database.stop();
  }
}

export async function restoreArchive({ archive, roles, clusterDirectory, workDirectory, pgBin, transient = false }) {
  const binDirectory = await resolveBinDirectory(pgBin);
  const database = await startPersistentPostgres(clusterDirectory, { pgBin, transient });
  try {
    await database.closeOwnerPool();
    // The demo cluster already has its bootstrap role; every other source role is recreated.
    // Memberships are re-granted by that bootstrap role, because PostgreSQL accepts a
    // named grantor only when it holds ADMIN on the role in this cluster.
    const roleSql = (await readFile(roles, 'utf8'))
      .replace(new RegExp(`^CREATE ROLE ${DEMO_OWNER_ROLE};$`, 'm'), '-- The demo cluster bootstrap role already exists.')
      .replace(/^(GRANT .*?) GRANTED BY "?[A-Za-z_][A-Za-z0-9_$]*"?;$/gm, '$1;');
    const roleImport = path.join(workDirectory, 'role-import.sql');
    await writeFile(roleImport, roleSql, { flag: 'wx', mode: 0o600 });
    const connection = connectionArguments(database.connectionConfig);
    await runTool(path.join(binDirectory, 'psql'), [...connection, '--dbname', 'postgres', '--no-psqlrc', '--quiet',
      '--set', 'ON_ERROR_STOP=1', '--single-transaction', '--file', roleImport]);
    await runTool(path.join(binDirectory, 'pg_restore'), [...connection, '--dbname', 'postgres',
      '--exit-on-error', '--single-transaction', archive]);
  } finally {
    await database.stop();
  }
}

const BACKUP_NAME = /^before-start-[A-Za-z0-9_-]+$/;

/**
 * Restore one pre-change Bank backup (the folder an admin write took before it changed anything) into its Bank
 * cluster: the cluster is started only for the restore, so no serving pool is disturbed; the caller refreshes its
 * snapshot afterwards. Throws with `code` BACKUP_GONE when the folder or its archive was pruned.
 */
export async function restoreBankBackupArchive({ dataDirectory, backupName, pgBin, transient = process.env.DEMO_TRANSIENT_LOW_MEM !== 'false' } = {}) {
  if (typeof dataDirectory !== 'string' || !dataDirectory) throw new TypeError('A Bank data directory is required');
  if (typeof backupName !== 'string' || !BACKUP_NAME.test(backupName) || path.basename(backupName) !== backupName) {
    throw new TypeError('Invalid backup name');
  }
  const absolute = path.resolve(dataDirectory);
  const archive = path.join(`${absolute}-backups`, backupName, 'database.dump');
  const info = await lstat(archive).catch(() => null);
  if (!info?.isFile()) {
    const failure = new Error(`Backup ${backupName} is gone`);
    failure.code = 'BACKUP_GONE';
    throw failure;
  }
  const database = await startPersistentPostgres(absolute, { pgBin, transient });
  try {
    await database.closeOwnerPool();
    await restoreLocalDatabase({ connectionConfig: database.connectionConfig, archive, pgBin });
  } finally {
    await database.stop();
  }
}

function validateCredit(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text.length < 1 || text.length > MAX_CREDIT_LENGTH || /[\u0000-\u001f\u007f]/.test(text)) return null;
  return text;
}

/** Decide the visible content-source line; published corpus content must carry the owner's credit. */
export function buildDemoNotice({ mode, report, sourceCredit, support = null }) {
  const cleanSupport = support ? sanitizeSupportConfig(support) : null;
  const supportField = cleanSupport ? { support: cleanSupport } : {};
  if (mode === 'REHEARSAL') return { schemaVersion: 'demo-notice/1', contentMode: mode, sourceCredit: { ...REHEARSAL_CREDIT }, ...supportField };
  const publishedTotal = DEMO_SECTIONS.reduce((sum, section) => sum + report.published[section], 0);
  if (publishedTotal === 0) return { schemaVersion: 'demo-notice/1', contentMode: mode, sourceCredit: { ...EMPTY_CREDIT }, ...supportField };
  const credit = validateCredit(sourceCredit);
  if (!credit) {
    throw new Error('Published items need a visible source credit: set DEMO_UNI_SOURCE_CREDIT to the credit line (1-500 characters)');
  }
  return { schemaVersion: 'demo-notice/1', contentMode: mode, sourceCredit: { vi: credit, en: credit }, ...supportField };
}

/**
 * The loopback admin page: the admin jobs on the retained Bank (null in rehearsal), the AI studio, the live publish
 * (with the retained Bank and an image store) and the routes. Only the studio calls Jev, so only it gets Jev's
 * variables: the routes start agent CLIs (generate) and the live publish starts git, ssh and the release scripts. The
 * studio's folder is `aiStudioDirectory`, else TSA_AI_STUDIO_DIRECTORY (a browser suite gives the rehearsal a
 * disposable one), else .local/ai-studio for the owner's inbox, else beside a custom inbox, so a test never writes the
 * owner's .local folder. `createRoutes` is injectable for tests.
 */
export function createLocalAdmin({ replica = null, origin, mode, retained, refreshSnapshot = null, getSnapshot, imageStore = null, imageStoreDirectory = null, pgBin,
  inboxDirectory, aiStudioDirectory = null, accountsFile = null, auditFile = null, accountStore = null, auditLog = null, geoLookup = null, geoStore = null, feedbackStore = null,
  getTrafficStats = null, trafficReporter = null, adminEnv = process.env, adminRunCommand, adminPublishOptions, createRoutes = createAdminRoutes }) {
  const localJobs = createAdminJobs({ dataDirectory: retained, inboxDirectory, imageStoreDirectory: imageStoreDirectory ?? undefined,
    ...(adminRunCommand ? { runCommand: adminRunCommand } : {}), onBankChanged: refreshSnapshot ?? undefined });
  const jobs = replica ? { ...localJobs, ...replica.jobs, reviewOf: replica.reviewOf } : localJobs;
  if (replica) {
    getSnapshot = replica.getSnapshot;
    refreshSnapshot = replica.refresh;
    imageStore = replica.imageStore;
  }
  // PC publishes are not tagged; the PC only reads the tags pulled from live and appends RECHECK entries here.
  const baseDir = retained ? path.dirname(path.resolve(retained)) : null;
  const livePublishTags = replica?.tags ?? (baseDir ? createLivePublishTags({ filePath: path.join(baseDir, LIVE_PUBLISH_TAGS_FILENAME) }) : null);
  const ownerInbox = path.resolve(inboxDirectory) === path.resolve(fileURLToPath(new URL('../../question-inbox', import.meta.url)));
  const studioDirectory = aiStudioDirectory ?? (adminEnv.TSA_AI_STUDIO_DIRECTORY
    || (ownerInbox ? fileURLToPath(new URL('../../.local/ai-studio', import.meta.url)) : path.join(path.dirname(inboxDirectory), 'ai-studio')));
  const studio = createAiStudio({ rootDirectory: studioDirectory, inboxDirectory, jobs, getSnapshot, env: adminEnv });
  const store = accountStore ?? createAdminAccounts({
    filePath: accountsFile ?? adminEnv.TSA_ADMIN_ACCOUNTS_FILE ?? (baseDir ? path.join(baseDir, 'admin-accounts.json') : null),
    env: adminEnv,
  });
  const audit = auditLog ?? createAdminAudit({
    filePath: auditFile ?? adminEnv.TSA_ADMIN_AUDIT_FILE ?? (baseDir ? path.join(baseDir, 'admin-audit.jsonl') : null),
  });
  const routesEnv = scrubEnv(adminEnv, { keep: ['OPENAI_API_KEY', 'OPENAI_MODEL'] });
  const livePublish = imageStore && retained ? createLivePublishJob({ ...adminPublishOptions,
    env: livePublishEnv(adminEnv, { retained, imageStoreDirectory, pgBin }) }) : null;
  return createRoutes({
    auth: createAdminAuth({ trustedOrigin: origin, env: adminEnv, accountStore: store }),
    jobs,
    bankSync: replica?.status,
    studio,
    livePublish,
    getSnapshot,
    refreshSnapshot,
    imageStore,
    contentMode: mode,
    inboxDirectory,
    env: routesEnv,
    accountStore: store,
    auditLog: audit,
    geoLookup,
    geoStore,
    feedbackStore,
    getTrafficStats,
    trafficReporter,
    getLiveTrafficSummary: replica?.getTrafficSummary ?? null,
    livePublishTags,
    backupsDirectory: retained && !replica ? `${path.resolve(retained)}-backups` : null,
    restoreBackup: retained && !replica ? (backupName) => restoreBankBackupArchive({ dataDirectory: retained, backupName, pgBin }) : null,
    onBankRestored: refreshSnapshot ? async () => { await refreshSnapshot(); } : null,
  });
}

/**
 * Build a disposable demo database from a source Bank and serve the staff and
 * student sites from it. PUBLISHED reads the private retained Bank; REHEARSAL
 * takes an archive of an explicitly synthetic Bank and labels every page.
 */
export async function startUniDemo({
  mode = 'PUBLISHED',
  sourceDataDirectory,
  sourceArchive,
  port = UNI_DEMO_DEFAULT_PORT,
  pgBin,
  sourceCredit = process.env.DEMO_UNI_SOURCE_CREDIT,
  // Public mode: serve only the student app to guest identities behind this https origin.
  publicOrigin,
  guestPool = PUBLIC_DEMO_DEFAULT_GUEST_POOL,
  guestsPerHour = PUBLIC_DEMO_DEFAULT_GUESTS_PER_HOUR,
  // How many days the generated offerings stay open after start (1 through 30).
  offeringDays = 1,
  imageStoreDirectory = mode === 'PUBLISHED'
    ? process.env.TSA_IMAGE_STORE_DIRECTORY ?? fileURLToPath(new URL('../../.local/track-b-images', import.meta.url)) : null,
  // Local admin page (loopback only): the question inbox it imports from, and the environment that may hold
  // DEMO_ADMIN_PASSWORD, OPENAI_API_KEY, OPENAI_MODEL, and OPENROUTER_API_KEY and JEV_BUDGET_USD for Jev.
  inboxDirectory = fileURLToPath(new URL('../../question-inbox', import.meta.url)),
  // AI studio chats: this folder, else TSA_AI_STUDIO_DIRECTORY, else beside a custom inbox (tests) so a test never writes
  // the owner's .local folder.
  aiStudioDirectory = null,
  // Difficulty ratings folder: while its gold set is not fully labelled, the admin page hides those questions' ratings.
  difficultyDirectory = process.env.TSA_DIFFICULTY_DIRECTORY ?? fileURLToPath(new URL('../../.local/difficulty-ratings', import.meta.url)),
  adminEnv = process.env,
  liveAdminEnabled = adminEnv.DEMO_LIVE_ADMIN_ENABLED === 'true',
  // Pre-made papers (ADR-017) stay hidden until the owner turns them on.
  papersEnabled = adminEnv.DEMO_PAPERS_ENABLED === 'true',
  // Injectable for tests: runs one admin job command.
  adminRunCommand,
  adminPublishOptions,
  onLiveApply = null,
  maxActiveDevices = null,
  enableDifficultyShaping = adminEnv.DEMO_SHAPED_TESTS !== 'false',
  // Practice tests avoid the questions of a candidate's last N attempts (null: never repeat a question).
  reuseWindowAttempts = parseReuseWindow(adminEnv.DEMO_REUSE_WINDOW),
  maintenanceSocketPath = undefined,
  maintenanceDrainTimeoutMs = undefined,
  maintenanceDrainPollMs = DEFAULT_DRAIN_POLL_MS,
  getActivityCountsOverride = null,
  servingDbDirectory = adminEnv.DEMO_SERVING_DB_DIRECTORY || null,
  mintGuestsOnDemand = undefined,
  pgSettings = null,
  pollMilliseconds = undefined,
  idlePollMilliseconds = undefined,
  immediateWake = undefined,
  poolLimits = null,
  releaseUnusedBankPool = undefined,
  transientLowMem = adminEnv.DEMO_TRANSIENT_LOW_MEM !== 'false',
  demoPreparationSeconds = 300,
  trafficDirectory = undefined,
  trafficEnabled = adminEnv.DEMO_TRAFFIC_ENABLED !== 'false',
  trafficExcludedOrigins = adminEnv.DEMO_TRAFFIC_EXCLUDE_ORIGINS ?? null,
  trafficExcludeSecret = adminEnv.DEMO_TRAFFIC_EXCLUDE_SECRET ?? null,
  supportEmail = adminEnv.DEMO_SUPPORT_EMAIL ?? null,
  supportZaloUrl = adminEnv.DEMO_SUPPORT_ZALO_URL ?? null,
  trafficNow = undefined,
  recordRehearsals = false,
} = {}) {
  if (!UNI_DEMO_MODES.includes(mode)) throw new TypeError('mode must be PUBLISHED or REHEARSAL');
  if (mode === 'PUBLISHED' && (sourceArchive !== undefined || typeof sourceDataDirectory !== 'string')) {
    throw new TypeError('PUBLISHED mode reads the private Bank data directory only');
  }
  if (mode === 'REHEARSAL' && (sourceDataDirectory !== undefined
      || typeof sourceArchive?.archive !== 'string' || typeof sourceArchive?.roles !== 'string')) {
    throw new TypeError('REHEARSAL mode requires an archive of a synthetic source Bank');
  }
  if (publicOrigin !== undefined && (typeof publicOrigin !== 'string' || !/^https:\/\//.test(publicOrigin))) {
    throw new TypeError('The public demo origin must be an https origin');
  }
  const resolvedServingDb = servingDbDirectory ? await validateTrackBDataPath(servingDbDirectory) : null;
  if (resolvedServingDb && mode === 'PUBLISHED' && resolvedServingDb === path.resolve(sourceDataDirectory)) {
    throw new Error('Serving DB directory must stay separate from the retained Bank directory');
  }
  const effectiveMintGuestsOnDemand = mintGuestsOnDemand ?? (resolvedServingDb !== null && publicOrigin !== undefined);
  const effectivePgSettings = pgSettings !== null ? validatePgSettings(pgSettings) : resolveServingPgSettingsFromEnv(adminEnv);
  const effectivePollMs = pollMilliseconds ?? (adminEnv.DEMO_WORKER_POLL_MS ? Number(adminEnv.DEMO_WORKER_POLL_MS) : 100);
  const effectiveIdlePollMs = idlePollMilliseconds ?? (adminEnv.DEMO_WORKER_IDLE_POLL_MS ? Number(adminEnv.DEMO_WORKER_IDLE_POLL_MS) : effectivePollMs);
  const effectiveImmediateWake = immediateWake ?? (adminEnv.DEMO_WORKER_IMMEDIATE_WAKE === 'true');
  const effectiveReleaseBankPool = releaseUnusedBankPool ?? (adminEnv.DEMO_RELEASE_UNUSED_BANK_POOL === 'true');
  const effectivePoolLimits = poolLimits ?? {
    ...(adminEnv.DEMO_PG_EXAM_POOL_MAX ? { exam: Number(adminEnv.DEMO_PG_EXAM_POOL_MAX) } : {}),
    ...(adminEnv.DEMO_PG_IDENTITY_POOL_MAX ? { identity: Number(adminEnv.DEMO_PG_IDENTITY_POOL_MAX) } : {}),
    ...(adminEnv.DEMO_PG_BANK_POOL_MAX ? { bank: Number(adminEnv.DEMO_PG_BANK_POOL_MAX) } : {}),
    ...(adminEnv.DEMO_PG_WORKER_POOL_MAX ? { worker: Number(adminEnv.DEMO_PG_WORKER_POOL_MAX) } : {}),
  };
  const liveAdmin = publicOrigin !== undefined && liveAdminEnabled === true;
  const shared = mode === 'PUBLISHED' && adminEnv.DEMO_BANK_SYNC === 'true';
  if (shared && publicOrigin !== undefined && !liveAdmin) throw new Error('Shared Bank requires writable live admin');
  if (liveAdmin || shared) {
    // Fail fast before touching Bank archives or PostgreSQL if writable live admin lacks an explicit strong password.
    resolveOwnerPasswordHash({ env: adminEnv, requireExplicitOwnerPassword: true });
  }
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-uni-demo-'));
  const adminStateDir = mode === 'PUBLISHED' ? path.dirname(path.resolve(sourceDataDirectory)) : root;
  const resolvedTrafficDir = trafficDirectory !== undefined
    ? trafficDirectory
    : (mode === 'PUBLISHED' ? (adminEnv.TSA_TRAFFIC_DIRECTORY || path.join(adminStateDir, 'traffic')) : null);
  const trafficTracker = createExamTrafficTracker({
    fileDirectory: resolvedTrafficDir,
    enabled: trafficEnabled,
    excludeRehearsalMode: mode === 'REHEARSAL' && !recordRehearsals,
    excludedOrigins: trafficExcludedOrigins,
    excludeOriginSecret: trafficExcludeSecret,
    waitingRoomMeasured: true,
    reconcileReader: (sinceIso) => (runtime ? runtime.readTrafficAttemptsSince(sinceIso, 5000) : []),
    ...(trafficNow ? { now: trafficNow } : {}),
  });
  await trafficTracker.init();
  const waitingRoomFile = fileURLToPath(new URL('../../infra/server/waiting-room.html', import.meta.url));
  const waitingRoomHtml = await readFile(waitingRoomFile).catch(() => '');
  const capacityGate = createCapacityGate({
    maxActiveDevices,
    waitingRoomHtml,
    onWaitingRoomHit: (hitAtMs) => trafficTracker.recordWaitingRoomHit(hitAtMs),
  });
  const rawDrainTimeout = maintenanceDrainTimeoutMs ?? adminEnv.DEMO_MAINTENANCE_DRAIN_TIMEOUT_MS;
  const drainTimeoutMs = rawDrainTimeout !== undefined && rawDrainTimeout !== ''
    ? Number(rawDrainTimeout)
    : DEFAULT_DRAIN_TIMEOUT_MS;
  if (!Number.isSafeInteger(drainTimeoutMs) || drainTimeoutMs < 1 || drainTimeoutMs > 24 * 60 * 60 * 1000) {
    throw new RangeError('DEMO_MAINTENANCE_DRAIN_TIMEOUT_MS must be a positive integer');
  }
  let reopeningServingDb = false;
  if (resolvedServingDb) {
    const marker = await readFile(path.join(resolvedServingDb, '.tsa-track-b-cluster'), 'utf8').catch(() => null);
    const version = await readFile(path.join(resolvedServingDb, 'PG_VERSION'), 'utf8').catch(() => null);
    reopeningServingDb = marker === 'track-b-local-cluster/1\n' && version?.trim() === '18';
    if (!reopeningServingDb) {
      const entries = await readdir(resolvedServingDb).catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)));
      if (entries && entries.length > 0) {
        throw new Error(`Refusing uninitialized non-empty serving DB directory ${resolvedServingDb}`);
      }
    }
  }
  const exported = (!reopeningServingDb && mode === 'PUBLISHED')
    ? await exportBankArchive({ dataDirectory: sourceDataDirectory, pgBin, transient: transientLowMem })
    : (mode === 'REHEARSAL' ? sourceArchive : null);
  const effectiveMaintenanceSocket = maintenanceSocketPath !== undefined
    ? maintenanceSocketPath
    : (publicOrigin !== undefined ? path.join(adminStateDir, 'maintenance.sock') : null);
  let runtime, notice, closing, stopBank, stopMaintenanceSocket, trafficMaintenanceTimer, trafficReporter;
  const maintenance = createMaintenanceController({
    getActivityCounts: () => (getActivityCountsOverride
      ? getActivityCountsOverride()
      : (runtime ? runtime.getActivityCounts() : { available: false, reason: 'Runtime is starting.' })),
    onAdmissionsChange: (closed) => capacityGate.setAdmissionsClosed(closed),
    defaultDrainTimeoutMs: drainTimeoutMs,
  });
  const local = publicOrigin === undefined;
  let publicHost = null;
  if (publicOrigin !== undefined) {
    try { publicHost = new URL(publicOrigin).host; } catch { publicHost = null; }
  }
  let snapshot = null, adminHandler = null, liveAdminAuth = null, feedbackHandler = null, auditLog = null, geoLookup = null, geoStore = null;
  const liveRoutes = local && mode === 'PUBLISHED' && imageStoreDirectory !== null
    ? Object.fromEntries([LIVE_STATUS_PATH, LIVE_PUBLISH_PATH].map((route) => [route,
      (request, context) => adminHandler ? adminHandler(request, context) : ADMIN_UNAVAILABLE()])) : {};
  try {
    const clusterDirectory = resolvedServingDb ?? path.join(root, 'cluster');
    if (!reopeningServingDb) {
      if (resolvedServingDb) {
        const stagingDir = `${resolvedServingDb}.init-${randomUUID().slice(0, 8)}`;
        try {
          await restoreArchive({ archive: exported.archive, roles: exported.roles, clusterDirectory: stagingDir, workDirectory: root, pgBin, transient: false });
          await rmdir(resolvedServingDb).catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)));
          await rename(stagingDir, resolvedServingDb);
        } catch (error) {
          await rm(stagingDir, { recursive: true, force: true }).catch(() => {});
          throw error;
        }
      } else {
        await restoreArchive({ archive: exported.archive, roles: exported.roles, clusterDirectory, workDirectory: root, pgBin, transient: false });
      }
    }
    // Open existing private library objects only; a demo never creates an image library.
    const imageDirectory = imageStoreDirectory === null ? null : await lstat(imageStoreDirectory).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    const imageStore = imageDirectory ? await createLocalImageStore({ rootDirectory: imageStoreDirectory, enabled: true,
      env: { NODE_ENV: 'development', LOCAL_SYNTHETIC_ONLY: 'true' } }) : null;
    runtime = await createTrackBRuntime({
      imageStore,
      studentSecurityHeaders: true,
      capacityGate,
      maintenance,
      persistentServing: Boolean(resolvedServingDb),
      preserveActiveSessions: reopeningServingDb,
      mintGuestsOnDemand: effectiveMintGuestsOnDemand,
      allowMintedGuests: effectiveMintGuestsOnDemand || Boolean(resolvedServingDb),
      pgSettings: effectivePgSettings,
      pollMilliseconds: effectivePollMs,
      idlePollMilliseconds: effectiveIdlePollMs,
      immediateWake: effectiveImmediateWake,
      poolLimits: effectivePoolLimits,
      releaseUnusedBankPool: effectiveReleaseBankPool,
      onAttemptLifecycle: (event) => trafficTracker.recordTransition(event),
      onSweepReconciled: () => { void trafficTracker.reconcileFromDatabase().catch(() => {}); },
      env: { NODE_ENV: 'development', LOCAL_SYNTHETIC_ONLY: 'true', LOCAL_STUDENT_ENABLED: 'true', LOCAL_FULL_SIMULATION_ENABLED: 'true',
        LOCAL_NUMERIC_PRACTICE_ENABLED: 'true', LOCAL_CLOZE_MATCHING_ENABLED: 'true',
        LOCAL_ORIGINAL_PAPERS_ENABLED: papersEnabled ? 'true' : 'false',
        LOCAL_DIFFICULTY_SHAPING_ENABLED: enableDifficultyShaping ? 'true' : 'false',
        LOCAL_REUSE_WINDOW_ATTEMPTS: reuseWindowAttempts === null ? 'lifetime' : String(reuseWindowAttempts) },
      dataDirectory: clusterDirectory, port, pgBin,
      publicDemo: publicOrigin === undefined ? null : { origin: publicOrigin, guestPool, guestsPerHour },
      localGuests: local ? {} : null,
      // The admin page: full on the loopback demo, view-only on the public site (or live parity when DEMO_LIVE_ADMIN_ENABLED=true).
      localRoutePrefix: ADMIN_ROUTE_PREFIX,
      localPostBodyLimits: local ? ADMIN_POST_BODY_LIMITS : (liveAdmin ? ADMIN_LIVE_POST_BODY_LIMITS : {}),
      authorizeLargePost: liveAdmin ? (headers, pathname) => Boolean(
        liveAdminAuth && Object.hasOwn(ADMIN_LIVE_POST_BODY_LIMITS, pathname) && liveAdminAuth.mutationHeaders(headers),
      ) : null,
      onPublicOriginRejected: publicOrigin === undefined ? null : async ({ clientIp }) => {
        if (!auditLog) return;
        let region = null;
        if (geoLookup) {
          try {
            const geo = await geoLookup.lookup(clientIp);
            if (geo?.regionLabel) region = geo.regionLabel;
            if (geoStore && geoLookup.isEnrichmentEnabled()) {
              await geoStore.append({
                at: new Date().toISOString(),
                actor: null,
                claimedUsername: null,
                role: null,
                host: publicHost,
                source: 'live',
                outcome: 'ORIGIN_REJECTED',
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
        await auditLog.append({
          actor: null,
          claimedUsername: null,
          role: null,
          ip: clientIp,
          host: publicHost,
          source: 'live',
          ...(region ? { region } : {}),
          action: 'AUTH_LOGIN',
          outcome: 'ORIGIN_REJECTED',
          detail: { reason: 'PUBLIC_EDGE_ORIGIN_REJECTED' },
        }).catch(() => {});
      },
      prepareDatabase: async (ownerPool) => {
        if (resolvedServingDb) {
          if (reopeningServingDb) {
            const servingState = await upsertServingDbState(ownerPool);
            if (mode === 'PUBLISHED') {
              const sourceDb = await startPersistentPostgres(path.resolve(sourceDataDirectory), { pgBin, transient: transientLowMem });
              try {
                const sourceFingerprint = await computeBankFingerprint(sourceDb.ownerPool);
                if (sourceFingerprint !== servingState.bankFingerprint) {
                  await syncBankIntoServingDb({ servingOwnerPool: ownerPool, sourceOwnerPool: sourceDb.ownerPool });
                  await upsertServingDbState(ownerPool, { bankFingerprint: sourceFingerprint, synced: true });
                }
              } finally {
                await sourceDb.stop();
              }
            } else {
              const archiveBytes = await readFile(sourceArchive.archive);
              const archiveFingerprint = `sha256:${createHash('sha256').update(archiveBytes).digest('hex')}`;
              if (archiveFingerprint !== servingState.bankFingerprint) {
                const syncDir = path.join(root, 'rehearsal-sync');
                await restoreArchive({ archive: sourceArchive.archive, roles: sourceArchive.roles, clusterDirectory: syncDir, workDirectory: root, pgBin, transient: transientLowMem });
                const sourceDb = await startPersistentPostgres(syncDir, { pgBin, transient: transientLowMem });
                try {
                  await syncBankIntoServingDb({ servingOwnerPool: ownerPool, sourceOwnerPool: sourceDb.ownerPool });
                  await upsertServingDbState(ownerPool, { bankFingerprint: archiveFingerprint, synced: true });
                } finally {
                  await sourceDb.stop();
                }
              }
            }
          } else {
            let initialFingerprint = null;
            if (mode === 'PUBLISHED') {
              initialFingerprint = await computeBankFingerprint(ownerPool);
            } else {
              const archiveBytes = await readFile(sourceArchive.archive);
              initialFingerprint = `sha256:${createHash('sha256').update(archiveBytes).digest('hex')}`;
            }
            await upsertServingDbState(ownerPool, { bankFingerprint: initialFingerprint, synced: true });
          }
        }
        // The admin page reads the whole Bank once here, while the migration-owner connection is still open.
        snapshot = await readBankSnapshot(ownerPool, { hideRatingsOf: await goldRatingsToHide(difficultyDirectory) });
        // The demo runs on a disposable copy, and the speedup caches cover only APPROVED delivery-checked versions.
        const speedups = await applyPublicDemoSpeedups(ownerPool);
        await installDemoPreparation(ownerPool, demoPreparationSeconds);
        const report = await seedUniDemoOfferings(ownerPool, { offeringDays });
        report.speedups = speedups;
        notice = buildDemoNotice({
          mode,
          report,
          sourceCredit,
          support: { email: supportEmail, zaloUrl: supportZaloUrl },
        });
        return report;
      },
      localRoutes: { ...liveRoutes, '/local/demo-notice': (request) => request.method === 'GET'
        // The student app reads where guests start (publicDemo.guestPath on the public site, localGuests.guestPath on the
        // loopback demo), where the admin page is (the public one is view-only) and whether pre-made papers are served.
        ? Response.json({ ...notice, ...(papersEnabled ? { papers: { enabled: true } } : {}),
          ...(local ? { localGuests: { guestPath: PUBLIC_DEMO_GUEST_PATH, adminPath: ADMIN_PAGE_PATH } }
            : { publicDemo: { enabled: true, guestPath: PUBLIC_DEMO_GUEST_PATH, adminPath: ADMIN_PAGE_PATH } }) },
          { headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
        : Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405 }),
      [FEEDBACK_PATH]: (request, context) => (feedbackHandler ? feedbackHandler(request, context) : ADMIN_UNAVAILABLE()),
      [ADMIN_ROUTE_PREFIX]: (request, context) => (adminHandler ? adminHandler(request, context) : ADMIN_UNAVAILABLE()) },
    });
    if (effectiveMaintenanceSocket) {
      stopMaintenanceSocket = await serveBank(effectiveMaintenanceSocket, (request) => maintenance.handleSocketRequest(request));
    }
    let lastReportReconcileAt = 0;
    const ensureFreshTraffic = async () => {
      const nowMs = Date.now();
      if (trafficTracker.isEnabled() && nowMs - lastReportReconcileAt >= 1_000) {
        await trafficTracker.reconcileFromDatabase().catch(() => {});
        lastReportReconcileAt = Date.now();
      }
    };
    await ensureFreshTraffic();
    trafficMaintenanceTimer = setInterval(() => {
      trafficTracker.heartbeat();
      void trafficTracker.pruneRetention().catch(() => {});
      if (geoStore) void geoStore.purgeExpired().catch(() => {});
    }, 60_000);
    trafficMaintenanceTimer.unref?.();
    trafficReporter = Object.freeze({
      async getReport(query = {}) {
        await ensureFreshTraffic();
        return trafficTracker.queryReport({
          ...query,
          source: query.source ?? (local ? 'local' : 'live'),
        });
      },
      async streamCsv(query = {}) {
        await ensureFreshTraffic();
        return trafficTracker.streamCsv(query);
      },
    });
    const accountsFile = adminEnv.TSA_ADMIN_ACCOUNTS_FILE || path.join(adminStateDir, 'admin-accounts.json');
    const auditFile = adminEnv.TSA_ADMIN_AUDIT_FILE || path.join(adminStateDir, 'admin-audit.jsonl');
    const feedbackFile = adminEnv.TSA_FEEDBACK_FILE || path.join(adminStateDir, 'student-feedback.jsonl');
    const feedbackStore = createStudentFeedbackStore({ filePath: feedbackFile });
    feedbackHandler = createStudentFeedbackHandler({
      store: feedbackStore,
      trustedOrigin: runtime.origin,
      resolveQuestionRef: async (request, ref, section) => {
        const resolved = await runtime.resolveAttemptSlot(request, ref);
        if (!resolved.ok) return resolved;
        return {
          ok: true,
          questionRef: matchSnapshotQuestion(snapshot, resolved.slot, { section, apiVersion: ref.apiVersion }),
        };
      },
    });
    const accountStore = createAdminAccounts({
      filePath: accountsFile,
      env: adminEnv,
      requireExplicitOwnerPassword: liveAdmin || shared,
    });
    await accountStore.ready;
    auditLog = createAdminAudit({
      filePath: auditFile,
      defaultHost: publicHost,
      defaultSource: local ? 'local' : 'live',
    });
    const geoDbPath = adminEnv.DEMO_GEOIP_DB_PATH || null;
    geoLookup = createAdminGeoLookup({
      dbPath: geoDbPath,
      enabled: adminEnv.DEMO_GEOIP_ENABLED === 'false' ? false : (adminEnv.DEMO_GEOIP_ENABLED === 'true' || Boolean(geoDbPath)),
      exportEnabled: adminEnv.DEMO_GEOIP_EXPORT_ENABLED !== 'false',
      preferRegion: adminEnv.DEMO_GEOIP_PREFER_REGION !== 'false',
    });
    const geoFile = adminEnv.TSA_ADMIN_GEO_FILE || path.join(adminStateDir, 'admin-geo-history.jsonl');
    geoStore = createAdminGeoStore({ filePath: geoFile });
    await geoStore.purgeExpired().catch(() => {});
    if (local) {
      // Admin jobs write the owner's retained Bank (PUBLISHED mode only); this demo keeps serving its start-time copy.
      const retained = mode === 'PUBLISHED' ? path.resolve(sourceDataDirectory) : null;
      const refreshSnapshot = retained ? async () => {
        const database = await startPersistentPostgres(retained, { pgBin, transient: transientLowMem });
        try { snapshot = await readBankSnapshot(database.ownerPool, { hideRatingsOf: await goldRatingsToHide(difficultyDirectory) }); } finally { await database.stop(); }
      } : null;
      const replica = shared ? await createBankReplica({
        directory: path.join(adminStateDir, 'bank-sync', adminEnv.SSH_TARGET || 'vps'),
        inboxDirectory, initial: snapshot, send: sshBank(adminEnv),
      }) : null;
      stopBank = replica?.close;
      adminHandler = createLocalAdmin({ replica, origin: runtime.origin, mode, retained, refreshSnapshot, getSnapshot: () => snapshot, imageStore,
        imageStoreDirectory, pgBin, inboxDirectory, aiStudioDirectory, accountsFile, auditFile, accountStore, auditLog, geoLookup, geoStore, feedbackStore,
        getTrafficStats: () => capacityGate.stats(), trafficReporter, adminEnv, adminRunCommand, adminPublishOptions });
    } else {
      const auth = createAdminAuth({ trustedOrigin: runtime.origin, env: adminEnv, secureCookie: true, accountStore, liveAdminEnabled: liveAdmin });
      if (liveAdmin) {
        liveAdminAuth = auth;
        const liveStudioDir = aiStudioDirectory ?? (adminEnv.TSA_AI_STUDIO_DIRECTORY || path.join(adminStateDir, 'ai-studio'));
        const liveInboxDir = path.join(adminStateDir, 'inbox');
        const liveBankDir = mode === 'PUBLISHED' ? path.resolve(sourceDataDirectory) : null;
        const generationFile = path.join(adminStateDir, BANK_GENERATION_FILENAME);
        const pendingLiveReload = { count: 0, lastChangedAt: null };
        const refreshLiveSnapshot = liveBankDir ? async () => {
          const database = await startPersistentPostgres(liveBankDir, { pgBin, transient: transientLowMem });
          try { snapshot = await readBankSnapshot(database.ownerPool, { hideRatingsOf: await goldRatingsToHide(difficultyDirectory) }); }
          finally { await database.stop(); }
        } : null;
        const onLiveBankChanged = async () => {
          pendingLiveReload.count += 1;
          pendingLiveReload.lastChangedAt = new Date().toISOString();
          if (liveBankDir) {
            await bumpBankGeneration(generationFile, { updatedBy: 'AdminBao', action: 'LIVE_BANK_WRITE' }).catch(() => {});
          }
          if (refreshLiveSnapshot) await refreshLiveSnapshot();
        };
        // Every live Bank change is tagged beside bank-generation.json for the PC recheck queue (phase 5).
        const livePublishTags = createLivePublishTags({ filePath: path.join(adminStateDir, LIVE_PUBLISH_TAGS_FILENAME) });
        let liveStudio = null;
        const liveJobs = createAdminJobs({
          dataDirectory: liveBankDir,
          inboxDirectory: liveInboxDir,
          imageStoreDirectory: imageStoreDirectory ?? undefined,
          ...(adminRunCommand ? { runCommand: adminRunCommand } : {}),
          onBankChanged: onLiveBankChanged,
          livePublishTags,
          tagInfoFor: (versionIds) => Object.fromEntries(versionIds.map((versionId) => {
            const known = snapshot?.summaries.find((summary) => summary.versionId === versionId)
              ?? snapshot?.detail(versionId);
            return [versionId, {
              displayId: known?.displayId ?? null,
              generatedViaFreeApi: liveStudio?.reviewOf?.(versionId)?.generatedViaFreeApi === true,
            }];
          })),
          liveTagCandidates: ({ taxonomyVersionId, section }) => (snapshot?.summaries ?? [])
            .filter((summary) => summary.state === 'DRAFT' && (!section || summary.section === section))
            .filter((summary) => snapshot?.detail(summary.versionId)?.taxonomyVersionId === taxonomyVersionId)
            .map((summary) => summary.versionId),
        });
        liveStudio = createAiStudio({
          rootDirectory: liveStudioDir,
          inboxDirectory: liveInboxDir,
          jobs: liveJobs,
          livePublishTags,
          getSnapshot: () => snapshot,
          env: adminEnv,
          allowedCostTiers: ['free'],
          disableJev: true,
          isPublic: true,
        });
        let authority = null;
        if (shared) {
          await liveStudio.ready;
          await writeFile(path.join(adminStateDir, 'bank-sync-enabled'), 'shared\n', { mode: 0o600 });
          authority = createBankAuthority({
            directory: adminStateDir,
            jobs: liveJobs,
            getSnapshot: () => snapshot,
            tags: livePublishTags,
            studio: liveStudio,
            imageStore,
            audit: auditLog,
            getTrafficSummary: (query) => trafficReporter.getReport({ ...query, source: 'live' }),
          });
          stopBank = await serveBank(path.join(adminStateDir, 'bank.sock'), authority);
        }
        const triggerLiveApply = async (input = {}) => {
          for (let waited = 0; waited < 60_000 && liveJobs.status().running; waited += 250) {
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          const requestedTimeout = Number.isSafeInteger(Number(input?.timeoutMs)) && Number(input.timeoutMs) > 0
            ? Number(input.timeoutMs)
            : drainTimeoutMs;
          const began = await maintenance.begin({
            owner: 'live-apply',
            reason: 'AdminBao live exam reload',
            timeoutMs: requestedTimeout,
          });
          if (!began.ok) {
            if (began.code === 'ACTIVITY_UNAVAILABLE') {
              throw Object.assign(new Error(began.message || 'Live student activity counts are unavailable.'), { code: 'ACTIVITY_UNAVAILABLE' });
            }
            return { scheduled: false, error: began.code, state: began.state, message: began.message };
          }
          const lockToken = began.lockToken;
          const immediate = await maintenance.lock({ lockToken });
          if (immediate.ok) {
            try {
              const outcome = typeof onLiveApply === 'function' ? await onLiveApply() : { scheduled: true };
              await auditLog.append({ actor: 'AdminBao', role: 'OWNER', action: 'LIVE_APPLY_READY', outcome: 'SUCCESS' }).catch(() => {});
              return { scheduled: true, draining: false, state: 'locked', ...(outcome && typeof outcome === 'object' ? outcome : {}) };
            } catch (failure) {
              await maintenance.cancel({ lockToken, reason: 'live-apply-failed' });
              await auditLog.append({ actor: 'AdminBao', role: 'OWNER', action: 'LIVE_APPLY_FAILED', outcome: 'FAILED',
                detail: { error: failure?.message ?? 'Live apply failed' } }).catch(() => {});
              throw failure;
            }
          }
          if (immediate.code !== 'ACTIVE_WORK') {
            await maintenance.cancel({ lockToken, reason: immediate.code || 'activity-unavailable' });
            await auditLog.append({ actor: 'AdminBao', role: 'OWNER', action: 'LIVE_APPLY_BLOCKED', outcome: 'FAILED',
              detail: { code: immediate.code } }).catch(() => {});
            throw Object.assign(new Error(immediate.message || 'Live student activity counts are unavailable.'), {
              code: immediate.code || 'ACTIVITY_UNAVAILABLE',
            });
          }
          void (async () => {
            const drained = await maintenance.drainAndLock({
              lockToken,
              timeoutMs: requestedTimeout,
              pollIntervalMs: maintenanceDrainPollMs,
            });
            if (!drained.ok) {
              await auditLog.append({
                actor: 'AdminBao',
                role: 'OWNER',
                action: drained.code === 'DRAIN_TIMEOUT' ? 'LIVE_APPLY_TIMEOUT' : 'LIVE_APPLY_CANCELLED',
                outcome: 'REOPENED',
                detail: { code: drained.code, activity: drained.activity ?? null },
              }).catch(() => {});
              return;
            }
            try {
              if (typeof onLiveApply === 'function') await onLiveApply();
              await auditLog.append({ actor: 'AdminBao', role: 'OWNER', action: 'LIVE_APPLY_READY', outcome: 'SUCCESS' }).catch(() => {});
            } catch (failure) {
              await maintenance.cancel({ lockToken, reason: 'live-apply-failed' });
              await auditLog.append({ actor: 'AdminBao', role: 'OWNER', action: 'LIVE_APPLY_FAILED', outcome: 'FAILED',
                detail: { error: failure?.message ?? 'Live apply failed' } }).catch(() => {});
            }
          })();
          return {
            scheduled: true,
            draining: true,
            state: 'draining',
            activity: immediate.activity,
          };
        };
        adminHandler = createAdminRoutes({
          auth,
          jobs: liveJobs,
          studio: liveStudio,
          bankSync: authority ? async () => ({ state: 'synced', pending: 0, conflicts: 0,
            revision: await authority.revision() }) : null,
          getSnapshot: () => snapshot,
          refreshSnapshot: refreshLiveSnapshot,
          imageStore,
          contentMode: mode,
          inboxDirectory: liveInboxDir,
          env: scrubEnv(adminEnv),
          readOnly: false,
          liveAdminEnabled: true,
          host: publicHost,
          source: 'live',
          accountStore,
          auditLog,
          geoLookup,
          geoStore,
          feedbackStore,
          bodyLimits: ADMIN_LIVE_BODY_LIMITS,
          onLiveApply: triggerLiveApply,
          getPendingLiveReload: () => ({ ...pendingLiveReload }),
          getActiveExamSessions: () => runtime.countActiveAttempts(),
          getTrafficStats: () => capacityGate.stats(),
          trafficReporter,
          maintenance,
          livePublishTags,
          backupsDirectory: liveBankDir ? `${liveBankDir}-backups` : null,
          restoreBackup: liveBankDir && !shared ? (backupName) => restoreBankBackupArchive({ dataDirectory: liveBankDir, backupName, pgBin }) : null,
          onBankRestored: onLiveBankChanged,
        });
      } else {
        // Default public site: the owner signs in over https to look at the Bank this copy serves; nothing can be changed here.
        adminHandler = createAdminRoutes({
          auth,
          getSnapshot: () => snapshot,
          imageStore,
          contentMode: mode,
          env: scrubEnv(adminEnv),
          readOnly: true,
          liveAdminEnabled: false,
          host: publicHost,
          source: 'live',
          accountStore,
          auditLog,
          geoLookup,
          geoStore,
          getTrafficStats: () => capacityGate.stats(),
          trafficReporter,
          maintenance,
        });
      }
    }
  } catch (error) {
    if (trafficMaintenanceTimer) clearInterval(trafficMaintenanceTimer);
    await geoLookup?.close().catch(() => {});
    await trafficTracker.close().catch(() => {});
    maintenance.dispose();
    await stopMaintenanceSocket?.();
    await stopBank?.();
    await runtime?.close();
    // A failed database stop may leave a live postmaster; keep its directory for inspection then.
    if (!error.cleanupError) await rm(root, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  return Object.freeze({
    mode: mode,
    origin: runtime.origin,
    publicOrigin: publicOrigin ?? null,
    liveAdminEnabled: liveAdmin,
    maxActiveDevices,
    maintenanceSocketPath: effectiveMaintenanceSocket,
    maintenanceStatus: () => maintenance.status(),
    activity: () => maintenance.readActivity({ waitForInFlight: false }),
    trafficStats: () => capacityGate.stats(),
    trafficReport: (query) => trafficReporter.getReport(query),
    flushTraffic: () => trafficTracker.flush(),
    reconcileTraffic: () => trafficTracker.reconcileFromDatabase(),
    pruneTrafficRetention: (nowMs) => trafficTracker.pruneRetention(nowMs),
    port: runtime.port,
    report: runtime.prepared,
    notice,
    sourceBackup: mode === 'PUBLISHED' && exported ? exported.archive : null,
    demoDirectory: resolvedServingDb ?? root,
    servingDbDirectory: resolvedServingDb,
    persistentServing: Boolean(resolvedServingDb),
    urls: publicOrigin === undefined ? Object.freeze({
      // The old staff workspace is not offered; the bare origin redirects to the student app.
      staff: null,
      admin: `${runtime.origin}${ADMIN_PAGE_PATH}`,
      student: `${runtime.origin}/student/`,
      simulation: `${runtime.origin}/student/?mode=simulation`,
      numeric: `${runtime.origin}/student/?mode=numeric`,
      clozeMatching: `${runtime.origin}/student/?mode=interactions`,
    }) : Object.freeze({
      // No staff workspace exists in public mode; the proxy reaches the loopback listener at `listen`.
      staff: null,
      admin: `${publicOrigin}${ADMIN_PAGE_PATH}`,
      student: `${publicOrigin}/student/`,
      simulation: `${publicOrigin}/student/?mode=simulation`,
      numeric: `${publicOrigin}/student/?mode=numeric`,
      clozeMatching: `${publicOrigin}/student/?mode=interactions`,
      listen: runtime.origin,
    }),
    close() {
      closing ??= (async () => {
        // The demo copy is removed only after its database process has exited.
        if (trafficMaintenanceTimer) clearInterval(trafficMaintenanceTimer);
        await geoLookup?.close().catch(() => {});
        await trafficTracker.close().catch(() => {});
        maintenance.dispose();
        await stopMaintenanceSocket?.();
        await stopBank?.();
        await runtime.close();
        await rm(root, { recursive: true, force: true });
      })();
      return closing;
    },
  });
}
