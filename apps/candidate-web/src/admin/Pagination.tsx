import React, { useState } from 'react'
import { ADMIN_COPY, type AdminLang } from './admin-i18n'

// Compact numbered pagination for the admin question list: keeps First, Previous, numbered pages with ellipses,
// Next, Last, "Go to page" jump, and page-size selector accessible in one footer. The question list renders it
// below the rows and again above them; `testIdPrefix` keeps the second copy's test ids unique (e.g. `top-`).

export const PAGE_SIZES = [25, 50, 100]
const pageButton = 'inline-flex items-center justify-center min-w-[30px] min-h-[30px] px-2 text-xs font-semibold border rounded-[4px] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const idle = 'bg-paper-sheet text-ink border-rule-strong hover:border-ink'
const current = 'bg-ink text-paper-sheet border-ink'
const field = 'min-h-[30px] px-2 text-xs bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink'

/** The 1-based page numbers to show around `page`, null for an ellipsis; a gap of a single page shows that page. Pure. */
export function pageItems(page: number, pages: number, around = 2): (number | null)[] {
  const shown = new Set<number>([1, pages])
  for (let value = page - around; value <= page + around; value += 1) if (value >= 1 && value <= pages) shown.add(value)
  const items: (number | null)[] = []
  let previous = 0
  for (const value of [...shown].sort((a, b) => a - b)) {
    if (value - previous === 2) items.push(previous + 1)
    else if (value - previous > 2) items.push(null)
    items.push(value)
    previous = value
  }
  return items
}

/** `page` is 0-based; `onPage` receives a 0-based page within range. `testIdPrefix` is inserted after `admin-`
 * in every test id, so a second copy (above the list) does not duplicate the first copy's ids. */
export function Pagination({ page, pageSize, total, onPage, onPageSize, lang = 'en', testIdPrefix = '' }: {
  page: number; pageSize: number; total: number; onPage: (page: number) => void; onPageSize: (size: number) => void; lang?: AdminLang; testIdPrefix?: string
}) {
  const id = (name: string) => `admin-${testIdPrefix}${name}`
  const [jump, setJump] = useState('')
  const t = ADMIN_COPY[lang]
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (total === 0) return null
  const go = () => {
    const wanted = Math.round(Number(jump))
    if (!jump.trim() || !Number.isFinite(wanted)) return
    onPage(Math.min(pages, Math.max(1, wanted)) - 1)
    setJump('')
  }
  const step = (target: number, label: string, text: string, testId: string, disabled: boolean) => (
    <button type="button" className={`${pageButton} ${idle}`} disabled={disabled} onClick={() => onPage(target)} aria-label={label} data-testid={testId}>{text}</button>
  )
  return (
    <nav aria-label={lang === 'vi' ? 'Phân trang' : 'Pages'} className="grid gap-1.5">
      {pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {step(0, 'First page', t.first, id('first-page'), page === 0)}
            {step(page - 1, 'Previous page', t.previous, id('prev-page'), page === 0)}
            {pageItems(page + 1, pages, 1).map((value, index) => value === null
              ? <span key={`gap-${index}`} className="px-0.5 text-xs text-ink-secondary" aria-hidden="true">…</span>
              : (
                <button key={value} type="button" className={`${pageButton} tabular-figures ${value === page + 1 ? current : idle}`}
                  aria-current={value === page + 1 ? 'page' : undefined} aria-label={`Page ${value}`} onClick={() => onPage(value - 1)}
                  data-testid={id(`page-${value}`)}>{value}</button>
              ))}
            {step(page + 1, 'Next page', t.next, id('next-page'), page + 1 >= pages)}
            {step(pages - 1, 'Last page', t.last ?? (lang === 'vi' ? 'Cuối' : 'Last'), id('last-page'), page + 1 >= pages)}
          </div>
          <span className="inline-flex items-center gap-1 text-xs">
            <label className="inline-flex items-center gap-1 text-ink-secondary font-medium">
              <span className="sr-only sm:not-sr-only">{t.pageLabel}</span>
              <input type="number" inputMode="numeric" min={1} max={pages} value={jump} placeholder={String(page + 1)}
                aria-label={lang === 'vi' ? 'Đến trang' : 'Go to page'}
                onChange={(event) => setJump(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); go() } }}
                className={`${field} w-[3.25rem] tabular-figures`} data-testid={id('page-jump')} />
            </label>
            <button type="button" className={`${pageButton} ${idle}`} disabled={!jump.trim()} onClick={go} data-testid={id('page-go')}>{t.goBtn}</button>
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-xs text-ink-secondary tabular-figures" data-testid={id('page-range')}>
          {t.showingRange(page * pageSize + 1, Math.min(total, (page + 1) * pageSize), total)}
        </p>
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
          <span>{t.perPage}</span>
          <select className={`${field} admin-select`} value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))} data-testid={id('page-size')}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
      </div>
    </nav>
  )
}
