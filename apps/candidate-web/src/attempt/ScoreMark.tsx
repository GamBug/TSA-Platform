/**
 * The score as the teacher marks it: the number in ink, circled once by the red pen. The score itself is never red, so a
 * low score does not read as a scolding.
 */
export function ScoreMark({ correct, total, label }: { correct: number | null | undefined; total: number; label: string }) {
  return (
    <div>
      <p className="text-[13px] font-semibold text-ink-secondary">{label}</p>
      <div className="relative mt-2 inline-block px-6 py-4">
        <svg aria-hidden="true" viewBox="0 0 160 90" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeWidth="2.4"
          strokeLinecap="round" className="absolute inset-0 h-full w-full text-pen-red pointer-events-none">
          <path vectorEffect="non-scaling-stroke" d="M112 9C84 1 36 5 17 23C2 37 6 62 31 75C59 89 119 86 143 67C161 53 154 25 128 13C112 6 92 7 76 10" />
        </svg>
        <p className="relative tabular-figures text-ink leading-none" data-testid="result-score">
          <span className="text-[56px] font-bold">{correct ?? '—'}</span>
          <span className="text-xl font-semibold text-ink-secondary"> /{total}</span>
        </p>
      </div>
    </div>
  )
}

/** One section's count with a thin ink bar of its share. */
export function SectionBar({ correct, total }: { correct: number; total: number }) {
  const share = total > 0 ? Math.min(1, Math.max(0, correct / total)) : 0
  return (
    <span className="block h-1 mt-1 rounded-full bg-paper-recessed" aria-hidden="true">
      <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.round(share * 100)}%` }} />
    </span>
  )
}
