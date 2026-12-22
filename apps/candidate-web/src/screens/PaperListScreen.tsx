import React from 'react'
import type { Domain } from '@/api/types'
import { paperChoices, type PaperCatalog, type PaperChoice } from '@/api/papers'
import { DeckHero, DeckStatus, formatDuration, SECTION_CARDS, type DeckMessage } from '@/components/MagicCards'
import { IconArrowRight } from '@/components/Icons'
import { PixelCat } from '@/components/PixelCat'
import { buttonClass, DemoNoticePanel } from '@/ui/Shell'

function paperMeta(paper: PaperChoice): string {
  const parts = [`${paper.questionCount} câu`, formatDuration(paper.durationSeconds)]
  if (paper.substituteCount > 0) parts.push(`${paper.substituteCount} câu bù`)
  parts.push(paper.attemptCount > 0 ? `đã làm ${paper.attemptCount} lần` : 'chưa làm')
  return parts.join(' · ')
}

/**
 * "Đề soạn sẵn" of one card. A section lists the owner's original papers, each kept in its own question order; the full
 * test lists the ones the owner put together from three papers. Each can be taken again; a gap of an original paper is
 * filled with a written question, counted as "câu bù".
 */
export function PaperListScreen({ scope, catalog, busy, opening, message, onStart, onRandom, onBack }: {
  scope: Domain | 'FULL'
  catalog: PaperCatalog | null
  busy: boolean
  opening: string | null
  message: DeckMessage | null
  onStart: (paper: PaperChoice) => void
  onRandom: () => void
  onBack: () => void
}) {
  const card = SECTION_CARDS.find((item) => item.domain === scope)
  const full = scope === 'FULL'
  const choices = catalog && paperChoices(catalog)
  return (
    <main className="flex-1">
      <section className="student-frame student-page" data-testid="paper-list-screen">
        <DeckHero kicker="Đề soạn sẵn" title={full ? 'Thi thử đầy đủ' : card ? `${card.part}: ${card.title}` : 'Chọn đề'}
          lead={full ? 'Mỗi đề ghép sẵn đủ ba phần Toán, Đọc hiểu và Khoa học. Bạn có thể làm lại từng đề nhiều lần.'
            : 'Bạn có thể làm lại từng đề nhiều lần với cùng thứ tự câu hỏi.'} />
        <DeckStatus opening={opening !== null} message={message} testId="paper-message" />
        {choices === null ? (
          <p className="flex justify-center" role="status"><PixelCat animation="walk" caption="Đang tải danh sách đề…" /></p>
        ) : choices.length === 0 ? (
          <div data-testid="paper-empty">
            <p className="text-base text-ink-secondary">{full ? 'Chưa có đề thi đầy đủ nào được soạn sẵn.' : 'Phần này chưa có đề soạn sẵn.'} Bạn có thể làm đề ngẫu nhiên.</p>
            <button type="button" className={`${buttonClass.primary} mt-4`} disabled={busy} onClick={onRandom}>Làm đề ngẫu nhiên <IconArrowRight /></button>
          </div>
        ) : (
          <ul className="grid gap-4 max-w-[56rem]" data-testid="paper-list" aria-label="Danh sách đề soạn sẵn">
            {choices.map((paper) => (
              <li key={paper.id} data-testid="paper-item"
                className="border border-rule rounded-lg bg-paper-sheet p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-lg font-semibold text-ink">{paper.name}</h2>
                  <p className="mt-1 text-[13px] text-ink-secondary">{paper.detail}</p>
                  <p className="mt-2 text-[13px] font-semibold text-ink tabular-figures" data-testid="paper-meta">{paperMeta(paper)}</p>
                </div>
                <button type="button" className={`${buttonClass.secondary} shrink-0`} disabled={busy} data-testid="paper-start"
                  onClick={() => onStart(paper)}>
                  {paper.attemptCount > 0 ? 'Làm lại đề này' : 'Làm đề này'}<span className="sr-only">: {paper.name}</span> <IconArrowRight />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-8 flex">
          <button type="button" className={buttonClass.secondary} disabled={busy} onClick={onBack} data-testid="paper-back">{full ? 'Quay lại' : 'Quay lại chọn phần thi'}</button>
        </div>
        <div className="mt-8"><DemoNoticePanel /></div>
      </section>
    </main>
  )
}
