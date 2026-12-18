import React from 'react'
import type { AnswerValue, Slot } from '@/api/types'
import { isAnswered } from '@/attempt/progress'

export type BoardFilter = 'all' | 'unanswered' | 'flagged'

const FILTERS = [['all', 'Tất cả'], ['unanswered', 'Chưa làm'], ['flagged', 'Đánh dấu']] as const

// Cell states differ by shape as well as colour: answered cells carry a solid student-ink bottom edge, the current cell a
// 2 px ink ring and flagged cells a highlighter corner.
const cellClass = (done: boolean, current: boolean) => `relative w-full aspect-square min-h-[44px] tabular-figures text-[13px] font-bold border rounded-[3px] cursor-pointer ${
  done ? 'bg-selection-wash text-selection border-selection-tint border-b-[3px] border-b-selection' : 'bg-paper-sheet text-ink border-control hover:border-ink'} ${
  current ? 'outline-2 outline-ink outline-offset-1' : ''}`

const FlagCorner = () => <span aria-hidden="true" className="absolute top-0 right-0 w-0 h-0 border-t-[10px] border-l-[10px] border-t-ochre border-l-transparent" />

/** The question grid of a test, its filter and its legend; the screen supplies the header row and the jump. */
export function QuestionBoard({ slots, answers, flags, position, filter, onFilter, onJump }: {
  slots: Slot[]
  answers: ReadonlyMap<string, AnswerValue | undefined>
  flags: Set<string>
  position: number
  filter: BoardFilter
  onFilter: (filter: BoardFilter) => void
  onJump: (index: number) => void
}) {
  const visible = slots.map((item, index) => ({ item, index, done: isAnswered(item, answers.get(item.slotId)), flagged: flags.has(item.slotId) }))
    .filter(({ done, flagged }) => (filter === 'unanswered' ? !done : filter === 'flagged' ? flagged : true))
  return (
    <>
      <ol className="mt-3 grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-5 gap-1.5" data-testid="question-grid">
        {visible.map(({ item, index, done, flagged }) => (
          <li key={item.slotId}>
            <button type="button" onClick={() => onJump(index)} aria-current={index === position ? 'step' : undefined}
              aria-label={`Câu ${index + 1}${done ? ', đã làm' : ', chưa làm'}${flagged ? ', đã đánh dấu' : ''}`}
              data-testid={`question-jump-${index + 1}`} className={cellClass(done, index === position)}>
              {String(index + 1).padStart(2, '0')}
              {flagged && <FlagCorner />}
            </button>
          </li>
        ))}
      </ol>
      {filter !== 'all' && visible.length === 0 && <p className="mt-2 text-[13px] text-ink-secondary">Không có câu nào trong bộ lọc này.</p>}
      <div className="mt-3 inline-flex rounded-[4px] border border-control overflow-hidden" role="group" aria-label="Lọc bảng câu hỏi">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => onFilter(key)} data-testid={`board-filter-${key}`}
            className={`px-3 min-h-[44px] min-w-[44px] text-[13px] font-semibold cursor-pointer border-l border-control first:border-l-0 ${
              filter === key ? 'bg-ink text-paper-sheet' : 'bg-paper-sheet text-ink-secondary hover:text-ink'}`}>
            {label}
          </button>
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-2 text-[13px] text-ink-secondary">
        <li className="flex items-center gap-1.5"><span className="w-4 h-4 rounded-[2px] border border-control bg-paper-sheet" />Chưa làm</li>
        <li className="flex items-center gap-1.5"><span className="w-4 h-4 rounded-[2px] border border-selection-tint border-b-[3px] border-b-selection bg-selection-wash" />Đã làm</li>
        <li className="flex items-center gap-1.5"><span className="relative w-4 h-4 rounded-[2px] border border-control bg-paper-sheet"><FlagCorner /></span>Đánh dấu</li>
        <li className="flex items-center gap-1.5"><span className="w-4 h-4 rounded-[2px] border border-control outline-2 outline-ink outline-offset-1" />Đang xem</li>
      </ul>
    </>
  )
}
