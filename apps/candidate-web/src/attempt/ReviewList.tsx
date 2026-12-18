import React, { useMemo, useState } from 'react'
import type { AnswerValue, ContentBlock, ReviewSlot, Slot } from '@/api/types'
import type { SectionId } from '@/api/simulation'
import { ContentBlocks, TextWithMath } from '@/content/ContentBlocks'
import { KIND_LABELS } from '@/attempt/Interactions'
import { QuestionFeedbackButton } from '@/components/FeedbackWidgets'
import { IconCheck, IconCross } from '@/components/Icons'

const SECTION_TO_DOMAIN: Record<SectionId, string> = { math: 'MATH', reading: 'READING', science: 'SCIENCE' }

type Verdict = 'correct' | 'wrong' | 'blank'

/** The teacher's marks: a red cross for a wrong answer, a green tick for a right one, a neutral dash for a blank. */
const VERDICT_BADGE: Record<Verdict, { label: string; className: string }> = {
  correct: { label: 'Đúng', className: 'text-ink-green border-ink-green bg-ink-green-wash' },
  wrong: { label: 'Chưa đúng', className: 'text-pen-red border-pen-red bg-pen-red-wash' },
  blank: { label: 'Bỏ trống', className: 'text-ink-secondary border-rule-strong bg-paper-recessed' },
}

function VerdictIcon({ ok, size = 13 }: { ok: boolean | null; size?: number }) {
  if (ok === null) return <span aria-hidden="true" className="inline-block w-[13px] text-center text-ink-muted">–</span>
  return ok ? <IconCheck size={size} className="text-ink-green shrink-0" /> : <IconCross size={size} className="text-pen-red shrink-0" />
}

/** Whether the student left the question without any answer. */
function isBlank(answer: AnswerValue | undefined): boolean {
  if (!answer) return true
  switch (answer.type) {
    case 'SINGLE_CHOICE': return !answer.optionId
    case 'MULTIPLE_CHOICE': return answer.optionIds.length === 0
    case 'NUMERIC_RESPONSE': return !answer.value
    case 'TRUE_FALSE_GROUP': return answer.statementValues.length === 0
    case 'CLOZE': return Object.values(answer.values).every((value) => !value)
    case 'MATCHING': return Object.values(answer.assignments).every((value) => !value)
  }
}

const tf = (value: boolean | undefined) => value === undefined ? '—' : value ? 'Đúng' : 'Sai'
const show = (value: React.ReactNode) => value === null || value === undefined || value === '' ? <span className="text-ink-muted">—</span> : value

/** A two-column comparison: what the student gave and the key, one row per part of the question. */
function CompareTable({ rows, head }: {
  head: string
  rows: { key: string; label: React.ReactNode; given: React.ReactNode; expected: React.ReactNode; ok: boolean | null }[]
}) {
  return (
    <div className="relative mt-4 overflow-x-auto rounded-[6px] border border-rule" role="region" aria-label="So sánh bài làm và đáp án" tabIndex={0}>
      <table className="w-full border-collapse text-sm">
        <thead className="hidden sm:table-header-group bg-paper text-left text-[13px] text-ink-secondary">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">{head}</th>
            <th scope="col" className="px-3 py-2 font-semibold">Bài làm</th>
            <th scope="col" className="px-3 py-2 font-semibold">Đáp án</th>
            <th scope="col" className="px-2 py-2 w-8"><span className="sr-only">Kết quả</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="grid grid-cols-[1fr_1fr_auto] gap-x-3 px-3 py-2.5 border-t first:border-t-0 sm:first:border-t border-rule align-top sm:table-row sm:p-0">
              <td className="col-span-3 pb-1.5 text-ink sm:px-3 sm:py-2.5">{row.label}</td>
              <td className={`font-semibold sm:px-3 sm:py-2.5 ${row.ok === false ? 'text-pen-red' : 'text-ink'}`}><span className="block text-[13px] font-normal text-ink-muted sm:hidden">Bài làm</span>{show(row.given)}</td>
              <td className="font-semibold text-ink-green sm:px-3 sm:py-2.5"><span className="block text-[13px] font-normal text-ink-muted sm:hidden">Đáp án</span>{show(row.expected)}</td>
              <td className="self-center sm:px-2 sm:py-2.5"><span className="sr-only">{row.ok === null ? 'Bỏ trống' : row.ok ? 'Đúng' : 'Chưa đúng'}</span><VerdictIcon ok={row.ok} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The answer part of a reviewed question, drawn for its type: options, statements, fields, rows or a number. */
function AnswerReview({ slot, item, answer, attemptId, apiVersion }: { slot: Slot; item: ReviewSlot; answer: AnswerValue | undefined; attemptId: string; apiVersion: string }) {
  const interaction = slot.interaction
  if (interaction.type === 'SINGLE_CHOICE' || interaction.type === 'MULTIPLE_CHOICE') {
    const chosen = answer?.type === 'MULTIPLE_CHOICE' ? answer.optionIds : answer?.type === 'SINGLE_CHOICE' && answer.optionId ? [answer.optionId] : []
    const keys = item.correctOptionIds ?? (item.correctOptionId ? [item.correctOptionId] : [])
    return (
      <ul className="mt-4 grid grid-cols-1 gap-2">
        {interaction.options.map((option) => {
          const isKey = keys.includes(option.id)
          const picked = chosen.includes(option.id)
          const tone = isKey ? 'border-ink-green bg-ink-green-wash' : picked ? 'border-pen-red bg-pen-red-wash' : 'border-rule bg-paper-sheet'
          return (
            <li key={option.id} className={`flex flex-wrap items-start gap-x-3 gap-y-1.5 px-3.5 py-2.5 border rounded-[6px] text-[15px] min-w-0 ${tone}`}>
              <span aria-hidden="true" className={`tabular-figures shrink-0 w-6 h-6 grid place-items-center rounded-full text-[13px] font-semibold border ${
                isKey ? 'bg-ink-green border-ink-green text-white' : picked ? 'bg-pen-red border-pen-red text-white' : 'border-control text-ink'}`}>{option.id.toUpperCase()}</span>
              <ContentBlocks blocks={option.content} attemptId={attemptId} apiVersion={apiVersion} className="flex-1 basis-[12rem] pt-px text-ink" />
              {(picked || isKey) && <span className="ml-auto flex flex-wrap justify-end gap-1">
                {picked && <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[13px] font-semibold ${isKey ? 'bg-paper-sheet text-ink-green' : 'bg-paper-sheet text-pen-red'}`}>
                  {isKey ? <IconCheck size={12} /> : <IconCross size={12} />}Bạn chọn</span>}
                {isKey && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[13px] font-semibold bg-paper-sheet text-ink-green"><IconCheck size={12} />Đáp án đúng</span>}
              </span>}
            </li>
          )
        })}
      </ul>
    )
  }
  if (interaction.type === 'TRUE_FALSE_GROUP') {
    const given = new Map((answer?.type === 'TRUE_FALSE_GROUP' ? answer.statementValues : item.statementValues ?? []).map((entry) => [entry.statementId, entry.value]))
    const expected = new Map((item.correctStatementValues ?? []).map((entry) => [entry.statementId, entry.value]))
    return (
      <CompareTable head="Mệnh đề" rows={interaction.statements.map((statement, index) => {
        const blocks: ContentBlock[] = statement.content ?? (statement.text ? [{ type: 'text', text: statement.text }] : [])
        const value = given.get(statement.id)
        return {
          key: statement.id,
          label: <div className="flex gap-2"><span className="tabular-figures font-semibold text-ink-muted">{index + 1}.</span><ContentBlocks blocks={blocks} attemptId={attemptId} apiVersion={apiVersion} /></div>,
          given: value === undefined ? null : tf(value),
          expected: tf(expected.get(statement.id)),
          ok: value === undefined ? null : value === expected.get(statement.id),
        }
      })} />
    )
  }
  if (interaction.type === 'CLOZE') {
    const given = answer?.type === 'CLOZE' ? answer.values : item.clozeResponseValues ?? {}
    const accepted = item.clozeAcceptedValues ?? {}
    return (
      <CompareTable head="Ô trống" rows={interaction.fields.map((field, index) => {
        const value = given[field.id]
        const options = accepted[field.id] ?? []
        return {
          key: field.id,
          label: <><span className="tabular-figures font-semibold text-ink-muted mr-2">({index + 1})</span><TextWithMath text={field.label} /></>,
          given: value || null,
          expected: options.join(' / '),
          ok: value ? options.some((option) => option.normalize('NFC').trim() === value.normalize('NFC').trim()) : null,
        }
      })} />
    )
  }
  if (interaction.type === 'MATCHING') {
    const given = answer?.type === 'MATCHING' ? answer.assignments : item.matchingAssignments ?? {}
    const expected = item.correctMatchingAnswers ?? {}
    const labels = new Map(interaction.targets.map((target) => [target.id, target.label]))
    const label = (id: string | null | undefined) => id ? <TextWithMath text={labels.get(id) ?? id} /> : null
    return (
      <CompareTable head="Dòng" rows={interaction.rows.map((row, index) => ({
        key: row.id,
        label: <><span className="tabular-figures font-semibold text-ink-muted mr-2">{index + 1}.</span><TextWithMath text={row.label} /></>,
        given: label(given[row.id]),
        expected: label(expected[row.id]),
        ok: given[row.id] ? given[row.id] === expected[row.id] : null,
      }))} />
    )
  }
  // A number: one comparison row.
  const value = answer?.type === 'NUMERIC_RESPONSE' ? answer.value : item.numericResponseValue ?? null
  return (
    <dl className="mt-4 grid grid-cols-2 gap-2 max-w-[440px] text-sm">
      <div className={`rounded-[6px] px-3.5 py-2.5 ${value ? (item.earned > 0 ? 'bg-ink-green-wash' : 'bg-pen-red-wash') : 'bg-paper-recessed'}`}>
        <dt className="text-[13px] text-ink-secondary">Bài làm</dt>
        <dd className={`tabular-figures mt-0.5 text-base font-semibold ${value ? (item.earned > 0 ? 'text-ink-green' : 'text-pen-red') : 'text-ink-muted'}`}>{value || '—'}</dd>
      </div>
      <div className="rounded-[6px] px-3.5 py-2.5 bg-ink-green-wash">
        <dt className="text-[13px] text-ink-secondary">Đáp án</dt>
        <dd className="tabular-figures mt-0.5 text-base font-semibold text-ink-green">{item.correctNumericValue ?? '—'}</dd>
      </div>
    </dl>
  )
}

function Segmented<T extends string>({ label, options, value, onChange, role = 'group', testId }: {
  label: string
  options: [T, string][]
  value: T
  onChange: (value: T) => void
  role?: 'group' | 'tablist'
  testId: (key: T) => string
}) {
  return (
    <div className="flex flex-wrap w-fit max-w-full gap-0.5 p-0.5 rounded-[6px] border border-rule bg-paper-recessed print:hidden" role={role} aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" role={role === 'tablist' ? 'tab' : undefined}
          aria-selected={role === 'tablist' ? value === key : undefined} aria-pressed={role === 'group' ? value === key : undefined}
          onClick={() => onChange(key)} data-testid={testId(key)}
          className={`px-3 min-h-[44px] min-w-[44px] text-sm font-semibold rounded-md cursor-pointer transition-colors ${
            value === key ? 'bg-paper-sheet text-ink shadow-[0_1px_2px_rgba(28,34,45,0.12)]' : 'text-ink-secondary hover:text-ink'}`}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function ReviewList({
  attemptId,
  apiVersion,
  slots,
  answers,
  review,
  domain,
  sections,
}: {
  attemptId: string
  apiVersion: string
  slots: Slot[]
  answers: AnswerValue[]
  review: ReviewSlot[]
  domain?: string
  sections?: { id: SectionId; label: string }[]
}) {
  // Open on the questions to fix; a perfect sheet opens on every question instead of an empty list.
  const [filter, setFilter] = useState<'all' | 'wrong'>(() => (review.some((item) => item.earned <= 0) ? 'wrong' : 'all'))
  const [sectionTab, setSectionTab] = useState<'all' | SectionId>('all')
  const [reportedSlots, setReportedSlots] = useState<Set<string>>(() => new Set())

  const answerBySlot = useMemo(() => new Map(answers.map((answer) => [answer.slotId, answer])), [answers])
  const slotById = useMemo(() => new Map(slots.map((slot) => [slot.slotId, slot])), [slots])

  const inSection = useMemo(() => {
    if (!sections || sectionTab === 'all') return review
    return review.filter((item) => slotById.get(item.slotId)?.sectionId === sectionTab)
  }, [review, sections, sectionTab, slotById])

  const wrong = useMemo(() => inSection.filter((item) => item.earned <= 0), [inSection])
  const shown = useMemo(
    () => (filter === 'wrong' ? wrong : inSection).slice().sort((a, b) => a.ordinal - b.ordinal),
    [filter, wrong, inSection],
  )

  const markReported = (slotId: string) => {
    setReportedSlots((prev) => {
      const next = new Set(prev)
      next.add(slotId)
      return next
    })
  }

  return (
    <div className="mt-10" data-testid="review">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-ink">Xem lại từng câu</h2>
          <p className="mt-1 text-sm text-ink-secondary">Bài làm của bạn được so với đáp án; mở “Lời giải” để xem cách làm.</p>
        </div>
        <Segmented label="Lọc câu hỏi" value={filter} onChange={setFilter} testId={(key) => `review-filter-${key}`}
          options={[['wrong', `Chưa đúng (${wrong.length})`], ['all', `Tất cả (${inSection.length})`]]} />
      </div>

      {sections && sections.length > 0 && (
        <div className="mt-3">
          <Segmented label="Lọc theo phần thi" role="tablist" value={sectionTab} onChange={setSectionTab} testId={(key) => `review-section-${key}`}
            options={[['all', `Tất cả (${review.length})`] as ['all', string], ...sections.map((sec): [SectionId, string] =>
              [sec.id, `${sec.label} (${review.filter((item) => slotById.get(item.slotId)?.sectionId === sec.id).length})`])]} />
        </div>
      )}

      {shown.length === 0 && (
        <p className="mt-4 rounded-[8px] border border-rule bg-paper-sheet px-5 py-6 text-[15px] text-ink-secondary">
          {filter === 'wrong' ? 'Không có câu nào chưa đúng trong mục này. Chọn “Tất cả” để xem lại lời giải.' : 'Không có câu nào trong bộ lọc này.'}
        </p>
      )}

      <ol className="mt-4 grid grid-cols-1 gap-3">
        {shown.map((item) => {
          const slot = slotById.get(item.slotId)
          if (!slot) return null
          const answer = answerBySlot.get(slot.slotId)
          const verdict: Verdict = item.earned > 0 ? 'correct' : isBlank(answer) ? 'blank' : 'wrong'
          const badge = VERDICT_BADGE[verdict]
          const itemSection = slot.sectionId && slot.sectionId in SECTION_TO_DOMAIN
            ? SECTION_TO_DOMAIN[slot.sectionId as SectionId]
            : domain
          return (
            <li key={item.slotId} className="bg-paper-sheet border border-rule rounded-[8px] px-4 py-4 sm:px-6 sm:py-5 break-inside-avoid" data-testid={`review-item-${item.ordinal}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-ink">Câu <span className="tabular-figures">{item.ordinal}</span></span>
                  <span className="text-ink-muted">{KIND_LABELS[slot.interaction.type]}</span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[13px] font-semibold ${badge.className}`}>
                    {verdict === 'correct' ? <IconCheck size={12} /> : verdict === 'wrong' ? <IconCross size={12} /> : null}{badge.label}
                  </span>
                </div>
                <div className="-mr-2">
                  <QuestionFeedbackButton attemptId={attemptId} slotId={slot.slotId} apiVersion={apiVersion} section={itemSection}
                    scope="post_review" reported={reportedSlots.has(slot.slotId)} onReported={markReported} />
                </div>
              </div>

              {slot.stimulus?.content?.length ? (
                <details className="mt-3 rounded-[6px] border border-rule bg-paper text-sm">
                  <summary className="cursor-pointer px-3 min-h-[44px] flex items-center font-semibold text-ink-secondary">Xem đoạn văn</summary>
                  <ContentBlocks blocks={slot.stimulus.content} attemptId={attemptId} apiVersion={apiVersion} className="reading-measure px-4 pb-4 text-[15px] leading-[1.75] text-ink" />
                </details>
              ) : null}

              <ContentBlocks blocks={slot.content} attemptId={attemptId} apiVersion={apiVersion} className="mt-3 reading-measure text-base leading-[1.65] text-ink" />

              <AnswerReview slot={slot} item={item} answer={answer} attemptId={attemptId} apiVersion={apiVersion} />

              {item.explanation?.length ? (
                <details className="mt-4 rounded-[6px] border border-rule bg-paper">
                  <summary className="cursor-pointer px-3.5 min-h-[44px] flex items-center text-sm font-semibold text-ink">Lời giải</summary>
                  <ContentBlocks blocks={item.explanation} attemptId={attemptId} apiVersion={apiVersion} purpose="explanation" className="reading-measure px-3.5 pb-4 text-[15px] leading-[1.7] text-ink" />
                </details>
              ) : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}