import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ADMIN_STATES, AdminError, adminImageUrl, adminLogin, adminLogout, adminSession, changeQuestion, difficultyLine, loadOverview, loadQuestion,
  loadQuestions, refreshBank, SECTION_NAMES, SECTIONS,
  type EffectiveDifficulty, type JobResult, type Overview, type QuestionAction, type QuestionDetail, type QuestionSummary, type Section,
  type StudioRating,
} from '@/api/admin'
import { ContentBlocks, TextWithMath } from '@/content/ContentBlocks'
import { AiStudio, type StudioDraft } from './AiStudio'
import { CoveragePanel } from './CoveragePanel'
import { PublishLivePanel } from './PublishLivePanel'
import { buttonClass, Notice } from '@/ui/Shell'
import type { ContentBlock } from '@/api/types'
import { IconChart, IconGlobe, IconList, IconRefresh, IconShield, IconSignOut, IconSpark } from '@/admin/AdminIcons'
import { DifficultyBadge, LEVELS, LevelWord, levelOf, percent, raterName } from '@/admin/DifficultyBadge'
import { Pagination } from '@/admin/Pagination'
import { filterQuestions } from '@/admin/question-filters'
import { SECTION_ACCENT } from '@/admin/SectionChip'
import { StateBadge } from '@/admin/StateBadge'

// The owner's admin page. On the local demo: the whole Bank, its coverage, the AI studio and the live publish. On the
// public site the same page only shows the Bank (overview.readOnly). It is in English (owner-facing, lang="en" inside
// the Vietnamese document); question text stays as written and is marked lang="vi".

const messageOf = (error: unknown) => (error as AdminError)?.message || 'The request did not complete.'
const sessionLost = (error: unknown) => [401, 403].includes((error as AdminError)?.status)
const inputClass = 'min-h-[44px] px-3 text-sm bg-paper-sheet text-ink border border-rule-strong rounded-[3px] focus:border-ink'
const STATES = ADMIN_STATES
const number = new Intl.NumberFormat('en-US')

/** A copy of content blocks whose images show their library code as a caption, so a figure can be found by its code. */
function labelImages(blocks: ContentBlock[] | null | undefined, codes: Record<string, string>): ContentBlock[] | null | undefined {
  if (!blocks) return blocks
  return blocks.map((block) => block.type === 'image' && codes[block.assetVersionId]
    ? { ...block, caption: [codes[block.assetVersionId], block.caption].filter(Boolean).join(' · ') } : block)
}

type Tab = 'questions' | 'coverage' | 'ai' | 'live'
const TABS: Record<Tab, { label: string; Icon: typeof IconList }> = {
  questions: { label: 'All questions', Icon: IconList },
  coverage: { label: 'Coverage', Icon: IconChart },
  ai: { label: 'AI studio', Icon: IconSpark },
  live: { label: 'Live site', Icon: IconGlobe },
}

export function AdminScreen() {
  const [state, setState] = useState<'loading' | 'login' | 'in'>('loading')
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => {
    document.title = 'TSA Practice · Admin'
    adminSession().then((ok) => setState(ok ? 'in' : 'login'), (error) => { setMessage(messageOf(error)); setState('login') })
  }, [])
  const lost = useCallback((text = 'Your admin session ended. Sign in again.') => { setMessage(text); setState('login') }, [])
  if (state === 'loading') return <main lang="en" className="flex-1 px-8 py-16 text-center text-sm text-ink-secondary" role="status">Opening the admin page…</main>
  if (state === 'login') return <AdminLogin message={message} onSignedIn={() => { setMessage(null); setState('in') }} />
  return <AdminWorkspace onSessionLost={lost} onSignedOut={() => { setMessage('Signed out.'); setState('login') }} />
}

function AdminLogin({ message, onSignedIn }: { message: string | null; onSignedIn: () => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true); setError(null)
    try { await adminLogin(username, password); setPassword(''); onSignedIn() }
    catch (failure) { setError(messageOf(failure)) }
    finally { setBusy(false) }
  }
  return (
    <main lang="en" className="flex-1 grid place-items-center px-4 py-10 sm:py-16">
      <section aria-labelledby="admin-sign-in-title"
        className="w-full max-w-[440px] border border-rule-strong rounded-[10px] bg-paper-sheet px-6 py-7 sm:px-8 sm:py-9 shadow-[0_1px_2px_rgba(27,34,48,0.06),0_18px_40px_-18px_rgba(27,34,48,0.28)]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-ink text-paper-sheet shrink-0"><IconShield size={20} /></span>
          <span className="grid leading-tight">
            <span className="font-display text-lg font-bold text-ink tracking-tight">TSA Practice</span>
            <span className="text-xs font-semibold text-ink-secondary">Owner's admin page</span>
          </span>
        </div>
        <h1 id="admin-sign-in-title" className="mt-7 font-display text-[30px] leading-[1.1] font-semibold text-ink">Admin sign-in</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">For the site's owner only; students do not need an account.</p>
        <p className="mt-3 flex gap-2 border border-rule border-l-[3px] border-l-ochre bg-ochre-wash rounded-[3px] px-3 py-2 text-[13px] leading-snug text-ink" data-testid="admin-login-note">
          On the public site this page is view-only: it shows the questions, and changes are made on the owner's computer.
        </p>
        {(error || message) && <div className="mt-5"><Notice tone={error ? 'error' : 'info'} testId="admin-login-message">{error ?? message}</Notice></div>}
        <form onSubmit={submit} className="mt-6 grid gap-4" data-testid="admin-login">
          <label className="grid gap-1 text-sm font-semibold">Username
            <input className={`${inputClass} w-full`} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} data-testid="admin-username" required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">Password
            <input className={`${inputClass} w-full`} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="admin-password" required />
          </label>
          <button type="submit" disabled={busy} className={`${buttonClass.ink} w-full mt-1`} data-testid="admin-submit">{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </section>
    </main>
  )
}

function AdminWorkspace({ onSessionLost, onSignedOut }: { onSessionLost: (text?: string) => void; onSignedOut: () => void }) {
  const [tab, setTab] = useState<Tab>('questions')
  const [overview, setOverview] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [bankVersion, setBankVersion] = useState(0)
  const [draft, setDraft] = useState<StudioDraft | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const fail = useCallback((failure: unknown) => { if (sessionLost(failure)) onSessionLost(); else setError(messageOf(failure)) }, [onSessionLost])
  const reloadOverview = useCallback(async () => {
    try { setOverview(await loadOverview()) } catch (failure) { fail(failure) }
  }, [fail])
  useEffect(() => { void reloadOverview() }, [reloadOverview])
  // The public site only shows the Bank; the Live site tab exists where the live publish job does.
  const writable = overview !== null && !overview.readOnly
  const tabs: Tab[] = writable ? ['questions', 'coverage', 'ai', ...(overview.livePublish ? ['live' as const] : [])] : ['questions']
  const open = (next: Tab) => { setError(null); setTab(next) }
  const toStudio = (next: StudioDraft) => { setDraft(next); open('ai') }
  const bankChanged = useCallback(async () => { await reloadOverview(); setBankVersion((value) => value + 1) }, [reloadOverview])
  const refresh = async () => {
    setRefreshing(true); setError(null)
    try { await refreshBank(); await bankChanged() } catch (failure) { fail(failure) } finally { setRefreshing(false) }
  }
  const signOut = async () => { try { await adminLogout() } catch { /* the session ends either way */ } onSignedOut() }
  const small = 'inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold border rounded-[3px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

  return (
    <main lang="en" className="flex-1 px-4 sm:px-8 py-6 w-full max-w-[1680px] mx-auto" data-testid="admin-workspace">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 font-display text-[28px] leading-tight font-semibold text-ink"><IconShield size={22} className="text-pen-red shrink-0" />Admin</h1>
          {overview && (
            <p className="mt-1 text-xs text-ink-secondary" data-testid="admin-overview">
              {overview.total} question versions · {overview.contentMode === 'REHEARSAL' ? 'rehearsal content' : 'real Bank'} · read {new Date(overview.readAt).toLocaleString()}
              {overview.readOnly ? ' · view only (public site)' : ''}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {writable && overview.canRefresh && (
            <button type="button" onClick={refresh} disabled={refreshing} data-testid="admin-refresh" title="Read the Bank again after a change made outside this page"
              className={`${small} text-ink bg-paper-sheet border-rule-strong hover:border-ink`}>
              <IconRefresh size={14} className={refreshing ? 'animate-spin' : ''} />{refreshing ? 'Re-reading…' : 'Re-read the Bank'}
            </button>
          )}
          <button type="button" onClick={signOut} data-testid="admin-logout" className={`${small} text-pen-red border-pen-red bg-paper-sheet hover:bg-pen-red-wash`}>
            <IconSignOut size={14} />Sign out · AdminBao
          </button>
        </div>
      </header>
      {overview && <SectionStats overview={overview} />}
      <nav aria-label="Admin sections" className="mt-6 flex flex-wrap gap-x-1 border-b border-rule-strong">
        {tabs.map((key) => {
          const { label, Icon } = TABS[key]
          return (
            <button key={key} type="button" aria-pressed={tab === key} data-testid={`admin-tab-${key}`} onClick={() => open(key)}
              className={`-mb-px inline-flex items-center gap-2 px-3 sm:px-4 min-h-[44px] text-sm font-semibold border-b-2 cursor-pointer transition-colors ${tab === key ? 'border-pen-red text-ink' : 'border-transparent text-ink-secondary hover:text-ink hover:border-rule-strong'}`}>
              <Icon size={15} />{label}
              {key === 'questions' && overview && <span className="tabular-figures text-[11px] font-normal text-ink-secondary">{number.format(overview.total)}</span>}
            </button>
          )
        })}
      </nav>
      {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
      <div className="mt-6">
        {tab === 'questions' && <QuestionsTab bankVersion={bankVersion} canChange={overview?.jobs.available === true && !overview.readOnly} onError={fail} onBankChanged={bankChanged} />}
        {tab === 'coverage' && writable && (
          <CoveragePanel bankVersion={bankVersion} onError={fail} onFill={(section, request) => toStudio({ section, text: request })}
            onQueue={(section, batches) => toStudio({ section, batches })} />
        )}
        {tab === 'ai' && writable && (overview.studio
          ? <AiStudio overview={overview} onError={fail} onBankChanged={bankChanged} draft={draft} onDraftUsed={() => setDraft(null)} onShowCoverage={() => open('coverage')} />
          : <Notice tone="info" testId="admin-ai-unavailable">The AI studio is not available in this demo.</Notice>)}
        {tab === 'live' && writable && overview.livePublish && <PublishLivePanel onError={fail} />}
      </div>
    </main>
  )
}

/** One compact card per section: how many versions it has and how many are in each state. */
function SectionStats({ overview }: { overview: Overview }) {
  const states = STATES.filter((stateName) => SECTIONS.some((section) => overview.counts[section]?.[stateName]))
  if (states.length === 0) return null
  return (
    <ul className="mt-5 grid gap-3 grid-cols-1 sm:grid-cols-3" aria-label="Question versions per section" data-testid="admin-counts">
      {SECTIONS.map((section) => {
        const counts = overview.counts[section] ?? {}
        const total = states.reduce((sum, stateName) => sum + (counts[stateName] ?? 0), 0)
        return (
          <li key={section} className={`min-w-0 border border-rule-strong border-l-[4px] ${SECTION_ACCENT[section]} rounded-[6px] bg-paper-sheet px-4 py-3`} data-testid={`admin-count-${section}`}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold text-ink">{SECTION_NAMES[section]}</h2>
              <p className="text-xs text-ink-secondary"><span className="tabular-figures text-lg font-semibold text-ink">{number.format(total)}</span> versions</p>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {states.map((stateName) => <StateBadge key={stateName} state={stateName} count={counts[stateName] ?? 0} />)}
            </div>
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
        data-testid="admin-question-item"
        className={`w-full text-left px-3 py-2.5 border-l-[3px] cursor-pointer transition-colors ${selected ? 'bg-ochre-wash border-l-pen-red' : 'border-l-transparent hover:bg-paper'}`}>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-ink-secondary">
          <span className="font-mono text-[12px] text-ink" data-testid="admin-question-id">{item.displayId}</span>
          <StateBadge state={item.state} eligible={item.eligible} />
          <DifficultyBadge difficulty={item.difficulty} />
          <span>{SECTION_NAMES[item.section]}</span>
          <span>{item.interactionType}</span><span>v{item.versionNo}</span>
          {item.imageCodes.length > 0 && <span className="font-mono">{item.imageCodes.join(' ')}</span>}
          {!item.hasKey && <span className="text-pen-red">no key</span>}
          {item.aiReview && <span className={item.aiReview === 'PASS' ? 'text-ink-green' : 'text-pen-red'} data-testid="admin-ai-review">{item.aiReview === 'PASS' ? 'AI-checked ✓' : `AI: ${item.aiReview}`}</span>}
        </span>
        <span lang={item.preview ? 'vi' : undefined} data-testid="admin-question-preview" className="mt-1 text-sm leading-[1.5] text-ink line-clamp-2">
          {item.preview ? <TextWithMath text={item.preview} /> : '(no text)'}
        </span>
      </button>
    </li>
  )
})

function QuestionsTab({ bankVersion, canChange, onError, onBankChanged }: {
  bankVersion: number; canChange: boolean; onError: (error: unknown) => void; onBankChanged: () => Promise<void>
}) {
  const [items, setItems] = useState<QuestionSummary[] | null>(null)
  const [section, setSection] = useState<'' | Section>('')
  const [stateName, setStateName] = useState('')
  const [level, setLevel] = useState('')
  const [type, setType] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(50)
  const [selected, setSelected] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  // Re-read after every Bank change; the open question stays open (an older version shows as superseded).
  useEffect(() => { loadQuestions().then((data) => setItems(data.items), onError) }, [onError, bankVersion])
  const types = useMemo(() => [...new Set((items ?? []).map((item) => item.interactionType))].sort(), [items])
  const filtered = useMemo(() => filterQuestions(items ?? [], { section, stateName, level, type, search }), [items, section, stateName, level, type, search])
  useEffect(() => { setPage(0) }, [section, stateName, level, type, search])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages - 1)
  const shown = filtered.slice(current * pageSize, current * pageSize + pageSize)
  const filtering = Boolean(section || stateName || level || type || search)
  // A new page starts at the list's top: bring that top into view when the owner paged from further down.
  const goToPage = (next: number) => {
    setPage(next)
    const top = listRef.current
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start' })
  }
  // A new page size keeps the first question of the current page on screen.
  const changePageSize = (size: number) => { setPage(Math.floor((current * pageSize) / size)); setPageSize(size) }
  const clearFilters = () => { setSection(''); setStateName(''); setLevel(''); setType(''); setSearch('') }

  if (!items) return <p role="status" className="text-sm text-ink-secondary">Loading the Bank…</p>
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-6">
      <section aria-label="Question list" className="min-w-0">
        <div className="flex flex-wrap gap-2">
          <select aria-label="Section" className={inputClass} value={section} onChange={(e) => setSection(e.target.value as Section | '')} data-testid="admin-filter-section">
            <option value="">All sections</option>{SECTIONS.map((value) => <option key={value} value={value}>{SECTION_NAMES[value]}</option>)}
          </select>
          <select aria-label="State" className={inputClass} value={stateName} onChange={(e) => setStateName(e.target.value)} data-testid="admin-filter-state">
            <option value="">All states</option>{STATES.map((value) => <option key={value} value={value}>{value}</option>)}
            <option value="AI_PASS">DRAFT, AI-checked ✓</option>
          </select>
          <select aria-label="Difficulty" className={inputClass} value={level} onChange={(e) => setLevel(e.target.value)} data-testid="admin-filter-difficulty">
            <option value="">All levels</option>{LEVELS.map((value) => <option key={value} value={value}>{value}</option>)}
            <option value="UNRATED">Unrated</option>
          </select>
          <select aria-label="Type" className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>{types.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <input aria-label="Search" placeholder="Search text or ID" title="Search the text, a question ID (Q-…, MATH-…), an image code (IMG-…) or the taxonomy"
            className={`${inputClass} flex-1 min-w-[12rem]`} value={search} onChange={(e) => setSearch(e.target.value)} data-testid="admin-search" />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-xs text-ink-secondary" data-testid="admin-result-count">{filtered.length} of {items.length} versions</p>
          {filtering && <button type="button" className="text-xs font-semibold text-ink underline underline-offset-2 cursor-pointer" onClick={clearFilters} data-testid="admin-clear-filters">Clear filters</button>}
        </div>
        <ul ref={listRef} className="mt-2 scroll-mt-4 divide-y divide-rule border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" data-testid="admin-question-list">
          {shown.map((item) => <QuestionListRow key={item.versionId} item={item} selected={selected === item.versionId} onSelect={setSelected} />)}
          {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-secondary">No question matches these filters.</li>}
        </ul>
        <Pagination page={current} pageSize={pageSize} total={filtered.length} onPage={goToPage} onPageSize={changePageSize} />
      </section>
      <section aria-label="Question" className="min-w-0">
        {selected ? <QuestionPanel key={selected} versionId={selected} bankVersion={bankVersion} canChange={canChange} onError={onError} onBankChanged={onBankChanged} />
          : <p className="border border-dashed border-rule-strong rounded-[6px] px-4 py-8 text-center text-sm text-ink-secondary">Choose a question to see it with its answer key and explanation.</p>}
      </section>
    </div>
  )
}

const ACTION_LABELS: Record<QuestionAction, string> = { PUBLISH: 'Publish', WITHHOLD: 'Withhold', RESTORE: 'Back to draft', MOVE: 'Move' }

// One question at a time: check (writes nothing), then confirm with the printed phrase. Versions are immutable, so a
// move adds a new version; the Bank is backed up before every change.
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
  return (
    <section className="mt-4 border border-rule rounded-[6px] bg-paper p-3" aria-label="Change status or section" data-testid="admin-question-actions">
      <h2 className="text-xs font-semibold text-ink-secondary">Change status or section</h2>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        {detail.state === 'DRAFT' && (
          <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => run({ action: 'PUBLISH' })} data-testid="admin-action-publish">Publish</button>
        )}
        {detail.state === 'QUARANTINED' && (
          <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => run({ action: 'RESTORE' })} data-testid="admin-action-restore">Back to draft</button>
        )}
        {active && (
          <>
            <label className="grid gap-1 text-xs font-semibold">Move to
              <select className={inputClass} value={target} onChange={(e) => setTarget(e.target.value as Section)} data-testid="admin-action-section">
                {SECTIONS.filter((value) => value !== detail.section).map((value) => <option key={value} value={value}>{SECTION_NAMES[value]}</option>)}
              </select>
            </label>
            <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => run({ action: 'MOVE', section: target })} data-testid="admin-action-move">Move</button>
          </>
        )}
      </div>
      {active && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs font-semibold flex-1 min-w-[12rem]">Reason to withhold
            <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="for example: the key needs checking" data-testid="admin-action-reason" />
          </label>
          <button type="button" className={buttonClass.secondary} disabled={busy || reason.trim().length < 5} onClick={() => run({ action: 'WITHHOLD', reason })} data-testid="admin-action-withhold">Withhold</button>
        </div>
      )}
      {busy && <p role="status" className="mt-2 text-sm text-ink-secondary">Working… (a change can take a minute)</p>}
      {phrase && pending && (
        <button type="button" className={`${buttonClass.primary} mt-2`} disabled={busy} onClick={() => run(pending, phrase)} data-testid="admin-action-confirm">
          Confirm {ACTION_LABELS[pending.action].toLowerCase()} ({phrase})
        </button>
      )}
      <JobOutput result={result} testId="admin-action-output" />
      {result?.ok && !pending && <p className="mt-2 text-xs text-ink-secondary">Students see the change after the demo restarts (or after the Bank is uploaded to the server).</p>}
    </section>
  )
}

function JobOutput({ result, testId }: { result: JobResult | null; testId: string }) {
  if (!result) return null
  return (
    <div className="mt-3">
      <Notice tone={result.ok ? 'success' : 'error'}>{result.ok ? 'Finished.' : `Stopped${result.code ? ` (${result.code})` : ''}.`}</Notice>
      <pre className="mt-2 text-xs whitespace-pre-wrap bg-paper-recessed border border-rule rounded-[3px] p-3 max-h-[24rem] overflow-y-auto" data-testid={testId}>{result.output || '(no output)'}</pre>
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

function QuestionPanel({ versionId, bankVersion, canChange, onError, onBankChanged }: {
  versionId: string; bankVersion: number; canChange: boolean; onError: (error: unknown) => void; onBankChanged: () => Promise<void>
}) {
  const [detail, setDetail] = useState<QuestionDetail | null>(null)
  // The panel is keyed by version; after a Bank change the details are re-read in place, keeping the change's result.
  useEffect(() => { loadQuestion(versionId).then(setDetail, onError) }, [versionId, bankVersion, onError])
  if (!detail) return <p role="status" className="text-sm text-ink-secondary">Loading the question…</p>
  const blocks = (value: ContentBlock[] | null | undefined) => <ContentBlocks blocks={labelImages(value, detail.imageCodes)} attemptId="" apiVersion="v1" imageSource={adminImageUrl} />
  const codes = [...new Set(Object.values(detail.imageCodes))]
  return (
    <article className="border border-rule-strong rounded-[6px] bg-paper-sheet p-4 sm:p-5 xl:sticky xl:top-20 max-h-none xl:max-h-[calc(100dvh-6rem)] overflow-y-auto" data-testid="admin-question">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
        <dt className="font-semibold">ID</dt><dd className="font-mono" data-testid="admin-detail-id">{detail.displayId}</dd>
        <dt className="font-semibold">State</dt>
        <dd className="flex flex-wrap items-center gap-x-2 gap-y-1"><StateBadge state={detail.state} eligible={detail.eligible} />{detail.quarantineReason && <span>{detail.quarantineReason}</span>}</dd>
        <dt className="font-semibold">Section</dt><dd>{SECTION_NAMES[detail.section]} · {detail.domainId} · {detail.skillIds.join(', ')}</dd>
        <dt className="font-semibold">Type</dt><dd>{detail.interactionType} · {detail.schemaVersion}{detail.difficulty?.target ? ` · ${detail.difficulty.target}` : ''}</dd>
        <dt className="font-semibold">Difficulty</dt><dd className="grid gap-1" data-testid="admin-detail-difficulty">
          <span className="flex flex-wrap items-center gap-2"><DifficultyBadge difficulty={detailDifficulty(detail)} /><span>{difficultyLine(detail)}</span></span>
          {detail.studioRating && <StudioRatingLine rating={detail.studioRating} />}
          {detail.rating && (
            <details>
              <summary className="cursor-pointer text-ink-secondary">AI-estimated, not measured · {detail.rating.rubricVersion}</summary>
              <ul className="mt-1 space-y-1">
                {detail.rating.raters.map((rater, index) => (
                  <li key={`${rater.role}-${index}`}><span className="font-mono">{rater.role} {rater.rater}</span> <LevelWord level={rater.level} />{rater.reason ? ` · ${rater.reason}` : ''}</li>
                ))}
              </ul>
            </details>
          )}
        </dd>
        <dt className="font-semibold">Taxonomy</dt><dd>{detail.taxonomy}</dd>
        {detail.exchangeId && <><dt className="font-semibold">Exchange id</dt><dd className="font-mono">{detail.exchangeId} ({detail.batchId})</dd></>}
        {codes.length > 0 && <><dt className="font-semibold">Images</dt><dd className="font-mono" data-testid="admin-detail-images">{codes.join(', ')}</dd></>}
        <dt className="font-semibold">Sources</dt><dd>{detail.sources.join('; ') || '—'}</dd>
        <dt className="font-semibold">Version</dt><dd className="font-mono break-all">v{detail.versionNo} · {detail.versionId}</dd>
      </dl>
      {canChange && <QuestionActions detail={detail} onError={onError} onBankChanged={onBankChanged} />}
      {detail.passage && (
        <section className="mt-4 border-l-[3px] border-l-ochre pl-3">
          <h2 className="text-xs font-semibold text-ink-secondary mb-2">Passage</h2>
          <div lang="vi" className="text-[15px] leading-relaxed">{blocks(detail.passage)}</div>
        </section>
      )}
      <section className="mt-4">
        <h2 className="text-xs font-semibold text-ink-secondary mb-2">Question</h2>
        <div lang="vi" className="text-[15px] leading-relaxed">{blocks(detail.content)}</div>
      </section>
      <AnswerView detail={detail} />
      <section className="mt-4">
        <h2 className="text-xs font-semibold text-ink-secondary mb-2">Explanation</h2>
        {detail.explanation?.length ? <div lang="vi" className="text-sm leading-relaxed">{blocks(detail.explanation)}</div> : <p className="text-sm text-ink-secondary">No explanation.</p>}
      </section>
    </article>
  )
}

function AnswerView({ detail }: { detail: QuestionDetail }) {
  const key = detail.answerKey
  const interaction = detail.interaction
  const options: { id: string; content: ContentBlock[] }[] = Array.isArray(interaction.options) ? interaction.options : []
  const blocks = (value: ContentBlock[]) => <ContentBlocks blocks={labelImages(value, detail.imageCodes)} attemptId="" apiVersion="v1" imageSource={adminImageUrl} />
  const correct = new Set<string>(key?.type === 'SINGLE_CHOICE' ? [key.optionId] : key?.type === 'MULTIPLE_CHOICE' ? key.optionIds : [])
  return (
    <section className="mt-4" data-testid="admin-answer">
      <h2 className="text-xs font-semibold text-ink-secondary mb-2">Answer {key ? '' : '(no key stored)'}</h2>
      {options.length > 0 && (
        <ol className="grid gap-2">
          {options.map((option) => (
            <li key={option.id} data-correct={correct.has(option.id) ? 'true' : undefined}
              className={`flex gap-3 border rounded-[3px] px-3 py-2 ${correct.has(option.id) ? 'border-ink-green bg-ink-green-wash' : 'border-rule'}`}>
              <span className="font-semibold uppercase">{option.id}{correct.has(option.id) ? ' ✓' : ''}</span>
              <div lang="vi" className="min-w-0 flex-1 text-sm">{blocks(option.content)}</div>
            </li>
          ))}
        </ol>
      )}
      {interaction.type === 'TRUE_FALSE_GROUP' && Array.isArray(interaction.statements) && (
        <ol className="grid gap-2">
          {interaction.statements.map((statement: any) => {
            const value = key?.values?.[statement.id]
            return (
              <li key={statement.id} lang="vi" className="flex gap-3 border border-rule rounded-[3px] px-3 py-2">
                <span className="font-semibold">{statement.label ?? statement.id}</span>
                <div className="min-w-0 flex-1 text-sm">{statement.content ? blocks(statement.content) : statement.text ? <TextWithMath text={statement.text} /> : null}</div>
                <span className={`font-semibold ${value === true ? 'text-ink-green' : value === false ? 'text-pen-red' : ''}`}>{value === true ? 'Đúng' : value === false ? 'Sai' : '?'}</span>
              </li>
            )
          })}
        </ol>
      )}
      {key && options.length === 0 && interaction.type !== 'TRUE_FALSE_GROUP' && (
        <pre className="text-xs bg-paper-recessed border border-rule rounded-[3px] p-3 overflow-x-auto" data-testid="admin-answer-key">{JSON.stringify(key, null, 2)}</pre>
      )}
    </section>
  )
}
