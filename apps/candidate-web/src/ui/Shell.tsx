import React, { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { loadDemoNotice, type DemoNotice } from '@legacy/demo-notice.js'
import { HOME_HREF, MODES, modeHref, type PracticeMode, type StudentPage } from '@/api/mode'
import { IconChevronRight, IconGrid, IconKey } from '@/components/Icons'
import { GeneralFeedbackModal } from '@/components/FeedbackWidgets'

export function Masthead({ mode, actorLabel, onLogout, sticky = true, adminPath, adminCurrent = false, compact = false }: {
  mode: StudentPage
  actorLabel?: string
  onLogout?: () => void
  sticky?: boolean
  // The admin page of a demo server (local and public); shown as the "Quản trị" button, marked current on that page.
  adminPath?: string
  adminCurrent?: boolean
  // The admin page: a slimmer bar (desktop owner tool), leaving the screen to the workspace.
  compact?: boolean
}) {
  const height = compact ? 'min-h-[34px]' : 'min-h-[44px]'
  return (
    <header className={`${sticky ? 'sticky top-0' : 'relative'} z-30 bg-paper-sheet border-b border-rule print:hidden`}>
      <div className={`mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 sm:px-8 ${compact ? 'py-1' : 'py-2'}`}>
        <div className="flex items-baseline gap-3 min-w-0">
          <a href={HOME_HREF} className={`inline-flex items-center ${height} font-display font-semibold ${compact ? 'text-lg' : 'text-xl'} text-ink tracking-tight`}>TSA Practice</a>
          <span className="hidden md:inline text-xs text-ink-muted">Bản luyện tập không chính thức</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <nav aria-label="Chế độ luyện tập" className="flex flex-wrap items-center gap-1">
            {(Object.keys(MODES) as PracticeMode[]).map((key) => (
              <a
                key={key}
                href={modeHref(key)}
                aria-current={key === mode ? 'page' : undefined}
                data-testid={`mode-${key}`}
                className={`relative px-3 ${height} inline-flex items-center text-sm font-semibold rounded-md transition-colors ${
                  key === mode ? 'text-accent-strong after:absolute after:inset-x-3 after:bottom-0 after:h-[2px] after:bg-accent' : 'text-ink-secondary hover:text-ink hover:bg-paper-recessed'
                }`}
              >
                {MODES[key].label}
              </a>
            ))}
          </nav>
          {adminPath && (
            <>
              <span aria-hidden="true" className="hidden sm:block w-px h-5 mx-1.5 bg-rule-strong" />
              <a
                href={adminPath}
                data-testid="admin-link"
                aria-current={adminCurrent ? 'page' : undefined}
                className={`px-3 ${height} inline-flex items-center gap-1.5 text-sm font-semibold rounded-md transition-colors ${
                  adminCurrent ? 'bg-ink text-paper-sheet' : 'text-ink-secondary hover:text-ink hover:bg-paper-recessed'
                }`}
              >
                <IconKey size={14} /> Quản trị
              </a>
            </>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              data-testid="logout"
              className="ml-1 px-3 min-h-[44px] text-sm font-semibold text-ink-secondary hover:text-ink hover:bg-paper-recessed rounded-md cursor-pointer"
            >
              Đăng xuất{actorLabel ? ` · ${actorLabel}` : ''}
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

/** Unofficial, non-profit and content-source notice, shown only when the demo server supplies one. */
export function DemoNoticePanel() {
  const [notice, setNotice] = useState<DemoNotice | null>(null)
  useEffect(() => {
    let alive = true
    loadDemoNotice().then((value) => { if (alive) setNotice(value) }, () => {})
    return () => { alive = false }
  }, [])
  if (!notice) return null
  const rehearsal = notice.contentMode === 'REHEARSAL'
  return (
    <aside data-testid="demo-notice" aria-label="Thông tin về trang luyện tập"
      className={`${rehearsal ? 'demo-notice--rehearsal ' : ''}border border-rule bg-paper-recessed/60 px-4 py-3 text-[13px] leading-relaxed text-ink-secondary rounded-lg`}>
      {rehearsal && <strong data-testid="demo-notice-mode" className="block mb-1 text-xs tracking-wide text-ochre-text">DIỄN TẬP · NỘI DUNG TỔNG HỢP</strong>}
      <ul className="list-disc pl-5 space-y-0.5">
        <li data-testid="demo-notice-unofficial">Luyện tập không chính thức — không liên kết với Đại học Bách khoa Hà Nội (HUST).</li>
        <li data-testid="demo-notice-nonprofit">Dự án phi lợi nhuận: không quảng cáo, không thu phí.</li>
        <li data-testid="demo-notice-source">Nguồn nội dung: {notice.sourceCredit.vi}</li>
      </ul>
    </aside>
  )
}

export function PageFooter() {
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  return (
    <>
      <footer className="mt-auto border-t border-rule bg-paper px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-ink-secondary print:hidden">
        <span className="flex flex-wrap items-center gap-x-2">
          <span>TSA Practice — bản luyện tập không chính thức cho học sinh THPT tự ôn tập.</span>
          <a href="/student/?page=about" data-testid="about-link" className="underline underline-offset-2 text-ink inline-flex items-center min-h-[44px] min-w-[44px] px-1">Giới thiệu</a>
          <button type="button" onClick={() => setFeedbackOpen(true)} data-testid="footer-feedback"
            className="underline underline-offset-2 text-ink inline-flex items-center min-h-[44px] min-w-[44px] px-1 cursor-pointer">
            Góp ý
          </button>
        </span>
        <span className="text-ink-muted">Phím tắt khi làm bài: <kbd className="font-sans">A–D</kbd> chọn · <kbd className="font-sans">N</kbd> câu sau · <kbd className="font-sans">P</kbd> câu trước · <kbd className="font-sans">F</kbd> đánh dấu</span>
      </footer>
      <GeneralFeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </>
  )
}

export function Notice({ tone = 'info', children, testId }: { tone?: 'info' | 'error' | 'success'; children: React.ReactNode; testId?: string }) {
  const styles = {
    info: 'border-l-accent bg-accent-wash',
    error: 'border-l-danger bg-danger-wash',
    success: 'border-l-ink-green bg-ink-green-wash',
  }[tone]
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} data-testid={testId}
      className={`border border-rule border-l-[3px] ${styles} px-4 py-3 text-sm leading-relaxed text-ink rounded-lg`}>
      {children}
    </p>
  )
}

const BUTTON_BASE = 'inline-flex items-center justify-center gap-2 min-h-[44px] text-sm font-semibold border rounded-lg cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

export const buttonClass = {
  /** The one main action of a view (next question, start, confirm). */
  primary: `${BUTTON_BASE} px-5 bg-accent text-white border-accent hover:bg-accent-hover hover:border-accent-hover`,
  ink: `${BUTTON_BASE} px-5 bg-ink text-paper-sheet border-ink hover:bg-ink-secondary`,
  secondary: `${BUTTON_BASE} px-4 bg-paper-sheet text-ink border-rule-strong hover:border-control hover:bg-paper`,
  /** Low-emphasis tools next to the content (report, print); text with a hover fill. */
  quiet: `${BUTTON_BASE} px-3 bg-transparent text-ink-secondary border-transparent hover:bg-paper-recessed hover:text-ink`,
}

/** The top-bar switch for the question board on wide screens; the board itself has its own hide and show buttons. */
export function PanelToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={!open} onClick={onToggle} data-testid="panel-toggle"
      className="hidden lg:inline-flex items-center gap-2 px-3 min-h-[44px] text-sm font-semibold text-ink-secondary hover:text-ink hover:bg-paper-recessed rounded-lg cursor-pointer">
      <IconGrid size={14} /> {open ? 'Ẩn bảng câu hỏi' : 'Hiện bảng câu hỏi'}
    </button>
  )
}

// The board's hide button and the hidden board's show button replace each other; focus follows to the new one.
const BOARD_HIDE_ID = 'question-board-hide'
const BOARD_SHOW_ID = 'question-board-show'

function swapBoard(change: () => void, focusId: string) {
  flushSync(change)
  document.getElementById(focusId)?.focus()
}

/** The question board's header row: its title and the "Ẩn" button. */
export function BoardHeader({ children, onHide }: { children: React.ReactNode; onHide: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm font-semibold text-ink">{children}</p>
      <button type="button" id={BOARD_HIDE_ID} data-testid="panel-hide" aria-label="Ẩn bảng câu hỏi" onClick={() => swapBoard(onHide, BOARD_SHOW_ID)}
        className="inline-flex shrink-0 items-center gap-1.5 px-3 min-h-[44px] min-w-[44px] -mr-2 text-sm font-semibold text-ink-secondary hover:text-ink hover:bg-paper-recessed rounded-lg cursor-pointer">
        <IconChevronRight size={13} className="-rotate-90 lg:rotate-0" /> Ẩn
      </button>
    </div>
  )
}

/**
 * The hidden question board: one row under the question on phones ("Bảng câu hỏi · Đã làm n/N" and "Hiện"), a slim
 * tab on the right edge from 1024 px. The tab is fixed, so the question area keeps `testLayout().main` clear of it.
 */
export function HiddenBoard({ summary, onShow }: { summary: React.ReactNode; onShow: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-rule bg-paper px-4 py-1 lg:contents" data-testid="panel-hidden">
      <p className="min-w-0 text-sm text-ink-secondary lg:hidden"><span className="font-semibold text-ink">Bảng câu hỏi</span> · {summary}</p>
      <button type="button" id={BOARD_SHOW_ID} data-testid="panel-show" aria-label="Hiện bảng câu hỏi" onClick={() => swapBoard(onShow, BOARD_HIDE_ID)}
        className="inline-flex shrink-0 items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] text-sm font-semibold border border-rule-strong bg-paper-sheet text-ink hover:border-control rounded-lg cursor-pointer transition-colors
          lg:fixed lg:right-0 lg:top-1/2 lg:z-20 lg:-translate-y-1/2 lg:flex-col lg:gap-2 lg:w-11 lg:px-0 lg:py-3.5 lg:border-r-0 lg:rounded-r-none lg:shadow-[-4px_0_12px_-8px_rgba(28,34,45,0.35)]">
        <IconChevronRight size={13} className="rotate-90 lg:rotate-180" />
        <span className="lg:hidden">Hiện</span>
        <span className="hidden lg:block [writing-mode:vertical-rl] rotate-180 tracking-wide">Bảng câu hỏi</span>
      </button>
    </div>
  )
}

/** Layout classes for a test screen: the question area, the optional passage split and the board column. */
export function testLayout(open: boolean, passage: boolean) {
  return {
    body: open ? 'flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] min-h-0' : 'flex-1 grid grid-cols-1 grid-rows-[1fr_auto] min-h-0',
    width: passage ? 'max-w-[1440px]' : 'max-w-[820px]',
    // With the board hidden there is room for passage and question side by side from 1024 px; otherwise from 1280 px.
    split: open ? 'grid grid-cols-1 gap-6 xl:gap-10 xl:grid-cols-2 items-start' : 'grid grid-cols-1 gap-6 lg:gap-10 lg:grid-cols-2 items-start',
    // A hidden board is not rendered (HiddenBoard takes its place); keep the question clear of its tab from 1024 px.
    main: open ? '' : 'lg:pr-11',
  }
}

export type BoardFilter = 'all' | 'unanswered' | 'flagged'
export interface BoardItem { slotId: string; done: boolean; flagged: boolean }

/** A small bookmark: the flag mark of a question (a shape, so it is not told by colour alone). */
export function FlagMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 10 12" className={className}><path d="M1 0h8v12L5 9 1 12Z" fill="currentColor" /></svg>
  )
}

/**
 * The question navigator shared by section tests and the full test: progress, the numbered grid, its filter and legend.
 * Answered: tinted with a solid edge; unanswered: white with a dashed edge; current: an ink ring; flagged: a bookmark.
 */
export function BoardGrid({ items, position, filter, onFilter, onGo, answered, countTestId, gridClassName }: {
  items: BoardItem[]
  position: number
  filter: BoardFilter
  onFilter: (filter: BoardFilter) => void
  onGo: (index: number) => void
  answered: React.ReactNode
  countTestId?: string
  gridClassName: string
}) {
  const doneCount = items.filter((item) => item.done).length
  const visible = (item: BoardItem) => filter === 'all' || (filter === 'unanswered' ? !item.done : item.flagged)
  return (
    <>
      <div className="mt-2">
        <p className="num text-xs text-ink-secondary" data-testid={countTestId}>{answered}</p>
        <div className="mt-1.5 h-1 rounded-full bg-paper-recessed overflow-hidden" aria-hidden="true">
          <div className="h-full bg-accent rounded-full" style={{ width: `${items.length ? (doneCount / items.length) * 100 : 0}%` }} />
        </div>
      </div>
      <ol className={`mt-3 grid gap-1.5 ${gridClassName}`} data-testid="question-grid">
        {items.map((item, itemIndex) => {
          if (!visible(item)) return null
          const current = itemIndex === position
          return (
            <li key={item.slotId}>
              <button type="button" onClick={() => onGo(itemIndex)} aria-current={current ? 'step' : undefined}
                aria-label={`Câu ${itemIndex + 1}${item.done ? ', đã làm' : ', chưa làm'}${item.flagged ? ', đã đánh dấu' : ''}`}
                data-testid={`question-jump-${itemIndex + 1}`}
                className={`relative w-full aspect-square min-h-[44px] num text-[13px] font-semibold rounded-md cursor-pointer transition-colors ${
                  item.done ? 'bg-accent-wash text-accent-strong border border-accent-line hover:border-accent' : 'bg-paper-sheet text-ink border border-dashed border-control hover:border-solid'} ${
                  current ? 'outline-2 outline-offset-2 outline-ink' : ''}`}>
                {itemIndex + 1}
                {item.flagged && <FlagMark className="absolute top-0 right-1.5 w-2.5 h-3 text-ochre-text" />}
              </button>
            </li>
          )
        })}
      </ol>
      {filter !== 'all' && !items.some(visible) && <p className="mt-2 text-xs text-ink-secondary">Không có câu nào trong bộ lọc này.</p>}
      <div className="mt-3 grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-paper-recessed" role="group" aria-label="Lọc bảng câu hỏi">
        {([['all', 'Tất cả'], ['unanswered', 'Chưa làm'], ['flagged', 'Đánh dấu']] as const).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => onFilter(key)} data-testid={`board-filter-${key}`}
            className={`px-1 min-h-[44px] text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              filter === key ? 'bg-paper-sheet text-ink shadow-[0_1px_2px_rgba(28,34,45,0.12)]' : 'text-ink-secondary hover:text-ink'
            }`}>
            {label}
          </button>
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-ink-secondary">
        <li className="flex items-center gap-2"><span className="w-4 h-4 rounded-[4px] border border-dashed border-control bg-paper-sheet" />Chưa làm</li>
        <li className="flex items-center gap-2"><span className="w-4 h-4 rounded-[4px] border border-accent-line bg-accent-wash" />Đã làm</li>
        <li className="flex items-center gap-2"><span className="relative w-4 h-4 rounded-[4px] border border-rule-strong bg-paper-sheet"><FlagMark className="absolute -top-px right-0.5 w-2 h-2.5 text-ochre-text" /></span>Đánh dấu</li>
        <li className="flex items-center gap-2"><span className="w-4 h-4 rounded-[4px] bg-paper-sheet outline-2 outline-offset-1 outline-ink" />Đang xem</li>
      </ul>
    </>
  )
}
