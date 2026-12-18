import React, { useEffect, useState } from 'react'
import { loadCoverage, SECTION_NAMES, type Coverage, type Section, type SectionCoverage } from '@/api/admin'
import { ADMIN_LEVEL_LABELS, ADMIN_INTERACTION_LABELS, ADMIN_SECTION_LABELS, type AdminLang } from '@/admin/admin-i18n'
import { LevelBadge, LEVELS, LEVEL_TEXT, LEVEL_WASH } from '@/admin/DifficultyBadge'
import { formatInteractionType } from '@/admin/question-labels'
import { SECTION_ACCENT } from '@/admin/SectionChip'

// What the Bank is missing, per section: served / target for each question type and level, passage sets, and
// pending (written, unpublished) questions. Each level keeps its colour; a shaded cell names how many are missing, and a
// thin bar shows how much of the target is served.

function SectionTable({ lang = 'en', entry, onFill, onQueue }: {
  lang?: AdminLang; entry: SectionCoverage; onFill: (section: Section, request: string) => void; onQueue: (section: Section, batches: number) => void
}) {
  const isVi = lang === 'vi'
  const sectionLabels = ADMIN_SECTION_LABELS[lang]
  const interactionLabels = ADMIN_INTERACTION_LABELS[lang]
  const [batches, setBatches] = useState(3)
  const types = [...new Set([...Object.keys(entry.targets), ...Object.keys(entry.cells), ...Object.keys(entry.unrated)])]
  const unratedTotal = Object.values(entry.unrated).reduce((sum, value) => sum + value, 0)
  const btn = 'inline-flex items-center justify-center gap-1.5 px-3.5 h-9 text-xs font-semibold border rounded-[4px] cursor-pointer transition-colors'
  return (
    <section className={`border border-rule-strong border-l-[4px] ${SECTION_ACCENT[entry.section]} rounded-[6px] bg-paper-sheet overflow-hidden min-w-0`} data-testid={`coverage-${entry.section}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 border-b border-rule bg-paper/45">
        <h2 className="font-display text-base font-semibold text-ink">{sectionLabels[entry.section] ?? SECTION_NAMES[entry.section]}</h2>
        <span className="text-xs text-ink-secondary tabular-figures" data-testid={`coverage-${entry.section}-served`}>
          {entry.served} {isVi ? 'đang dùng' : 'served'} / {entry.targetTotal} {isVi ? 'mục tiêu' : 'target'} · {entry.pending} {isVi ? 'chờ duyệt' : 'pending'}
          {entry.passageSets ? ` · ${isVi ? 'bài đọc' : 'test passages'} ${entry.passageSets.have}/${entry.passageSets.target} (${entry.passageSets.total})` : ''}
        </span>
      </div>
      <div className="overflow-x-auto px-4 py-2">
        <table className="text-xs border-collapse w-full">
          <thead>
            <tr className="text-ink-secondary">
              <th className="py-1.5 pr-3 text-left font-semibold">{isVi ? 'Dạng câu' : 'Type'}</th>
              {LEVELS.map((level) => <th key={level} className="px-3 py-1.5 text-right font-semibold"><LevelBadge lang={lang} level={level} /></th>)}
              <th className="pl-3 py-1.5 text-right font-semibold">{isVi ? 'Chưa xếp mức' : 'Unrated'}</th>
            </tr>
          </thead>
          <tbody>
            {types.map((type) => (
              <tr key={type} className="border-t border-rule hover:bg-paper/55 transition-colors">
                <th scope="row" className="py-1.5 pr-3 text-left font-medium text-ink" lang={type === 'TRUE_FALSE_GROUP' ? 'vi' : undefined}>{interactionLabels[type] ?? formatInteractionType(type)}</th>
                {LEVELS.map((level) => {
                  const served = entry.cells[type]?.[level] ?? 0, target = entry.targets[type]?.[level] ?? 0, gap = entry.deficits[type]?.[level] ?? 0
                  const pending = entry.pendingCells[type]?.[level] ?? 0
                  return (
                    <td key={level} className={`px-3 py-1.5 text-right ${LEVEL_TEXT[level]} ${gap > 0 ? `${LEVEL_WASH[level]} font-semibold` : ''}`}
                      title={gap > 0 ? (isVi ? `Thiếu ${gap}${pending ? ` sau ${pending} câu chờ duyệt` : ''}` : `${gap} missing${pending ? ` after ${pending} pending` : ''}`) : (isVi ? 'Đã đủ mục tiêu' : 'Target met')}
                      data-testid={`coverage-cell-${entry.section}-${type}-${level}`}>
                      <span className="tabular-figures">{served}/{target}{pending ? ` (+${pending})` : ''}</span>
                      {gap > 0 && <span className="block text-[12px] font-normal text-ink-secondary">{isVi ? `thiếu ${gap}` : `${gap} missing`}</span>}
                      {target > 0 && (
                        <span className="block ml-auto mt-0.5 h-[3px] w-14 rounded-full bg-rule" aria-hidden="true">
                          <span className="block h-full rounded-full bg-current" style={{ width: `${Math.min(100, Math.round((served / target) * 100))}%` }} />
                        </span>
                      )}
                    </td>
                  )
                })}
                <td className="pl-3 py-1.5 text-right tabular-figures text-ink-secondary">{entry.unrated[type] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {unratedTotal > 0 && <p className="mt-2 text-xs text-ink-secondary">Unrated items do not count toward a level target, so gap plans request slightly more.</p>}
        {entry.topics && entry.topics.length > 0 && (
          <p className="mt-2 text-xs text-ink-secondary" data-testid={`coverage-${entry.section}-topics`}>
            <span className="font-semibold text-ink">{isVi ? 'Chủ đề (Cẩm nang):' : 'Handbook topics:'}</span>{' '}
            {entry.topics.map((topic) => `${topic.name} ${topic.served}`).join(' · ')}
            {entry.unlabelled ? ` · ${isVi ? 'chưa gắn nhãn' : 'unlabelled'} ${entry.unlabelled}` : ''}
          </p>
        )}
      </div>
      <div className="px-4 py-2.5 border-t border-rule bg-paper/45 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-secondary" data-testid={`coverage-${entry.section}-plan`}>
          <span className="font-semibold text-ink">Next batch ({entry.plan.slots.length}):</span>{' '}
          {Object.entries(entry.plan.types).filter(([, count]) => count > 0).map(([type, count]) => `${count} ${formatInteractionType(type).toLowerCase()}`).join(', ')} ·{' '}
          {LEVELS.map((level, index) => (
            <React.Fragment key={level}>{index ? ', ' : ''}{entry.plan.levels[level] ?? 0} <span className={`font-semibold ${LEVEL_TEXT[level]}`}>{level.toLowerCase()}</span></React.Fragment>
          ))}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={`${btn} bg-pen-red text-paper-sheet border-pen-red hover:bg-pen-red-hover`} onClick={() => onFill(entry.section, entry.request)} data-testid={`coverage-fill-${entry.section}`}>
            {isVi ? 'Bù phần thiếu nhiều nhất' : 'Fill biggest gap'}
          </button>
          <span className="text-xs text-ink-muted">{isVi ? 'hoặc' : 'or'}</span>
          <input type="number" min={1} max={10} value={batches} aria-label={isVi ? 'Số đợt' : 'How many batches'}
            onChange={(event) => setBatches(Math.max(1, Math.min(10, Number(event.target.value) || 1)))}
            className="w-14 h-9 px-2 text-xs tabular-figures bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink" />
          <button type="button" className={`${btn} bg-paper-sheet text-ink border-rule-strong hover:border-ink`} onClick={() => onQueue(entry.section, batches)} data-testid={`coverage-queue-${entry.section}`}>
            {isVi ? `Tạo ${batches} đợt` : `Fill ${batches} batches`}
          </button>
        </div>
      </div>
    </section>
  )
}

export function CoveragePanel({ lang = 'en', bankVersion, onError, onFill, onQueue }: {
  lang?: AdminLang; bankVersion: number; onError: (error: unknown) => void
  onFill: (section: Section, request: string) => void; onQueue: (section: Section, batches: number) => void
}) {
  const isVi = lang === 'vi'
  const [coverage, setCoverage] = useState<Coverage | null>(null)
  useEffect(() => { loadCoverage().then(setCoverage, onError) }, [bankVersion, onError])
  if (!coverage) return <p role="status" className="text-sm text-ink-secondary py-6">{isVi ? 'Đang tải độ phủ kho đề…' : "Reading the Bank's coverage…"}</p>
  return (
    <div className="grid gap-3 grid-cols-[minmax(0,1fr)] max-w-[1160px] pb-4" data-testid="admin-coverage">
      <p className="border border-rule rounded-[6px] bg-paper-sheet px-3.5 py-2 text-xs text-ink-secondary">
        <span className="font-semibold text-ink">{isVi ? 'Mục tiêu:' : 'Targets:'}</span> {isVi ? '6 đề không trùng mỗi môn · Dễ/Trung bình/Khó 4:3:3. Biểu đồ chỉ tính số câu đủ cho từng dạng, không cộng phần dư. Mỗi ô ghi số câu đang dùng/mục tiêu (+chờ duyệt) kèm thanh tỉ lệ; ô tô màu ghi số câu còn thiếu.' : '6 repeat-free tests per section · 4:3:3 difficulty mix. Bars cap each type at its target. Cells show '}
        {!isVi && <><span className="tabular-figures text-ink">served/target (+pending)</span> with a bar of the share served; shaded cells say how many are missing.</>}
      </p>
      <div className="grid gap-3 md:grid-cols-3" data-testid="coverage-charts">
        {coverage.sections.map((entry) => (
          <figure key={entry.section} className="rounded-[6px] border border-rule bg-paper-sheet p-3">
            <figcaption className="mb-2 flex flex-wrap justify-between gap-1 text-sm font-semibold">
              {ADMIN_SECTION_LABELS[lang][entry.section]}
              <span className="text-xs text-ink-secondary">{entry.testsOfStock}/{entry.testsTarget} {isVi ? 'đề không trùng' : 'repeat-free tests'}</span>
            </figcaption>
            {LEVELS.map((level) => {
              // Surplus questions of one type cannot fill another type's slots.
              let filled = 0, target = 0
              for (const [type, levels] of Object.entries(entry.targets)) {
                const slots = levels[level] ?? 0
                target += slots
                filled += Math.min(slots, entry.cells[type]?.[level] ?? 0)
              }
              return (
                <div key={level} className="mb-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span>{ADMIN_LEVEL_LABELS[lang][level]}</span>
                    <span className="tabular-figures">{filled} / {target}</span>
                  </div>
                  <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-paper-recessed">
                    <div className={`h-full rounded-full bg-current ${LEVEL_TEXT[level]}`} style={{ width: `${target ? filled / target * 100 : 0}%` }} />
                  </div>
                </div>
              )
            })}
          </figure>
        ))}
      </div>
      {coverage.sections.map((entry) => <SectionTable key={entry.section} lang={lang} entry={entry} onFill={onFill} onQueue={onQueue} />)}
    </div>
  )
}
