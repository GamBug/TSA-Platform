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
    <header className={`${sticky ? 'sticky top-0' : 'relative'} z-30 bg-paper border-b border-ink print:hidden`}>
      <div className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 sm:px-8 ${compact ? 'py-1.5' : 'py-3'}`}>
        <div className="flex items-baseline gap-3 min-w-0">
          <a href={HOME_HREF} className={`inline-flex items-center ${height} font-display font-bold ${compact ? 'text-lg' : 'text-lg sm:text-xl'} text-ink tracking-tight`}>TSA Practice</a>
          <span className="hidden sm:inline text-xs text-ink-secondary border-l border-rule-strong pl-3">Bản luyện tập không chính thức</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <nav aria-label="Chế độ luyện tập" className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(MODES) as PracticeMode[]).map((key) => (
              <a
                key={key}
                href={modeHref(key)}
                aria-current={key === mode ? 'page' : undefined}
                data-testid={`mode-${key}`}
                className={`px-3 ${height} inline-flex items-center text-xs font-semibold border rounded-[3px] transition-colors ${
                  key === mode ? 'bg-ink text-paper-sheet border-ink' : 'bg-paper-sheet text-ink border-rule-strong hover:border-ink'
                }`}
              >
                {MODES[key].label}
              </a>
            ))}
          </nav>
          {adminPath && (
            <>
              <span aria-hidden="true" className="hidden sm:block w-px h-6 mx-1.5 bg-rule-strong" />
              <a
                href={adminPath}
                data-testid="admin-link"
                aria-current={adminCurrent ? 'page' : undefined}
                className={`px-3 ${height} inline-flex items-center gap-1.5 text-xs font-semibold border border-ink rounded-[3px] transition-colors ${
                  adminCurrent ? 'bg-ink text-paper-sheet' : 'bg-paper-sheet text-ink hover:bg-ink hover:text-paper-sheet'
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
              className="ml-1 px-3 min-h-[44px] text-xs font-semibold text-pen-red border border-pen-red bg-paper-sheet hover:bg-pen-red-wash rounded-[3px] cursor-pointer"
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
      className={`${rehearsal ? 'demo-notice--rehearsal ' : ''}border border-rule border-l-[3px] border-l-ochre bg-ochre-wash px-4 py-3 text-[13px] leading-relaxed text-ink rounded-[3px]`}>
      {rehearsal && <strong data-testid="demo-notice-mode" className="block mb-1 text-xs tracking-wide">DIỄN TẬP · NỘI DUNG TỔNG HỢP</strong>}
      <ul className="list-disc pl-5">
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
      <footer className="mt-auto border-t border-rule bg-paper px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary print:hidden">
        <span className="flex flex-wrap items-center gap-x-2">
          <span>TSA Practice — bản luyện tập không chính thức cho học sinh THPT tự ôn tập.</span>
          <a href="/student/?page=about" data-testid="about-link" className="underline underline-offset-2 text-ink inline-flex items-center min-h-[44px] min-w-[44px] px-1">Giới thiệu</a>
          <button type="button" onClick={() => setFeedbackOpen(true)} data-testid="footer-feedback"
            className="underline underline-offset-2 text-ink inline-flex items-center min-h-[44px] min-w-[44px] px-1 cursor-pointer">
            Góp ý
          </button>
        </span>
        <span className="tabular-figures text-ink-muted">Phím tắt khi làm bài: A–D chọn · N câu sau · P câu trước · F đánh dấu</span>
      </footer>
      <GeneralFeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </>
  )
}

export function Notice({ tone = 'info', children, testId }: { tone?: 'info' | 'error' | 'success'; children: React.ReactNode; testId?: string }) {
  const styles = {
    info: 'border-l-ochre bg-ochre-wash',
    error: 'border-l-pen-red bg-pen-red-wash',
    success: 'border-l-ink-green bg-ink-green-wash',
  }[tone]
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} data-testid={testId}
      className={`border border-rule border-l-[3px] ${styles} px-4 py-3 text-sm text-ink rounded-[3px]`}>
      {children}
    </p>
  )
}

export const buttonClass = {
  primary: 'inline-flex items-center justify-center gap-2 px-5 min-h-[44px] text-sm font-semibold bg-pen-red text-paper-sheet border border-pen-red hover:bg-pen-red-hover rounded-[3px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
  ink: 'inline-flex items-center justify-center gap-2 px-5 min-h-[44px] text-sm font-semibold bg-ink text-paper-sheet border border-ink hover:bg-ink-secondary rounded-[3px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
  secondary: 'inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-sm font-semibold bg-paper-sheet text-ink border border-rule-strong hover:border-ink rounded-[3px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
}

/** The top-bar switch for the question board on wide screens; the board itself has its own hide and show buttons. */
export function PanelToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={!open} onClick={onToggle} data-testid="panel-toggle"
      className="hidden lg:inline-flex items-center gap-2 px-3 min-h-[44px] text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink hover:border-ink rounded-[3px] cursor-pointer">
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
      <p className="text-sm font-semibold">{children}</p>
      <button type="button" id={BOARD_HIDE_ID} data-testid="panel-hide" aria-label="Ẩn bảng câu hỏi" onClick={() => swapBoard(onHide, BOARD_SHOW_ID)}
        className="inline-flex shrink-0 items-center gap-1.5 px-3 min-h-[44px] min-w-[44px] text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink hover:border-ink rounded-[3px] cursor-pointer">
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
    <div className="flex items-center justify-between gap-3 border-t border-ink bg-paper px-4 py-1.5 lg:contents" data-testid="panel-hidden">
      <p className="min-w-0 text-sm text-ink-secondary lg:hidden"><span className="font-semibold text-ink">Bảng câu hỏi</span> · {summary}</p>
      <button type="button" id={BOARD_SHOW_ID} data-testid="panel-show" aria-label="Hiện bảng câu hỏi" onClick={() => swapBoard(onShow, BOARD_HIDE_ID)}
        className="inline-flex shrink-0 items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] text-xs font-semibold border border-ink bg-paper-sheet text-ink hover:bg-ink hover:text-paper-sheet rounded-[3px] cursor-pointer transition-colors
          lg:fixed lg:right-0 lg:top-1/2 lg:z-20 lg:-translate-y-1/2 lg:flex-col lg:gap-2 lg:w-11 lg:px-0 lg:py-3.5 lg:border-r-0 lg:rounded-r-none lg:shadow-[-6px_0_16px_-10px_rgba(27,34,48,0.55)]">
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
    width: passage ? 'max-w-[1440px]' : 'max-w-[960px]',
    // With the board hidden there is room for passage and question side by side from 1024 px; otherwise from 1280 px.
    split: open ? 'grid grid-cols-1 gap-6 xl:grid-cols-2 items-start' : 'grid grid-cols-1 gap-6 lg:grid-cols-2 items-start',
    // A hidden board is not rendered (HiddenBoard takes its place); keep the question clear of its tab from 1024 px.
    main: open ? '' : 'lg:pr-11',
  }
}
