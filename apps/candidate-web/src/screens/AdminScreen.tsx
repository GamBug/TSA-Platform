import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ADMIN_STATES, AdminError, adminImageUrl, adminLogin, adminLogout, adminSession, applyLiveChanges, bulkChangeQuestions,
  changeQuestion, difficultyLine, loadBankSync, loadOverview, loadQuestion, loadQuestions, recheckQuestion, refreshBank, SECTIONS,
  type AdminSessionInfo, type AdminState, type EffectiveDifficulty, type JobResult, type Overview, type QuestionAction,
  type QuestionDetail, type QuestionSummary, type Section, type StudioRating,
} from '@/api/admin'
import { ContentBlocks, TextWithMath } from '@/content/ContentBlocks'
import { AccountsPanel } from './AccountsPanel'
import { AiStudio, type StudioDraft } from './AiStudio'
import { CoveragePanel } from './CoveragePanel'
import { PapersPanel } from './PapersPanel'
import { FeedbackPanel } from './FeedbackPanel'
import { PublishLivePanel } from './PublishLivePanel'
import { buttonClass, Notice } from '@/ui/Shell'
import type { ContentBlock } from '@/api/types'
import {
  IconCalendar, IconChart, IconChevronLeft, IconChevronRight, IconClock, IconGlobe, IconList, IconMessage, IconPaperclip, IconRefresh, IconSearch, IconShield, IconSignOut, IconSpark, IconUsers, IconX,
} from '@/admin/AdminIcons'

const TrafficPanel = lazy(() => import('./TrafficPanel').then((m) => ({ default: m.TrafficPanel })))
import {
  ADMIN_COPY, ADMIN_INTERACTION_LABELS, ADMIN_SECTION_LABELS, ADMIN_STATE_LABELS, FREE_API_WARNING_TEXT, useAdminLang,
  type AdminLang,
  AdminLangContext,
} from '@/admin/admin-i18n'
import { DifficultyBadge, LEVELS, LevelWord, levelOf, percent, raterName } from '@/admin/DifficultyBadge'
import { SECTION_DOT } from '@/admin/SectionChip'
import { Pagination } from '@/admin/Pagination'
import { filterQuestions } from '@/admin/question-filters'
import { formatBankAnswerLines, stepQuestionId } from '@/admin/question-labels'
import { StateBadge } from '@/admin/StateBadge'
import { ConfirmModal, publishCheck, type ConfirmModalState } from '@/admin/ConfirmModal'
import { HistoryView } from '@/admin/HistoryView'
import { useAdminDensity } from '@/admin/admin-density'

// The owner's & contributor's admin workbench. On desktop (lg+), the page itself scrolls (about three screen heights
// for the question list): the list flows in the page up to a 300dvh cap, the detail pane stays pinned beside it with
// its own scroll, and the other tabs grow the page. Defaults to Vietnamese with an EN toggle.

const messageOf = (error: unknown) => (error as AdminError)?.message || 'The request did not complete.'
const sessionLost = (error: unknown) => {
  const err = error as AdminError
  return err?.status === 401 || (err?.status === 403 && err?.code !== 'ROLE_FORBIDDEN')
}
const fieldClass = 'h-9 px-2 text-xs sm:text-[13px] bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink'
const selectClass = `${fieldClass} admin-select w-full min-w-0 truncate`
const STATES = ADMIN_STATES

/** A copy of content blocks whose images show their library code as a caption, so a figure can be found by its code. */
function labelImages(blocks: ContentBlock[] | null | undefined, codes: Record<string, string>): ContentBlock[] | null | undefined {
  if (!blocks) return blocks
  return blocks.map((block) => block.type === 'image' && codes[block.assetVersionId]
    ? { ...block, caption: [codes[block.assetVersionId], block.caption].filter(Boolean).join(' · ') } : block)
}

type NavTab = 'questions' | 'coverage' | 'papers' | 'ai' | 'feedback' | 'live' | 'history'
type WorkspaceView = NavTab | 'accounts' | 'traffic'

const TAB_ICONS: Record<NavTab, typeof IconList> = {
  questions: IconList,
  coverage: IconChart,
  papers: IconPaperclip,
  ai: IconSpark,
  feedback: IconMessage,
  live: IconGlobe,
  history: IconClock,
}

export function AdminScreen() {
  const { lang, toggleLang } = useAdminLang()
  const c = ADMIN_COPY[lang]
  const [state, setState] = useState<'loading' | 'login' | 'in'>('loading')
  const [sessionInfo, setSessionInfo] = useState<AdminSessionInfo | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => {
    document.title = lang === 'vi' ? 'Luyện thi TSA · Quản trị' : 'TSA Practice · Admin'
  }, [lang])
  useEffect(() => {
    adminSession().then((info) => {
      setSessionInfo(info.authenticated ? info : null)
      setState(info.authenticated ? 'in' : 'login')
    }, (error) => { setMessage(messageOf(error)); setState('login') })
  }, [])
  const lost = useCallback((text?: string) => {
    setSessionInfo(null); setMessage(text ?? c.sessionEndedMsg); setState('login')
  }, [c.sessionEndedMsg])
  if (state === 'loading') {
    return <main lang={lang} className="flex-1 px-8 py-16 text-center text-sm text-ink-secondary" role="status">{c.openingAdmin}</main>
  }
  if (state === 'login') {
    return (
      <AdminLogin
        lang={lang}
        onToggleLang={toggleLang}
        message={message}
        onSignedIn={(info) => { setSessionInfo(info); setMessage(null); setState('in') }}
      />
    )
  }
  return (
    <AdminWorkspace
      lang={lang}
      onToggleLang={toggleLang}
      initialSession={sessionInfo}
      onSessionLost={lost}
      onSignedOut={() => { setSessionInfo(null); setMessage(c.signedOutMsg); setState('login') }}
    />
  )
}

function AdminLogin({ lang, onToggleLang, message, onSignedIn }: {
  lang: AdminLang; onToggleLang: () => void; message: string | null; onSignedIn: (info: AdminSessionInfo) => void
}) {
  const c = ADMIN_COPY[lang]
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [needsTotp, setNeedsTotp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true); setError(null)
    try {
      const info = await adminLogin(username, password, needsTotp ? totpCode : undefined)
      setPassword(''); setTotpCode(''); setNeedsTotp(false)
      onSignedIn(info)
    } catch (failure) {
      const adminErr = failure as AdminError
      if (adminErr?.code === 'TOTP_REQUIRED' || adminErr?.code === 'INVALID_TOTP') setNeedsTotp(true)
      setError(messageOf(failure))
    } finally { setBusy(false) }
  }
  return (
    <main lang={lang} className="flex-1 min-h-0 overflow-y-auto grid place-items-center px-4 py-8 sm:py-12">
      <section aria-labelledby="admin-sign-in-title"
        className="w-full max-w-[420px] border border-rule-strong rounded-[6px] bg-paper-sheet px-6 py-7 sm:px-7 sm:py-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-ink text-paper-sheet shrink-0"><IconShield size={18} /></span>
            <span className="grid leading-tight">
              <span className="font-display text-lg font-bold text-ink tracking-tight">TSA Practice</span>
              <span className="text-xs font-medium text-ink-secondary">{c.workbenchSub}</span>
            </span>
          </div>
          <button type="button" onClick={onToggleLang} data-testid="admin-lang-toggle" title={c.langToggleTitle}
            className="px-2.5 h-8 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper text-ink hover:border-ink cursor-pointer">
            {c.langToggleLabel}
          </button>
        </div>
        <h1 id="admin-sign-in-title" className="mt-6 font-display text-[28px] leading-[1.12] font-semibold text-ink">{c.signInTitle}</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{c.signInHint}</p>
        <p className="mt-3 border border-rule border-l-[3px] border-l-ochre bg-ochre-wash rounded-[4px] px-3 py-2 text-[13px] leading-snug text-ink" data-testid="admin-login-note">
          {c.signInPublicNote}
        </p>
        {(error || message) && <div className="mt-4"><Notice tone={error ? 'error' : 'info'} testId="admin-login-message">{error ?? message}</Notice></div>}
        <form onSubmit={submit} className="mt-5 grid gap-3.5" data-testid="admin-login">
          <label className="grid gap-1 text-sm font-semibold">{c.username}
            <input className="min-h-[42px] px-3 text-sm bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink w-full"
              autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} data-testid="admin-username" required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">{c.password}
            <input className="min-h-[42px] px-3 text-sm bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink w-full"
              type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="admin-password" required />
          </label>
          {needsTotp && (
            <label className="grid gap-1 text-sm font-semibold">{c.totpPrompt}
              <input className="min-h-[42px] px-3 text-sm font-mono bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink w-full"
                autoComplete="one-time-code" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} data-testid="admin-totp" required autoFocus />
            </label>
          )}
          <button type="submit" disabled={busy} className={`${buttonClass.ink} w-full mt-1`} data-testid="admin-submit">{busy ? c.signingIn : c.signInBtn}</button>
        </form>
      </section>
    </main>
  )
}

function AdminWorkspace({ lang, onToggleLang, initialSession, onSessionLost, onSignedOut }: {
  lang: AdminLang; onToggleLang: () => void; initialSession: AdminSessionInfo | null; onSessionLost: (text?: string) => void; onSignedOut: () => void
}) {
  const c = ADMIN_COPY[lang]
  const number = useMemo(() => new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US'), [lang])
  const { density, toggleDensity } = useAdminDensity()
  const [tab, setTab] = useState<WorkspaceView>('questions')
  const [overview, setOverview] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [bankVersion, setBankVersion] = useState(0)
  const [draft, setDraft] = useState<StudioDraft | null>(null)
  const [showStatus, setShowStatus] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [sectionFilter, setSectionFilter] = useState<'' | Section>('')
  const [jumpVersionId, setJumpVersionId] = useState<string | null>(null)
  const [liveReloading, setLiveReloading] = useState(false)
  const [liveApplyConfirm, setLiveApplyConfirm] = useState<ConfirmModalState | null>(null)

  const fail = useCallback((failure: unknown) => { if (sessionLost(failure)) onSessionLost(); else setError(messageOf(failure)) }, [onSessionLost])
  const reloadOverview = useCallback(async () => {
    try { setOverview(await loadOverview()) } catch (failure) { fail(failure) }
  }, [fail])
  useEffect(() => { void reloadOverview() }, [reloadOverview])

  const role = overview?.role ?? initialSession?.role ?? (initialSession?.username === 'AdminBao' ? 'OWNER' : null)
  const isOwner = role === 'OWNER'
  const permissions = overview?.permissions ?? initialSession?.permissions
  const username = overview?.username ?? initialSession?.username ?? 'AdminBao'
  const writable = overview !== null && !overview.readOnly
  const hasWritableBank = Boolean(overview?.jobs.available || overview?.liveAdminEnabled)
  const canViewBank = isOwner || permissions?.canViewBank !== false
  const canUseAi = isOwner || (permissions?.canUseAiStudio === true && overview?.studio === true)
  const canViewFeedback = writable && (isOwner || permissions?.canViewFeedback === true)
  const tabs: NavTab[] = [
    ...(canViewBank ? ['questions' as const] : []),
    ...(writable && isOwner ? ['coverage' as const] : []),
    ...(writable && isOwner ? ['papers' as const] : []),
    ...(writable && canUseAi ? ['ai' as const] : []),
    ...(canViewFeedback ? ['feedback' as const] : []),
    ...(writable && isOwner && overview?.livePublish ? ['live' as const] : []),
    ...(writable && isOwner ? ['history' as const] : []),
  ]
  // Accounts and security are managed on the local PC only; the live web does not offer them.
  const canManageAccounts = writable && isOwner && !overview?.liveAdminEnabled
  const canViewTraffic = isOwner
  const canViewHistory = isOwner && overview !== null
  const activeTab: WorkspaceView = tab === 'accounts' && canManageAccounts
    ? 'accounts'
    : tab === 'traffic' && canViewTraffic
      ? 'traffic'
      : tab === 'history' && canViewHistory
        ? 'history'
        : (tabs.includes(tab as NavTab) ? tab : (tabs[0] ?? 'questions'))

  const open = (next: WorkspaceView) => { setError(null); setTab(next) }
  const toStudio = (next: StudioDraft) => { setDraft(next); open('ai') }
  const bankChanged = useCallback(async () => { await reloadOverview(); setBankVersion((value) => value + 1) }, [reloadOverview])
  const sync = overview?.bankSync
  useEffect(() => {
    if (sync?.revision === undefined) return
    let stopped = false
    let timer: number
    async function poll() {
      try {
        const current = await loadBankSync()
        if (stopped) return
        if (current.revision !== sync?.revision) await bankChanged()
        else setOverview((old) => old && { ...old, bankSync: current })
      } catch (reason) {
        if (!stopped && sessionLost(reason)) fail(reason)
        else if (!stopped) setOverview((old) => old?.bankSync ? { ...old, bankSync: { ...old.bankSync, state: 'offline' } } : old)
      } finally {
        if (!stopped) timer = window.setTimeout(poll, 3000)
      }
    }
    timer = window.setTimeout(poll, 3000)
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [sync?.revision, bankChanged, fail])
  const syncLabels = lang === 'vi'
    ? { synced: 'Đã đồng bộ', syncing: 'Đang đồng bộ', offline: 'Mất kết nối', conflict: 'Cần kiểm tra' }
    : { synced: 'Synced', syncing: 'Syncing', offline: 'Offline', conflict: 'Review changes' }
  const refresh = async (acknowledge?: string) => {
    setRefreshing(true); setError(null)
    try { await refreshBank(acknowledge); await bankChanged() } catch (failure) { fail(failure) } finally { setRefreshing(false) }
  }
  const signOut = async () => { try { await adminLogout() } catch { /* the session ends either way */ } onSignedOut() }
  const pickSection = (section: Section) => {
    setSectionFilter((current) => (activeTab === 'questions' && current === section ? '' : section))
    if (activeTab !== 'questions') open('questions')
  }
  const triggerLiveApply = () => {
    const changes = overview?.pendingLiveReload?.count ?? 0
    const activeStudents = overview?.activeExamSessions ?? 0
    setLiveApplyConfirm({
      title: c.liveApplyBtn,
      body: c.liveApplyModalBody(changes, activeStudents),
      confirmLabel: c.liveApplyBtn,
      check: publishCheck(true, false),
      many: changes > 1,
      onConfirm: async () => {
        setLiveReloading(true)
        try {
          await applyLiveChanges()
          setLiveApplyConfirm(null)
          window.setTimeout(() => {
            void reloadOverview().finally(() => setLiveReloading(false))
          }, 3000)
        } catch (failure) {
          setLiveReloading(false)
          setLiveApplyConfirm(null)
          fail(failure)
        }
      },
    })
  }
  const toolButton = 'inline-flex items-center gap-1.5 px-2 h-7 text-xs font-semibold border rounded-[4px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

  return (
    <main lang={lang} className="flex-1 min-h-0 flex flex-col px-4 sm:px-6 pt-2 pb-3 w-full max-w-[1680px] mx-auto" data-testid="admin-workspace" data-density={density}>
      <nav aria-label={lang === 'vi' ? 'Các mục quản trị' : 'Admin sections'} className="shrink-0 flex flex-wrap items-center gap-1 border-b border-rule-strong">
        {/* Phones scroll the tabs sideways in one row instead of stacking them above the content. */}
        <div className="flex items-center gap-1 max-w-full overflow-x-auto admin-scroll sm:flex-wrap sm:overflow-visible">
        {tabs.map((key) => {
          const Icon = TAB_ICONS[key]
          return (
            <button key={key} type="button" aria-pressed={activeTab === key} data-testid={`admin-tab-${key}`} onClick={() => open(key)}
              className={`-mb-px shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[34px] text-[13px] font-semibold border-b-2 cursor-pointer transition-colors ${activeTab === key ? 'border-pen-red text-ink' : 'border-transparent text-ink-secondary hover:text-ink hover:border-rule-strong'}`}>
              <Icon size={14} />{c.tabs[key]}
              {key === 'questions' && overview && <span className="tabular-figures text-xs font-normal text-ink-secondary">{number.format(overview.total)}</span>}
              {key === 'feedback' && (overview?.feedbackNewCount ?? 0) > 0 && (
                <span data-testid="admin-feedback-badge"
                  className="tabular-figures px-1.5 py-0.5 text-xs font-bold rounded-full bg-pen-red text-paper-sheet leading-none">
                  {overview?.feedbackNewCount}
                </span>
              )}
            </button>
          )
        })}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1.5 py-1">
          {canViewTraffic && (
            <button
              type="button"
              onClick={() => open(activeTab === 'traffic' ? (tabs[0] ?? 'questions') : 'traffic')}
              aria-pressed={activeTab === 'traffic'}
              data-testid="admin-traffic-button"
              className={`${toolButton} ${activeTab === 'traffic' ? 'bg-ink text-paper-sheet border-ink' : 'text-ink bg-paper-sheet border-rule-strong hover:border-ink'}`}
            >
              <IconCalendar size={13} />{lang === 'vi' ? 'Lưu lượng' : 'Traffic'}
            </button>
          )}
          {overview?.readOnly && canViewHistory && (
            <button
              type="button"
              onClick={() => open(activeTab === 'history' ? (tabs[0] ?? 'questions') : 'history')}
              aria-pressed={activeTab === 'history'}
              data-testid="admin-history-button"
              className={`${toolButton} ${activeTab === 'history' ? 'bg-ink text-paper-sheet border-ink' : 'text-ink bg-paper-sheet border-rule-strong hover:border-ink'}`}
            >
              <IconClock size={13} />{lang === 'vi' ? 'Nhật ký truy cập' : 'Access history'}
            </button>
          )}
          {sync && (
            <button type="button" data-testid="bank-sync" onClick={() => setShowStatus(true)}
              className={`inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${sync.state === 'synced' ? 'text-ink-green' : sync.state === 'syncing' ? 'text-ochre-text' : 'text-pen-red'}`}>
              <span aria-hidden="true">●</span>{syncLabels[sync.state]}{sync.pending + sync.conflicts > 0 ? ` (${sync.pending + sync.conflicts})` : ''}
            </button>
          )}
          {writable && isOwner && overview.liveAdminEnabled && (overview.pendingLiveReload?.count ?? 0) > 0 && (
            <button type="button" onClick={triggerLiveApply} disabled={liveReloading} data-testid="admin-live-apply-btn"
              title={c.liveApplyTitle} className={`${toolButton} bg-pen-red text-paper-sheet border-pen-red hover:bg-pen-red-hover`}>
              {liveReloading ? c.liveApplyReloading : `${c.liveApplyBtn} (${overview.pendingLiveReload?.count})`}
            </button>
          )}
          {!overview?.readOnly && (
            <button type="button" data-testid="admin-status-toggle" aria-controls="admin-status" aria-expanded={showStatus}
              onClick={() => setShowStatus(!showStatus)} className={`${toolButton} border-rule-strong hover:border-ink`}>
              <IconShield size={14} />{lang === 'vi' ? 'Hệ thống' : 'System'} {showStatus ? '▴' : '▾'}
            </button>
          )}
          <button type="button" onClick={toggleDensity} aria-pressed={density === 'compact'} data-testid="admin-density-toggle"
            title={lang === 'vi' ? 'Bảng gọn: dòng thấp hơn để thấy nhiều dòng hơn' : 'Compact tables: shorter rows, more of them on screen'}
            className={`${toolButton} ${density === 'compact' ? 'bg-ink text-paper-sheet border-ink' : 'text-ink bg-paper-sheet border-rule-strong hover:border-ink'}`}>
            {lang === 'vi' ? 'Gọn' : 'Compact'}
          </button>
          <button type="button" onClick={onToggleLang} data-testid="admin-lang-toggle" title={c.langToggleTitle}
            className={`${toolButton} text-ink bg-paper-sheet border-rule-strong hover:border-ink`}>
            {c.langToggleLabel}
          </button>
          <button type="button" onClick={signOut} data-testid="admin-logout"
            className={`${toolButton} text-pen-red border-pen-red/60 bg-paper-sheet hover:bg-pen-red-wash hover:border-pen-red`}>
            <IconSignOut size={13} />{c.signOut} · {username}
          </button>
        </div>
      </nav>
      <header id="admin-status" hidden={!showStatus && !overview?.readOnly} className="[&[hidden]]:hidden border-b border-rule bg-paper-sheet p-2 shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-x-4 gap-y-1.5">
        <div className="min-w-0 flex-1 grid gap-0.5">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
            <h1 className="font-display text-lg leading-tight font-semibold text-ink tracking-tight">{c.adminTitle}</h1>
            <span data-testid="admin-role-pill"
              className={`text-xs font-semibold px-1.5 py-px rounded-[3px] border ${isOwner ? 'border-ink/30 bg-paper-recessed text-ink' : 'border-ochre/60 bg-ochre-wash text-ink'}`}>
              {isOwner ? c.ownerRole : c.contributorRole}
            </span>
            {overview && (
              <p className="text-xs text-ink-secondary tabular-figures" data-testid="admin-overview">
                {number.format(overview.total)} {c.versionsCount} · {overview.contentMode === 'REHEARSAL' ? c.rehearsalContent : c.realBank} · {c.readAtPrefix} {new Date(overview.readAt).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')}
                {overview.readOnly ? ` · ${c.viewOnlyPublic}` : ''}
              </p>
            )}
          </div>
          {sync && (
            <p className="text-xs text-ink-secondary" role="status">
              {lang === 'vi' ? 'Chờ gửi' : 'Pending'} {sync.pending} · {lang === 'vi' ? 'Xung đột' : 'Conflicts'} {sync.conflicts}
              {sync.lastSync && ` · ${new Date(sync.lastSync).toLocaleString()}`}
              {sync.affected?.length ? ` · ${sync.affected.join(', ')}` : ''}
              {sync.conflicts > 0 && (lang === 'vi' ? ' · Yêu cầu được giữ trên máy. Xem lại kho đề trước khi thử lại.' : ' · Requests retained on this PC. Review the Bank before retrying.')}
              {isOwner && sync.latestConflict && <button type="button" disabled={refreshing} className="ml-2 underline cursor-pointer"
                onClick={() => refresh(sync.latestConflict)}>{lang === 'vi' ? 'Đã xem xung đột mới nhất' : 'Mark latest conflict reviewed'}</button>}
            </p>
          )}
          {isOwner && (overview?.traffic || (overview?.health && Object.values(overview.health).some((value) => value !== undefined))) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-medium text-ink-secondary tabular-figures">
              {overview?.traffic && (
                <span data-testid="admin-traffic-strip">
                  {c.trafficLabel}: <strong className="text-ink">{number.format(overview.traffic.activeDevices)}
                  {overview.traffic.maxActiveDevices !== null ? `/${number.format(overview.traffic.maxActiveDevices)}` : ''}</strong> {c.trafficDevicesUnit}
                  {overview.traffic.waitingRoomHits > 0 ? ` · ${number.format(overview.traffic.waitingRoomHits)} ${c.trafficWaitingHits}` : ''}
                </span>
              )}
              {overview?.health && Object.values(overview.health).some((value) => value !== undefined) && (
                <span className="inline-flex flex-wrap gap-x-3 gap-y-0.5" data-testid="admin-health-strip">
                  {overview.health.pendingLiveReload !== undefined && (
                    <span>{c.healthPendingReload}: <strong className="text-ink">{overview.health.pendingLiveReload.count}</strong></span>
                  )}
                  {overview.health.unrecheckedLivePublishes !== undefined && (
                    <span>{c.healthUnrechecked}: <strong className="text-ink">{number.format(overview.health.unrecheckedLivePublishes)}</strong></span>
                  )}
                  {overview.health.lastBackupAt !== undefined && (
                    <span>{c.healthLastBackup}:{' '}
                      <strong className="text-ink">{overview.health.lastBackupAt
                        ? new Date(overview.health.lastBackupAt).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')
                        : c.healthNoBackup}</strong>
                    </span>
                  )}
                  {overview.health.activeStudentSessions !== undefined && (
                    <span>{c.healthActiveSessions}: <strong className="text-ink">{number.format(overview.health.activeStudentSessions)}</strong></span>
                  )}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="shrink-0 flex flex-wrap items-center gap-1.5">
          {writable && isOwner && overview.canRefresh && (
            <button type="button" onClick={() => refresh()} disabled={refreshing} data-testid="admin-refresh"
              className={`${toolButton} text-ink bg-paper-sheet border-rule-strong hover:border-ink`}>
              <IconRefresh size={13} className={refreshing ? 'animate-spin' : ''} />{refreshing ? c.rereading : c.rereadBank}
            </button>
          )}
          {canManageAccounts && (
            <button type="button" onClick={() => open(activeTab === 'accounts' ? (tabs[0] ?? 'questions') : 'accounts')}
              aria-pressed={activeTab === 'accounts'} data-testid="admin-accounts-button"
              className={`${toolButton} ${activeTab === 'accounts' ? 'bg-ink text-paper-sheet border-ink' : 'text-ink bg-paper-sheet border-rule-strong hover:border-ink'}`}>
              <IconUsers size={13} />{c.accountsSecurity}
            </button>
          )}
        </div>
      </header>

      {/* The AI studio shows this warning itself, above its conversation. */}
      {overview?.openRouterFree?.liveWarning && activeTab !== 'ai' && (
        <div className="shrink-0 mt-2 border border-ochre bg-ochre-wash rounded-[4px] px-3 py-1.5 text-xs text-ink" data-testid="admin-free-api-banner">
          {FREE_API_WARNING_TEXT[lang]}
        </div>
      )}

      {overview && (activeTab === 'questions' || (activeTab === 'coverage' && showStatus)) && canViewBank && (
        <SectionStats lang={lang} overview={overview} activeSection={activeTab === 'questions' ? sectionFilter : ''} onSelectSection={pickSection} />
      )}

      {isOwner && (overview?.auditWriteStatus?.failedCount ?? 0) > 0 && activeTab !== 'history' && (
        <div className="shrink-0 mt-2">
          <Notice tone="error" testId="admin-audit-write-banner">
            {lang === 'vi'
              ? `Cảnh báo: Ghi nhật ký bảo mật thất bại ${overview?.auditWriteStatus?.failedCount} lần. Mở mục Lịch sử để kiểm tra.`
              : `Warning: Audit log write failed ${overview?.auditWriteStatus?.failedCount} time(s). Open History to inspect.`}
          </Notice>
        </div>
      )}

      {error && <div className="shrink-0 mt-3"><Notice tone="error">{error}</Notice></div>}

      <div className="mt-2.5 flex-1 min-h-0 flex flex-col">
        {activeTab === 'questions' && canViewBank && (
          <QuestionsTab
            lang={lang}
            bankVersion={bankVersion}
            canChange={isOwner && overview?.jobs.available === true && !overview.readOnly}
            liveAdminEnabled={Boolean(overview?.liveAdminEnabled || sync)}
            hideAnswerKeys={!isOwner && permissions?.canViewAnswerKeys === false}
            section={sectionFilter}
            jumpVersionId={jumpVersionId}
            onJumpHandled={() => setJumpVersionId(null)}
            onSectionChange={setSectionFilter}
            onError={fail}
            onBankChanged={bankChanged}
          />
        )}
        {activeTab === 'questions' && !canViewBank && (
          <Notice tone="info">{c.bankSearchDisabled}</Notice>
        )}
        {activeTab === 'coverage' && writable && isOwner && (
          <div className="flex-1 admin-scroll pr-0.5">
            <CoveragePanel lang={lang} bankVersion={bankVersion} onError={fail} onFill={(section, request) => toStudio({ section, text: request })}
              onQueue={(section, batches) => toStudio({ section, batches })} />
          </div>
        )}
        {activeTab === 'papers' && writable && isOwner && (
          <div className="flex-1 admin-scroll pr-0.5">
            <PapersPanel lang={lang} onError={fail} onBankChanged={bankChanged}
              canChange={writable && overview?.jobs.available === true}
              onWrite={writable && canUseAi && overview?.studio ? (section, request) => toStudio({ section, text: request }) : undefined} />
          </div>
        )}
        {activeTab === 'ai' && writable && canUseAi && (overview?.studio
          ? <AdminLangContext.Provider value={lang}><AiStudio lang={lang} overview={overview} onError={fail} onBankChanged={bankChanged} draft={draft} onDraftUsed={() => setDraft(null)} onShowCoverage={() => open('coverage')} /></AdminLangContext.Provider>
          : <Notice tone="info" testId="admin-ai-unavailable">{lang === 'vi' ? 'Công cụ AI không khả dụng trên bản thử nghiệm này.' : 'The AI studio is not available in this demo.'}</Notice>)}
        {activeTab === 'feedback' && canViewFeedback && (
          <div className="flex-1 admin-scroll pr-0.5">
            <FeedbackPanel
              lang={lang}
              isOwner={isOwner}
              canViewBank={canViewBank}
              onError={fail}
              onOpenQuestion={(versionId) => {
                setSectionFilter('')
                setJumpVersionId(versionId)
                open('questions')
              }}
              onStatusChanged={reloadOverview}
            />
          </div>
        )}
        {activeTab === 'live' && writable && isOwner && overview?.livePublish && (
          <div className="flex-1 admin-scroll">
            <PublishLivePanel lang={lang} onError={fail} onOpenTraffic={() => open('traffic')} />
          </div>
        )}
        {activeTab === 'traffic' && canViewTraffic && (
          <div className="flex-1 admin-scroll pr-0.5">
            <Suspense fallback={<p role="status" className="text-sm text-ink-secondary py-6">{lang === 'vi' ? 'Đang tải lịch lưu lượng…' : 'Loading traffic calendar…'}</p>}>
              <TrafficPanel
                lang={lang}
                hasLiveChannel={Boolean(overview?.bankSync && !overview?.liveAdminEnabled && !overview?.readOnly)}
                canOpenReleasePreview={Boolean(writable && isOwner && overview?.livePublish)}
                onOpenReleasePreview={() => open('live')}
                onError={fail}
              />
            </Suspense>
          </div>
        )}
        {activeTab === 'accounts' && canManageAccounts && (
          <div className="flex-1 admin-scroll pr-0.5">
            <AccountsPanel lang={lang} onError={fail} onSignedOut={onSignedOut} />
          </div>
        )}
        {activeTab === 'history' && isOwner && overview && (
          <HistoryView lang={lang} overview={overview} onChanged={bankChanged} onError={fail} />
        )}
      </div>

      {liveApplyConfirm && (
        <ConfirmModal lang={lang} modal={liveApplyConfirm} busy={liveReloading} onClose={() => setLiveApplyConfirm(null)} />
      )}
    </main>
  )
}

const STATE_COLORS: Record<AdminState, string> = {
  DRAFT: 'text-ochre-text',
  APPROVED: 'text-ink-green',
  QUARANTINED: 'text-pen-red',
}

/** Single-row hairline section summary strip; clicking a section filters All questions to that subject. */
function SectionStats({ lang, overview, activeSection, onSelectSection }: {
  lang: AdminLang; overview: Overview; activeSection: '' | Section; onSelectSection: (section: Section) => void
}) {
  const number = useMemo(() => new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US'), [lang])
  const sectionLabels = ADMIN_SECTION_LABELS[lang]
  const stateLabels = ADMIN_STATE_LABELS[lang]
  const states = STATES.filter((stateName) => SECTIONS.some((section) => overview.counts[section]?.[stateName]))
  if (states.length === 0) return null
  return (
    <ul className="shrink-0 mt-2 grid grid-cols-1 sm:grid-cols-3 border border-rule-strong rounded-[6px] bg-paper-sheet divide-y sm:divide-y-0 sm:divide-x divide-rule overflow-hidden"
      aria-label={lang === 'vi' ? 'Số phiên bản câu hỏi theo phần thi' : 'Question versions per section'} data-testid="admin-counts">
      {SECTIONS.map((section) => {
        const counts = overview.counts[section] ?? {}
        const total = states.reduce((sum, stateName) => sum + (counts[stateName] ?? 0), 0)
        const active = activeSection === section
        return (
          <li key={section} data-testid={`admin-count-${section}`}>
            <button type="button" onClick={() => onSelectSection(section)} aria-pressed={active}
              className={`w-full flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-3 py-1.5 text-left cursor-pointer transition-colors ${active ? 'bg-ochre-wash/75' : 'hover:bg-paper'}`}>
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                <span className={`w-2 h-2 rounded-full shrink-0 ${SECTION_DOT[section]}`} aria-hidden="true" />
                <span>{sectionLabels[section]}</span>
                <span className="tabular-figures font-semibold text-ink">{number.format(total)}</span>
              </span>
              <span className="flex flex-wrap items-center gap-x-2.5 text-xs tabular-figures">
                {states.map((stateName) => (
                  <span key={stateName} className={STATE_COLORS[stateName]}>
                    {number.format(counts[stateName] ?? 0)} {stateLabels[stateName].toLowerCase()}
                  </span>
                ))}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

// ---------------------------------------------------------------- All questions

const QuestionListRow = React.memo(function QuestionListRow({
  lang, item, selected, checked, showCheckbox, onSelect, onToggleCheck,
}: {
  lang: AdminLang; item: QuestionSummary; selected: boolean; checked: boolean; showCheckbox: boolean
  onSelect: (versionId: string) => void; onToggleCheck: (versionId: string) => void
}) {
  const c = ADMIN_COPY[lang]
  const sectionLabels = ADMIN_SECTION_LABELS[lang]
  const interactionLabels = ADMIN_INTERACTION_LABELS[lang]
  return (
    <li className={`flex items-stretch border-l-[3px] transition-colors ${selected ? 'bg-ochre-wash/65 border-l-pen-red' : 'border-l-transparent hover:bg-paper'}`}>
      {showCheckbox && (
        <label className="flex items-center pl-2.5 pr-1 cursor-pointer shrink-0">
          <input type="checkbox" checked={checked} onChange={() => onToggleCheck(item.versionId)} data-testid="admin-select-question"
            aria-label={`Select ${item.displayId}`} />
        </label>
      )}
      <button type="button" onClick={() => onSelect(item.versionId)} aria-current={selected ? 'true' : undefined}
        data-testid="admin-question-item" data-version-id={item.versionId}
        className="admin-list-row flex-1 min-w-0 text-left px-3 py-2 cursor-pointer">
        <span className="flex items-center justify-between gap-2 min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 text-xs text-ink-secondary">
            <span className="font-mono text-[11.5px] font-semibold text-ink" data-testid="admin-question-id">{item.displayId}</span>
            <StateBadge lang={lang} state={item.state} eligible={item.eligible} variant="plain" />
            <span>{sectionLabels[item.section]}</span>
            <span>{interactionLabels[item.interactionType] ?? item.interactionType}</span>
            {item.author && <span className="text-ink-muted">· {item.author}</span>}
            {!item.hasKey && <span className="font-semibold text-pen-red">{c.noKeyBadge}</span>}
            {item.hasExplanation === false && <span className="font-semibold text-ochre-text">! expl</span>}
            {item.aiReview && (
              <span className={item.aiReview === 'PASS' ? 'font-medium text-ink-green' : 'font-semibold text-pen-red'} data-testid="admin-ai-review">
                {item.aiReview === 'PASS' ? 'AI ✓' : `AI: ${item.aiReview}`}
              </span>
            )}
            {item.liveTag?.needsRecheck && (
              <span className="font-semibold text-pen-red" data-testid="admin-live-tag"
                title={`${item.liveTag.action} · ${item.liveTag.username} · ${new Date(item.liveTag.at).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')}`}>
                {c.liveRecheckBadge}
              </span>
            )}
          </span>
          <span className="shrink-0"><DifficultyBadge lang={lang} difficulty={item.difficulty} /></span>
        </span>
        <span lang={item.preview ? 'vi' : undefined} data-testid="admin-question-preview" className="mt-1 text-[13.5px] leading-[1.45] text-ink line-clamp-2">
          {item.preview ? <TextWithMath text={item.preview} /> : c.noText}
        </span>
      </button>
    </li>
  )
})

function QuestionsTab({ lang, bankVersion, canChange, liveAdminEnabled, hideAnswerKeys, section, jumpVersionId, onJumpHandled, onSectionChange, onError, onBankChanged }: {
  lang: AdminLang; bankVersion: number; canChange: boolean; liveAdminEnabled: boolean; hideAnswerKeys: boolean
  section: '' | Section; jumpVersionId: string | null; onJumpHandled: () => void; onSectionChange: (section: '' | Section) => void
  onError: (error: unknown) => void; onBankChanged: () => Promise<void>
}) {
  const c = ADMIN_COPY[lang]
  const sectionLabels = ADMIN_SECTION_LABELS[lang]
  const stateLabels = ADMIN_STATE_LABELS[lang]
  const interactionLabels = ADMIN_INTERACTION_LABELS[lang]
  const number = useMemo(() => new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US'), [lang])
  const [items, setItems] = useState<QuestionSummary[] | null>(null)
  const [stateName, setStateName] = useState('')
  const [level, setLevel] = useState('')
  const [type, setType] = useState('')
  const [search, setSearch] = useState('')
  const [missingExplanation, setMissingExplanation] = useState(false)
  const [liveRecheckOnly, setLiveRecheckOnly] = useState(false)
  const [authorOrBatch, setAuthorOrBatch] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(50)
  const [selected, setSelected] = useState<string | null>(null)
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set())
  const [bulkReason, setBulkReason] = useState('')
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkConfirm, setBulkConfirm] = useState<ConfirmModalState | null>(null)
  const [bulkResult, setBulkResult] = useState<JobResult | null>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => { loadQuestions().then((data) => setItems(data.items), onError) }, [onError, bankVersion])
  const types = useMemo(() => [...new Set((items ?? []).map((item) => item.interactionType))].sort(), [items])
  const filtered = useMemo(
    () => filterQuestions(items ?? [], { section, stateName, level, type, search, missingExplanation, authorOrBatch, liveNeedsRecheck: liveRecheckOnly }),
    [items, section, stateName, level, type, search, missingExplanation, authorOrBatch, liveRecheckOnly],
  )
  useEffect(() => { setPage(0) }, [section, stateName, level, type, search, missingExplanation, authorOrBatch, liveRecheckOnly])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages - 1)
  const shown = useMemo(() => filtered.slice(current * pageSize, current * pageSize + pageSize), [filtered, current, pageSize])
  const filtering = Boolean(section || stateName || level || type || search || missingExplanation || authorOrBatch || liveRecheckOnly)

  const goToPage = (next: number) => {
    setPage(next)
    listRef.current?.scrollTo({ top: 0 })
    if (listRef.current && listRef.current.getBoundingClientRect().top < 0) listRef.current.scrollIntoView({ block: 'start' })
  }
  const changePageSize = (size: number) => { setPage(Math.floor((current * pageSize) / size)); setPageSize(size); listRef.current?.scrollTo({ top: 0 }) }
  const clearFilters = () => { onSectionChange(''); setStateName(''); setLevel(''); setType(''); setSearch(''); setMissingExplanation(false); setAuthorOrBatch(''); setLiveRecheckOnly(false) }

  const toggleChecked = useCallback((versionId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev)
      if (next.has(versionId)) next.delete(versionId); else next.add(versionId)
      return next
    })
  }, [])
  const selectCurrentPage = () => setCheckedIds((prev) => {
    const next = new Set(prev)
    for (const row of shown) next.add(row.versionId)
    return next
  })

  const runBulk = (action: 'PUBLISH' | 'WITHHOLD') => {
    const versionIds = [...checkedIds]
    if (versionIds.length === 0) return
    const selectedItems = (items ?? []).filter((row) => checkedIds.has(row.versionId))
    const check = action === 'PUBLISH' ? publishCheck(liveAdminEnabled, selectedItems.some((row) => row.generatedViaFreeApi)) : null
    setBulkResult(null)
    setBulkConfirm({
      title: action === 'PUBLISH' ? c.bulkPublish : c.bulkWithhold,
      body: lang === 'vi'
        ? `${action === 'PUBLISH' ? 'Xuất bản' : 'Ẩn'} ${versionIds.length} câu hỏi đã chọn?`
        : `${action === 'PUBLISH' ? 'Publish' : 'Withhold'} ${versionIds.length} selected question version(s)?`,
      confirmLabel: c.confirmBtn,
      danger: action === 'WITHHOLD',
      check,
      many: versionIds.length > 1,
      onConfirm: async () => {
        setBulkBusy(true)
        try {
          const preview = await bulkChangeQuestions({
            versionIds,
            action,
            ...(action === 'WITHHOLD' ? { reason: bulkReason } : { keepOneOfTwins: true }),
          })
          if (!preview.ok || !preview.confirmation) {
            setBulkResult(preview)
            setBulkConfirm(null)
            return
          }
          const done = await bulkChangeQuestions({
            versionIds,
            action,
            ...(action === 'WITHHOLD' ? { reason: bulkReason } : { keepOneOfTwins: true }),
            confirm: preview.confirmation, expected: preview.expected,
          })
          setBulkResult(done)
          setBulkConfirm(null)
          if (done.ok) {
            setCheckedIds(new Set())
            setBulkReason('')
            await onBankChanged()
          }
        } catch (failure) {
          setBulkConfirm(null)
          onError(failure)
        } finally {
          setBulkBusy(false)
        }
      },
    })
  }

  const focusRow = useCallback((versionId: string, focus = false) => {
    const button = listRef.current?.querySelector<HTMLButtonElement>(`[data-version-id="${CSS.escape(versionId)}"]`)
    button?.scrollIntoView({ block: 'nearest' })
    if (focus) button?.focus()
  }, [])

  const selectAndReveal = useCallback((versionId: string) => {
    setSelected(versionId)
    focusRow(versionId, false)
  }, [focusRow])

  useEffect(() => {
    if (!jumpVersionId || !items) return
    const idx = items.findIndex((item) => item.versionId === jumpVersionId)
    if (idx < 0) {
      onJumpHandled()
      return
    }
    onSectionChange('')
    setStateName('')
    setLevel('')
    setType('')
    setSearch('')
    setMissingExplanation(false)
    setAuthorOrBatch('')
    setLiveRecheckOnly(false)
    setPage(Math.floor(idx / pageSize))
    setSelected(jumpVersionId)
    onJumpHandled()
    const id = jumpVersionId
    window.requestAnimationFrame(() => focusRow(id, false))
  }, [focusRow, items, jumpVersionId, onJumpHandled, onSectionChange, pageSize])

  const prevId = useMemo(() => stepQuestionId(shown, selected, -1), [shown, selected])
  const nextId = useMemo(() => stepQuestionId(shown, selected, 1), [shown, selected])
  const selectedIndex = useMemo(() => (selected ? shown.findIndex((item) => item.versionId === selected) : -1), [shown, selected])

  const onListKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    if (shown.length === 0) return
    event.preventDefault()
    if (!selected || selectedIndex === -1) {
      setSelected(shown[0].versionId)
      focusRow(shown[0].versionId, true)
      return
    }
    const target = stepQuestionId(shown, selected, event.key === 'ArrowDown' ? 1 : -1)
    if (target) {
      setSelected(target)
      focusRow(target, true)
    }
  }

  if (!items) return <p role="status" className="text-sm text-ink-secondary py-6">{c.loadingBank}</p>
  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(360px,0.92fr)_minmax(0,1.25fr)] gap-4 items-stretch lg:items-start">
      <section aria-label={lang === 'vi' ? 'Danh sách câu hỏi' : 'Question list'} className="min-w-0 flex flex-col border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden">
        <div className="shrink-0 p-2.5 border-b border-rule space-y-2">
          <div className="relative">
            <IconSearch size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-secondary" />
            <input aria-label="Search" placeholder={c.searchPlaceholder}
              className={`${fieldClass} w-full pl-8 pr-8`} value={search} onChange={(e) => setSearch(e.target.value)} data-testid="admin-search" />
            {search && (
              <button type="button" aria-label={c.clearSearch} onClick={() => setSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-ink-secondary hover:text-ink cursor-pointer rounded-[3px]">
                <IconX size={13} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-[1.18fr_0.94fr_0.94fr_0.94fr] gap-1.5">
            <select aria-label={c.section} className={selectClass} value={section} onChange={(e) => onSectionChange(e.target.value as Section | '')} data-testid="admin-filter-section">
              <option value="">{c.allSections}</option>{SECTIONS.map((value) => <option key={value} value={value}>{sectionLabels[value]}</option>)}
            </select>
            <select aria-label={lang === 'vi' ? 'Trạng thái' : 'State'} className={selectClass} value={stateName} onChange={(e) => setStateName(e.target.value)} data-testid="admin-filter-state">
              <option value="">{c.allStates}</option>{STATES.map((value) => <option key={value} value={value}>{stateLabels[value]}</option>)}
              <option value="AI_PASS">{c.aiPassedDrafts}</option>
            </select>
            <select aria-label={c.difficulty} className={selectClass} value={level} onChange={(e) => setLevel(e.target.value)} data-testid="admin-filter-difficulty">
              <option value="">{c.allLevels}</option>
              {LEVELS.map((value) => <option key={value} value={value}>{lang === 'vi' ? (value === 'EASY' ? 'Dễ' : value === 'MEDIUM' ? 'Trung bình' : 'Khó') : value}</option>)}
              <option value="UNRATED">{c.unrated}</option>
            </select>
            <select aria-label={c.type} className={selectClass} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">{c.allTypes}</option>{types.map((value) => <option key={value} value={value}>{interactionLabels[value] ?? value}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input type="text" value={authorOrBatch} onChange={(e) => setAuthorOrBatch(e.target.value)} placeholder={c.authorBatchPlaceholder}
              className="h-8 px-2 text-xs bg-paper text-ink border border-rule-strong rounded-[4px] min-w-[140px] flex-1" data-testid="admin-filter-author" />
            <label className="inline-flex items-center gap-1.5 text-xs text-ink cursor-pointer select-none">
              <input type="checkbox" checked={missingExplanation} onChange={(e) => setMissingExplanation(e.target.checked)} data-testid="admin-filter-missing-expl" />
              <span>{c.missingExplanationOnly}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-ink cursor-pointer select-none">
              <input type="checkbox" checked={liveRecheckOnly} onChange={(e) => setLiveRecheckOnly(e.target.checked)} data-testid="admin-filter-live-recheck" />
              <span>{c.liveRecheckFilter}</span>
            </label>
          </div>
          {canChange && (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-rule text-xs" data-testid="admin-bulk-bar">
              <button type="button" onClick={selectCurrentPage} className="px-2 py-1 border border-rule-strong rounded-[4px] bg-paper hover:border-ink cursor-pointer">
                {c.bulkSelectPage}
              </button>
              {checkedIds.size > 0 && (
                <>
                  <span className="font-semibold text-ink tabular-figures">{c.bulkSelectedCount}: {checkedIds.size}</span>
                  <button type="button" onClick={() => setCheckedIds(new Set())} className="text-ink-secondary hover:underline cursor-pointer">
                    {c.bulkClear}
                  </button>
                  <button type="button" onClick={() => runBulk('PUBLISH')} disabled={bulkBusy} data-testid="admin-bulk-publish"
                    className="px-2.5 py-1 font-semibold border border-ink-green bg-ink-green-wash text-ink-green rounded-[4px] cursor-pointer">
                    {c.bulkPublish}
                  </button>
                  <input type="text" value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} placeholder={c.bulkWithholdReasonPlaceholder}
                    className="h-7 px-2 text-xs bg-paper border border-rule-strong rounded-[4px] flex-1 min-w-[140px]" data-testid="admin-bulk-reason" />
                  <button type="button" onClick={() => runBulk('WITHHOLD')} disabled={bulkBusy || bulkReason.trim().length < 5} data-testid="admin-bulk-withhold"
                    className="px-2.5 py-1 font-semibold border border-pen-red/60 bg-pen-red-wash text-pen-red rounded-[4px] cursor-pointer disabled:opacity-50">
                    {c.bulkWithhold}
                  </button>
                </>
              )}
            </div>
          )}
          {bulkResult && <JobOutput lang={lang} result={bulkResult} testId="admin-bulk-output" />}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-ink-secondary tabular-figures" data-testid="admin-result-count">
                {lang === 'vi'
                  ? `${number.format(filtered.length)} / ${number.format(items.length)} ${c.versionsCount}`
                  : `${number.format(filtered.length)} of ${number.format(items.length)} versions`}
              </p>
              {filtering && (
                <button type="button" className="font-semibold text-pen-red hover:underline underline-offset-2 cursor-pointer" onClick={clearFilters} data-testid="admin-clear-filters">
                  {c.clearFilters}
                </button>
              )}
            </div>
            <span className="hidden lg:inline text-xs text-ink-muted">{c.keyboardHint}</span>
          </div>
        </div>

        {filtered.length > 0 && (
          <div className="hidden lg:block shrink-0 border-b border-rule bg-paper-recessed/45 px-3 py-2" data-testid="admin-top-pagination">
            <Pagination lang={lang} page={current} pageSize={pageSize} total={filtered.length} onPage={goToPage} onPageSize={changePageSize} testIdPrefix="top-" />
          </div>
        )}

        <ul ref={listRef} onKeyDown={onListKeyDown}
          className={`flex-1 min-h-0 overflow-y-auto admin-scroll divide-y divide-rule lg:flex-none ${pageSize > 50 ? 'lg:max-h-[300dvh]' : ''}`} data-testid="admin-question-list">
          {shown.map((item) => (
            <QuestionListRow
              key={item.versionId}
              lang={lang}
              item={item}
              selected={selected === item.versionId}
              checked={checkedIds.has(item.versionId)}
              showCheckbox={canChange}
              onSelect={setSelected}
              onToggleCheck={toggleChecked}
            />
          ))}
          {shown.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-ink-secondary space-y-2">
              <p>{c.noMatchingQuestions}</p>
              {filtering && <button type="button" className="text-xs font-semibold text-ink underline underline-offset-2 cursor-pointer" onClick={clearFilters}>{c.resetFilters}</button>}
            </li>
          )}
        </ul>

        {filtered.length > 0 && (
          <div className="shrink-0 border-t border-rule bg-paper-recessed/45 px-3 py-2">
            <Pagination lang={lang} page={current} pageSize={pageSize} total={filtered.length} onPage={goToPage} onPageSize={changePageSize} />
          </div>
        )}
      </section>

      <section aria-label={lang === 'vi' ? 'Câu hỏi' : 'Question'} className="min-w-0 flex flex-col border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden lg:sticky lg:top-2 lg:self-start lg:max-h-[calc(100dvh-1rem)]">
        {selected ? (
          <QuestionPanel
            key={selected}
            lang={lang}
            versionId={selected}
            bankVersion={bankVersion}
            canChange={canChange}
            liveAdminEnabled={liveAdminEnabled}
            hideAnswerKeys={hideAnswerKeys}
            position={selectedIndex >= 0 ? `${selectedIndex + 1} / ${shown.length}` : null}
            onPrev={prevId ? () => selectAndReveal(prevId) : undefined}
            onNext={nextId ? () => selectAndReveal(nextId) : undefined}
            onError={onError}
            onBankChanged={onBankChanged}
          />
        ) : (
          <div className="flex-1 grid place-items-center px-6 py-12 text-center text-ink-secondary">
            <div className="max-w-[34ch] space-y-2">
              <IconList size={22} className="mx-auto text-ink-muted" />
              <p className="text-sm font-semibold text-ink">{c.selectQuestionTitle}</p>
              <p className="text-xs leading-relaxed">{c.selectQuestionBody}</p>
            </div>
          </div>
        )}
      </section>

      {bulkConfirm && (
        <ConfirmModal lang={lang} modal={bulkConfirm} busy={bulkBusy} onClose={() => setBulkConfirm(null)} />
      )}
    </div>
  )
}

function QuestionActions({
  lang, detail, liveAdminEnabled, onError, onBankChanged,
}: {
  lang: AdminLang; detail: QuestionDetail; liveAdminEnabled: boolean; onError: (error: unknown) => void; onBankChanged: () => Promise<void>
}) {
  const c = ADMIN_COPY[lang]
  const sectionLabels = ADMIN_SECTION_LABELS[lang]
  const [busy, setBusy] = useState(false)
  const [rechecking, setRechecking] = useState(false)
  const [reason, setReason] = useState('')
  const [target, setTarget] = useState<Section>(SECTIONS.find((value) => value !== detail.section) ?? 'MATH')
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null)
  const [result, setResult] = useState<JobResult | null>(null)
  const active = detail.state === 'DRAFT' || detail.state === 'APPROVED'

  const actionTitle = (action: QuestionAction | string) => (
    action === 'GENERATE' ? (lang === 'vi' ? 'Tạo bản nháp bằng AI' : 'AI draft') : action === 'PUBLISH' ? c.publish : action === 'WITHHOLD' ? c.withhold : action === 'RESTORE' ? c.restore : c.move
  )

  const markRechecked = async () => {
    setRechecking(true)
    try {
      await recheckQuestion(detail.versionId)
      await onBankChanged()
    } catch (failure) { onError(failure) } finally { setRechecking(false) }
  }

  const beginAction = async (request: { action: QuestionAction; section?: Section; reason?: string }) => {
    setBusy(true); setResult(null)
    try {
      const outcome = await changeQuestion({ versionId: detail.versionId, ...request })
      if (!outcome.ok || !outcome.confirmation) {
        setResult(outcome)
        return
      }
      const phrase = outcome.confirmation
      const check = request.action === 'PUBLISH' ? publishCheck(liveAdminEnabled, detail.generatedViaFreeApi === true) : null
      setConfirmModal({
        title: `${c.confirmTitle}: ${actionTitle(request.action)}`,
        body: lang === 'vi'
          ? `Thực hiện "${actionTitle(request.action)}" cho câu hỏi ${detail.displayId}?`
          : `${actionTitle(request.action)} question ${detail.displayId}?`,
        confirmLabel: `${actionTitle(request.action)}`,
        danger: request.action === 'WITHHOLD',
        check,
        onConfirm: async () => {
          setBusy(true)
          try {
            const done = await changeQuestion({ versionId: detail.versionId, ...request, confirm: phrase, expected: outcome.expected })
            setResult(done)
            setConfirmModal(null)
            if (done.ok) await onBankChanged()
          } catch (failure) {
            setConfirmModal(null)
            onError(failure)
          } finally { setBusy(false) }
        },
      })
    } catch (failure) { onError(failure) } finally { setBusy(false) }
  }
  const smallAction = 'inline-flex items-center justify-center gap-1.5 px-3 h-9 text-xs font-semibold rounded-[4px] border cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

  return (
    <section className="border-y border-rule bg-paper-recessed/40 px-4 sm:px-5 py-3" aria-label={lang === 'vi' ? 'Đổi trạng thái hoặc phần thi' : 'Change status or section'} data-testid="admin-question-actions">
      {detail.liveTag && (
        <div className="mb-2.5 flex flex-wrap items-center gap-2 text-xs" data-testid="admin-live-tag-line">
          {detail.liveTag.needsRecheck ? (
            <>
              <span className="font-semibold text-pen-red">
                {lang === 'vi' ? 'Trên web' : 'On the web'}: {actionTitle(detail.liveTag.action)} · {detail.liveTag.username} ·{' '}
                {new Date(detail.liveTag.at).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')}
                {detail.liveTag.generatedViaFreeApi ? ` · ${c.liveTagFreeApi}` : ''}
              </span>
              <button type="button" onClick={() => void markRechecked()} disabled={rechecking} data-testid="admin-recheck-live"
                className="px-2.5 py-1 font-semibold border border-ink-green bg-ink-green-wash text-ink-green rounded-[4px] cursor-pointer disabled:opacity-50">
                {c.liveRecheckButton}
              </button>
            </>
          ) : (
            <span className="text-ink-secondary">
              {c.liveRecheckButton} · {detail.liveTag.recheckedBy ?? ''} ·{' '}
              {detail.liveTag.recheckedAt ? new Date(detail.liveTag.recheckedAt).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US') : ''}
            </span>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          {detail.state === 'DRAFT' && (
            <button type="button" className={`${smallAction} bg-paper-sheet text-ink border-rule-strong hover:border-ink`} disabled={busy}
              onClick={() => void beginAction({ action: 'PUBLISH' })} data-testid="admin-action-publish">{c.publish}</button>
          )}
          {detail.state === 'QUARANTINED' && (
            <button type="button" className={`${smallAction} bg-paper-sheet text-ink border-rule-strong hover:border-ink`} disabled={busy}
              onClick={() => void beginAction({ action: 'RESTORE' })} data-testid="admin-action-restore">{c.restore}</button>
          )}
          {active && (
            <div className="flex flex-wrap items-end gap-1.5">
              <label className="grid gap-1 text-xs font-semibold text-ink-secondary">{c.moveTo}
                <select className={`${fieldClass} admin-select`} value={target} onChange={(e) => setTarget(e.target.value as Section)} data-testid="admin-action-section">
                  {SECTIONS.filter((value) => value !== detail.section).map((value) => <option key={value} value={value}>{sectionLabels[value]}</option>)}
                </select>
              </label>
              <button type="button" className={`${smallAction} bg-paper-sheet text-ink border-rule-strong hover:border-ink`} disabled={busy}
                onClick={() => void beginAction({ action: 'MOVE', section: target })} data-testid="admin-action-move">{c.move}</button>
            </div>
          )}
        </div>
        {active && (
          <div className="flex flex-wrap items-end gap-1.5 flex-1 min-w-[220px] max-w-[420px]">
            <label className="grid gap-1 text-xs font-semibold text-ink-secondary flex-1 min-w-[140px]">{c.withholdReasonLabel}
              <input className={fieldClass} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500}
                placeholder={c.withholdReasonPlaceholder} data-testid="admin-action-reason" />
            </label>
            <button type="button" className={`${smallAction} bg-paper-sheet text-pen-red border-pen-red/50 hover:bg-pen-red-wash hover:border-pen-red`}
              disabled={busy || reason.trim().length < 5} onClick={() => void beginAction({ action: 'WITHHOLD', reason })} data-testid="admin-action-withhold">
              {c.withhold}
            </button>
          </div>
        )}
      </div>
      {busy && <p role="status" className="mt-2 text-xs text-ink-secondary">{c.workingWait}</p>}
      <JobOutput lang={lang} result={result} testId="admin-action-output" />
      {result?.ok && !confirmModal && <p className="mt-2 text-xs text-ink-secondary">{c.actionRestartHint}</p>}
      {confirmModal && <ConfirmModal lang={lang} modal={confirmModal} busy={busy} onClose={() => setConfirmModal(null)} />}
    </section>
  )
}

function JobOutput({ lang, result, testId }: { lang: AdminLang; result: JobResult | null; testId: string }) {
  if (!result) return null
  const c = ADMIN_COPY[lang]
  return (
    <div className="mt-2.5 space-y-1.5">
      <Notice tone={result.ok ? 'success' : 'error'}>
        {result.ok ? c.actionSuccess : `${lang === 'vi' ? 'Không thể hoàn thành' : 'Stopped'}${result.code ? ` (${result.code})` : ''}.`}
      </Notice>
      <details>
        <summary className="cursor-pointer text-xs text-ink-secondary hover:text-ink">{c.technicalLog}</summary>
        <pre className="mt-1.5 text-xs whitespace-pre-wrap bg-paper-sheet border border-rule rounded-[4px] p-2.5 max-h-[16rem] overflow-y-auto" data-testid={testId}>{result.output || '(no output)'}</pre>
      </details>
    </div>
  )
}

/** The detail's difficulty as the list shows it: a writer's label that the AI studio's raters decided counts as AI-rated. */
function detailDifficulty(detail: QuestionDetail): EffectiveDifficulty | null {
  const own = detail.effectiveDifficulty ?? null
  const studio = detail.studioRating
  if (own?.source === 'AUTHOR' && studio && levelOf(studio.level) && levelOf(studio.level) === levelOf(own.level)) {
    return { level: own.level, source: 'AI', confidence: studio.confidence ?? null }
  }
  return own
}

/** "Rated in the AI studio: HARD · Claude Sonnet MEDIUM · Gemini 4 Hydrogen HARD · Jev HARD 81%". */
function StudioRatingLine({ lang, rating }: { lang: AdminLang; rating: StudioRating }) {
  return (
    <p data-testid="admin-studio-rating">
      {lang === 'vi' ? 'Đánh giá AI:' : 'Rated in the AI studio:'} <LevelWord level={rating.level} />{rating.decidedBy === 'jev' ? ' (Jev decided alone)' : ''}
      {(rating.raters ?? []).map((rater, index) => (
        <React.Fragment key={`${rater.role ?? index}-${rater.rater}`}>
          {' · '}{raterName(rater)} <LevelWord level={rater.level} />{percent(rater.confidence) ? ` ${percent(rater.confidence)}` : ''}
        </React.Fragment>
      ))}
    </p>
  )
}

function QuestionPanel({ lang, versionId, bankVersion, canChange, liveAdminEnabled, hideAnswerKeys, position, onPrev, onNext, onError, onBankChanged }: {
  lang: AdminLang; versionId: string; bankVersion: number; canChange: boolean; liveAdminEnabled: boolean; hideAnswerKeys: boolean
  position: string | null; onPrev?: () => void; onNext?: () => void; onError: (error: unknown) => void; onBankChanged: () => Promise<void>
}) {
  const c = ADMIN_COPY[lang]
  const sectionLabels = ADMIN_SECTION_LABELS[lang]
  const interactionLabels = ADMIN_INTERACTION_LABELS[lang]
  const [detail, setDetail] = useState<QuestionDetail | null>(null)
  const [copied, setCopied] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setCopied(false)
    loadQuestion(versionId).then((next) => { setDetail(next); bodyRef.current?.scrollTo({ top: 0 }) }, onError)
  }, [versionId, bankVersion, onError])

  if (!detail) return <p role="status" className="p-5 text-sm text-ink-secondary">{lang === 'vi' ? 'Đang tải câu hỏi…' : 'Loading the question…'}</p>
  const blocks = (value: ContentBlock[] | null | undefined) => <ContentBlocks blocks={labelImages(value, detail.imageCodes)} attemptId="" apiVersion="v1" imageSource={adminImageUrl} />
  const codes = [...new Set(Object.values(detail.imageCodes))]
  const navBtn = 'inline-flex items-center gap-1 px-2.5 h-8 text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink rounded-[4px] hover:border-ink cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'

  const copyId = async () => {
    try {
      await navigator.clipboard?.writeText(detail.displayId)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch { /* clipboard unavailable */ }
  }

  return (
    <article className="flex-1 min-h-0 flex flex-col" data-testid="admin-question">
      <header className="shrink-0 px-4 sm:px-5 py-2.5 border-b border-rule flex flex-wrap items-center justify-between gap-2 bg-paper-sheet">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-mono text-sm font-semibold text-ink" data-testid="admin-detail-id">{detail.displayId}</span>
          <button type="button" onClick={() => void copyId()} data-testid="admin-copy-id"
            className="px-2 py-0.5 text-xs font-semibold border border-rule-strong rounded-[3px] bg-paper text-ink hover:border-ink cursor-pointer">
            {copied ? c.copiedId : c.copyId}
          </button>
          <StateBadge lang={lang} state={detail.state} eligible={detail.eligible} />
          <span className="font-mono text-xs text-ink-muted">v{detail.versionNo}</span>
          {detail.quarantineReason && <span className="text-xs text-pen-red">{detail.quarantineReason}</span>}
        </div>
        <div className="flex items-center gap-1.5">
          {position && <span className="text-xs tabular-figures text-ink-muted mr-1">{position}</span>}
          <button type="button" className={navBtn} disabled={!onPrev} onClick={onPrev} aria-label={c.prev}>
            <IconChevronLeft size={13} />{c.prev}
          </button>
          <button type="button" className={navBtn} disabled={!onNext} onClick={onNext} aria-label={c.next}>
            {c.next}<IconChevronRight size={13} />
          </button>
        </div>
      </header>

      <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto admin-scroll">
        <dl className="px-4 sm:px-5 py-3.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs border-b border-rule">
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <dt className="font-semibold text-ink-secondary">{c.section}</dt>
            <dd className="text-ink min-w-0">{sectionLabels[detail.section]}</dd>
          </div>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <dt className="font-semibold text-ink-secondary">{c.type}</dt>
            <dd className="text-ink min-w-0">{interactionLabels[detail.interactionType] ?? detail.interactionType}</dd>
          </div>
          <div className="sm:col-span-2 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <dt className="font-semibold text-ink-secondary">{c.difficulty}</dt>
            <dd className="grid gap-1 min-w-0" data-testid="admin-detail-difficulty">
              <span className="flex flex-wrap items-center gap-2"><DifficultyBadge lang={lang} difficulty={detailDifficulty(detail)} /><span>{difficultyLine(detail)}</span>
                {/* Only the owner receives the studio's rating record, so only the owner can be told there is none. */}
                {liveAdminEnabled && canChange && !detail.studioRating && !detail.rating && (
                  <span className="text-ink-secondary" data-testid="admin-detail-decider-off">{lang === 'vi' ? '(chưa chấm độ khó bằng Decider)' : '(not rated by Decider)'}</span>
                )}</span>
              {detail.studioRating && <StudioRatingLine lang={lang} rating={detail.studioRating} />}
            </dd>
          </div>
          {codes.length > 0 && (
            <div className="sm:col-span-2 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
              <dt className="font-semibold text-ink-secondary">{c.images}</dt>
              <dd className="font-mono text-ink min-w-0" data-testid="admin-detail-images">{codes.join(', ')}</dd>
            </div>
          )}
          <div className="sm:col-span-2">
            <details data-testid="admin-technical-details" className="pt-1">
              <summary className="cursor-pointer font-semibold text-ink-secondary hover:text-ink">{c.technicalDetails}</summary>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 pl-2 border-l border-rule">
                <div><span className="font-semibold text-ink-secondary">{c.taxonomy}: </span><span className="text-ink">{detail.taxonomy} · {detail.domainId}{detail.skillIds.length ? ` · ${detail.skillIds.join(', ')}` : ''}</span></div>
                <div><span className="font-semibold text-ink-secondary">{c.sources}: </span><span className="text-ink">{detail.sources.join('; ') || '—'}</span></div>
                {detail.exchangeId && <div><span className="font-semibold text-ink-secondary">{c.exchangeId}: </span><span className="font-mono text-ink">{detail.exchangeId} ({detail.batchId})</span></div>}
                <div><span className="font-semibold text-ink-secondary">Schema: </span><span className="font-mono text-ink">{detail.schemaVersion}</span></div>
                <div className="sm:col-span-2"><span className="font-semibold text-ink-secondary">{c.versionId}: </span><span className="font-mono text-ink-muted break-all">{detail.versionId}</span></div>
                {detail.rating && (
                  <div className="sm:col-span-2">
                    <span className="font-semibold text-ink-secondary">Rubric {detail.rating.rubricVersion}: </span>
                    <ul className="mt-1 space-y-1">
                      {detail.rating.raters.map((rater, index) => (
                        <li key={`${rater.role}-${index}`}><span className="font-mono">{rater.role} {rater.rater}</span> <LevelWord level={rater.level} />{rater.reason ? ` · ${rater.reason}` : ''}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </details>
          </div>
        </dl>

        {canChange && <QuestionActions lang={lang} detail={detail} liveAdminEnabled={liveAdminEnabled} onError={onError} onBankChanged={onBankChanged} />}

        <div className="px-4 sm:px-5 py-4 space-y-5 max-w-[78ch]">
          {detail.passage && (
            <section className="border-l-[3px] border-l-ochre pl-3.5">
              <h2 className="text-xs font-semibold text-ink-secondary mb-1.5">{c.passage}</h2>
              <div lang="vi" className="text-[15px] leading-[1.68]">{blocks(detail.passage)}</div>
            </section>
          )}
          <section>
            <h2 className="text-xs font-semibold text-ink-secondary mb-1.5">{c.question}</h2>
            <div lang="vi" className="text-[15.5px] leading-[1.68]">{blocks(detail.content)}</div>
          </section>
          <AnswerView lang={lang} detail={detail} hideAnswerKeys={hideAnswerKeys} />
          <section className="pt-3 border-t border-rule">
            <h2 className="text-xs font-semibold text-ink-secondary mb-1.5">{c.explanation}</h2>
            {hideAnswerKeys
              ? <p className="text-sm text-ink-secondary">{c.explanationHidden}</p>
              : detail.explanation?.length
                ? <div lang="vi" className="text-sm leading-[1.65]">{blocks(detail.explanation)}</div>
                : <p className="text-sm text-ink-secondary">{c.noExplanation}</p>}
          </section>
        </div>
      </div>
    </article>
  )
}

function AnswerView({ lang, detail, hideAnswerKeys }: { lang: AdminLang; detail: QuestionDetail; hideAnswerKeys: boolean }) {
  const c = ADMIN_COPY[lang]
  const key = hideAnswerKeys ? null : detail.answerKey
  const interaction = detail.interaction
  const options: { id: string; content: ContentBlock[] }[] = Array.isArray(interaction.options) ? interaction.options : []
  const blocks = (value: ContentBlock[]) => <ContentBlocks blocks={labelImages(value, detail.imageCodes)} attemptId="" apiVersion="v1" imageSource={adminImageUrl} />
  const correct = new Set<string>(key?.type === 'SINGLE_CHOICE' ? [key.optionId] : key?.type === 'MULTIPLE_CHOICE' ? key.optionIds : [])
  const formattedLines = useMemo(() => formatBankAnswerLines(interaction, key), [interaction, key])
  return (
    <section className="pt-3 border-t border-rule" data-testid="admin-answer">
      <h2 className="text-xs font-semibold text-ink-secondary mb-2">
        {c.answer} {hideAnswerKeys ? c.answerHidden : key ? '' : c.noKeyStored}
      </h2>
      {options.length > 0 && (
        <ol className="grid gap-1.5">
          {options.map((option) => (
            <li key={option.id} data-correct={correct.has(option.id) ? 'true' : undefined}
              className={`flex gap-3 border rounded-[4px] px-3 py-2 ${correct.has(option.id) ? 'border-ink-green bg-ink-green-wash' : 'border-rule bg-paper/45'}`}>
              <span className={`font-semibold uppercase shrink-0 ${correct.has(option.id) ? 'text-ink-green' : 'text-ink-secondary'}`}>
                {option.id}{correct.has(option.id) ? ' ✓' : ''}
              </span>
              <div lang="vi" className="min-w-0 flex-1 text-sm leading-relaxed">{blocks(option.content)}</div>
            </li>
          ))}
        </ol>
      )}
      {interaction.type === 'TRUE_FALSE_GROUP' && Array.isArray(interaction.statements) && (
        <ol className="grid gap-1.5">
          {interaction.statements.map((statement: any) => {
            const value = key?.values?.[statement.id]
            return (
              <li key={statement.id} lang="vi" className="flex items-baseline gap-3 border border-rule bg-paper/45 rounded-[4px] px-3 py-2">
                <span className="font-semibold text-ink-secondary shrink-0">{statement.label ?? statement.id}</span>
                <div className="min-w-0 flex-1 text-sm leading-relaxed">{statement.content ? blocks(statement.content) : statement.text ? <TextWithMath text={statement.text} /> : null}</div>
                <span className={`font-semibold text-xs shrink-0 ${value === true ? 'text-ink-green' : value === false ? 'text-pen-red' : 'text-ink-muted'}`}>
                  {value === true ? 'Đúng' : value === false ? 'Sai' : '?'}
                </span>
              </li>
            )
          })}
        </ol>
      )}
      {key && options.length === 0 && interaction.type !== 'TRUE_FALSE_GROUP' && (
        formattedLines.length > 0 ? (
          <ul lang="vi" className="grid gap-1.5" data-testid="admin-answer-key">
            {formattedLines.map((line, index) => (
              <li key={index} className="text-sm border border-ink-green/45 bg-ink-green-wash rounded-[4px] px-3 py-2 [overflow-wrap:anywhere]">
                <TextWithMath text={line} />
              </li>
            ))}
          </ul>
        ) : (
          <pre className="text-xs bg-paper-recessed border border-rule rounded-[4px] p-3 overflow-x-auto" data-testid="admin-answer-key">{JSON.stringify(key, null, 2)}</pre>
        )
      )}
    </section>
  )
}
