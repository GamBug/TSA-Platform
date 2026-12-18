import React from 'react'
import type { CatalogProfile, Domain } from '@/api/types'
import { MODES } from '@/api/mode'
import { DeckHero, DeckStatus, SectionCards, type DeckMessage } from '@/components/MagicCards'
import { DemoNoticePanel } from '@/ui/Shell'

/** "Thi từng phần": the three section tests only; the full test has its own page. */
export function CatalogScreen({ profiles, busy, opening, message, onOpenSection, onOpenPapers }: {
  profiles: CatalogProfile[] | null
  busy: boolean
  opening: string | null
  message: DeckMessage | null
  onOpenSection: (domain: Domain) => void
  onOpenPapers?: (domain: Domain) => void
}) {
  return (
    <main className="flex-1">
      <section className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 lg:px-10 pt-10 sm:pt-14 pb-14" data-testid="catalog">
        <DeckHero kicker={MODES.practice.label} title="Chọn phần thi"
          lead="Mỗi phần có đúng số câu và thời gian như bài thi thật. Đồng hồ chạy liên tục sau khi bắt đầu; tải lại trang không dừng đồng hồ." />
        <DeckStatus opening={opening !== null} message={message} testId="catalog-message" />
        <ol className="magic-deck magic-deck--3" aria-label="Các phần thi">
          <SectionCards profiles={profiles} busy={busy} opening={opening} total={3} onOpen={onOpenSection} onOpenPapers={onOpenPapers} />
        </ol>
        <div className="mt-12 mx-auto max-w-[46rem]"><DemoNoticePanel /></div>
      </section>
    </main>
  )
}
