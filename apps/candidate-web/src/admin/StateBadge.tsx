import React from 'react'
import type { AdminState } from '@/api/admin'
import { CHIP, NEUTRAL_CHIP } from './DifficultyBadge'

// The owner's three question states: APPROVED green, DRAFT amber, QUARANTINED red.

const STATE_CHIP: Record<AdminState, string> = {
  APPROVED: 'text-ink-green bg-ink-green-wash border-ink-green/35',
  DRAFT: 'text-ochre-text bg-ochre-wash border-ochre/45',
  QUARANTINED: 'text-pen-red bg-pen-red-wash border-pen-red/35',
}

const STATE_DOT: Record<AdminState, string> = {
  APPROVED: 'bg-ink-green',
  DRAFT: 'bg-ochre',
  QUARANTINED: 'bg-pen-red',
}

const STATE_TEXT: Record<AdminState, string> = {
  APPROVED: 'text-ink-green',
  DRAFT: 'text-ochre-text',
  QUARANTINED: 'text-pen-red',
}

const STATE_LABELS: Record<AdminState, string> = {
  APPROVED: 'Approved',
  DRAFT: 'Draft',
  QUARANTINED: 'Quarantined',
}

/** A state chip (default) or subtle dot+label (`variant="plain"` for dense list rows). */
export function StateBadge({ state, eligible = true, count, variant = 'chip' }: {
  state: AdminState; eligible?: boolean; count?: number; variant?: 'chip' | 'plain'
}) {
  const superseded = state === 'APPROVED' && !eligible
  const title = superseded ? 'Approved, but a newer version replaced it: students do not get this one' : undefined
  if (variant === 'plain') {
    return (
      <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap ${STATE_TEXT[state] ?? 'text-ink-secondary'}`}
        data-state={state} title={title}>
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATE_DOT[state] ?? 'bg-ink-muted'}`} aria-hidden="true" />
        <span>{STATE_LABELS[state] ?? state}</span>
        {superseded && <span className="font-normal text-ink-secondary">· superseded</span>}
        {count !== undefined && <span className="tabular-figures font-normal">{count.toLocaleString('en-US')}</span>}
      </span>
    )
  }
  return (
    <span className={`${CHIP} ${STATE_CHIP[state] ?? NEUTRAL_CHIP}`} data-state={state} title={title}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATE_DOT[state] ?? 'bg-ink-muted'}`} aria-hidden="true" />
      {state}
      {superseded && <span className="font-normal text-ink-secondary">· superseded</span>}
      {count !== undefined && <span className="tabular-figures font-normal">{count.toLocaleString('en-US')}</span>}
    </span>
  )
}
