// Client for the admin routes (/local/admin/*): full on the loopback demo, view-only on the public site.
import type { ContentBlock } from './types'

export type Section = 'MATH' | 'READING' | 'SCIENCE'
export const SECTIONS: Section[] = ['MATH', 'READING', 'SCIENCE']
export const SECTION_NAMES: Record<Section, string> = { MATH: 'Math', READING: 'Reading', SCIENCE: 'Science' }

export interface QuestionSummary {
  versionId: string; questionId: string; versionNo: number; section: Section; state: AdminState; eligible: boolean
  /** The id to search for: the exchange id of an imported question, else Q- and the first 8 hex digits of the question. */
  displayId: string; imageCodes: string[]
  interactionType: string; domainId: string; taxonomy: string; taxonomyName: string; exchangeId: string | null
  hasPassage: boolean; hasKey: boolean; hasExplanation?: boolean; preview: string; createdAt: string
  /** The AI reviewer's verdict on this version, when the AI studio reviewed it. */
  aiReview?: 'PASS' | 'FIX' | 'REJECT'
  /** Author username and studio batch metadata when saved from AI Studio or Manual Composer. */
  author?: string; batchId?: string; generatedViaFreeApi?: boolean
  /** The effective difficulty (absent from servers that do not send it yet). */
  difficulty?: EffectiveDifficulty
  /** The latest live-site change tag for this version, when it was changed on the live site (phase 5). */
  liveTag?: LivePublishTag
}

/** One live-publish tag as the routes summarize it: the latest live change and its recheck state on the PC. */
export interface LivePublishTag {
  action: string; username: string; at: string; generatedViaFreeApi: boolean; bulk: boolean; section?: Section
  needsRecheck: boolean; recheckedAt: string | null; recheckedBy: string | null
}

/** The rating's level, else the author's target, else unrated; `source` says which. */
export interface EffectiveDifficulty { level: string | null; source: 'AI' | 'OWNER' | 'AUTHOR' | null; confidence: string | null }

/** The owner's three states; the Bank's IN_REVIEW shows as DRAFT, REJECTED and RETIRED as QUARANTINED. */
export type AdminState = 'DRAFT' | 'APPROVED' | 'QUARANTINED'
export const ADMIN_STATES: AdminState[] = ['DRAFT', 'APPROVED', 'QUARANTINED']

export interface QuestionDetail extends Omit<QuestionSummary, 'hasPassage' | 'hasKey' | 'preview' | 'imageCodes' | 'difficulty' | 'batchId'> {
  /** The Bank's own workflow state behind `state`. */
  workflowState: string
  /** Readable library code of every image the version shows, by asset version id. */
  imageCodes: Record<string, string>
  schemaVersion: string; quarantineReason: string | null; skillIds: string[]; cognitiveLevel: string | null
  difficulty: { target?: string | null } | null
  content: ContentBlock[]; interaction: Record<string, any>; passage: ContentBlock[] | null
  answerKey: Record<string, any> | null; explanation: ContentBlock[]; origin: string; createdBy: string
  taxonomyVersionId: string; batchId: string | null; sources: string[]
  /** The latest AI difficulty rating (or the owner's decision); null when unrated or hidden while the gold set is labelled. */
  rating: DifficultyRating | null
  /** The rating's level, else the author's target, else unrated. */
  effectiveDifficulty: EffectiveDifficulty
  /** The level the AI studio's raters decided when it saved this version (absent from older servers). */
  studioRating?: StudioRating | null
}

/** One difficulty rater of the AI studio: A and B the raters of record, C the third rater, J Jev, D Decider. */
export interface StudioRater { rater: string; level: Level; reason: string; role?: 'A' | 'B' | 'C' | 'J' | 'D'; confidence?: number | null }
export interface StudioRating {
  level: Level; decidedBy: 'ensemble' | 'jev' | 'decider'; raters: StudioRater[]; at: string; batchId: string
  confidence?: string | null; jev?: JevRating | null
}
/** Jev's own answer: the most probable level, its probability and the probability of each level. */
export interface JevRating { level: Level; confidence: number; probabilities: Partial<Record<Level, number>> | null }
/** Jev (OpenRouter) on the local demo: whether a key is set and what it has spent of its budget. */
export interface JevStatus {
  configured: boolean; spentUsd: number; budgetUsd: number; model: string
  /** Why Jev refuses to rate for a configuration reason (an invalid JEV_BUDGET_USD, an unreadable spending ledger), else null. */
  problem?: string | null
}

export interface DifficultyRating {
  level: 'EASY' | 'MEDIUM' | 'HARD'; confidence: 'HIGH' | 'MEDIUM' | 'OWNER'; decidedBy: 'ensemble' | 'adjudicator' | 'owner'; rubricVersion: string; at: string
  raters: { role: string; rater: string; level: string; reason?: string }[]
}

/**
 * "Target MEDIUM · AI-rated HARD, high confidence" for the question panel. A version the AI studio rated has no Bank
 * rating of its own (the studio keeps its rating apart): it reads "rated in the AI studio", not "not rated".
 */
export function difficultyLine(detail: Pick<QuestionDetail, 'difficulty' | 'rating' | 'studioRating'>): string {
  const target = detail.difficulty?.target ? `Target ${detail.difficulty.target}` : 'No target'
  const rating = detail.rating
  if (!rating) return `${target} · ${detail.studioRating?.level ? 'rated in the AI studio' : 'not rated'}`
  if (rating.decidedBy === 'owner') return `${target} · owner-set ${rating.level}`
  if (rating.decidedBy === 'adjudicator') return `${target} · AI-adjudicated ${rating.level}`
  return `${target} · AI-rated ${rating.level}, ${rating.confidence.toLowerCase()} confidence`
}

export type AdminRole = 'OWNER' | 'SUB_ADMIN'

export interface SubAdminPermissions {
  canUseAiStudio: boolean
  canCreateManual: boolean
  canViewBank: boolean
  canViewAnswerKeys: boolean
  canViewHiddenQuestions: boolean
  canViewFeedback: boolean
  dailyAiLimit: number | null
}

export interface AdminSessionInfo {
  authenticated: boolean
  username?: string
  canonicalUsername?: string
  displayName?: string
  role?: AdminRole
  csrf?: string
  permissions?: SubAdminPermissions
}

export interface SubAdminAccount {
  username: string
  canonicalUsername: string
  displayName: string
  role: 'SUB_ADMIN'
  active: boolean
  permissions: SubAdminPermissions
  createdAt: string
  updatedAt: string
  lastLoginAt: string | null
}

export interface AdminActiveSession {
  id: string
  username: string
  canonicalUsername: string
  displayName: string
  role: AdminRole
  ip: string
  createdAt: string
  lastSeenAt: string
  expiresAt: string
  isCurrent: boolean
}

export interface AdminAuditEntry {
  at: string
  actor: string | null
  claimedUsername?: string | null
  role: string | null
  ip: string
  host?: string | null
  source?: 'local' | 'live' | null
  region?: string | null
  action: string
  targetId: string | null
  outcome: string
  detail: Record<string, unknown> | string | null
}

export interface AuditCoverage {
  complete: boolean
  hasRotatedFile: boolean
  rotatedHistoryPruned: boolean
  truncatedByLimit: boolean
  malformedLines: number
  readError: { code: string; message: string } | null
  totalScanned: number
  earliestAt: string | null
  latestAt: string | null
  memoryDroppedCount?: number
}

export interface AuditWriteStatus {
  writable: boolean
  failedCount: number
  lastError: { at: string; code: string; message: string } | null
  lastSuccessAt: string | null
}

export type AuditCategoryFilter = 'all' | 'bank' | 'auth' | 'login' | 'accounts' | 'feedback' | 'denied' | 'other'
export type AuditIdentityFilter = 'all' | 'verified' | 'claimed_only'
export type AuditSourceFilter = 'all' | 'local' | 'live'

export interface AuditQueryFilters {
  limit?: number
  account?: string
  identityType?: AuditIdentityFilter
  outcome?: string
  action?: string
  category?: AuditCategoryFilter
  source?: AuditSourceFilter
  host?: string
  from?: string
  to?: string
}

export interface AdminAuditResponse {
  items: AdminAuditEntry[]
  totalMatched?: number
  source?: 'local' | 'live'
  host?: string | null
  coverage?: AuditCoverage
  writeStatus?: AuditWriteStatus
}

export interface AdminGeoStatus {
  enrichmentEnabled: boolean
  exportEnabled: boolean
  dbAvailable: boolean
  dbPrecision: 'COUNTRY_REGION' | 'COUNTRY_ONLY' | null
  retentionDays: number
  accuracyNote: string
  totpEnabled: boolean
}

export interface AdminGeoPreviewRow {
  at: string
  actor: string | null
  claimedUsername: string | null
  role: string | null
  host: string | null
  source: 'local' | 'live'
  outcome: string
  geoStatus: string
  precision: 'COUNTRY_REGION' | 'COUNTRY_ONLY' | null
  countryCode: string | null
  countryName: string | null
  regionName: string | null
  regionLabel: string | null
}

export interface AdminGeoExportPreview {
  ok: true
  exportToken: string
  expiresAt: string
  totalRows: number
  totalMatched: number
  capped: boolean
  range: { from: string; to: string }
  precision: string
  retentionDays: number
  accuracyNote: string
  previewRows: AdminGeoPreviewRow[]
}

export interface TotpStatus {
  enabled: boolean
  recoveryRemaining: number
}

export interface TotpSetupPayload {
  secret: string
  otpauthUri: string
  qrMatrix: boolean[][]
}

export interface OpenRouterFreeStatus {
  configured: boolean
  usingSharedKey: boolean
  model: string
  callsToday: number
  dailyLimit: number
  userCallsToday: number
  userDailyLimit: number
  /** Contributor allowance or, for AdminBao, the shared pool remaining for contributors. Zero while paused. */
  remainingToday: number
  circuitTripped: boolean
  circuitReason: string | null
  lastModel: string | null
  problem: string | null
  liveWarning: boolean
  isLiveFreeMode: boolean
  warning: { en: string; vi: string }
}

export interface BankSync {
  state: 'synced' | 'syncing' | 'offline' | 'conflict'
  pending: number
  conflicts: number
  revision: string
  lastSync?: string | null
  affected?: string[]
  latestConflict?: string
}

export interface Overview {
  bankSync?: BankSync
  /** The AI studio chat is available (local demo). */
  studio?: boolean
  livePublish?: boolean
  contentMode: 'PUBLISHED' | 'REHEARSAL'; readAt: string; total: number
  counts: Partial<Record<Section, Record<string, number>>>; /** Where imports go and what Publish approves: the test pool, or the practice pool before one exists. */
  importTaxonomyId: string | null
  jobs: { available: boolean; running: string | null }; canRefresh: boolean
  generation: { configured: boolean; model: string | null; providers: GenerationProvider[] }
  /** The public site: the Bank can be viewed, nothing can be changed. */
  readOnly: boolean
  liveAdminEnabled?: boolean
  role?: AdminRole
  username?: string
  displayName?: string
  permissions?: SubAdminPermissions
  totpEnabled?: boolean
  /** Jev's status on the local demo; never sent by the public site. */
  jev?: JevStatus
  /** OpenRouter Free provider status & live-web warning contract. */
  openRouterFree?: OpenRouterFreeStatus
  /** Live-web reload metadata when DEMO_LIVE_ADMIN_ENABLED=true. */
  pendingLiveReload?: { count: number; lastChangedAt: string | null }
  activeExamSessions?: number
  traffic?: { enabled: boolean; activeDevices: number; maxActiveDevices: number | null; waitingRoomHits: number }
  feedbackNewCount?: number
  /** Owner-only audit write status. */
  auditWriteStatus?: AuditWriteStatus
  /** Owner-only health strip fields; each key is present only where the demo can measure it. */
  health?: {
    pendingLiveReload?: { count: number; lastChangedAt: string | null }
    unrecheckedLivePublishes?: number
    freeAiRemainingToday?: number
    lastBackupAt?: string | null
    activeStudentSessions?: number
    auditWriteFailures?: number
  }
  /** The newest Bank change and whether its pre-change backup can still restore it (owner only). */
  historyUndo?: { at: string; action: string; backup: string | null; backupExists: boolean } | null
}

export interface GenerationProvider { id: string; label: string; available: boolean }

export interface JobResult { expected?: string; ok: boolean; code?: string; exitCode?: number; output: string; confirmation: string | null }

export interface LivePublishBlocker {
  code: string
  message: string
}

export type TrafficSectionFilter = 'ALL' | 'MATH' | 'READING' | 'SCIENCE' | 'FULL'
export type TrafficPracticeModeFilter =
  | 'ALL'
  | 'FULL_SIMULATION'
  | 'SECTION_PRACTICE'
  | 'NUMERIC_PRACTICE'
  | 'TOPIC_PRACTICE'
  | 'STANDARD_PRACTICE'
export type TrafficSourceFilter = 'auto' | 'local' | 'live'
export type TrafficDataStatus = 'OK' | 'MISSING' | 'SHED' | 'PARTIAL' | 'BEFORE_COLLECTION' | 'FUTURE'

export interface TrafficCohort {
  started: number | null
  submitted: number | null
  timedOut: number | null
  invalidated: number | null
  pending: number | null
}

export interface TrafficSummaryCounts {
  reservations: number | null
  starts: number | null
  submissions: number | null
  timeouts: number | null
  cancellations: number | null
  invalidations: number | null
  peakConcurrent: number | null
  waitingRoomHits: number | null
  cohort: TrafficCohort
  dataStatus: TrafficDataStatus
  missingHours: number
  shedHours: number
  uncollectedHours: number
}

export interface TrafficCalendarDay {
  date: string
  starts: number | null
  reservations: number | null
  submissions: number | null
  timeouts: number | null
  cancellations: number | null
  invalidations: number | null
  peakConcurrent: number | null
  waitingRoomHits: number | null
  cohort: TrafficCohort
  dataStatus: TrafficDataStatus
  gapHours: number
  shedHours: number
}

export interface TrafficHourRow {
  hour: number
  hourUtc: string
  label: string
  reservations: number | null
  starts: number | null
  submissions: number | null
  timeouts: number | null
  cancellations: number | null
  invalidations: number | null
  peakConcurrent: number | null
  waitingRoomHits: number | null
  cohort: TrafficCohort
  dataStatus: TrafficDataStatus
  shedCount: number
}

export interface TrafficQuietHour {
  hour: number
  label: string
  peakConcurrent: number
  starts: number
}

export interface TrafficComparisonWindow {
  from: string
  to: string
  starts: number | null
  submissions: number | null
  timeouts: number | null
  peakConcurrent: number | null
  waitingRoomHits: number | null
  dataStatus: TrafficDataStatus
  previous: {
    from: string
    to: string
    starts: number | null
    submissions: number | null
    timeouts: number | null
    peakConcurrent: number | null
    waitingRoomHits: number | null
    dataStatus: TrafficDataStatus
  }
  deltas: {
    starts: number | null
    submissions: number | null
    timeouts: number | null
    peakConcurrent: number | null
  }
}

export interface TrafficGap {
  fromHourUtc: string
  toHourUtc: string
  status: 'MISSING' | 'SHED'
  shedCount: number
  reason: string
}

export interface TrafficReport {
  schemaVersion: string
  source: 'live' | 'local'
  timezone: string
  generatedAt: string
  lastRefreshAt: string
  collectionStartedAt: string
  reporting: {
    enabled: boolean
    excludedRehearsal: boolean
    degraded: boolean
    stale: boolean
    staleReason: string | null
    shedEvents: number
    writeFailures: number
    eventRetentionDays: number
    hourlyRetentionMonths: number
    waitingRoomMeasured: boolean
    openAttemptsNote: string
  }
  filters: {
    from: string
    to: string
    day: string
    section: TrafficSectionFilter
    practiceMode: TrafficPracticeModeFilter
  }
  totals: TrafficSummaryCounts
  comparisons: {
    last7Days: TrafficComparisonWindow
    last30Days: TrafficComparisonWindow
  }
  calendar: TrafficCalendarDay[]
  dayDetail: {
    date: string
    totals: TrafficSummaryCounts
    hours: TrafficHourRow[]
    quietHours: TrafficQuietHour[]
  }
  gaps: TrafficGap[]
}

export interface TrafficQueryFilters {
  from?: string
  to?: string
  day?: string
  section?: TrafficSectionFilter
  practiceMode?: TrafficPracticeModeFilter
  source?: TrafficSourceFilter
}

export interface LivePublishStatus {
  target?: { sshTarget: string; origin: string; bankPath: string; valid: boolean; error: string | null } | null
  live?: { release: string; commit: string | null } | null
  planned?: { commit: string | null; release: string | null; codeChanged: boolean | null } | null
  lastPublish?: { release: string; at: string; result: string } | null
  authority?: {
    mode: 'shared' | 'standalone' | 'conflict' | 'unknown'
    localMode: string
    remoteMode: string
    localMarkerPresent: boolean
    remoteMarkerPresent: boolean | null
    remoteSocketPresent: boolean | null
    consistent: boolean
    reason: string | null
  } | null
  sync?: {
    lastRefreshAt: string | null
    pendingQueue: number
    conflicts: number
    affected: string[]
    revision: string | null
    localGeneration: number | null
    remoteGeneration: number | null
    stale: boolean
    reason: string | null
  } | null
  backup?: {
    available: boolean
    latestName: string | null
    latestAt: string | null
    ageSeconds: number | null
    maxAgeSeconds: number | null
    stale: boolean
    reason: string | null
  } | null
  activity?: {
    available: boolean
    reliable: boolean
    activeAttempts: number | null
    reservations: number | null
    ungradedJobs: number | null
    totalActive: number | null
    maintenanceState: string | null
    measuredAt: string | null
    persistentServingDb: boolean
    source: string | null
    reason: string | null
  } | null
  restartImpact?: {
    mode: string
    bankReplaced: boolean
    restartsService: boolean
    clearsGuestAttempts: boolean
    summary: string
  } | null
  blockers?: LivePublishBlocker[]
  canPublish?: boolean
  statusError?: string | null
  job: { state: 'running' | 'succeeded' | 'failed'; lines: string[] } | null
  confirmation: string
  warning: string
}

export const loadLivePublish = (refresh = false) => call<LivePublishStatus>('/api/admin/live/status' + (refresh ? '?refresh=1' : ''))
export const startLivePublish = (mode: 'check' | 'publish', confirm?: string) =>
  call<{ started: true }>('/api/admin/live/publish', { method: 'POST', body: { mode, confirm } })

export type QuestionAction = 'PUBLISH' | 'WITHHOLD' | 'RESTORE' | 'MOVE'

export class AdminError extends Error {
  constructor(message: string, public code: string, public status: number) { super(message) }
}

let csrf = ''

async function call<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? 'GET'
  const headers: Record<string, string> = { accept: 'application/json' }
  if (method === 'POST') { headers['content-type'] = 'application/json'; if (csrf) headers['x-admin-csrf'] = csrf }
  let response: Response
  try {
    response = await fetch(path.startsWith('/') ? path : `/local/admin/${path}`, { method, headers, credentials: 'same-origin', cache: 'no-store',
      ...(method === 'POST' ? { body: JSON.stringify(init.body ?? {}) } : {}) })
  } catch {
    throw new AdminError('The demo server is not reachable.', 'NETWORK', 0)
  }
  const data = await response.json().catch(() => null) as any
  if (!response.ok) {
    const code = typeof data?.error === 'string' ? data.error : 'REQUEST_FAILED'
    const message = typeof data?.message === 'string' ? data.message
      : response.status === 404 ? 'The admin page exists only on the local demo (npm start on this computer).'
      : code === 'ROLE_FORBIDDEN' ? 'You do not have permission for this action.'
      : response.status === 401 || response.status === 403 ? 'Your admin session ended. Sign in again.' : `Request failed (${code}).`
    throw new AdminError(message, code, response.status)
  }
  return data as T
}

export async function adminSession(): Promise<AdminSessionInfo> {
  const data = await call<AdminSessionInfo>('session')
  csrf = data.csrf ?? ''
  return data
}

export async function adminLogin(username: string, password: string, totpCode?: string): Promise<AdminSessionInfo> {
  const data = await call<AdminSessionInfo>('login', {
    method: 'POST',
    body: { username, password, ...(totpCode ? { totpCode } : {}) },
  })
  csrf = data.csrf ?? ''
  return data
}

export async function adminLogout(): Promise<void> {
  try { await call('logout', { method: 'POST' }) } finally { csrf = '' }
}

export const loadAccounts = () => call<{ accounts: SubAdminAccount[]; defaultPermissions: SubAdminPermissions }>('accounts')
export const createAccount = (payload: { username: string; displayName?: string; password: string; permissions?: Partial<SubAdminPermissions> }) =>
  call<{ account: SubAdminAccount }>('accounts/create', { method: 'POST', body: payload })
export const updateAccount = (payload: { username: string; displayName?: string; permissions?: Partial<SubAdminPermissions> }) =>
  call<{ account: SubAdminAccount }>('accounts/update', { method: 'POST', body: payload })
export const setAccountActive = (username: string, active: boolean) =>
  call<{ account: SubAdminAccount }>(active ? 'accounts/enable' : 'accounts/disable', { method: 'POST', body: { username } })
export const resetAccountPassword = (username: string, password: string) =>
  call<{ account: SubAdminAccount }>('accounts/reset-password', { method: 'POST', body: { username, password } })

export const loadTotpStatus = () => call<TotpStatus>('security/totp')
export const beginTotpSetup = () => call<TotpSetupPayload>('security/totp/setup', { method: 'POST' })
export const verifyTotpSetup = (code: string) => call<{ enabled: true; recoveryCodes: string[] }>('security/totp/verify', { method: 'POST', body: { code } })
export const disableTotp = (password: string) => call<{ enabled: false }>('security/totp/disable', { method: 'POST', body: { password } })

export const loadAdminSessions = () => call<{ items: AdminActiveSession[] }>('sessions')
export const revokeAdminSession = (id: string) => call<{ ok: true; revoked: number }>('sessions/revoke', { method: 'POST', body: { id } })
export async function revokeAllAdminSessions(keepCurrent = false): Promise<{ ok: true; revoked: number; signedOut: boolean }> {
  const res = await call<{ ok: true; revoked: number; signedOut: boolean }>('sessions/revoke-all', { method: 'POST', body: { keepCurrent } })
  if (res.signedOut) csrf = ''
  return res
}
export function buildAuditQueryParams(filters: AuditQueryFilters = {}): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.limit !== undefined) params.set('limit', String(filters.limit))
  if (filters.account?.trim()) params.set('account', filters.account.trim())
  if (filters.identityType && filters.identityType !== 'all') params.set('identityType', filters.identityType)
  if (filters.outcome?.trim()) params.set('outcome', filters.outcome.trim())
  if (filters.action?.trim()) params.set('action', filters.action.trim())
  if (filters.category && filters.category !== 'all') params.set('category', filters.category)
  if (filters.source && filters.source !== 'all') params.set('source', filters.source)
  if (filters.host?.trim()) params.set('host', filters.host.trim())
  if (filters.from?.trim()) params.set('from', filters.from.trim())
  if (filters.to?.trim()) params.set('to', filters.to.trim())
  return params
}

export const loadAuditLog = (limitOrFilters: number | AuditQueryFilters = 100) => {
  const filters: AuditQueryFilters = typeof limitOrFilters === 'number'
    ? { limit: limitOrFilters }
    : limitOrFilters
  const qs = buildAuditQueryParams({ limit: 100, ...filters }).toString()
  return call<AdminAuditResponse>(`audit${qs ? `?${qs}` : ''}`)
}

export const loadAdminGeoStatus = () => call<AdminGeoStatus>('audit/geo-status')

export const previewAdminGeoExport = (payload: {
  password: string
  totpCode?: string
  from?: string
  to?: string
  account?: string
  outcome?: string
  source?: AuditSourceFilter
}) => call<AdminGeoExportPreview>('audit/geo-export/preview', { method: 'POST', body: payload })

export async function downloadAdminGeoExport(exportToken: string): Promise<{ filename: string; csv: string }> {
  const headers: Record<string, string> = { accept: 'text/csv', 'content-type': 'application/json' }
  if (csrf) headers['x-admin-csrf'] = csrf
  const response = await fetch('/local/admin/audit/geo-export/download', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
    body: JSON.stringify({ exportToken, confirm: true }),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new AdminError(body.message || body.error || `HTTP ${response.status}`, body.error || `HTTP_${response.status}`, response.status)
  }
  const cd = response.headers.get('content-disposition') ?? ''
  const match = /filename="([^"]+)"/.exec(cd)
  return { filename: match?.[1] ?? 'admin-login-geo.csv', csv: await response.text() }
}

/** Undo the newest Bank change by restoring the backup taken right before it. */
export const undoLatestChange = (backup: string) => call<{ ok: boolean }>('history/undo-latest', { method: 'POST', body: { backup } })

/** Undo an older single-question change through its reverse action. */
export const undoReverseChange = (payload: { versionId: string; action: string; fromSection?: string; ofAt?: string }) =>
  call<JobResult>('history/undo-reverse', { method: 'POST', body: payload })

export const loadBankSync = () => call<BankSync>('overview?sync=1')
export const loadOverview = () => call<Overview>('overview')
export const loadQuestions = () => call<{ readAt: string; items: QuestionSummary[] }>('questions')
export const loadQuestion = (id: string) => call<QuestionDetail>(`question?id=${encodeURIComponent(id)}`)
export const adminImageUrl = (assetVersionId: string) => `/local/admin/image?id=${encodeURIComponent(assetVersionId)}`
export const changeQuestion = (options: { versionId: string; action: QuestionAction; section?: Section; reason?: string; expected?: string; confirm?: string }) =>
  call<JobResult>('question/change', { method: 'POST', body: options })
export const bulkChangeQuestions = (options: {
  versionIds: string[]; action: 'PUBLISH' | 'WITHHOLD' | 'RESTORE'; reason?: string; keepOneOfTwins?: boolean; expected?: string; confirm?: string
}) => call<JobResult>('questions/bulk-change', { method: 'POST', body: options })
export const recheckQuestion = (versionId: string) =>
  call<{ ok: true }>('question/recheck', { method: 'POST', body: { versionId } })
export const applyLiveChanges = () => call<{ reloading: true; scheduled?: boolean }>('live-apply', { method: 'POST', body: {} })
export const refreshBank = (acknowledge?: string) => call<Overview>('refresh', { method: 'POST', body: { acknowledge } })

export const submitDraft = (payload: {
  sessionId?: string
  messageId?: string
  document?: Record<string, any>
  imageAttachment?: { name: string; base64: string } | null
}) => call<{ ok: true; batchId?: string; versionIds?: string[]; session?: StudioSession }>('drafts/submit', { method: 'POST', body: payload })

export type FeedbackStatus = 'NEW' | 'REVIEWED' | 'RESOLVED'
export type FeedbackScope = 'in_exam' | 'post_review' | 'general'
export type FeedbackPriority = 'low' | 'medium' | 'high'

export interface AdminFeedbackItem {
  id: string
  at: string
  scope: FeedbackScope
  choices: string[]
  priority: FeedbackPriority
  note: string | null
  status: FeedbackStatus
  section: Section | null
  questionRef: {
    versionId: string | null
    displayId: string | null
    preview: string | null
    ordinal: number | null
    apiVersion: string | null
  } | null
  reviewedBy: string | null
  reviewedAt: string | null
}

export interface AdminFeedbackResponse {
  items: AdminFeedbackItem[]
  counts: { total: number; NEW: number; REVIEWED: number; RESOLVED: number }
}

export const loadFeedback = (filters: { status?: string; priority?: string; scope?: string } = {}) => {
  const params = new URLSearchParams()
  if (filters.status) params.set('status', filters.status)
  if (filters.priority) params.set('priority', filters.priority)
  if (filters.scope) params.set('scope', filters.scope)
  const qs = params.toString()
  return call<AdminFeedbackResponse>(`feedback${qs ? `?${qs}` : ''}`)
}

export function buildTrafficQueryParams(filters: TrafficQueryFilters & { granularity?: 'daily' | 'hourly' } = {}): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  if (filters.day) params.set('day', filters.day)
  if (filters.section && filters.section !== 'ALL') params.set('section', filters.section)
  if (filters.practiceMode && filters.practiceMode !== 'ALL') params.set('practiceMode', filters.practiceMode)
  if (filters.source && filters.source !== 'auto') params.set('source', filters.source)
  if (filters.granularity) params.set('granularity', filters.granularity)
  return params
}

export const loadTrafficReport = (filters: TrafficQueryFilters = {}) => {
  const qs = buildTrafficQueryParams(filters).toString()
  return call<TrafficReport>(`traffic${qs ? `?${qs}` : ''}`)
}

export const trafficCsvUrl = (filters: TrafficQueryFilters & { granularity: 'daily' | 'hourly' }) => {
  const qs = buildTrafficQueryParams(filters).toString()
  return `/local/admin/traffic.csv${qs ? `?${qs}` : ''}`
}

export const updateFeedbackStatus = (id: string, status: FeedbackStatus) =>
  call<{ ok: true; item: AdminFeedbackItem }>('feedback/status', { method: 'POST', body: { id, status } })


// ---------------------------------------------------------------- AI studio

export interface AgentModel { id: string; label: string; efforts: string[] }
export interface AgentProvider {
  id: string; label: string; available: boolean; models: AgentModel[]; note: string | null
  abilities: { images: boolean; files: boolean; web: boolean; figures: boolean }
}
export interface AgentSetting { provider: string; model: string; effort: string }
export interface StudioSettings {
  section: Section; writer: AgentSetting | null; reviewer: AgentSetting | null; web: boolean; bankExamples: boolean; autoPublish: boolean
  questionTypes?: 'MIX' | 'CHOICE'
  /** Plan each batch from what the Bank is missing (default on). */
  gapFill?: boolean
  /** Two difficulty raters decide each new question's level (default on). */
  rateDifficulty?: boolean
}
export interface Review { verdict: 'PASS' | 'FIX' | 'REJECT'; myAnswer: string | null; issues: string[]; reviewer?: string }
export interface QuestionRating {
  status: 'DECIDED' | 'NEEDS_OWNER' | 'NEEDS_THIRD' | 'PENDING'; level: Level | null; confidence: string | null
  /** Who decided the level: the raters (with Jev as the tie-breaker) or a single decision model. */
  decidedBy?: 'ensemble' | 'jev' | 'decider'
  raters: StudioRater[]
  jev?: JevRating | null
}
export interface BatchQuestion {
  id: string; type: string; difficulty: string | null; topic: string | null; passageRef: string | null; preview: string; review: Review | null
  rating?: QuestionRating | null; skill?: string | null
  /** The writer's own label, kept when a decided level replaced `difficulty`; null or absent where none was kept. */
  writerLevel?: string | null
}
export interface StudioBatch {
  messageId: string; batchId: string; kind: 'CREATE' | 'TRANSCRIBE'; section: Section; status: 'READY' | 'SAVED' | 'PUBLISHED' | 'REPLACED'
  questions: BatchQuestion[]; passages: Record<string, { title: string | null; preview: string; words: number }>; figures: string[]
  dropped: { id: string; reason: string }[]; rounds: number; reviewed: boolean; reviewNote: string | null; autoNote?: string
  document: { passages?: any[]; questions: any[] }; versionIds?: string[]; heldBack?: string[]; publishedCount?: number; publishedAt?: string
  /** The batch plan (null for a transcription) and the accepted batch's types and levels. */
  plan?: BatchPlan | null; planActual?: { types: Record<string, number>; levels: Record<string, number> } | null
  /** Thinking demand: assigned passage blueprints, lint problems left after the fix round, first-sentence paragraphs per passage. */
  blueprints?: string[]; lint?: { questionId: string | null; code: string; message: string }[]; paragraphAudit?: Record<string, number> | null; ratingNote?: string | null
  /** Why Jev did not rate this batch (off, budget reached, key refused, failures); null when it rated. */
  jevNote?: string | null
  /** True when generated or reviewed using the free OpenRouter tier. */
  generatedViaFreeApi?: boolean
  modelUsed?: string
}
export type Level = 'EASY' | 'MEDIUM' | 'HARD'
export interface BatchPlan {
  types: Record<string, number>; levels: Record<string, number>; slots: { type: string; level: Level }[]
  gaps: { type: string; level: Level; deficit: number }[]; gapFill: boolean
}
export type LevelCounts = Record<Level, number>
export interface SectionCoverage {
  section: Section; served: number; rated: number; unrated: Record<string, number>; pending: number
  cells: Record<string, LevelCounts>; pendingCells: Record<string, LevelCounts>; targets: Record<string, LevelCounts>; deficits: Record<string, LevelCounts>
  targetTotal: number; testsOfStock: number; testsTarget: number
  passageSets: { have: number; total: number; target: number } | null
  plan: BatchPlan & { size: number }; request: string
  /** Served questions per handbook topic, and served questions without a topic label (older servers omit both). */
  topics?: { code: string; name: string; served: number }[]; unlabelled?: number
}
export interface Coverage { readAt: string | null; sections: SectionCoverage[] }
export interface DraftReview {
  section: Section; status: 'READY' | 'PUBLISHED'; publishedCount?: number; heldBack?: string[]
  items: { versionId: string; displayId: string; stimulusVersionId: string | null; preview: string; review: Review }[]
}
export interface StudioMessage {
  id: string; role: 'user' | 'assistant' | 'notice'; at: string; text: string; author?: string
  attachments?: { name: string; kind: 'image' | 'pdf' | 'text'; bytes: number }[]
  batch?: StudioBatch; draftReview?: DraftReview
  fill?: boolean
  tone?: 'info' | 'error'; actions?: ('retry' | 'settings' | 'publish' | 'fix')[]; fix?: string; messageId?: string
}
export interface StudioTurn { id: string; kind: string; stage: string; note: string; startedAt: string; steps: { at: string; stage: string; note: string }[] }
export interface StudioSession { id: string; title: string; createdAt: string; updatedAt: string; settings: StudioSettings; turn: StudioTurn | null; messages: StudioMessage[] }
export interface StudioSummary { id: string; title: string; section: Section; updatedAt: string; working: boolean; messages: number }

export const loadAgents = (fresh = false) => call<AgentProvider[]>(`ai/catalog${fresh ? '?fresh=1' : ''}`)
export const loadChats = () => call<StudioSummary[]>('ai/sessions')
export const loadChat = (id: string) => call<StudioSession>(`ai/session?id=${encodeURIComponent(id)}`)
export const createChat = (settings: Partial<StudioSettings>) => call<StudioSession>('ai/session/create', { method: 'POST', body: { settings } })
export const updateChat = (id: string, settings: Partial<StudioSettings>) => call<StudioSession>('ai/session/settings', { method: 'POST', body: { id, settings } })
export const deleteChat = (id: string) => call<{ ok: true }>('ai/session/delete', { method: 'POST', body: { id } })
export const sendChat = (id: string, text: string, attachments: { name: string; base64: string }[]) =>
  call<StudioSession>('ai/session/send', { method: 'POST', body: { id, text, attachments } })
export const retryChat = (id: string) => call<StudioSession>('ai/session/retry', { method: 'POST', body: { id } })
export const stopChat = (id: string) => call<StudioSession>('ai/session/stop', { method: 'POST', body: { id } })
export const publishBatch = (id: string, messageId: string, draftsOnly = false) =>
  call<StudioSession>('ai/session/publish', { method: 'POST', body: { id, messageId, draftsOnly } })
export const editStudioQuestion = (id: string, messageId: string, questionId: string, patch: Record<string, any>) =>
  call<StudioSession>('ai/session/edit-question', { method: 'POST', body: { id, messageId, questionId, patch } })
export const loadCoverage = () => call<Coverage>('coverage')

/** One section of an original paper: ordinals still without a usable question, substitutes and its publication. */
export interface PaperSectionStatus {
  code: string
  name: string
  section: Section
  questionCount: number
  gaps: number[]
  substitutes: number
  /** Filled slots whose question can no longer be served (withdrawn or changed since). */
  unusable: number[]
  offeringId: string | null
  publishedAt: string | null
}
/** An open full test the owner put together; students do not see it while a section in `missing` is not published. */
export interface FullTestStatus {
  id: string
  name: string
  papers: Record<Section, { code: string; name: string }>
  missing: Section[]
  createdAt: string
}
export const loadPapers = () => call<{ readAt: string; papers: PaperSectionStatus[]; fullTests?: FullTestStatus[] }>('papers')
export type FullTestActionRequest = { confirm?: string } & (
  | { kind: 'add'; name: string; math: string; reading: string; science: string }
  | { kind: 'remove'; id: string; reason: string })
export const fullTestAction = (options: FullTestActionRequest) => call<JobResult>('full-tests/action', { method: 'POST', body: options })
export type PaperActionKind = 'fill' | 'publish' | 'withdraw'
export interface PaperActionRequest {
  kind: PaperActionKind
  paper: string
  section: Section
  ordinal?: number
  /** For fill: a version id, a Q-… id or an exchange id of an approved question. */
  question?: string
  reason?: string
  confirm?: string
}
export const paperAction = (options: PaperActionRequest) =>
  call<JobResult & { versionId?: string | null }>('papers/action', { method: 'POST', body: options })
/** Run `batches` gap-planned batches one after another in a chat. */
export const fillChat = (id: string, batches: number) => call<StudioSession>('ai/session/fill', { method: 'POST', body: { id, batches } })
export const reviewDrafts = (id: string, section: Section, limit: number) =>
  call<StudioSession>('ai/session/review-drafts', { method: 'POST', body: { id, section, limit } })
export const studioFileUrl = (session: string, kind: 'figure' | 'attachment', owner: string, name: string) =>
  `/local/admin/ai/file?session=${encodeURIComponent(session)}&kind=${kind}&owner=${encodeURIComponent(owner)}&name=${encodeURIComponent(name)}`
