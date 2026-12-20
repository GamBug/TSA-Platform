import React from 'react'
import type { AnswerValue, ContentBlock, Slot } from '@/api/types'
import { ContentBlocks } from '@/content/ContentBlocks'
import { AnswerControl, KIND_LABELS } from '@/attempt/Interactions'
import { QuestionFeedbackButton } from '@/components/FeedbackWidgets'
import { PixelCat } from '@/components/PixelCat'
import { IconCheck, IconFlag } from '@/components/Icons'

/**
 * One question on screen, shared by section tests and the full test: an exam sheet resting on the notebook page. The
 * question's number appears once, in the red margin ("Câu 7"); the passage (when there is one) sits on its own sheet. The
 * stem reads in regular weight at about 68 characters a line and the tools stay quiet beside the question type.
 */
export function QuestionSheet({ slot, position, passage, passageClassName, splitClassName, attemptId, apiVersion,
  flagged, onToggleFlag, feedback, saved, disabled, pending, onSave, onDirtyChange, saveStatus }: {
  slot: Slot
  position: number
  passage: ContentBlock[] | null
  /** Sticky and scroll classes of the passage sheet, which depend on the board and the screen width. */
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
        <section aria-label="Đoạn văn" className={`notebook-sheet px-5 py-5 sm:px-6 ${passageClassName}`}>
          <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-secondary mb-3">Đoạn văn</p>
          <ContentBlocks blocks={passage} attemptId={attemptId} apiVersion={apiVersion} className="reading-measure text-base sm:text-[17px] leading-[1.75] text-ink" />
        </section>
      )}
      <article className="notebook-sheet relative flex flex-col sm:flex-row min-w-0" aria-labelledby="question-number">
        <div className="sm:w-16 shrink-0 sm:border-r sm:border-(--margin-red-line) flex sm:flex-col items-center px-4 sm:px-0 pt-4 sm:pt-5 gap-2 select-none">
          <p id="question-number" className="flex gap-1 sm:gap-0 sm:flex-col items-center leading-tight text-ink">
            <span className="text-[13px] font-semibold text-ink-secondary">Câu</span>
            <span className="tabular-figures text-xl font-bold">{position + 1}</span>
          </p>
          {flagged && <IconFlag size={14} className="text-ochre" />}
        </div>
        <div className="flex-1 min-w-0 px-4 sm:px-6 pb-5 sm:pt-5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pb-2 border-b border-rule">
            <p className="text-sm text-ink-secondary max-sm:absolute max-sm:right-4 max-sm:top-4">{KIND_LABELS[slot.interaction.type] ?? ''}</p>
            <div className="flex flex-wrap items-center gap-1">
              <QuestionFeedbackButton attemptId={attemptId} slotId={slot.slotId} apiVersion={apiVersion} section={feedback.section}
                scope="in_exam" reported={feedback.reported} onReported={feedback.onReported} onOpenChange={feedback.onOpenChange} />
              <button type="button" aria-pressed={flagged} onClick={onToggleFlag} data-testid="flag-toggle"
                className={`inline-flex items-center gap-1 px-1 sm:px-3 min-h-[44px] text-[13px] sm:text-sm font-semibold rounded-[4px] cursor-pointer transition-colors ${
                  flagged ? 'bg-ochre-wash text-ochre-text' : 'text-ink-secondary hover:bg-paper-recessed hover:text-ink'}`}>
                <IconFlag size={13} /> {flagged ? 'Đã đánh dấu' : 'Đánh dấu'} (F)
              </button>
            </div>
          </div>
          <section id="question-title" tabIndex={-1} aria-label={`Câu ${position + 1}`} className="reading-measure mt-4 text-lg leading-[1.65] text-ink">
            <ContentBlocks blocks={slot.content} attemptId={attemptId} apiVersion={apiVersion} />
          </section>
          <div className="mt-6">
            <AnswerControl key={slot.slotId} slot={slot} saved={saved} disabled={disabled} pending={pending}
              attemptId={attemptId} apiVersion={apiVersion} onSave={onSave} onDirtyChange={onDirtyChange} />
          </div>
          <p className="mt-4 flex items-center gap-1.5 text-[13px] text-ink-secondary min-h-5" role="status" data-testid="save-status">
            {saveStatus.state === 'saving' && <PixelCat still size={32} />}
            {saveStatus.state === 'saved' && <IconCheck size={13} className="text-ink-green shrink-0" />}
            <span>{saveStatus.text}</span>
          </p>
        </div>
      </article>
    </div>
  )
}
