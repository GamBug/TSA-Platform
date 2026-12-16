import React, { useId } from 'react'
import type { CatalogProfile, Domain } from '@/api/types'
import { IconArrowRight, IconClock, IconLock } from '@/components/Icons'
import { Notice } from '@/ui/Shell'

// The test cards: Math, Reading, Science and the full test on the home, the three section cards on "Thi từng phần"
// and the full-test card on the full-test gate. Their look lives under "Test cards" in index.css.

export type MagicKind = 'math' | 'reading' | 'science' | 'full'
export interface DeckMessage { tone: 'info' | 'error'; text: string }

export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  return minutes >= 1 ? `${minutes} phút` : `${seconds} giây`
}

/** The three section tests at their real length; a signed-in visitor's cards show the catalog's own counts. */
export const SECTION_CARDS: { domain: Domain; kind: MagicKind; part: string; title: string; subtitle: string; text: string; questions: number; minutes: number }[] = [
  { domain: 'MATH', kind: 'math', part: 'Phần 1', title: 'Toán học', subtitle: 'Tư duy Toán học', questions: 40, minutes: 60,
    text: 'Hàm số, xác suất, hình học — đúng số câu và thời gian như bài thật.' },
  { domain: 'READING', kind: 'reading', part: 'Phần 2', title: 'Đọc hiểu', subtitle: 'Tư duy Đọc hiểu', questions: 20, minutes: 30,
    text: 'Văn bản khoa học, đời sống — tìm ý, suy luận và đánh giá lập luận.' },
  { domain: 'SCIENCE', kind: 'science', part: 'Phần 3', title: 'Khoa học', subtitle: 'Tư duy Khoa học', questions: 40, minutes: 60,
    text: 'Thí nghiệm và bảng số liệu Lý, Hóa, Sinh — suy luận từ dữ kiện.' },
]

/** The section test a card opens: the domain's open full-length profile first, then any open one. */
export function sectionProfile(profiles: CatalogProfile[] | null, domain: Domain): CatalogProfile | undefined {
  const own = profiles?.filter((profile) => profile.domain === domain) ?? []
  return own.find((profile) => profile.available && !profile.isShort) ?? own.find((profile) => profile.available) ?? own[0]
}

interface MagicCardProps {
  kind: MagicKind
  /** Position in the deck (kept for callers; the order itself carries it). */
  index?: number
  total: number
  chip: string
  title: string
  subtitle: string
  text: string
  meta: string
  cta: string
  /** Read after the CTA by screen readers: "Bắt đầu" + "phần Toán học". */
  ctaDetail: string
  testId: string
  ctaTestId: string
  /** A link CTA (the full test on the home); otherwise a button. */
  href?: string
  onSelect: (event: React.MouseEvent<HTMLElement>) => void
  disabled?: boolean
  /** No test behind this card right now ("Chưa mở"). */
  closed?: boolean
  /** This card's test is being opened. */
  opening?: boolean
  /** The large card of the full-test gate. */
  featured?: boolean
}

const pad = (value: number) => String(value).padStart(2, '0')

export function MagicCard({ kind, total: _total, chip, title, subtitle, text, meta, cta, ctaDetail, testId, ctaTestId, href, onSelect,
  disabled = false, closed = false, opening = false, featured = false }: MagicCardProps) {
  const metaId = useId()
  const blocked = disabled || closed
  const label = (
    <>
      {cta}<span className="sr-only"> {ctaDetail}</span>
      <IconArrowRight size={15} className="magic-card__arrow" />
    </>
  )
  return (
    <li className="magic-slot" data-testid={testId} data-state={opening ? 'opening' : closed ? 'closed' : disabled ? 'busy' : undefined}>
      <div className={`magic-card magic-card--${kind}${featured ? ' magic-card--featured' : ''}`}>
        <div className="magic-card__top">
          <span className="magic-card__chip">
            {closed && <IconLock size={11} />}
            {closed ? 'Chưa mở' : chip}
          </span>
        </div>
        <div className="magic-card__body">
          <h2 className="magic-card__title">{title}</h2>
          <p className="magic-card__subtitle">{subtitle}</p>
          <p className="magic-card__text">{text}</p>
          <div className="magic-card__foot">
            <p className="magic-card__meta" id={metaId}>
              <IconClock size={14} className="shrink-0 text-ink-secondary" />
              {/* Lines break only between the parts, never inside "3 đồng hồ". */}
              <span>{meta.split(' · ').map((part, position) => (
                <React.Fragment key={position}>{position > 0 && ' · '}<span className="whitespace-nowrap">{part}</span></React.Fragment>
              ))}</span>
            </p>
            {href ? (
              <a href={href} className="magic-card__cta" data-testid={ctaTestId} aria-describedby={metaId}
                aria-disabled={blocked || undefined} tabIndex={blocked ? -1 : undefined}
                onClick={(event) => { if (blocked) event.preventDefault(); else onSelect(event) }}>{label}</a>
            ) : (
              <button type="button" className="magic-card__cta" data-testid={ctaTestId} aria-describedby={metaId}
                disabled={blocked} onClick={onSelect}>{label}</button>
            )}
          </div>
        </div>
      </div>
    </li>
  )
}

/** The three section cards, in test order. A known catalog without an open profile marks its card "Chưa mở". */
export function SectionCards({ profiles, busy, opening, total, onOpen }: {
  profiles: CatalogProfile[] | null
  busy: boolean
  opening: string | null
  total: number
  onOpen: (domain: Domain) => void
}) {
  return (
    <>
      {SECTION_CARDS.map((card, position) => {
        const profile = sectionProfile(profiles, card.domain)
        return (
          <MagicCard key={card.domain} kind={card.kind} index={position + 1} total={total} chip={card.part}
            title={card.title} subtitle={card.subtitle} text={card.text}
            meta={profile ? `${profile.questionCount} câu · ${formatDuration(profile.durationSeconds)}` : `${card.questions} câu · ${card.minutes} phút`}
            cta="Bắt đầu" ctaDetail={`phần ${card.title}`} testId="catalog-item" ctaTestId={`start-${card.domain}`}
            disabled={busy} closed={profiles !== null && !profile?.available} opening={opening === card.domain}
            onSelect={() => onOpen(card.domain)} />
        )
      })}
    </>
  )
}

/** The "legendary" card: the full 100-question test with its three clocks; closed while the server offers none. */
export function FullTestCard({ index, total, busy, opening, closed, href, featured, onSelect }: {
  index?: number
  total: number
  busy: boolean
  opening: boolean
  closed?: boolean
  href?: string
  featured?: boolean
  onSelect: (event: React.MouseEvent<HTMLElement>) => void
}) {
  return (
    <MagicCard kind="full" index={index} total={total} chip="Trọn bộ" title="Thi thử đầy đủ" subtitle="Toán · Đọc hiểu · Khoa học"
      text="Ba phần liên tiếp, mỗi phần một đồng hồ riêng — trọn 150 phút như bài thật." meta="100 câu · 150 phút · 3 đồng hồ"
      cta="Vào thi thử" ctaDetail="đầy đủ" testId="full-test-card" ctaTestId="full-test-start" href={href}
      disabled={busy} closed={closed} opening={opening} featured={featured} onSelect={onSelect} />
  )
}

/** The heading above a deck of cards. */
export function DeckHero({ kicker, title, lead }: { kicker: string; title: React.ReactNode; lead: React.ReactNode }) {
  return (
    <header className="max-w-[46rem]">
      <p className="text-sm font-semibold text-accent-strong">{kicker}</p>
      <h1 tabIndex={-1} className="mt-2 font-display text-[32px] sm:text-[42px] leading-[1.1] font-semibold text-ink tracking-[-0.015em] text-balance">{title}</h1>
      <p className="mt-3 text-base sm:text-[17px] leading-[1.6] text-ink-secondary text-pretty">{lead}</p>
    </header>
  )
}

/**
 * The page's message and the "Đang mở bài thi…" line, which keeps its height so the cards never move. The line speaks
 * only while a card is opening a test, never while the visitor signs in or out.
 */
export function DeckStatus({ opening, message, testId, align = 'start' }: { opening: boolean; message: DeckMessage | null; testId: string; align?: 'center' | 'start' }) {
  return (
    <div className={`mt-5 mb-4 grid gap-2 ${align === 'center' ? 'justify-items-center text-center' : 'justify-items-start'}`}>
      {message && <div className={`w-full max-w-[46rem] text-left ${align === 'center' ? 'mx-auto' : ''}`}><Notice tone={message.tone} testId={testId}>{message.text}</Notice></div>}
      <p role="status" className="min-h-6 text-sm font-semibold text-ink-secondary">{opening ? 'Đang mở bài thi…' : ''}</p>
    </div>
  )
}
