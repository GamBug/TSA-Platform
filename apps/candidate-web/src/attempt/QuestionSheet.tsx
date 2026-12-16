import React from 'react'
import type { AnswerValue, ContentBlock, Slot } from '@/api/types'
import { ContentBlocks } from '@/content/ContentBlocks'
import { AnswerControl, KIND_LABELS } from '@/attempt/Interactions'
import { QuestionFeedbackButton } from '@/components/FeedbackWidgets'
import { IconCheck } from '@/components/Icons'
import { FlagMark } from '@/ui/Shell'

/**
 * One question on screen, shared by section tests and the full test: the passage (when the question has one), the
 * question's number and type, its flag and report tools, the stem, the answer control and the save status.
 * The stem reads in regular weight at about 70 characters a line; tools stay quiet beside it.
 */
export function QuestionSheet({ slot, position, total, passage, passageClassName, splitClassName, attemptId, apiVersion,
  flagged, onToggleFlag, feedback, saved, disabled, pending, onSave, onDirtyChange, saveStatus }: {
  slot: Slot
  position: number
  total: number
  passage: ContentBlock[] | null
  /** Sticky and scroll classes of the passage panel, which depend on the board and the screen width. */
  passageClassName: string
  splitClassName: string
  attemptId: string
  apiVersion: string
  flagged: boolean
  onToggleFlag: () => void
  feedback: { section?: string; reported: boolean; onReported: (slotId: string) => void; onOpenChange: (open: boolean) => void }
  saved: AnswerValue | undefined
  disabled: boolean
  pending: boolean
  onSave: (input: unknown) => Promise<boolean>
  onDirtyChange: (dirty: boolean) => void
  saveStatus: { state: 'saving' | 'saved' | 'empty'; text: string }
}) {
  return (
    <div className={passage ? splitClassName : ''}>
      {passage && (
        <section aria-label="Đoạn văn" className={`bg-paper-sheet border border-rule rounded-xl px-5 py-5 sm:px-7 sm:py-6 ${passageClassName}`}>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted mb-3">Đoạn văn</p>
          <ContentBlocks blocks={passage} attemptId={attemptId} apiVersion={apiVersion} className="reading-measure text-base sm:text-[17px] leading-[1.75] text-ink" />
        </section>
      )}
      <article className="min-w-0 reading-measure w-full" aria-labelledby="question-number">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="flex items-center gap-2 text-sm text-ink-secondary">
            <span id="question-number" className="num text-base font-semibold text-ink">Câu {position + 1}</span>
            <span aria-hidden="true" className="text-rule-strong">/</span>
            <span className="num">{total}</span>
            <span aria-hidden="true" className="w-1 h-1 rounded-full bg-rule-strong" />
            <span>{KIND_LABELS[slot.interaction.type] ?? ''}</span>
          </p>
          <div className="flex flex-wrap items-center gap-1 -mr-2">
            <QuestionFeedbackButton attemptId={attemptId} slotId={slot.slotId} apiVersion={apiVersion} section={feedback.section}
              scope="in_exam" reported={feedback.reported} onReported={feedback.onReported} onOpenChange={feedback.onOpenChange} />
            <button type="button" aria-pressed={flagged} onClick={onToggleFlag} data-testid="flag-toggle"
              className={`inline-flex items-center gap-2 px-3 min-h-[44px] text-sm font-semibold rounded-lg cursor-pointer transition-colors ${
                flagged ? 'bg-ochre-wash text-ochre-text' : 'text-ink-secondary hover:bg-paper-recessed hover:text-ink'}`}>
              <FlagMark className={`w-2.5 h-3 ${flagged ? '' : 'opacity-70'}`} />
              {flagged ? 'Đã đánh dấu' : 'Đánh dấu'}<span className="sr-only"> (phím F)</span>
            </button>
          </div>
        </div>
        <section id="question-title" tabIndex={-1} aria-label={`Câu ${position + 1}`} className="mt-4 text-[17px] sm:text-lg leading-[1.65] text-ink">
          <ContentBlocks blocks={slot.content} attemptId={attemptId} apiVersion={apiVersion} />
        </section>
        <div className="mt-6">
          <AnswerControl key={slot.slotId} slot={slot} saved={saved} disabled={disabled} pending={pending}
            attemptId={attemptId} apiVersion={apiVersion} onSave={onSave} onDirtyChange={onDirtyChange} />
        </div>
        <p className="mt-4 flex items-center gap-1.5 num text-[13px] text-ink-muted min-h-5" role="status" data-testid="save-status">
          {saveStatus.state === 'saved' && <IconCheck size={13} className="text-ink-green shrink-0" />}
          {saveStatus.text}
        </p>
      </article>
    </div>
  )
}
