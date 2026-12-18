import React, { useMemo, useState } from 'react'
import type { AnswerValue, ReviewSlot, Slot } from '@/api/types'
import type { SectionId } from '@/api/simulation'
import { ContentBlocks, TextWithMath } from '@/content/ContentBlocks'
import { KIND_LABELS } from '@/attempt/Interactions'
import { QuestionFeedbackButton } from '@/components/FeedbackWidgets'
import { IconCheck, IconCross } from '@/components/Icons'

const SECTION_TO_DOMAIN: Record<SectionId, string> = { math: 'MATH', reading: 'READING', science: 'SCIENCE' }

function joinMathLabels(values: (string | null | undefined)[], labels: Map<string, string>): React.ReactNode {
  return values.map((value, index) => {
    const label = value ? labels.get(value) : undefined
    return (
      <React.Fragment key={index}>
        {index > 0 ? ' · ' : null}
        {label ? <TextWithMath text={label} /> : (value ?? '—')}
      </React.Fragment>
    )
  })
}

function describeResponse(slot: Slot, answer: AnswerValue | undefined): React.ReactNode {
  if (!answer) return 'Bỏ trống'
  switch (answer.type) {
    case 'SINGLE_CHOICE': return answer.optionId ? `Chọn ${answer.optionId.toUpperCase()}` : 'Bỏ trống'
    case 'MULTIPLE_CHOICE': return answer.optionIds.length ? `Chọn ${answer.optionIds.map((id) => id.toUpperCase()).join(', ')}` : 'Bỏ trống'
    case 'NUMERIC_RESPONSE': return answer.value ?? 'Bỏ trống'
    case 'TRUE_FALSE_GROUP': return answer.statementValues.map((item, index) => `${index + 1}: ${item.value ? 'Đúng' : 'Sai'}`).join(' · ') || 'Bỏ trống'
    case 'CLOZE': return Object.values(answer.values).map((value) => value ?? '—').join(' · ')
    case 'MATCHING': {
      const labels = slot.interaction.type === 'MATCHING' ? new Map(slot.interaction.targets.map((target) => [target.id, target.label])) : new Map()
      return joinMathLabels(Object.values(answer.assignments), labels)
    }
  }
}

function describeKey(slot: Slot, item: ReviewSlot): React.ReactNode {
  if (item.correctOptionId) return `Đáp án ${item.correctOptionId.toUpperCase()}`
  if (item.correctOptionIds) return `Đáp án ${item.correctOptionIds.map((id) => id.toUpperCase()).join(', ')}`
  if (item.correctNumericValue !== undefined) return item.correctNumericValue
  if (item.correctStatementValues) return item.correctStatementValues.map((entry, index) => `${index + 1}: ${entry.value ? 'Đúng' : 'Sai'}`).join(' · ')
  if (item.clozeAcceptedValues) return Object.values(item.clozeAcceptedValues).map((values) => values.join(' / ')).join(' · ')
  if (item.correctMatchingAnswers) {
    const labels = slot.interaction.type === 'MATCHING' ? new Map(slot.interaction.targets.map((target) => [target.id, target.label])) : new Map()
    return joinMathLabels(Object.values(item.correctMatchingAnswers), labels)
  }
  return ''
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
  const [filter, setFilter] = useState<'all' | 'wrong'>('wrong')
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
    <div className="mt-8" data-testid="review">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-ink">
        <h2 className="font-display text-2xl font-semibold">Rà soát câu hỏi</h2>
        <div className="flex flex-wrap gap-1.5 print:hidden" role="group" aria-label="Lọc câu hỏi">
          {([['wrong', `Chưa đúng (${wrong.length})`], ['all', `Tất cả (${inSection.length})`]] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              data-testid={`review-filter-${key}`}
              className={`px-3 min-h-[44px] min-w-[44px] text-[13px] font-semibold border rounded-[3px] cursor-pointer ${
                filter === key ? 'bg-ink text-paper-sheet border-ink' : 'bg-paper-sheet border-rule-strong'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {sections && sections.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5 print:hidden" role="tablist" aria-label="Lọc theo phần thi">
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'all'}
            onClick={() => setSectionTab('all')}
            data-testid="review-section-all"
            className={`px-3 min-h-[44px] min-w-[44px] text-[13px] font-semibold border rounded-[3px] cursor-pointer ${
              sectionTab === 'all' ? 'border-pen-red bg-pen-red-wash text-pen-red' : 'border-rule-strong bg-paper-sheet text-ink'
            }`}
          >
            Tất cả ({review.length})
          </button>
          {sections.map((sec) => {
            const count = review.filter((item) => slotById.get(item.slotId)?.sectionId === sec.id).length
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={sectionTab === sec.id}
                onClick={() => setSectionTab(sec.id)}
                data-testid={`review-section-${sec.id}`}
                className={`px-3 min-h-[44px] min-w-[44px] text-[13px] font-semibold border rounded-[3px] cursor-pointer ${
                  sectionTab === sec.id ? 'border-pen-red bg-pen-red-wash text-pen-red' : 'border-rule-strong bg-paper-sheet text-ink'
                }`}
              >
                {sec.label} ({count})
              </button>
            )
          })}
        </div>
      )}

      {shown.length === 0 && (
        <p className="py-6 text-sm text-ink-secondary">
          {filter === 'wrong' ? 'Không có câu nào chưa đúng trong mục này. Chọn “Tất cả” để xem lại lời giải.' : 'Không có câu nào trong bộ lọc này.'}
        </p>
      )}

      <ol className="divide-y divide-rule">
        {shown.map((item) => {
          const slot = slotById.get(item.slotId)
          if (!slot) return null
          const correct = item.earned > 0
          const itemSection = slot.sectionId && slot.sectionId in SECTION_TO_DOMAIN
            ? SECTION_TO_DOMAIN[slot.sectionId as SectionId]
            : domain
          return (
            <li key={item.slotId} className="py-5 break-inside-avoid" data-testid={`review-item-${item.ordinal}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tabular-figures text-[13px] font-bold border border-rule-strong px-2 py-0.5 rounded-[2px]">
                    Câu {String(item.ordinal).padStart(2, '0')}
                  </span>
                  <span className="text-[13px] text-ink-secondary">{KIND_LABELS[slot.interaction.type]}</span>
                  <span className={`inline-flex items-center gap-1 text-[13px] font-semibold px-2 py-0.5 border rounded-[2px] ${
                    correct ? 'text-ink-green border-ink-green bg-ink-green-wash' : 'text-pen-red border-pen-red bg-pen-red-wash'
                  }`}>
                    {correct ? <IconCheck size={12} /> : <IconCross size={12} />}{correct ? 'Đúng' : 'Chưa đúng'}
                  </span>
                </div>
                <QuestionFeedbackButton
                  attemptId={attemptId}
                  slotId={slot.slotId}
                  apiVersion={apiVersion}
                  section={itemSection}
                  scope="post_review"
                  reported={reportedSlots.has(slot.slotId)}
                  onReported={markReported}
                />
              </div>

              {slot.stimulus?.content?.length ? (
                <details className="mb-2 text-sm">
                  <summary className="cursor-pointer text-ink-secondary">Xem đoạn văn</summary>
                  <ContentBlocks blocks={slot.stimulus.content} attemptId={attemptId} apiVersion={apiVersion} className="mt-2 p-3 border border-rule bg-paper-sheet" />
                </details>
              ) : null}

              <ContentBlocks blocks={slot.content} attemptId={attemptId} apiVersion={apiVersion} className="text-[15px] font-medium" />

              {(slot.interaction.type === 'SINGLE_CHOICE' || slot.interaction.type === 'MULTIPLE_CHOICE') && (
                <ul className="mt-3 grid gap-1.5">
                  {slot.interaction.options.map((option) => {
                    const key = item.correctOptionId === option.id || item.correctOptionIds?.includes(option.id)
                    return (
                      <li key={option.id} className={`flex gap-3 items-start px-3 py-2 border rounded-[3px] text-sm ${
                        key ? 'border-ink-green bg-ink-green-wash' : 'border-rule bg-paper-sheet'
                      }`}>
                        <span className="tabular-figures font-bold">{option.id.toUpperCase()}</span>
                        <ContentBlocks blocks={option.content} attemptId={attemptId} apiVersion={apiVersion} className="flex-1" />
                      </li>
                    )
                  })}
                </ul>
              )}

              <p className="mt-3 tabular-figures text-[13px]">
                <span className="text-ink-secondary">Bài làm: </span>
                <span className={correct ? 'text-ink-green font-semibold' : 'text-pen-red font-semibold'}>
                  {describeResponse(slot, answerBySlot.get(slot.slotId))}
                </span>
                <span className="text-ink-secondary"> · Đáp án: </span>
                <span className="text-ink-green font-semibold">{describeKey(slot, item)}</span>
              </p>

              {item.explanation?.length ? (
                <details className="mt-3 border border-rule border-l-[3px] border-l-ochre bg-ochre-wash rounded-[3px]">
                  <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">Lời giải</summary>
                  <ContentBlocks blocks={item.explanation} attemptId={attemptId} apiVersion={apiVersion} purpose="explanation" className="px-3 pb-3 text-sm leading-relaxed" />
                </details>
              ) : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
