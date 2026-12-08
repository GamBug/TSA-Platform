import React, { useState } from 'react'

// Numbered pages for the admin's question list: First, Previous, the pages around the current one with ellipses
// (1 … 4 5 [6] 7 8 … 31), Next, Last, a "Go to page" jump and a page-size select.

export const PAGE_SIZES = [25, 50, 100]
const number = new Intl.NumberFormat('en-US')
const pageButton = 'inline-flex items-center justify-center min-w-[36px] min-h-[36px] px-2 text-xs font-semibold border rounded-[3px] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const idle = 'bg-paper-sheet text-ink border-rule-strong hover:border-ink'
const current = 'bg-ink text-paper-sheet border-ink'
const field = 'min-h-[36px] px-2 text-sm bg-paper-sheet text-ink border border-rule-strong rounded-[3px] focus:border-ink'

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

/** `page` is 0-based; `onPage` receives a 0-based page within range. */
export function Pagination({ page, pageSize, total, onPage, onPageSize }: {
  page: number; pageSize: number; total: number; onPage: (page: number) => void; onPageSize: (size: number) => void
}) {
  const [jump, setJump] = useState('')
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
    <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="text-xs text-ink-secondary tabular-figures" data-testid="admin-page-range">
        Showing {number.format(page * pageSize + 1)}–{number.format(Math.min(total, (page + 1) * pageSize))} of {number.format(total)}
      </p>
      {pages > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          {step(0, 'First page', 'First', 'admin-first-page', page === 0)}
          {step(page - 1, 'Previous page', 'Previous', 'admin-prev-page', page === 0)}
          {pageItems(page + 1, pages).map((value, index) => value === null
            ? <span key={`gap-${index}`} className="px-1 text-xs text-ink-secondary" aria-hidden="true">…</span>
            : (
              <button key={value} type="button" className={`${pageButton} tabular-figures ${value === page + 1 ? current : idle}`}
                aria-current={value === page + 1 ? 'page' : undefined} aria-label={`Page ${value}`} onClick={() => onPage(value - 1)}
                data-testid={`admin-page-${value}`}>{value}</button>
            ))}
          {step(page + 1, 'Next page', 'Next', 'admin-next-page', page + 1 >= pages)}
          {step(pages - 1, 'Last page', 'Last', 'admin-last-page', page + 1 >= pages)}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {pages > 1 && (
          <span className="inline-flex items-center gap-1.5">
            <label className="inline-flex items-center gap-1.5 font-semibold">Go to page
              <input type="number" inputMode="numeric" min={1} max={pages} value={jump} placeholder={String(page + 1)}
                onChange={(event) => setJump(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); go() } }}
                className={`${field} w-[4.5rem] tabular-figures`} data-testid="admin-page-jump" />
            </label>
            <button type="button" className={`${pageButton} ${idle}`} disabled={!jump.trim()} onClick={go} data-testid="admin-page-go">Go</button>
          </span>
        )}
        <label className="inline-flex items-center gap-1.5 font-semibold">Per page
          <select className={field} value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))} data-testid="admin-page-size">
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
      </div>
    </nav>
  )
}
