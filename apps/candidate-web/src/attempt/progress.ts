import { useEffect, useState } from 'react'
import type { AnswerValue, Slot } from '@/api/types'

export function isAnswered(slot: Slot, value: AnswerValue | undefined): boolean {
  if (!value) return false
  const interaction = slot.interaction
  switch (value.type) {
    case 'SINGLE_CHOICE': return typeof value.optionId === 'string'
    case 'MULTIPLE_CHOICE': return interaction.type === 'MULTIPLE_CHOICE' && value.optionIds.length >= interaction.minSelections
    case 'TRUE_FALSE_GROUP': return interaction.type === 'TRUE_FALSE_GROUP' && interaction.statements.every(({ id }) => value.statementValues.some((item) => item.statementId === id))
    case 'NUMERIC_RESPONSE': return typeof value.value === 'string' && value.value.trim().length > 0
    case 'CLOZE': return interaction.type === 'CLOZE' && interaction.fields.every(({ id }) => typeof value.values[id] === 'string' && (value.values[id] as string).trim().length > 0)
    case 'MATCHING': return interaction.type === 'MATCHING' && interaction.rows.every(({ id }) => typeof value.assignments[id] === 'string')
  }
}

export function useFlags(attemptId: string) {
  const key = `tsa-student-web:flags:${attemptId}`
  const read = () => {
    if (!attemptId) return new Set<string>()
    try { return new Set<string>(JSON.parse(sessionStorage.getItem(key) ?? '[]')) } catch { return new Set<string>() }
  }
  const [flags, setFlags] = useState<Set<string>>(read)
  useEffect(() => { setFlags(read()) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (slotId: string) => setFlags((current) => {
    const next = new Set(current)
    if (next.has(slotId)) next.delete(slotId); else next.add(slotId)
    if (attemptId) {
      try { sessionStorage.setItem(key, JSON.stringify([...next])) } catch { /* flags stay in memory */ }
    }
    return next
  })
  return { flags, toggle }
}

const PANEL_KEY = 'tsa-student-web:question-panel'

function rememberPanel(open: boolean) {
  try { localStorage.setItem(PANEL_KEY, open ? 'shown' : 'hidden') } catch { /* the choice stays in memory */ }
}

/**
 * Whether the question board of a test is shown, remembered per browser. Hidden, the question takes the whole width
 * and the board shrinks to a tab (wide screens) or one row (phones). The top-bar toggle and the board's own hide and
 * show buttons all change this one choice.
 */
export function useQuestionPanel() {
  // Without a remembered choice the board starts open, except under 640 px, where it starts as its one-line summary so the
  // question comes first.
  const [open, setOpen] = useState<boolean>(() => {
    let stored: string | null = null
    try { stored = localStorage.getItem(PANEL_KEY) } catch { /* no storage */ }
    if (stored) return stored !== 'hidden'
    return typeof window === 'undefined' || typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 640px)').matches
  })
  const set = (next: boolean) => { rememberPanel(next); setOpen(next) }
  const toggle = () => setOpen((current) => { rememberPanel(!current); return !current })
  return { open, toggle, show: () => set(true), hide: () => set(false) }
}
