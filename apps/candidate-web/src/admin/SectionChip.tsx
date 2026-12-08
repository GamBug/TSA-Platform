import React from 'react'
import { SECTION_NAMES, type Section } from '@/api/admin'
import { CHIP, NEUTRAL_CHIP } from './DifficultyBadge'

// Section colours, the same hues as the student app's section cards: Math ink blue, Reading ink green, Science plum.

const SECTION_CHIP: Record<Section, string> = {
  MATH: 'text-[#2E4A7D] bg-[#E8EDF6] border-[#2E4A7D]',
  READING: 'text-ink-green bg-ink-green-wash border-ink-green',
  SCIENCE: 'text-[#6B3A6E] bg-[#F1E8F2] border-[#6B3A6E]',
}

/** A left accent border in the section's colour, for cards. */
export const SECTION_ACCENT: Record<Section, string> = {
  MATH: 'border-l-[#2E4A7D]',
  READING: 'border-l-ink-green',
  SCIENCE: 'border-l-[#6B3A6E]',
}

/** A solid dot in the section's colour, for the admin summary strip. */
export const SECTION_DOT: Record<Section, string> = {
  MATH: 'bg-[#2E4A7D]',
  READING: 'bg-ink-green',
  SCIENCE: 'bg-[#6B3A6E]',
}

/** The section's name in its colour, for example "Math chat" with `suffix=" chat"`. */
export function SectionChip({ section, suffix = '', testId }: { section: Section; suffix?: string; testId?: string }) {
  return (
    <span className={`${CHIP} ${SECTION_CHIP[section] ?? NEUTRAL_CHIP}`} data-testid={testId} data-section={section}>
      {SECTION_NAMES[section] ?? section}{suffix}
    </span>
  )
}
