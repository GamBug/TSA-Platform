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
      <div className={compact ? 'flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 sm:px-8 py-1.5' : 'student-frame student-header'}>
        <div className="flex items-baseline gap-3 min-w-0">
          <a href={HOME_HREF} className={`inline-flex items-center ${height} pl-2.5 border-l-4 border-pen-red font-display font-bold ${compact ? 'text-lg' : 'text-lg sm:text-xl'} text-ink tracking-tight`}>TSA Practice</a>
          <span className="hidden lg:inline text-[13px] text-ink-secondary border-l border-rule-strong pl-3">Bản luyện tập không chính thức</span>
        </div>
        <div className={compact ? 'flex flex-wrap items-center gap-1.5' : 'contents'}>
          <nav aria-label="Chế độ luyện tập" className="flex flex-wrap items-center gap-x-1">
            {(Object.keys(MODES) as PracticeMode[]).map((key) => (
              <a
                key={key}
                href={modeHref(key)}
                aria-current={key === mode ? 'page' : undefined}
                data-testid={`mode-${key}`}
                className={`px-2.5 ${height} inline-flex items-center text-sm font-semibold border rounded transition-colors ${
                  key === mode ? 'border-selection bg-selection-wash text-selection' : 'border-transparent text-ink-secondary hover:text-ink hover:border-rule-strong'
                }`}
              >
                {MODES[key].label}
              </a>
            ))}
          </nav>
          <div className="account-actions flex items-center gap-2">
            {adminPath && (
              <>
                <span aria-hidden="true" className="hidden lg:block w-px h-6 mx-1.5 bg-rule-strong" />
                <a
                  href={adminPath}
                  data-testid="admin-link"
                  aria-current={adminCurrent ? 'page' : undefined}
                  className={`px-3 ${height} inline-flex items-center gap-1.5 text-[13px] font-semibold border border-control rounded-[4px] transition-colors ${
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
                className="ml-1 px-3 min-h-[44px] text-[13px] font-semibold text-ink border border-control bg-paper-sheet hover:border-ink rounded-[4px] cursor-pointer"
              >
                Đăng xuất{actorLabel ? ` · ${actorLabel}` : ''}
              </button>
            )}
          </div>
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
      className={`${rehearsal ? 'demo-notice--rehearsal ' : ''}border-t border-rule pt-4 text-[13px] leading-relaxed text-ink`}>
      {rehearsal && <strong data-testid="demo-notice-mode" className="block mb-1 text-[13px] tracking-wide">DIỄN TẬP · NỘI DUNG TỔNG HỢP</strong>}
      <ul className="space-y-1 text-ink-secondary">
        <li data-testid="demo-notice-unofficial">Luyện tập không chính thức — không liên kết với Đại học Bách khoa Hà Nội (HUST).</li>
        <li data-testid="demo-notice-nonprofit">Dự án phi lợi nhuận: không quảng cáo, không thu phí.</li>
        <li data-testid="demo-notice-source">Nguồn nội dung: {notice.sourceCredit.vi}</li>
      </ul>
    </aside>
  )
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-block min-w-[1.5em] px-1 mx-0.5 text-center tabular-figures text-[13px] text-ink bg-paper-sheet border border-control rounded-[3px]">{children}</kbd>
}

export function PageFooter() {
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  return (
    <>
      <footer className="mt-auto border-t border-rule bg-paper-sheet py-4 text-[13px] text-ink-secondary print:hidden">
        <div className="student-frame flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-x-2">
            <span>TSA Practice · Luyện tập không chính thức</span>
            <span className="inline-flex items-center gap-3 whitespace-nowrap">
              <a href="/student/?page=about" data-testid="about-link" className="underline underline-offset-2 text-ink inline-flex items-center min-h-[44px] min-w-[44px] px-1">Giới thiệu</a>
              <button type="button" onClick={() => setFeedbackOpen(true)} data-testid="footer-feedback"
                className="underline underline-offset-2 text-ink inline-flex items-center min-h-[44px] min-w-[44px] px-1 cursor-pointer">
                Góp ý
              </button>
            </span>
          </span>
          <span className="text-ink-secondary">Phím tắt khi làm bài: <Kbd>A</Kbd>–<Kbd>D</Kbd> chọn đáp án, <Kbd>N</Kbd> câu sau, <Kbd>P</Kbd> câu trước, <Kbd>F</Kbd> đánh dấu.</span>
        </div>
      </footer>
      <GeneralFeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </>
  )
}

export function Notice({ tone = 'info', children, testId }: { tone?: 'info' | 'error' | 'success'; children: React.ReactNode; testId?: string }) {
  const styles = {
    info: 'border-selection bg-selection-wash',
    error: 'border-pen-red bg-pen-red-wash',
    success: 'border-ink-green bg-ink-green-wash',
  }[tone]
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} data-testid={testId}
      className={`border ${styles} px-4 py-3 text-base text-ink rounded-lg`}>
      {children}
    </p>
  )
}

export { buttonClass, buttonClasses } from './Button'

/** The top-bar switch for the question board on wide screens; the board itself has its own hide and show buttons. */
export function PanelToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={!open} onClick={onToggle} data-testid="panel-toggle"
      className="hidden lg:inline-flex items-center gap-2 px-3 min-h-[44px] text-[13px] font-semibold border border-control bg-paper-sheet text-ink hover:border-ink rounded-[3px] cursor-pointer">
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
        className="inline-flex shrink-0 items-center gap-1.5 px-3 min-h-[44px] min-w-[44px] text-[13px] font-semibold border border-control bg-paper-sheet text-ink hover:border-ink rounded-[3px] cursor-pointer">
        <IconChevronRight size={13} className="-rotate-90 lg:rotate-180" /> Ẩn
      </button>
    </div>
  )
}

/**
 * The hidden question board: one row under the question on phones ("Bảng câu hỏi · Đã làm n/N" and "Hiện"), a slim
 * tab on the left edge from 1024 px, where the board opens. The tab is fixed, so the question area keeps `testLayout().main` clear of it.
 */
export function HiddenBoard({ summary, onShow }: { summary: React.ReactNode; onShow: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-ink bg-paper px-4 py-1.5 lg:contents" data-testid="panel-hidden">
      <p className="min-w-0 text-sm text-ink-secondary lg:hidden"><span className="font-semibold text-ink">Bảng câu hỏi</span> · {summary}</p>
      <button type="button" id={BOARD_SHOW_ID} data-testid="panel-show" aria-label="Hiện bảng câu hỏi" onClick={() => swapBoard(onShow, BOARD_HIDE_ID)}
        className="inline-flex shrink-0 items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] text-[13px] font-semibold border border-ink bg-paper-sheet text-ink hover:bg-ink hover:text-paper-sheet rounded-[3px] cursor-pointer transition-colors
          lg:fixed lg:left-0 lg:top-1/2 lg:z-20 lg:-translate-y-1/2 lg:flex-col lg:gap-2 lg:w-11 lg:px-0 lg:py-3.5 lg:border-l-0 lg:rounded-l-none lg:shadow-(--raised-shadow)">
        <IconChevronRight size={13} className="rotate-90 lg:rotate-0" />
        <span className="lg:hidden">Hiện</span>
        <span className="hidden lg:block [writing-mode:vertical-rl] rotate-180 tracking-wide">Bảng câu hỏi</span>
      </button>
    </div>
  )
}

/**
 * Layout classes for a test screen: the board column on the left (eyes scan left to right, top to bottom), the question
 * area and the optional passage split. The board follows the question in the page order, so phones show it below.
 */
export function testLayout(open: boolean, passage: boolean) {
  return {
    body: open ? 'flex-1 grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] min-h-0' : 'flex-1 grid grid-cols-1 grid-rows-[1fr_auto] min-h-0',
    width: passage ? 'max-w-[1440px]' : 'max-w-[960px]',
    // With the board hidden there is room for passage and question side by side from 1024 px; otherwise from 1280 px.
    split: open ? 'grid grid-cols-1 gap-6 xl:grid-cols-2 items-start' : 'grid grid-cols-1 gap-6 lg:grid-cols-2 items-start',
    // A hidden board is not rendered (HiddenBoard takes its place); keep the question clear of its tab from 1024 px.
    main: open ? '' : 'lg:pl-11',
  }
}
