import React from 'react'
import type { JevStatus } from '@/api/admin'

// Jev's line in the AI studio's settings. It follows the rater's own rules: no key, a configuration problem or a budget
// of $0 means Jev rates nothing ("off"); spending that reached the budget is marked. Amounts are written as the rater
// writes them: the spending with four decimals, a budget below one cent with four, else two.

const money = (value: number, decimals: number) => `$${value.toFixed(decimals)}`

/** "Jev: on · $0.0012 of $0.90 spent", or why Jev is off and how to turn it on. */
export function JevLine({ jev }: { jev: JevStatus }) {
  const spent = Number(jev.spentUsd) || 0
  // A status without a budget (an older server) shows the spending alone.
  const budget = typeof jev.budgetUsd === 'number' && Number.isFinite(jev.budgetUsd) ? jev.budgetUsd : null
  const off = (why: React.ReactNode) => <><span className="font-semibold text-ink">Jev: off</span> — {why}</>
  return (
    <p className="text-[11px] text-ink-secondary [overflow-wrap:anywhere]" data-testid="studio-jev-status">
      {!jev.configured ? off(<>start the demo with <code className="font-mono">OPENROUTER_API_KEY</code> set</>)
        : jev.problem ? off(jev.problem)
        : budget === 0 ? off('budget is $0')
        : <>
          <span className="font-semibold text-ink-green">Jev: on</span> · {money(spent, 4)}{budget === null ? '' : ` of ${money(budget, budget < 0.01 ? 4 : 2)}`} spent
          {budget !== null && spent >= budget ? ' — budget reached' : ''}
        </>}
    </p>
  )
}
