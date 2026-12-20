import { PixelCat } from '@/components/PixelCat'
import React, { useEffect, useRef, useState } from 'react'
import { submitFeedback, type FeedbackPriority } from '@/api/public'
import { IconAlert, IconCheck, IconCross } from '@/components/Icons'
import { buttonClass } from '@/ui/Shell'

interface ChoiceDef {
  code: string
  label: string
  defaultPriority: FeedbackPriority
}

const QUESTION_CHOICES: ChoiceDef[] = [
  { code: 'WRONG_KEY', label: 'Nghi sai đáp án', defaultPriority: 'high' },
  { code: 'BROKEN_FORMULA', label: 'Lỗi công thức / hình ảnh', defaultPriority: 'high' },
  { code: 'UNCLEAR_PROMPT', label: 'Đề thiếu dữ kiện / khó hiểu', defaultPriority: 'medium' },
  { code: 'DISPLAY_BUG', label: 'Lỗi hiển thị', defaultPriority: 'medium' },
]

const GENERAL_CHOICES: ChoiceDef[] = [
  { code: 'SLOW_SPEED', label: 'Tốc độ tải trang', defaultPriority: 'medium' },
  { code: 'MOBILE_UX', label: 'Thao tác trên điện thoại', defaultPriority: 'medium' },
  { code: 'QUESTION_QUALITY', label: 'Chất lượng đề thi', defaultPriority: 'high' },
  { code: 'FEATURE_REQUEST', label: 'Đề xuất cải thiện', defaultPriority: 'low' },
  { code: 'OTHER', label: 'Khác', defaultPriority: 'low' },
]

const PRIORITY_RANK: Record<FeedbackPriority, number> = { low: 1, medium: 2, high: 3 }

function inferPriority(selected: string[], catalog: ChoiceDef[]): FeedbackPriority {
  let best: FeedbackPriority = 'low'
  for (const code of selected) {
    const found = catalog.find((item) => item.code === code)
    if (found && PRIORITY_RANK[found.defaultPriority] > PRIORITY_RANK[best]) {
      best = found.defaultPriority
    }
  }
  return best
}

const QUESTION_PRIORITIES: { value: FeedbackPriority; label: string }[] = [
  { value: 'high', label: 'Cao' },
  { value: 'medium', label: 'Trung bình' },
  { value: 'low', label: 'Thấp' },
]

const GENERAL_PRIORITIES: { value: FeedbackPriority; label: string }[] = [
  { value: 'high', label: 'Khẩn' },
  { value: 'medium', label: 'Quan trọng' },
  { value: 'low', label: 'Góp ý thêm' },
]

/**
 * Compact 2-tap choice-first feedback popover for active exams and post-submission review cards.
 * Never unmounts answer controls, never pauses timers, and never discards unsaved answers.
 */
export function QuestionFeedbackButton({
  attemptId,
  slotId,
  apiVersion,
  section,
  scope,
  reported = false,
  onReported,
  onOpenChange,
}: {
  attemptId: string
  slotId: string
  apiVersion: string
  section?: string
  scope: 'in_exam' | 'post_review'
  reported?: boolean
  onReported?: (slotId: string) => void
  onOpenChange?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [choices, setChoices] = useState<string[]>([])
  const [priority, setPriority] = useState<FeedbackPriority>('medium')
  const [priorityEdited, setPriorityEdited] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const setExpanded = (next: boolean) => {
    setOpen(next)
    onOpenChange?.(next)
  }

  useEffect(() => {
    setExpanded(false)
    setChoices([])
    setPriority('medium')
    setPriorityEdited(false)
    setNote('')
    setError(null)
    setToast(null)
  }, [slotId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setExpanded(false)
      }
    }
    const onPointerDown = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setExpanded(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleChoice = (code: string) => {
    setError(null)
    setChoices((prev) => {
      const next = prev.includes(code)
        ? prev.filter((item) => item !== code)
        : prev.length >= 3
          ? [...prev.slice(1), code]
          : [...prev, code]
      if (!priorityEdited) {
        setPriority(inferPriority(next, QUESTION_CHOICES))
      }
      return next
    })
  }

  const send = async () => {
    if (busy) return
    if (choices.length === 0) {
      setError('Hãy chọn ít nhất 1 lý do.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await submitFeedback({
        scope,
        choices,
        priority,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(section ? { section } : {}),
        attemptId,
        slotId,
        apiVersion,
      })
      onReported?.(slotId)
      setExpanded(false)
      setToast('Đã ghi nhận, cảm ơn bạn!')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa gửi được báo lỗi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div ref={wrapperRef} className="relative inline-flex items-center gap-1.5 print:hidden" data-feedback-popover="true">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        onClick={() => { setError(null); setExpanded(!open) }}
        data-testid="question-feedback-btn"
        className={`inline-flex items-center gap-1.5 px-1 sm:px-3 min-h-[44px] text-[13px] sm:text-sm font-semibold rounded-[4px] cursor-pointer transition-colors ${
          reported
            ? 'text-ink-green hover:bg-paper-recessed'
            : open
              ? 'bg-paper-recessed text-ink'
              : 'text-ink-secondary hover:bg-paper-recessed hover:text-ink'
        }`}
      >
        {reported ? <IconCheck size={13} /> : <IconAlert size={13} />}
        <span>{reported ? 'Đã báo lỗi' : 'Báo lỗi câu này'}</span>
      </button>

      {toast && !open && (
        <span role="status" className="text-[13px] font-semibold text-ink-green" data-testid="question-feedback-toast">
          {toast}
        </span>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="Báo lỗi câu hỏi"
          data-testid="question-feedback-popover"
          className="fixed inset-x-3 bottom-16 z-40 sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[340px] max-h-[calc(100dvh-6rem)] overflow-y-auto border border-rule bg-paper-sheet rounded-lg p-4 shadow-(--raised-shadow) space-y-3 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-bold uppercase tracking-wide text-ink">Báo lỗi câu hỏi</p>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Đóng bảng báo lỗi"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 -mr-2 text-ink-secondary hover:text-ink cursor-pointer"
            >
              <IconCross size={14} />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lý do báo lỗi">
            {QUESTION_CHOICES.map((choice) => {
              const active = choices.includes(choice.code)
              return (
                <button
                  key={choice.code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleChoice(choice.code)}
                  data-testid={`feedback-choice-${choice.code}`}
                  className={`px-3 min-h-[44px] text-[13px] font-semibold border rounded-[3px] cursor-pointer text-left ${
                    active ? 'border-selection bg-selection-wash text-selection' : 'border-control bg-paper text-ink hover:border-ink'
                  }`}
                >
                  {choice.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-semibold text-ink-secondary mr-1">Mức độ:</span>
            {QUESTION_PRIORITIES.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={priority === item.value}
                onClick={() => { setPriority(item.value); setPriorityEdited(true) }}
                data-testid={`feedback-priority-${item.value}`}
                className={`px-2.5 min-h-[44px] min-w-[44px] text-[13px] font-semibold border rounded-[3px] cursor-pointer ${
                  priority === item.value ? 'border-selection bg-selection text-paper-sheet' : 'border-control bg-paper text-ink-secondary hover:border-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Ghi chú ngắn (không bắt buộc)…"
            aria-label="Ghi chú báo lỗi"
            data-testid="question-feedback-note"
            className="w-full min-h-[44px] px-3 text-[13px] bg-paper border border-control rounded-[3px] focus:border-ink"
          />

          {error && <p role="alert" className="text-[13px] font-semibold text-pen-red">{error}</p>}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="px-3 min-h-[44px] min-w-[44px] text-[13px] font-semibold border border-control rounded-[3px] bg-paper text-ink cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={busy || choices.length === 0}
              onClick={() => void send()}
              data-testid="question-feedback-submit"
              className={buttonClass.primary}
            >
              {busy ? <><PixelCat still size={32} />Đang gửi…</> : 'Gửi'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Site-wide Vietnamese choice-first feedback modal, used in PageFooter and graded result pages. */
export function GeneralFeedbackModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [choices, setChoices] = useState<string[]>([])
  const [priority, setPriority] = useState<FeedbackPriority>('medium')
  const [priorityEdited, setPriorityEdited] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const toggleChoice = (code: string) => {
    setError(null)
    setChoices((prev) => {
      const next = prev.includes(code)
        ? prev.filter((item) => item !== code)
        : prev.length >= 3
          ? [...prev.slice(1), code]
          : [...prev, code]
      if (!priorityEdited) {
        setPriority(inferPriority(next, GENERAL_CHOICES))
      }
      return next
    })
  }

  const send = async () => {
    if (busy || choices.length === 0) return
    setBusy(true)
    setError(null)
    try {
      await submitFeedback({
        scope: 'general',
        choices,
        priority,
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      setSent(true)
      setChoices([])
      setNote('')
      setPriorityEdited(false)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa gửi được góp ý.')
    } finally {
      setBusy(false)
    }
  }

  const resetAndClose = () => {
    setSent(false)
    setError(null)
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="general-feedback-title"
      data-testid="general-feedback-modal"
      className="fixed inset-0 z-50 bg-ink/45 overflow-y-auto grid place-items-center p-4 print:hidden"
    >
      <div className="w-full max-w-[460px] bg-paper-sheet border border-rule rounded-lg p-5 space-y-4 shadow-(--raised-shadow)">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="general-feedback-title" className="font-display text-xl font-semibold text-ink">Góp ý cải thiện trang luyện thi</h2>
            <p className="mt-1 text-[13px] text-ink-secondary">Chọn nhanh chủ đề bạn muốn phản ánh — không cần đăng nhập.</p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Đóng hộp góp ý"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mt-2 -mr-2 text-ink-secondary hover:text-ink cursor-pointer"
          >
            <IconCross size={16} />
          </button>
        </div>

        {sent ? (
          <div className="space-y-4">
            <p role="status" className="border border-ink-green bg-ink-green-wash text-ink-green px-3 py-2.5 rounded-[3px] text-sm font-semibold"
              data-testid="general-feedback-success">
              Đã ghi nhận góp ý, cảm ơn bạn đã giúp trang luyện thi tốt hơn!
            </p>
            <div className="flex justify-end">
              <button type="button" onClick={resetAndClose} className={buttonClass.ink}>Đóng</button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Chủ đề góp ý">
              {GENERAL_CHOICES.map((choice) => {
                const active = choices.includes(choice.code)
                return (
                  <button
                    key={choice.code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleChoice(choice.code)}
                    data-testid={`general-choice-${choice.code}`}
                    className={`px-3 min-h-[44px] text-[13px] font-semibold border rounded-[3px] cursor-pointer ${
                      active ? 'border-selection bg-selection-wash text-selection' : 'border-control bg-paper text-ink hover:border-ink'
                    }`}
                  >
                    {choice.label}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] font-semibold text-ink-secondary mr-1">Mức độ:</span>
              {GENERAL_PRIORITIES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={priority === item.value}
                  onClick={() => { setPriority(item.value); setPriorityEdited(true) }}
                  className={`px-3 min-h-[44px] min-w-[44px] text-[13px] font-semibold border rounded-[3px] cursor-pointer ${
                    priority === item.value ? 'border-selection bg-selection text-paper-sheet' : 'border-control bg-paper text-ink-secondary hover:border-ink'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ghi chú thêm (không bắt buộc, tối đa 500 ký tự)…"
              aria-label="Nội dung góp ý"
              data-testid="general-feedback-note"
              className="w-full p-3 text-sm bg-paper border border-control rounded-[3px] focus:border-ink"
            />

            {error && <p role="alert" className="text-[13px] font-semibold text-pen-red">{error}</p>}

            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={resetAndClose} className={buttonClass.secondary}>Hủy</button>
              <button
                type="button"
                disabled={busy || choices.length === 0}
                onClick={() => void send()}
                data-testid="general-feedback-submit"
                className={buttonClass.primary}
              >
                {busy ? <><PixelCat animation="walk" size={32} />Đang gửi…</> : 'Gửi góp ý'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
