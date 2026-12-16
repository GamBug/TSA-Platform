import React from 'react'
import { IconClock } from '@/components/Icons'
import { DeckStatus, FullTestCard, type DeckMessage } from '@/components/MagicCards'
import { DemoNoticePanel } from '@/ui/Shell'

const SECTION_NAMES = {
  math: 'Tư duy Toán học',
  reading: 'Tư duy Đọc hiểu',
  science: 'Tư duy Khoa học',
} as const

const SECTION_PLAN: [keyof typeof SECTION_NAMES, number, number][] = [
  ['math', 40, 60],
  ['reading', 20, 30],
  ['science', 40, 60],
]

/**
 * The full test for a visitor without a session: the full-test card, large, and its three clocks. Its button starts
 * this browser's guest and opens the full test; nothing is requested from the test API before that.
 */
export function FullTestGate({ busy, message, onEnter }: { busy: boolean; message: DeckMessage | null; onEnter: () => void }) {
  return (
    <main className="flex-1">
      <section className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 lg:px-10 pt-10 sm:pt-14 pb-14 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,23.75rem)] lg:items-center"
        data-testid="simulation-gate">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-accent-strong">Thi thử đầy đủ</p>
          <h1 tabIndex={-1} className="mt-2 font-display text-[32px] sm:text-[42px] leading-[1.1] font-semibold text-ink">100 câu, 3 đồng hồ</h1>
          <p className="mt-3 text-base leading-[1.65] text-ink-secondary max-w-[62ch]">Ba phần thi liên tiếp, mỗi phần có đồng hồ riêng; chỉ phần đang mở mới tính giờ. Bạn được quay lại phần khác khi đồng hồ phần đó còn thời gian; hết giờ thì phần đó chỉ còn xem lại.</p>
          <ol className="mt-6 max-w-[34rem] bg-paper-sheet border border-rule rounded-xl divide-y divide-rule text-sm">
            {SECTION_PLAN.map(([id, count, minutes], position) => (
              <li key={id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="font-semibold text-ink">{position + 1}. {SECTION_NAMES[id]}</span>
                <span className="inline-flex items-center gap-1.5 num text-ink-secondary"><IconClock size={13} />{count} câu · {minutes} phút</span>
              </li>
            ))}
          </ol>
          <DeckStatus opening={busy} message={message} testId="gate-message" align="start" />
          <DemoNoticePanel />
        </div>
        <ol className="magic-deck magic-deck--1" aria-label="Bài thi">
          <FullTestCard total={1} busy={busy} opening={busy} featured onSelect={onEnter} />
        </ol>
      </section>
    </main>
  )
}
