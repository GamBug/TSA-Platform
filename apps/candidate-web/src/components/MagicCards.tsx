import React, { useEffect, useId, useRef } from 'react'
import type { CatalogProfile, Domain } from '@/api/types'
import { IconArrowRight, IconLock } from '@/components/Icons'
import { PixelCat } from '@/components/PixelCat'
import { Notice } from '@/ui/Shell'

// The collectible test cards: Math, Reading, Science and the full test on the home, the three section cards on
// "Thi từng phần" and the full-test card on the full-test gate. Their look lives under "Magic cards" in index.css.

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

/**
 * Tilts a card toward a fine pointer (mouse or pen) and moves its sheen, through CSS variables on the card's slot.
 * Touch and reduced motion get neither. The slot is not transformed itself, so its box is a stable reference.
 */
function useMagicTilt<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const slot = ref.current
    if (!slot || typeof window.matchMedia !== 'function') return
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let point: { x: number; y: number } | null = null
    const draw = () => {
      frame = 0
      const box = slot.getBoundingClientRect()
      if (!point || !box.width || !box.height) return
      slot.style.setProperty('--magic-x', Math.min(1, Math.max(0, (point.x - box.left) / box.width)).toFixed(3))
      slot.style.setProperty('--magic-y', Math.min(1, Math.max(0, (point.y - box.top) / box.height)).toFixed(3))
      slot.dataset.tilt = ''
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || !finePointer.matches || reducedMotion.matches) return
      point = { x: event.clientX, y: event.clientY }
      frame ||= requestAnimationFrame(draw)
    }
    const leave = () => {
      point = null
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      delete slot.dataset.tilt
      slot.style.removeProperty('--magic-x')
      slot.style.removeProperty('--magic-y')
    }
    slot.addEventListener('pointermove', move)
    slot.addEventListener('pointerleave', leave)
    return () => {
      leave()
      slot.removeEventListener('pointermove', move)
      slot.removeEventListener('pointerleave', leave)
    }
  }, [])
  return ref
}

interface MagicCardProps {
  kind: MagicKind
  /** Position in the deck, shown as "01 / 04"; a lone card (the full-test gate) has none. */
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
  /** A second choice beside the CTA (the pre-made paper beside the random test); the card face is then not a hit area. */
  alt?: CardChoice
}

export interface CardChoice { label: string; detail: string; testId: string; onSelect: () => void }

const pad = (value: number) => String(value).padStart(2, '0')

export function MagicCard({ kind, index, total, chip, title, subtitle, text, meta, cta, ctaDetail, testId, ctaTestId, href, onSelect,
  disabled = false, closed = false, opening = false, featured = false, alt }: MagicCardProps) {
  const slot = useMagicTilt<HTMLLIElement>()
  const metaId = useId()
  const Glyph = GLYPHS[kind]
  const blocked = disabled || closed
  const label = (
    <>
      {cta}<span className="sr-only"> {ctaDetail}</span>
      {!alt && <IconArrowRight size={15} className="magic-card__arrow" />}
    </>
  )
  const primary = href ? (
    <a href={href} className="magic-card__cta" data-testid={ctaTestId} aria-describedby={metaId}
      aria-disabled={blocked || undefined} tabIndex={blocked ? -1 : undefined}
      onClick={(event) => { if (blocked) event.preventDefault(); else onSelect(event) }}>{label}</a>
  ) : (
    <button type="button" className="magic-card__cta" data-testid={ctaTestId} aria-describedby={metaId}
      disabled={blocked} onClick={onSelect}>{label}</button>
  )
  return (
    <li ref={slot} className="magic-slot" data-testid={testId} data-state={opening ? 'opening' : closed ? 'closed' : disabled ? 'busy' : undefined}
      style={{ '--magic-i': (index ?? 1) - 1 } as React.CSSProperties}>
      <div className={`magic-card magic-card--${kind}${featured ? ' magic-card--featured' : ''}`}>
        <div className="magic-card__frame">
          <span className="magic-card__foil" aria-hidden="true" />
          <div className="magic-card__face">
            <span className="magic-card__sheen" aria-hidden="true" />
            <div className="magic-card__top">
              {index !== undefined && <span className="magic-card__index" aria-hidden="true">{pad(index)} / {pad(total)}</span>}
              <span className="magic-card__chip">
                {closed ? <IconLock size={11} /> : kind === 'full' ? <Spark /> : null}
                {closed ? 'Chưa mở' : chip}
              </span>
            </div>
            <div className="magic-card__art" aria-hidden="true"><Glyph /></div>
            <div className="magic-card__body">
              <h2 className="magic-card__title">{title}</h2>
              <p className="magic-card__subtitle">{subtitle}</p>
              <p className="magic-card__text">{text}</p>
              <div className="magic-card__foot">
                <p className="magic-card__meta" id={metaId}>
                  {/* Lines break only between the parts, never inside "3 đồng hồ". */}
                  {meta.split(' · ').map((part, position) => (
                    <React.Fragment key={position}>{position > 0 && ' · '}<span className="whitespace-nowrap">{part}</span></React.Fragment>
                  ))}
                </p>
                {alt ? (
                  <div className="magic-card__ctas">
                    <button type="button" className="magic-card__cta magic-card__cta--alt" data-testid={alt.testId} aria-describedby={metaId}
                      disabled={disabled} onClick={alt.onSelect}>{alt.label}<span className="sr-only"> {alt.detail}</span></button>
                    {primary}
                  </div>
                ) : primary}
              </div>
            </div>
          </div>
        </div>
      </div>
    </li>
  )
}

/** The three section cards, in test order. A known catalog without an open profile marks its card "Chưa mở". */
export function SectionCards({ profiles, busy, opening, total, onOpen, onOpenPapers }: {
  profiles: CatalogProfile[] | null
  busy: boolean
  opening: string | null
  total: number
  onOpen: (domain: Domain) => void
  /** Set when the server serves pre-made papers: each card then offers "Đề soạn sẵn" beside "Đề ngẫu nhiên". */
  onOpenPapers?: (domain: Domain) => void
}) {
  return (
    <>
      {SECTION_CARDS.map((card, position) => {
        const profile = sectionProfile(profiles, card.domain)
        return (
          <MagicCard key={card.domain} kind={card.kind} index={position + 1} total={total} chip={card.part}
            title={card.title} subtitle={card.subtitle} text={card.text}
            meta={profile ? `${profile.questionCount} câu · ${formatDuration(profile.durationSeconds)}` : `${card.questions} câu · ${card.minutes} phút`}
            cta={onOpenPapers ? 'Đề ngẫu nhiên' : 'Bắt đầu'} ctaDetail={`phần ${card.title}`} testId="catalog-item" ctaTestId={`start-${card.domain}`}
            disabled={busy} closed={profiles !== null && !profile?.available} opening={opening === card.domain}
            onSelect={() => onOpen(card.domain)}
            alt={onOpenPapers && { label: 'Đề soạn sẵn', detail: `phần ${card.title}`, testId: `papers-${card.domain}`, onSelect: () => onOpenPapers(card.domain) }} />
        )
      })}
    </>
  )
}

/** The "legendary" card: the full 100-question test with its three clocks; closed while the server offers none. */
export function FullTestCard({ index, total, busy, opening, closed, href, featured, onSelect, onSelectPaper }: {
  index?: number
  total: number
  busy: boolean
  opening: boolean
  closed?: boolean
  href?: string
  featured?: boolean
  onSelect: (event: React.MouseEvent<HTMLElement>) => void
  /** Set when the server serves pre-made papers: the full test combined from them, beside the random one. */
  onSelectPaper?: () => void
}) {
  return (
    <MagicCard kind="full" index={index} total={total} chip="Trọn bộ" title="Thi thử đầy đủ" subtitle="Toán · Đọc hiểu · Khoa học"
      text="Ba phần liên tiếp, mỗi phần một đồng hồ riêng — trọn 150 phút như bài thật." meta="100 câu · 150 phút · 3 đồng hồ"
      cta={onSelectPaper ? 'Đề ngẫu nhiên' : 'Vào thi thử'} ctaDetail="đầy đủ" testId="full-test-card" ctaTestId="full-test-start" href={href}
      disabled={busy} closed={closed} opening={opening} featured={featured} onSelect={onSelect}
      alt={onSelectPaper && { label: 'Đề soạn sẵn', detail: 'đầy đủ', testId: 'full-test-paper', onSelect: onSelectPaper }} />
  )
}

/** The heading above a deck of cards. */
export function DeckHero({ kicker, title, lead }: { kicker: string; title: React.ReactNode; lead: React.ReactNode }) {
  return (
    <header className="mx-auto max-w-[46rem] text-center">
      <p className="magic-kicker text-[13px] font-semibold text-pen-red">{kicker}</p>
      <h1 tabIndex={-1} className="mt-3 font-display text-[34px] sm:text-[52px] leading-[1.06] font-semibold text-ink tracking-[-0.02em] text-balance">{title}</h1>
      <p className="mt-4 text-[16px] sm:text-[17px] leading-[1.6] text-ink-secondary text-pretty">{lead}</p>
    </header>
  )
}

/**
 * The page's message and the "Đang mở bài thi…" line, which keeps its height so the cards never move. The line speaks
 * only while a card is opening a test, never while the visitor signs in or out.
 */
export function DeckStatus({ opening, message, testId, align = 'center' }: { opening: boolean; message: DeckMessage | null; testId: string; align?: 'center' | 'start' }) {
  return (
    <div className={`mt-5 mb-4 grid gap-2 ${align === 'center' ? 'justify-items-center text-center' : 'justify-items-start'}`}>
      {message && <div className={`w-full max-w-[46rem] text-left ${align === 'center' ? 'mx-auto' : ''}`}><Notice tone={message.tone} testId={testId}>{message.text}</Notice></div>}
      <p role="status" className="min-h-7 inline-flex items-center gap-2 text-sm font-semibold text-ink-secondary">{opening && <PixelCat animation="walk" size={40} />}{opening ? 'Đang mở bài thi…' : ''}</p>
    </div>
  )
}

function Spark() {
  return (
    <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M6 .6 7.3 4.7 11.4 6 7.3 7.3 6 11.4 4.7 7.3.6 6 4.7 4.7Z" fill="currentColor" />
    </svg>
  )
}

// Card art: stroke-drawn in the card's ink, accents in --magic-accent, fills in the card's face colour so that a
// shape in front hides the lines behind it.
function GlyphFrame({ children }: { children: React.ReactNode }) {
  return (
    <svg className="magic-card__glyph" viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="2.4"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

/** A curve on axes, its maximum marked, with π and Σ. */
function MathGlyph() {
  return (
    <GlyphFrame>
      <path d="M18 90H106M100 85l6 5-6 5" />
      <path d="M28 104V18M23 24l5-6 5 6" />
      <path className="magic-glyph__guide" d="M28 46H57M57 46V90" />
      <path d="M30 84C40 82 46 46 57 46C68 46 70 74 82 74C92 74 96 58 104 44" />
      <circle className="magic-glyph__dot" cx="57" cy="46" r="3.6" />
      <path className="magic-glyph__accent" d="M78 18H98M83 18V32M93 18C93 26 93 30 97 32" />
      <path className="magic-glyph__accent" d="M52 16H40L47 24L40 32H52" />
    </GlyphFrame>
  )
}

/** An open book with ruled lines and a red ribbon. */
function ReadingGlyph() {
  return (
    <GlyphFrame>
      <path className="magic-glyph__fill" d="M60 36C49 28 32 26 16 30V90C32 86 49 88 60 96C71 88 88 86 104 90V30C88 26 71 28 60 36Z" />
      <path d="M60 36V96" />
      <path className="magic-glyph__thin" d="M16 90V95C32 91 49 93 60 101C71 93 88 91 104 95V90" />
      <path className="magic-glyph__thin" d="M25 42C33 40 42 41 51 45M25 52C33 50 42 51 51 55M25 62C33 60 42 61 51 65M25 72C31 70 37 71 43 73" />
      <path className="magic-glyph__thin" d="M69 45C78 41 87 40 95 42M69 55C78 51 87 50 95 52M69 65C78 61 87 60 95 62" />
      <path className="magic-glyph__ribbon" d="M77 93V112L81.5 107.5L86 112V91.5" />
      <path className="magic-glyph__accent" d="M60 8V18M55 13H65" />
    </GlyphFrame>
  )
}

/** A flask with bubbles inside an orbit. */
function ScienceGlyph() {
  return (
    <GlyphFrame>
      <ellipse className="magic-glyph__thin magic-glyph__orbit" cx="60" cy="66" rx="50" ry="17" transform="rotate(-18 60 66)" />
      <path className="magic-glyph__fill" d="M54 20V48L32 90C29.5 95 32 99 37.5 99H82.5C88 99 90.5 95 88 90L66 48V20" />
      <path className="magic-glyph__liquid" d="M39.3 76C46 72.5 52 79.5 60 76C68 72.5 74 79.5 80.7 76L88 90C90.5 95 88 99 82.5 99H37.5C32 99 29.5 95 32 90Z" />
      <path d="M50 20H70" />
      <path d="M39.3 76C46 72.5 52 79.5 60 76C68 72.5 74 79.5 80.7 76" />
      <circle className="magic-glyph__thin" cx="52" cy="88" r="3" />
      <circle className="magic-glyph__thin" cx="64" cy="84" r="2.2" />
      <circle className="magic-glyph__thin" cx="71" cy="91" r="2.6" />
      <circle className="magic-glyph__thin magic-glyph__accent" cx="61" cy="11" r="2.6" />
      <circle className="magic-glyph__dot" cx="103" cy="46" r="3.6" />
    </GlyphFrame>
  )
}

/** A stopwatch in front of three stacked cards, with sparks. */
function FullTestGlyph() {
  return (
    <GlyphFrame>
      <rect className="magic-glyph__fill magic-glyph__thin" x="14" y="28" width="42" height="58" rx="5" transform="rotate(-16 35 57)" />
      <rect className="magic-glyph__fill magic-glyph__thin" x="25" y="22" width="42" height="58" rx="5" transform="rotate(-6 46 51)" />
      <rect className="magic-glyph__fill magic-glyph__thin" x="36" y="18" width="42" height="58" rx="5" transform="rotate(4 57 47)" />
      <circle className="magic-glyph__fill" cx="72" cy="72" r="30" />
      <circle className="magic-glyph__thin" cx="72" cy="72" r="24" />
      <path d="M66 36H78M72 36V42M93 49L98 44" />
      <path className="magic-glyph__thin" d="M72 50V53M94 72H91M72 94V91M50 72H53" />
      <path className="magic-glyph__accent" d="M72 72V55" />
      <path d="M72 72L83 79" />
      <circle className="magic-glyph__dot" cx="72" cy="72" r="3" />
      <path className="magic-glyph__spark" d="M101 14L103 21L110 23L103 25L101 32L99 25L92 23L99 21Z" />
      <path className="magic-glyph__spark" d="M19 97L20.3 101.7L25 103L20.3 104.3L19 109L17.7 104.3L13 103L17.7 101.7Z" />
    </GlyphFrame>
  )
}

const GLYPHS: Record<MagicKind, () => React.JSX.Element> = { math: MathGlyph, reading: ReadingGlyph, science: ScienceGlyph, full: FullTestGlyph }
