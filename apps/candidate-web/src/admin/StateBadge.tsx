import React from 'react'
import type { AdminState } from '@/api/admin'
import { CHIP, NEUTRAL_CHIP } from './DifficultyBadge'

// The owner's three question states as coloured chips: APPROVED green, DRAFT amber, QUARANTINED red.

const STATE_CHIP: Record<AdminState, string> = {
  APPROVED: 'text-ink-green bg-ink-green-wash border-ink-green',
  DRAFT: 'text-ochre-text bg-ochre-wash border-ochre',
  QUARANTINED: 'text-pen-red bg-pen-red-wash border-pen-red',
}

/** A state chip; an approved version that a newer one replaced says "superseded", and `count` adds a number. */
export function StateBadge({ state, eligible = true, count }: { state: AdminState; eligible?: boolean; count?: number }) {
  const superseded = state === 'APPROVED' && !eligible
  return (
    <span className={`${CHIP} ${STATE_CHIP[state] ?? NEUTRAL_CHIP}`} data-state={state}
      title={superseded ? 'Approved, but a newer version replaced it: students do not get this one' : undefined}>
      {state}
      {superseded && <span className="font-normal text-ink-secondary">· superseded</span>}
      {count !== undefined && <span className="tabular-figures font-normal">{count.toLocaleString('en-US')}</span>}
    </span>
  )
}
