import React from 'react'
import type { EffectiveDifficulty, JevRating, Level } from '@/api/admin'
import { ADMIN_LEVEL_LABELS, type AdminLang } from '@/admin/admin-i18n'

// Difficulty in colour on the admin page: EASY green, MEDIUM amber, HARD red, unrated a grey outline "—". Every class is
// written out in full so Tailwind generates it. Small amber text uses the darker ochre-text (5.2:1 on the amber wash);
// the lighter ochre is for borders and washes only.

export const LEVELS: Level[] = ['EASY', 'MEDIUM', 'HARD']

/** The look every admin chip shares (level, state and section chips). */
export const CHIP = 'inline-flex items-center gap-1 px-1.5 py-px text-[11px] font-semibold leading-[18px] border rounded-[3px] whitespace-nowrap'
export const NEUTRAL_CHIP = 'text-ink-secondary bg-paper-sheet border-rule-strong'

export const LEVEL_CHIP: Record<Level, string> = {
  EASY: 'text-ink-green bg-ink-green-wash border-ink-green',
  MEDIUM: 'text-ochre-text bg-ochre-wash border-ochre',
  HARD: 'text-pen-red bg-pen-red-wash border-pen-red',
}
export const LEVEL_TEXT: Record<Level, string> = { EASY: 'text-ink-green', MEDIUM: 'text-ochre-text', HARD: 'text-pen-red' }
export const LEVEL_WASH: Record<Level, string> = { EASY: 'bg-ink-green-wash', MEDIUM: 'bg-ochre-wash', HARD: 'bg-pen-red-wash' }

/** EASY, MEDIUM or HARD from a stored value in any case; null for anything else (unrated). */
export function levelOf(value: unknown): Level | null {
  const level = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return (LEVELS as string[]).includes(level) ? level as Level : null
}

/** "81%" for a probability of 0.81; empty when there is none. */
export const percent = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value * 100)}%` : ''

/** Where an effective difficulty came from, for the badge's tooltip. */
export function difficultySource(difficulty: EffectiveDifficulty | null | undefined): string {
  if (!levelOf(difficulty?.level)) return 'not rated'
  if (difficulty?.source === 'OWNER') return 'owner-set'
  if (difficulty?.source === 'AUTHOR') return 'author\'s label'
  if (difficulty?.source === 'AI') {
    const confidence = difficulty.confidence && difficulty.confidence !== 'OWNER' ? difficulty.confidence.toLowerCase() : null
    return confidence ? `AI-rated, ${confidence} confidence` : 'AI-rated'
  }
  return 'source unknown'
}

/** A level as a coloured chip, with an optional note ("rated"); no level shows a grey "—". */
export function LevelBadge({ level, lang = 'en', note, title, testId }: { level: Level | null; lang?: AdminLang; note?: string; title?: string; testId?: string }) {
  const label = level ? ADMIN_LEVEL_LABELS[lang][level] : '—'
  return (
    <span className={`${CHIP} ${level ? LEVEL_CHIP[level] : NEUTRAL_CHIP}`} title={title} data-testid={testId} data-level={level ?? 'UNRATED'}>
      {label}{note && <span className="font-normal">· {note}</span>}
    </span>
  )
}

/** The effective difficulty of a Bank version; the tooltip says whether the AI, the owner or the author set it. */
export function DifficultyBadge({ difficulty, lang = 'en' }: { difficulty: EffectiveDifficulty | null | undefined; lang?: AdminLang }) {
  const level = levelOf(difficulty?.level)
  const source = difficultySource(difficulty)
  return <LevelBadge level={level} lang={lang} title={level ? `${level} · ${source}` : 'Difficulty not rated'} testId="admin-difficulty" />
}

/** A level as coloured bold text inside a sentence. */
export function LevelWord({ level }: { level: unknown }) {
  const known = levelOf(level)
  return <span className={`font-semibold ${known ? LEVEL_TEXT[known] : 'text-ink-secondary'}`}>{known ?? (typeof level === 'string' && level.trim() ? level : '—')}</span>
}

/** "Jev HARD 81%": Jev's level and how sure it is; the tooltip lists every level's probability. */
export function JevBadge({ jev }: { jev: JevRating }) {
  const spread = LEVELS.map((level) => `${level} ${percent(jev.probabilities?.[level]) || '–'}`).join(' · ')
  return (
    <span className={`${CHIP} text-ink bg-paper-sheet border-ink`} title={`Jev (OpenRouter): ${spread}`} data-testid="studio-jev" data-level={levelOf(jev.level) ?? 'UNRATED'}>
      Jev <LevelWord level={jev.level} /> <span className="tabular-figures font-normal">{percent(jev.confidence)}</span>
    </span>
  )
}

/** Short rater names for sentences: "Claude Sonnet", "Gemini 4 Hydrogen", "Jev"; any other agent keeps its label. */
export function raterName(rater: { rater?: string; role?: string }): string {
  const label = rater.rater?.trim() ?? ''
  if (rater.role === 'J' || /^jev\b/i.test(label)) return 'Jev'
  if (/gemini-4-hydrogen/i.test(label)) return 'Gemini 4 Hydrogen'
  const claude = /^claude code · ([a-z]+)/i.exec(label)
  if (claude) return `Claude ${claude[1][0].toUpperCase()}${claude[1].slice(1).toLowerCase()}`
  return label || 'Rater'
}

/** The rater's role letter (A and B the raters of record, C the third rater, J Jev), inferred for older records. */
export function raterRole(rater: { rater?: string; role?: string }, index: number): string {
  if (rater.role) return rater.role
  return /^jev\b/i.test(rater.rater ?? '') ? 'J' : 'ABC'[index] ?? '?'
}
