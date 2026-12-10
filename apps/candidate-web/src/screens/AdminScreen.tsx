import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ADMIN_STATES, AdminError, adminImageUrl, adminLogin, adminLogout, adminSession, changeQuestion, difficultyLine, loadOverview, loadQuestion,
  loadQuestions, refreshBank, SECTION_NAMES, SECTIONS,
  type AdminSessionInfo, type AdminState, type EffectiveDifficulty, type JobResult, type Overview, type QuestionAction, type QuestionDetail,
  type QuestionSummary, type Section, type StudioRating,
} from '@/api/admin'
import { ContentBlocks, TextWithMath } from '@/content/ContentBlocks'
import { AccountsPanel } from './AccountsPanel'
import { AiStudio, type StudioDraft } from './AiStudio'
import { CoveragePanel } from './CoveragePanel'
import { PublishLivePanel } from './PublishLivePanel'
import { buttonClass, Notice } from '@/ui/Shell'
import type { ContentBlock } from '@/api/types'
import {
  IconChart, IconChevronLeft, IconChevronRight, IconGlobe, IconList, IconRefresh, IconSearch, IconShield, IconSignOut, IconSpark, IconUsers, IconX,
} from '@/admin/AdminIcons'
import { DifficultyBadge, LEVELS, LevelWord, levelOf, percent, raterName } from '@/admin/DifficultyBadge'
import { SECTION_DOT } from '@/admin/SectionChip'
import { Pagination } from '@/admin/Pagination'
import { filterQuestions } from '@/admin/question-filters'
import { formatBankAnswerLines, formatInteractionType, stepQuestionId } from '@/admin/question-labels'
import { StateBadge } from '@/admin/StateBadge'

// The owner's admin workbench. On desktop (lg+), the workspace fits the viewport so the list, detail pane and AI
// studio scroll independently without outer-page grind scrolling. On the public site it stays read-only.

const messageOf = (error: unknown) => (error as AdminError)?.message || 'The request did not complete.'
const sessionLost = (error: unknown) => {
  const err = error as AdminError
  return err?.status === 401 || (err?.status === 403 && err?.code !== 'ROLE_FORBIDDEN')
}
const fieldClass = 'h-9 px-2 text-xs sm:text-[13px] bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink'
const selectClass = `${fieldClass} admin-select w-full min-w-0 truncate`
const STATES = ADMIN_STATES
const number = new Intl.NumberFormat('en-US')

/** A copy of content blocks whose images show their library code as a caption, so a figure can be found by its code. */
function labelImages(blocks: ContentBlock[] | null | undefined, codes: Record<string, string>): ContentBlock[] | null | undefined {
  if (!blocks) return blocks
  return blocks.map((block) => block.type === 'image' && codes[block.assetVersionId]
    ? { ...block, caption: [codes[block.assetVersionId], block.caption].filter(Boolean).join(' · ') } : block)
}

type NavTab = 'questions' | 'coverage' | 'ai' | 'live'
type WorkspaceView = NavTab | 'accounts'
const TABS: Record<NavTab, { label: string; Icon: typeof IconList }> = {
  questions: { label: 'All questions', Icon: IconList },
  coverage: { label: 'Coverage', Icon: IconChart },
  ai: { label: 'AI studio', Icon: IconSpark },
  live: { label: 'Live site', Icon: IconGlobe },
}

export function AdminScreen() {
  const [state, setState] = useState<'loading' | 'login' | 'in'>('loading')
  const [sessionInfo, setSessionInfo] = useState<AdminSessionInfo | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => {
    document.title = 'TSA Practice · Admin'
    adminSession().then((info) => {
      setSessionInfo(info.authenticated ? info : null)
      setState(info.authenticated ? 'in' : 'login')
    }, (error) => { setMessage(messageOf(error)); setState('login') })
  }, [])
  const lost = useCallback((text = 'Your admin session ended. Sign in again.') => { setSessionInfo(null); setMessage(text); setState('login') }, [])
  if (state === 'loading') return <main lang="en" className="flex-1 px-8 py-16 text-center text-sm text-ink-secondary" role="status">Opening the admin page…</main>
  if (state === 'login') return <AdminLogin message={message} onSignedIn={(info) => { setSessionInfo(info); setMessage(null); setState('in') }} />
  return <AdminWorkspace initialSession={sessionInfo} onSessionLost={lost} onSignedOut={() => { setSessionInfo(null); setMessage('Signed out.'); setState('login') }} />
}

function AdminLogin({ message, onSignedIn }: { message: string | null; onSignedIn: (info: AdminSessionInfo) => void }) {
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
    <main lang="en" className="flex-1 min-h-0 overflow-y-auto grid place-items-center px-4 py-8 sm:py-12">
      <section aria-labelledby="admin-sign-in-title"
        className="w-full max-w-[420px] border border-rule-strong rounded-[6px] bg-paper-sheet px-6 py-7 sm:px-7 sm:py-8">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-ink text-paper-sheet shrink-0"><IconShield size={18} /></span>
          <span className="grid leading-tight">
            <span className="font-display text-lg font-bold text-ink tracking-tight">TSA Practice</span>
            <span className="text-xs font-medium text-ink-secondary">Admin workbench</span>
          </span>
        </div>
        <h1 id="admin-sign-in-title" className="mt-6 font-display text-[28px] leading-[1.12] font-semibold text-ink">Admin sign-in</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">For AdminBao and invited contributors. Students do not need an account.</p>
        <p className="mt-3 border border-rule border-l-[3px] border-l-ochre bg-ochre-wash rounded-[4px] px-3 py-2 text-[13px] leading-snug text-ink" data-testid="admin-login-note">
          On the public site this page is view-only unless live editing is enabled by the owner.
        </p>
        {(error || message) && <div className="mt-4"><Notice tone={error ? 'error' : 'info'} testId="admin-login-message">{error ?? message}</Notice></div>}
        <form onSubmit={submit} className="mt-5 grid gap-3.5" data-testid="admin-login">
          <label className="grid gap-1 text-sm font-semibold">Username
            <input className="min-h-[42px] px-3 text-sm bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink w-full"
              autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} data-testid="admin-username" required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">Password
            <input className="min-h-[42px] px-3 text-sm bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink w-full"
              type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="admin-password" required />
          </label>
          {needsTotp && (
            <label className="grid gap-1 text-sm font-semibold">Authenticator or recovery code
              <input className="min-h-[42px] px-3 text-sm font-mono bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink w-full"
                autoComplete="one-time-code" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} data-testid="admin-totp" required autoFocus />
            </label>
          )}
          <button type="submit" disabled={busy} className={`${buttonClass.ink} w-full mt-1`} data-testid="admin-submit">{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </section>
    </main>
  )
}

function AdminWorkspace({ initialSession, onSessionLost, onSignedOut }: {
  initialSession: AdminSessionInfo | null; onSessionLost: (text?: string) => void; onSignedOut: () => void
}) {
  const [tab, setTab] = useState<WorkspaceView>('questions')
  const [overview, setOverview] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [bankVersion, setBankVersion] = useState(0)
  const [draft, setDraft] = useState<StudioDraft | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [sectionFilter, setSectionFilter] = useState<'' | Section>('')

  const fail = useCallback((failure: unknown) => { if (sessionLost(failure)) onSessionLost(); else setError(messageOf(failure)) }, [onSessionLost])
  const reloadOverview = useCallback(async () => {
    try { setOverview(await loadOverview()) } catch (failure) { fail(failure) }
  }, [fail])
  useEffect(() => { void reloadOverview() }, [reloadOverview])

  const role = overview?.role ?? initialSession?.role ?? 'OWNER'
  const isOwner = role === 'OWNER'
  const permissions = overview?.permissions ?? initialSession?.permissions
  const username = overview?.username ?? initialSession?.username ?? 'AdminBao'
  const writable = overview !== null && !overview.readOnly
  const canViewBank = isOwner || permissions?.canViewBank !== false
  const canUseAi = isOwner || (permissions?.canUseAiStudio === true && overview?.studio === true)
  const tabs: NavTab[] = [
    ...(canViewBank ? ['questions' as const] : []),
    ...(writable && isOwner ? ['coverage' as const] : []),
    ...(writable && canUseAi ? ['ai' as const] : []),
    ...(writable && isOwner && overview?.livePublish ? ['live' as const] : []),
  ]
  const activeTab: WorkspaceView = tab === 'accounts' && writable && isOwner
    ? 'accounts'
    : (tabs.includes(tab as NavTab) ? tab : (tabs[0] ?? 'questions'))

  const open = (next: WorkspaceView) => { setError(null); setTab(next) }
  const toStudio = (next: StudioDraft) => { setDraft(next); open('ai') }
  const bankChanged = useCallback(async () => { await reloadOverview(); setBankVersion((value) => value + 1) }, [reloadOverview])
  const refresh = async () => {
    setRefreshing(true); setError(null)
    try { await refreshBank(); await bankChanged() } catch (failure) { fail(failure) } finally { setRefreshing(false) }
  }
  const signOut = async () => { try { await adminLogout() } catch { /* the session ends either way */ } onSignedOut() }
  const pickSection = (section: Section) => {
    setSectionFilter((current) => (activeTab === 'questions' && current === section ? '' : section))
    if (activeTab !== 'questions') open('questions')
  }
  const toolButton = 'inline-flex items-center gap-1.5 px-2.5 h-8 text-xs font-semibold border rounded-[4px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

  return (
    <main lang="en" className="flex-1 lg:min-h-0 flex flex-col px-4 sm:px-6 pt-3 pb-4 w-full max-w-[1680px] mx-auto" data-testid="admin-workspace">
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
          <h1 className="font-display text-[22px] leading-tight font-semibold text-ink tracking-tight">Admin</h1>
          <span data-testid="admin-role-pill"
            className={`text-[11px] font-semibold px-2 py-0.5 rounded-[3px] border ${isOwner ? 'border-ink/30 bg-paper-recessed text-ink' : 'border-ochre/60 bg-ochre-wash text-ink'}`}>
            {isOwner ? 'Owner' : 'Contributor'}
          </span>
          {overview && (
            <p className="text-xs text-ink-secondary tabular-figures" data-testid="admin-overview">
              {number.format(overview.total)} question versions · {overview.contentMode === 'REHEARSAL' ? 'rehearsal content' : 'real Bank'} · read {new Date(overview.readAt).toLocaleString()}
              {overview.readOnly ? ' · view only (public site)' : ''}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {writable && isOwner && overview.canRefresh && (
            <button type="button" onClick={refresh} disabled={refreshing} data-testid="admin-refresh"
              title="Read the Bank again after a change made outside this page"
              className={`${toolButton} text-ink bg-paper-sheet border-rule-strong hover:border-ink`}>
              <IconRefresh size={13} className={refreshing ? 'animate-spin' : ''} />{refreshing ? 'Re-reading…' : 'Re-read Bank'}
            </button>
          )}
          {writable && isOwner && (
            <button type="button" onClick={() => open(activeTab === 'accounts' ? (tabs[0] ?? 'questions') : 'accounts')}
              aria-pressed={activeTab === 'accounts'} data-testid="admin-accounts-button"
              className={`${toolButton} ${activeTab === 'accounts' ? 'bg-ink text-paper-sheet border-ink' : 'text-ink bg-paper-sheet border-rule-strong hover:border-ink'}`}>
              <IconUsers size={13} />Accounts & security
            </button>
          )}
          <button type="button" onClick={signOut} data-testid="admin-logout"
            className={`${toolButton} text-pen-red border-pen-red/60 bg-paper-sheet hover:bg-pen-red-wash hover:border-pen-red`}>
            <IconSignOut size={13} />Sign out · {username}
          </button>
        </div>
      </header>

      {overview && (activeTab === 'questions' || activeTab === 'coverage') && canViewBank && (
        <SectionStats overview={overview} activeSection={activeTab === 'questions' ? sectionFilter : ''} onSelectSection={pickSection} />
      )}

      <nav aria-label="Admin sections" className="shrink-0 mt-2 flex flex-wrap gap-x-1 border-b border-rule-strong">
        {tabs.map((key) => {
          const { label, Icon } = TABS[key]
          return (
            <button key={key} type="button" aria-pressed={activeTab === key} data-testid={`admin-tab-${key}`} onClick={() => open(key)}
              className={`-mb-px inline-flex items-center gap-1.5 px-3 min-h-[38px] text-[13px] font-semibold border-b-2 cursor-pointer transition-colors ${activeTab === key ? 'border-pen-red text-ink' : 'border-transparent text-ink-secondary hover:text-ink hover:border-rule-strong'}`}>
              <Icon size={14} />{label}
              {key === 'questions' && overview && <span className="tabular-figures text-[11px] font-normal text-ink-secondary">{number.format(overview.total)}</span>}
            </button>
          )
        })}
      </nav>

      {error && <div className="shrink-0 mt-3"><Notice tone="error">{error}</Notice></div>}

      <div className="mt-3 flex-1 lg:min-h-0 flex flex-col">
        {activeTab === 'questions' && canViewBank && (
          <QuestionsTab
            bankVersion={bankVersion}
            canChange={isOwner && overview?.jobs.available === true && !overview.readOnly}
            hideAnswerKeys={!isOwner && permissions?.canViewAnswerKeys === false}
            section={sectionFilter}
            onSectionChange={setSectionFilter}
            onError={fail}
            onBankChanged={bankChanged}
          />
        )}
        {activeTab === 'questions' && !canViewBank && (
          <Notice tone="info">Bank search and question browsing are disabled for your contributor account.</Notice>
        )}
        {activeTab === 'coverage' && writable && isOwner && (
          <div className="flex-1 lg:min-h-0 lg:overflow-y-auto admin-scroll pr-0.5">
            <CoveragePanel bankVersion={bankVersion} onError={fail} onFill={(section, request) => toStudio({ section, text: request })}
              onQueue={(section, batches) => toStudio({ section, batches })} />
          </div>
        )}
        {activeTab === 'ai' && writable && canUseAi && (overview?.studio
          ? <AiStudio overview={overview} onError={fail} onBankChanged={bankChanged} draft={draft} onDraftUsed={() => setDraft(null)} onShowCoverage={() => open('coverage')} />
          : <Notice tone="info" testId="admin-ai-unavailable">The AI studio is not available in this demo.</Notice>)}
        {activeTab === 'live' && writable && isOwner && overview?.livePublish && (
          <div className="flex-1 lg:min-h-0 lg:overflow-y-auto admin-scroll">
            <PublishLivePanel onError={fail} />
          </div>
        )}
        {activeTab === 'accounts' && writable && isOwner && (
          <div className="flex-1 lg:min-h-0 lg:overflow-y-auto admin-scroll pr-0.5">
            <AccountsPanel onError={fail} onSignedOut={onSignedOut} />
          </div>
        )}
      </div>
    </main>
  )
}

const STATE_SHORT: Record<AdminState, { label: string; color: string }> = {
  DRAFT: { label: 'draft', color: 'text-ochre-text' },
  APPROVED: { label: 'approved', color: 'text-ink-green' },
  QUARANTINED: { label: 'held', color: 'text-pen-red' },
}

/** Single-row hairline section summary strip; clicking a section filters All questions to that subject. */
function SectionStats({ overview, activeSection, onSelectSection }: {
  overview: Overview; activeSection: '' | Section; onSelectSection: (section: Section) => void
}) {
  const states = STATES.filter((stateName) => SECTIONS.some((section) => overview.counts[section]?.[stateName]))
  if (states.length === 0) return null
  return (
    <ul className="shrink-0 mt-2 grid grid-cols-1 sm:grid-cols-3 border border-rule-strong rounded-[6px] bg-paper-sheet divide-y sm:divide-y-0 sm:divide-x divide-rule overflow-hidden"
      aria-label="Question versions per section" data-testid="admin-counts">
      {SECTIONS.map((section) => {
        const counts = overview.counts[section] ?? {}
        const total = states.reduce((sum, stateName) => sum + (counts[stateName] ?? 0), 0)
        const active = activeSection === section
        return (
          <li key={section} data-testid={`admin-count-${section}`}>
            <button type="button" onClick={() => onSelectSection(section)} aria-pressed={active}
              title={`Filter All questions by ${SECTION_NAMES[section]}`}
              className={`w-full flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-3 py-1.5 text-left cursor-pointer transition-colors ${active ? 'bg-ochre-wash/75' : 'hover:bg-paper'}`}>
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                <span className={`w-2 h-2 rounded-full shrink-0 ${SECTION_DOT[section]}`} aria-hidden="true" />
                <span>{SECTION_NAMES[section]}</span>
                <span className="tabular-figures font-semibold text-ink">{number.format(total)}</span>
              </span>
              <span className="flex flex-wrap items-center gap-x-2.5 text-[11px] tabular-figures">
                {states.map((stateName) => (
                  <span key={stateName} className={STATE_SHORT[stateName].color}>
                    {number.format(counts[stateName] ?? 0)} {STATE_SHORT[stateName].label}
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

const QuestionListRow = React.memo(function QuestionListRow({ item, selected, onSelect }: {
  item: QuestionSummary; selected: boolean; onSelect: (versionId: string) => void
}) {
  return (
    <li>
      <button type="button" onClick={() => onSelect(item.versionId)} aria-current={selected ? 'true' : undefined}
        data-testid="admin-question-item" data-version-id={item.versionId}
        className={`w-full text-left px-3 py-2 border-l-[3px] cursor-pointer transition-colors ${selected ? 'bg-ochre-wash/65 border-l-pen-red' : 'border-l-transparent hover:bg-paper'}`}>
        <span className="flex items-center justify-between gap-2 min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 text-[11px] text-ink-secondary">
            <span className="font-mono text-[11.5px] font-semibold text-ink" data-testid="admin-question-id">{item.displayId}</span>
            <StateBadge state={item.state} eligible={item.eligible} variant="plain" />
            <span>{SECTION_NAMES[item.section]}</span>
            <span>{formatInteractionType(item.interactionType)}</span>
            <span className="font-mono text-ink-muted">v{item.versionNo}</span>
            {item.imageCodes.length > 0 && <span className="font-mono text-ink-muted">{item.imageCodes.join(' ')}</span>}
            {!item.hasKey && <span className="font-semibold text-pen-red">no key</span>}
            {item.aiReview && <span className={item.aiReview === 'PASS' ? 'font-medium text-ink-green' : 'font-semibold text-pen-red'} data-testid="admin-ai-review">{item.aiReview === 'PASS' ? 'AI ✓' : `AI: ${item.aiReview}`}</span>}
          </span>
          <span className="shrink-0"><DifficultyBadge difficulty={item.difficulty} /></span>
        </span>
        <span lang={item.preview ? 'vi' : undefined} data-testid="admin-question-preview" className="mt-1 text-[13.5px] leading-[1.45] text-ink line-clamp-2">
          {item.preview ? <TextWithMath text={item.preview} /> : '(no text)'}
        </span>
      </button>
    </li>
  )
})

function QuestionsTab({ bankVersion, canChange, hideAnswerKeys, section, onSectionChange, onError, onBankChanged }: {
  bankVersion: number; canChange: boolean; hideAnswerKeys: boolean; section: '' | Section; onSectionChange: (section: '' | Section) => void
  onError: (error: unknown) => void; onBankChanged: () => Promise<void>
}) {
  const [items, setItems] = useState<QuestionSummary[] | null>(null)
  const [stateName, setStateName] = useState('')
  const [level, setLevel] = useState('')
  const [type, setType] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(50)
  const [selected, setSelected] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => { loadQuestions().then((data) => setItems(data.items), onError) }, [onError, bankVersion])
  const types = useMemo(() => [...new Set((items ?? []).map((item) => item.interactionType))].sort(), [items])
  const filtered = useMemo(() => filterQuestions(items ?? [], { section, stateName, level, type, search }), [items, section, stateName, level, type, search])
  useEffect(() => { setPage(0) }, [section, stateName, level, type, search])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages - 1)
  const shown = useMemo(() => filtered.slice(current * pageSize, current * pageSize + pageSize), [filtered, current, pageSize])
  const filtering = Boolean(section || stateName || level || type || search)

  const goToPage = (next: number) => {
    setPage(next)
    listRef.current?.scrollTo({ top: 0 })
    if (listRef.current && listRef.current.getBoundingClientRect().top < 0) listRef.current.scrollIntoView({ block: 'start' })
  }
  const changePageSize = (size: number) => { setPage(Math.floor((current * pageSize) / size)); setPageSize(size); listRef.current?.scrollTo({ top: 0 }) }
  const clearFilters = () => { onSectionChange(''); setStateName(''); setLevel(''); setType(''); setSearch('') }

  const focusRow = useCallback((versionId: string, focus = false) => {
    const button = listRef.current?.querySelector<HTMLButtonElement>(`[data-version-id="${CSS.escape(versionId)}"]`)
    button?.scrollIntoView({ block: 'nearest' })
    if (focus) button?.focus()
  }, [])

  const selectAndReveal = useCallback((versionId: string) => {
    setSelected(versionId)
    focusRow(versionId, false)
  }, [focusRow])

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

  if (!items) return <p role="status" className="text-sm text-ink-secondary py-6">Loading the Bank…</p>
  return (
    <div className="flex-1 lg:min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(360px,0.92fr)_minmax(0,1.25fr)] gap-4 items-stretch">
      <section aria-label="Question list" className="min-w-0 flex flex-col lg:min-h-0 border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden">
        <div className="shrink-0 p-2.5 border-b border-rule space-y-2">
          <div className="relative">
            <IconSearch size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-secondary" />
            <input aria-label="Search" placeholder="Search text, ID (Q-…), image code (IMG-…) or taxonomy"
              title="Search the text, a question ID (Q-…, MATH-…), an image code (IMG-…) or the taxonomy"
              className={`${fieldClass} w-full pl-8 pr-8`} value={search} onChange={(e) => setSearch(e.target.value)} data-testid="admin-search" />
            {search && (
              <button type="button" aria-label="Clear search" onClick={() => setSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-ink-secondary hover:text-ink cursor-pointer rounded-[3px]">
                <IconX size={13} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-[1.18fr_0.94fr_0.94fr_0.94fr] gap-1.5">
            <select aria-label="Section" className={selectClass} value={section} onChange={(e) => onSectionChange(e.target.value as Section | '')} data-testid="admin-filter-section">
              <option value="">All sections</option>{SECTIONS.map((value) => <option key={value} value={value}>{SECTION_NAMES[value]}</option>)}
            </select>
            <select aria-label="State" className={selectClass} value={stateName} onChange={(e) => setStateName(e.target.value)} data-testid="admin-filter-state">
              <option value="">All states</option>{STATES.map((value) => <option key={value} value={value}>{value}</option>)}
              <option value="AI_PASS">DRAFT, AI-checked ✓</option>
            </select>
            <select aria-label="Difficulty" className={selectClass} value={level} onChange={(e) => setLevel(e.target.value)} data-testid="admin-filter-difficulty">
              <option value="">All levels</option>{LEVELS.map((value) => <option key={value} value={value}>{value}</option>)}
              <option value="UNRATED">Unrated</option>
            </select>
            <select aria-label="Type" className={selectClass} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All types</option>{types.map((value) => <option key={value} value={value}>{formatInteractionType(value)}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-ink-secondary tabular-figures" data-testid="admin-result-count">{filtered.length} of {items.length} versions</p>
              {filtering && (
                <button type="button" className="font-semibold text-pen-red hover:underline underline-offset-2 cursor-pointer" onClick={clearFilters} data-testid="admin-clear-filters">
                  Clear filters
                </button>
              )}
            </div>
            <span className="hidden lg:inline text-[11px] text-ink-muted">↑ ↓ step questions</span>
          </div>
        </div>

        <ul ref={listRef} onKeyDown={onListKeyDown}
          className="flex-1 min-h-0 lg:overflow-y-auto admin-scroll divide-y divide-rule" data-testid="admin-question-list">
          {shown.map((item) => (
            <QuestionListRow
              key={item.versionId}
              item={item}
              selected={selected === item.versionId}
              onSelect={setSelected}
            />
          ))}
          {shown.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-ink-secondary space-y-2">
              <p>No question matches these filters.</p>
              {filtering && <button type="button" className="text-xs font-semibold text-ink underline underline-offset-2 cursor-pointer" onClick={clearFilters}>Reset all filters</button>}
            </li>
          )}
        </ul>

        {filtered.length > 0 && (
          <div className="shrink-0 border-t border-rule bg-paper-recessed/45 px-3 py-2">
            <Pagination page={current} pageSize={pageSize} total={filtered.length} onPage={goToPage} onPageSize={changePageSize} />
          </div>
        )}
      </section>

      <section aria-label="Question" className="min-w-0 flex flex-col lg:min-h-0 border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden">
        {selected ? (
          <QuestionPanel
            key={selected}
            versionId={selected}
            bankVersion={bankVersion}
            canChange={canChange}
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
              <p className="text-sm font-semibold text-ink">Select a question</p>
              <p className="text-xs leading-relaxed">Pick any row from the list to inspect its full stem, answer key, difficulty ratings, and publication state. Use ↑ and ↓ keys to step through the current page.</p>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

const ACTION_LABELS: Record<QuestionAction, string> = { PUBLISH: 'Publish', WITHHOLD: 'Withhold', RESTORE: 'Back to draft', MOVE: 'Move' }

function QuestionActions({ detail, onError, onBankChanged }: { detail: QuestionDetail; onError: (error: unknown) => void; onBankChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [target, setTarget] = useState<Section>(SECTIONS.find((value) => value !== detail.section) ?? 'MATH')
  const [pending, setPending] = useState<{ action: QuestionAction; section?: Section; reason?: string } | null>(null)
  const [result, setResult] = useState<JobResult | null>(null)
  const active = detail.state === 'DRAFT' || detail.state === 'APPROVED'
  const run = async (request: { action: QuestionAction; section?: Section; reason?: string }, confirm?: string) => {
    setBusy(true)
    try {
      const outcome = await changeQuestion({ versionId: detail.versionId, ...request, ...(confirm ? { confirm } : {}) })
      setResult(outcome); setPending(confirm ? null : request)
      if (confirm && outcome.ok) await onBankChanged()
    } catch (failure) { onError(failure) } finally { setBusy(false) }
  }
  const phrase = result?.ok && pending ? result.confirmation : null
  const smallAction = 'inline-flex items-center justify-center gap-1.5 px-3 h-9 text-xs font-semibold rounded-[4px] border cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

  return (
    <section className="border-y border-rule bg-paper-recessed/40 px-4 sm:px-5 py-3" aria-label="Change status or section" data-testid="admin-question-actions">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          {detail.state === 'DRAFT' && (
            <button type="button" className={`${smallAction} bg-paper-sheet text-ink border-rule-strong hover:border-ink`} disabled={busy} onClick={() => run({ action: 'PUBLISH' })} data-testid="admin-action-publish">Publish</button>
          )}
          {detail.state === 'QUARANTINED' && (
            <button type="button" className={`${smallAction} bg-paper-sheet text-ink border-rule-strong hover:border-ink`} disabled={busy} onClick={() => run({ action: 'RESTORE' })} data-testid="admin-action-restore">Back to draft</button>
          )}
          {active && (
            <div className="flex flex-wrap items-end gap-1.5">
              <label className="grid gap-1 text-[11px] font-semibold text-ink-secondary">Move to
                <select className={`${fieldClass} admin-select`} value={target} onChange={(e) => setTarget(e.target.value as Section)} data-testid="admin-action-section">
                  {SECTIONS.filter((value) => value !== detail.section).map((value) => <option key={value} value={value}>{SECTION_NAMES[value]}</option>)}
                </select>
              </label>
              <button type="button" className={`${smallAction} bg-paper-sheet text-ink border-rule-strong hover:border-ink`} disabled={busy} onClick={() => run({ action: 'MOVE', section: target })} data-testid="admin-action-move">Move</button>
            </div>
          )}
        </div>
        {active && (
          <div className="flex flex-wrap items-end gap-1.5 flex-1 min-w-[220px] max-w-[420px]">
            <label className="grid gap-1 text-[11px] font-semibold text-ink-secondary flex-1 min-w-[140px]">Reason to withhold
              <input className={fieldClass} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. key needs checking" data-testid="admin-action-reason" />
            </label>
            <button type="button" className={`${smallAction} bg-paper-sheet text-pen-red border-pen-red/50 hover:bg-pen-red-wash hover:border-pen-red`} disabled={busy || reason.trim().length < 5} onClick={() => run({ action: 'WITHHOLD', reason })} data-testid="admin-action-withhold">Withhold</button>
          </div>
        )}
      </div>
      {busy && <p role="status" className="mt-2 text-xs text-ink-secondary">Working… (a change can take a minute)</p>}
      {phrase && pending && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button type="button" className={buttonClass.primary} disabled={busy} onClick={() => run(pending, phrase)} data-testid="admin-action-confirm">
            Confirm {ACTION_LABELS[pending.action].toLowerCase()} ({phrase})
          </button>
        </div>
      )}
      <JobOutput result={result} testId="admin-action-output" />
      {result?.ok && !pending && <p className="mt-2 text-xs text-ink-secondary">Students see the change after the demo restarts (or after the Bank is uploaded to the server).</p>}
    </section>
  )
}

function JobOutput({ result, testId }: { result: JobResult | null; testId: string }) {
  if (!result) return null
  return (
    <div className="mt-2.5">
      <Notice tone={result.ok ? 'success' : 'error'}>{result.ok ? 'Finished.' : `Stopped${result.code ? ` (${result.code})` : ''}.`}</Notice>
      <pre className="mt-2 text-xs whitespace-pre-wrap bg-paper-sheet border border-rule rounded-[4px] p-2.5 max-h-[16rem] overflow-y-auto" data-testid={testId}>{result.output || '(no output)'}</pre>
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
function StudioRatingLine({ rating }: { rating: StudioRating }) {
  return (
    <p data-testid="admin-studio-rating">
      Rated in the AI studio: <LevelWord level={rating.level} />{rating.decidedBy === 'jev' ? ' (Jev decided alone)' : ''}
      {(rating.raters ?? []).map((rater, index) => (
        <React.Fragment key={`${rater.role ?? index}-${rater.rater}`}>
          {' · '}{raterName(rater)} <LevelWord level={rater.level} />{percent(rater.confidence) ? ` ${percent(rater.confidence)}` : ''}
        </React.Fragment>
      ))}
    </p>
  )
}

function QuestionPanel({ versionId, bankVersion, canChange, hideAnswerKeys, position, onPrev, onNext, onError, onBankChanged }: {
  versionId: string; bankVersion: number; canChange: boolean; hideAnswerKeys: boolean; position: string | null
  onPrev?: () => void; onNext?: () => void; onError: (error: unknown) => void; onBankChanged: () => Promise<void>
}) {
  const [detail, setDetail] = useState<QuestionDetail | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    loadQuestion(versionId).then((next) => { setDetail(next); bodyRef.current?.scrollTo({ top: 0 }) }, onError)
  }, [versionId, bankVersion, onError])

  if (!detail) return <p role="status" className="p-5 text-sm text-ink-secondary">Loading the question…</p>
  const blocks = (value: ContentBlock[] | null | undefined) => <ContentBlocks blocks={labelImages(value, detail.imageCodes)} attemptId="" apiVersion="v1" imageSource={adminImageUrl} />
  const codes = [...new Set(Object.values(detail.imageCodes))]
  const navBtn = 'inline-flex items-center gap-1 px-2.5 h-8 text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink rounded-[4px] hover:border-ink cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'

  return (
    <article className="flex-1 min-h-0 flex flex-col" data-testid="admin-question">
      <header className="shrink-0 px-4 sm:px-5 py-2.5 border-b border-rule flex flex-wrap items-center justify-between gap-2 bg-paper-sheet">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-mono text-sm font-semibold text-ink" data-testid="admin-detail-id">{detail.displayId}</span>
          <StateBadge state={detail.state} eligible={detail.eligible} />
          <span className="font-mono text-xs text-ink-muted">v{detail.versionNo}</span>
          {detail.quarantineReason && <span className="text-xs text-pen-red">{detail.quarantineReason}</span>}
        </div>
        <div className="flex items-center gap-1.5">
          {position && <span className="text-[11px] tabular-figures text-ink-muted mr-1">{position}</span>}
          <button type="button" className={navBtn} disabled={!onPrev} onClick={onPrev} aria-label="Previous question">
            <IconChevronLeft size={13} />Prev
          </button>
          <button type="button" className={navBtn} disabled={!onNext} onClick={onNext} aria-label="Next question">
            Next<IconChevronRight size={13} />
          </button>
        </div>
      </header>

      <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto admin-scroll">
        <dl className="px-4 sm:px-5 py-3.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs border-b border-rule">
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <dt className="font-semibold text-ink-secondary">Section</dt>
            <dd className="text-ink min-w-0">{SECTION_NAMES[detail.section]} · {detail.domainId}{detail.skillIds.length ? ` · ${detail.skillIds.join(', ')}` : ''}</dd>
          </div>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <dt className="font-semibold text-ink-secondary">Type</dt>
            <dd className="text-ink min-w-0">{formatInteractionType(detail.interactionType)} · {detail.schemaVersion}{detail.difficulty?.target ? ` · target ${detail.difficulty.target}` : ''}</dd>
          </div>
          <div className="sm:col-span-2 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <dt className="font-semibold text-ink-secondary">Difficulty</dt>
            <dd className="grid gap-1 min-w-0" data-testid="admin-detail-difficulty">
              <span className="flex flex-wrap items-center gap-2"><DifficultyBadge difficulty={detailDifficulty(detail)} /><span>{difficultyLine(detail)}</span></span>
              {detail.studioRating && <StudioRatingLine rating={detail.studioRating} />}
              {detail.rating && (
                <details>
                  <summary className="cursor-pointer text-ink-secondary hover:text-ink">AI-estimated, not measured · {detail.rating.rubricVersion}</summary>
                  <ul className="mt-1 space-y-1 pl-2 border-l border-rule">
                    {detail.rating.raters.map((rater, index) => (
                      <li key={`${rater.role}-${index}`}><span className="font-mono">{rater.role} {rater.rater}</span> <LevelWord level={rater.level} />{rater.reason ? ` · ${rater.reason}` : ''}</li>
                    ))}
                  </ul>
                </details>
              )}
            </dd>
          </div>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <dt className="font-semibold text-ink-secondary">Taxonomy</dt>
            <dd className="text-ink min-w-0">{detail.taxonomy}</dd>
          </div>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <dt className="font-semibold text-ink-secondary">Sources</dt>
            <dd className="text-ink min-w-0">{detail.sources.join('; ') || 'None'}</dd>
          </div>
          {detail.exchangeId && (
            <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
              <dt className="font-semibold text-ink-secondary">Exchange ID</dt>
              <dd className="font-mono text-ink min-w-0">{detail.exchangeId} ({detail.batchId})</dd>
            </div>
          )}
          {codes.length > 0 && (
            <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
              <dt className="font-semibold text-ink-secondary">Images</dt>
              <dd className="font-mono text-ink min-w-0" data-testid="admin-detail-images">{codes.join(', ')}</dd>
            </div>
          )}
          <div className="sm:col-span-2 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <dt className="font-semibold text-ink-secondary">Version ID</dt>
            <dd className="font-mono text-ink-muted break-all">{detail.versionId}</dd>
          </div>
        </dl>

        {canChange && <QuestionActions detail={detail} onError={onError} onBankChanged={onBankChanged} />}

        <div className="px-4 sm:px-5 py-4 space-y-5 max-w-[78ch]">
          {detail.passage && (
            <section className="border-l-[3px] border-l-ochre pl-3.5">
              <h2 className="text-xs font-semibold text-ink-secondary mb-1.5">Passage</h2>
              <div lang="vi" className="text-[15px] leading-[1.68]">{blocks(detail.passage)}</div>
            </section>
          )}
          <section>
            <h2 className="text-xs font-semibold text-ink-secondary mb-1.5">Question</h2>
            <div lang="vi" className="text-[15.5px] leading-[1.68]">{blocks(detail.content)}</div>
          </section>
          <AnswerView detail={detail} hideAnswerKeys={hideAnswerKeys} />
          <section className="pt-3 border-t border-rule">
            <h2 className="text-xs font-semibold text-ink-secondary mb-1.5">Explanation</h2>
            {hideAnswerKeys
              ? <p className="text-sm text-ink-secondary">Explanations are hidden for contributor accounts.</p>
              : detail.explanation?.length
                ? <div lang="vi" className="text-sm leading-[1.65]">{blocks(detail.explanation)}</div>
                : <p className="text-sm text-ink-secondary">No explanation saved for this version.</p>}
          </section>
        </div>
      </div>
    </article>
  )
}

function AnswerView({ detail, hideAnswerKeys }: { detail: QuestionDetail; hideAnswerKeys: boolean }) {
  const key = hideAnswerKeys ? null : detail.answerKey
  const interaction = detail.interaction
  const options: { id: string; content: ContentBlock[] }[] = Array.isArray(interaction.options) ? interaction.options : []
  const blocks = (value: ContentBlock[]) => <ContentBlocks blocks={labelImages(value, detail.imageCodes)} attemptId="" apiVersion="v1" imageSource={adminImageUrl} />
  const correct = new Set<string>(key?.type === 'SINGLE_CHOICE' ? [key.optionId] : key?.type === 'MULTIPLE_CHOICE' ? key.optionIds : [])
  const formattedLines = useMemo(() => formatBankAnswerLines(interaction, key), [interaction, key])
  return (
    <section className="pt-3 border-t border-rule" data-testid="admin-answer">
      <h2 className="text-xs font-semibold text-ink-secondary mb-2">
        Answer {hideAnswerKeys ? '(hidden for contributor accounts)' : key ? '' : '(no key stored)'}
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
