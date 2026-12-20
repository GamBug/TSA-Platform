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
      <section className="student-frame student-page" data-testid="catalog">
        <DeckHero kicker={MODES.practice.label} title="Chọn phần thi"
          lead="Đồng hồ chạy liên tục từ lúc bắt đầu, kể cả khi bạn tải lại trang." />
        <DeckStatus opening={opening !== null} message={message} testId="catalog-message" />
        <ol className="magic-deck magic-deck--3" aria-label="Các phần thi">
          <SectionCards profiles={profiles} busy={busy} opening={opening} total={3} onOpen={onOpenSection} onOpenPapers={onOpenPapers} />
        </ol>
        <div className="mt-8 max-w-[46rem]"><DemoNoticePanel /></div>
      </section>
    </main>
  )
}
