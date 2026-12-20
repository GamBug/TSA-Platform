import React from 'react'
import { IconClock } from '@/components/Icons'
import { DeckStatus, FullTestCard, type DeckMessage } from '@/components/MagicCards'
import { DemoNoticePanel } from '@/ui/Shell'

export const SECTION_NAMES = {
  math: 'Tư duy Toán học',
  reading: 'Tư duy Đọc hiểu',
  science: 'Tư duy Khoa học',
} as const

export const SECTION_PLAN: [keyof typeof SECTION_NAMES, number, number][] = [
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
      <section className="student-frame student-page full-test-layout"
        data-testid="simulation-gate">
        <div>
          <FullTestOverview />
          {(busy || message) && <DeckStatus opening={busy} message={message} testId="gate-message" />}
        </div>
        <ol className="magic-deck magic-deck--1" aria-label="Bài thi">
          <FullTestCard total={1} busy={busy} opening={busy} featured onSelect={onEnter} />
        </ol>
        <DemoNoticePanel />
      </section>
    </main>
  )
}

export function FullTestOverview() {
  return (
    <>
      <h1 tabIndex={-1} className="font-display text-[32px] sm:text-[44px] leading-[1.1] font-semibold">100 câu, 3 đồng hồ</h1>
      <p className="mt-3 text-base leading-[1.68] text-ink-secondary">Chỉ phần đang mở mới tính giờ. Bạn có thể quay lại làm tiếp khi còn giờ hoặc xem lại khi hết giờ.</p>
      <ol className="mt-6 border-t border-ink divide-y divide-rule text-sm">
        {SECTION_PLAN.map(([id, count, minutes], position) => (
          <li key={id} className="flex items-center justify-between gap-3 py-3">
            <span className="font-semibold">{position + 1}. {SECTION_NAMES[id]}</span>
            <span className="inline-flex items-center gap-1.5 tabular-figures text-ink-secondary"><IconClock size={13} />{count} câu · {minutes} phút</span>
          </li>
        ))}
      </ol>
    </>
  )
}
