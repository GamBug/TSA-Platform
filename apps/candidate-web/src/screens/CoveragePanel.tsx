import React, { useEffect, useState } from 'react'
import { loadCoverage, SECTION_NAMES, type Coverage, type Section, type SectionCoverage } from '@/api/admin'
import { buttonClass, Notice } from '@/ui/Shell'
import { LevelBadge, LEVELS, LEVEL_TEXT, LEVEL_WASH } from '@/admin/DifficultyBadge'
import { SECTION_ACCENT } from '@/admin/SectionChip'

// What the Bank is missing, per section: served / target for each question type and level, the test-shaped passage
// sets, and pending (written, unpublished) questions. The two buttons hand a planned request to the AI studio. Each level
// keeps its colour (EASY green, MEDIUM amber, HARD red); a shaded cell with a minus count still misses questions.

const TYPE_NAMES: Record<string, string> = {
  SINGLE_CHOICE: 'Single choice', MULTIPLE_CHOICE: 'Multiple choice', TRUE_FALSE_GROUP: 'Đúng/Sai', NUMERIC: 'Typed number', CLOZE: 'Fill in the blanks', MATCHING: 'Drag-and-drop',
}

function SectionTable({ entry, onFill, onQueue }: { entry: SectionCoverage; onFill: (section: Section, request: string) => void; onQueue: (section: Section, batches: number) => void }) {
  const [batches, setBatches] = useState(3)
  const types = [...new Set([...Object.keys(entry.targets), ...Object.keys(entry.cells), ...Object.keys(entry.unrated)])]
  const unratedTotal = Object.values(entry.unrated).reduce((sum, value) => sum + value, 0)
  return (
    <section className={`border border-rule-strong border-l-[4px] ${SECTION_ACCENT[entry.section]} rounded-[6px] bg-paper-sheet p-4 min-w-0`} data-testid={`coverage-${entry.section}`}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="font-semibold">{SECTION_NAMES[entry.section]}</h2>
        <span className="text-xs text-ink-secondary" data-testid={`coverage-${entry.section}-served`}>
          {entry.served} served / {entry.targetTotal} target · {entry.testsOfStock} of {entry.testsTarget} tests of stock without repeats · {entry.pending} pending (written, not published)
          {entry.passageSets ? ` · test-shaped passages ${entry.passageSets.have} / ${entry.passageSets.target} (of ${entry.passageSets.total})` : ''}
        </span>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="text-xs border-collapse w-full">
          <thead><tr>
            <th className="px-2 py-1 text-left">Type</th>
            {LEVELS.map((level) => <th key={level} className="px-2 py-1 text-right font-semibold"><LevelBadge level={level} /></th>)}
            <th className="px-2 py-1 text-right font-semibold text-ink-secondary">Unrated</th>
          </tr></thead>
          <tbody>{types.map((type) => (
            <tr key={type} className="border-t border-rule">
              <th scope="row" className="px-2 py-1 text-left font-normal" lang={type === 'TRUE_FALSE_GROUP' ? 'vi' : undefined}>{TYPE_NAMES[type] ?? type}</th>
              {LEVELS.map((level) => {
                const served = entry.cells[type]?.[level] ?? 0, target = entry.targets[type]?.[level] ?? 0, gap = entry.deficits[type]?.[level] ?? 0
                const pending = entry.pendingCells[type]?.[level] ?? 0
                return (
                  <td key={level} className={`px-2 py-1 text-right tabular-figures ${LEVEL_TEXT[level]} ${gap > 0 ? `${LEVEL_WASH[level]} font-semibold` : ''}`}
                    title={gap > 0 ? `${gap} missing${pending ? ` after ${pending} pending` : ''}` : 'target met'} data-testid={`coverage-cell-${entry.section}-${type}-${level}`}>
                    {served} / {target}{pending ? ` (+${pending})` : ''}{gap > 0 && <span className="ml-1 text-ink">−{gap}</span>}
                  </td>
                )
              })}
              <td className="px-2 py-1 text-right tabular-figures text-ink-secondary">{entry.unrated[type] ?? 0}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {unratedTotal > 0 && <p className="mt-2 text-[11px] text-ink-secondary">Unrated questions count toward no level, so the plan asks for a little more than strictly needed.</p>}
      <p className="mt-3 text-xs" data-testid={`coverage-${entry.section}-plan`}>
        <span className="font-semibold">Next batch plan:</span> {entry.plan.slots.length} questions ·
        {' '}{Object.entries(entry.plan.types).filter(([, count]) => count > 0).map(([type, count]) => `${count} ${(TYPE_NAMES[type] ?? type).toLowerCase()}`).join(', ')} ·
        {' '}{LEVELS.map((level, index) => (
          <React.Fragment key={level}>{index ? ', ' : ''}{entry.plan.levels[level] ?? 0} <span className={`font-semibold ${LEVEL_TEXT[level]}`}>{level.toLowerCase()}</span></React.Fragment>
        ))}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass.primary} onClick={() => onFill(entry.section, entry.request)} data-testid={`coverage-fill-${entry.section}`}>Fill the biggest gap</button>
        <span className="text-xs text-ink-secondary">or</span>
        <input type="number" min={1} max={10} value={batches} aria-label="How many batches"
          onChange={(event) => setBatches(Math.max(1, Math.min(10, Number(event.target.value) || 1)))}
          className="w-16 min-h-[40px] px-2 text-sm bg-paper-sheet text-ink border border-rule-strong rounded-[3px]" />
        <button type="button" className={buttonClass.secondary} onClick={() => onQueue(entry.section, batches)} data-testid={`coverage-queue-${entry.section}`}>Fill {batches} batches</button>
        <span className="text-[11px] text-ink-secondary">Each batch is re-planned from the Bank; nothing is published unless the chat's auto-publish is on.</span>
      </div>
    </section>
  )
}

export function CoveragePanel({ bankVersion, onError, onFill, onQueue }: {
  bankVersion: number; onError: (error: unknown) => void
  onFill: (section: Section, request: string) => void; onQueue: (section: Section, batches: number) => void
}) {
  const [coverage, setCoverage] = useState<Coverage | null>(null)
  useEffect(() => { loadCoverage().then(setCoverage, onError) }, [bankVersion, onError])
  if (!coverage) return <p role="status" className="text-sm text-ink-secondary">Reading the Bank's coverage…</p>
  return (
    <div className="grid gap-4 grid-cols-[minmax(0,1fr)]" data-testid="admin-coverage">
      <Notice tone="info">
        Targets: 6 tests of stock per section, today's type shares and levels 4:3:3. A cell shows served / target (+ pending) in its level's colour;
        a shaded cell marked −N still misses N questions. Levels are the AI difficulty ratings (the author's label where no rating exists).
      </Notice>
      {coverage.sections.map((entry) => <SectionTable key={entry.section} entry={entry} onFill={onFill} onQueue={onQueue} />)}
    </div>
  )
}
