import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ApiError, Attempt, ReviewSlot, StudentApi } from '@/api/types'
import { TimerChip, formatClockMMSS } from '@/components/TimerChip'
import { IconArrowLeft, IconArrowRight } from '@/components/Icons'
import { BoardGrid, BoardHeader, buttonClass, HiddenBoard, Notice, PanelToggle, testLayout } from '@/ui/Shell'
import { QuestionSheet } from '@/attempt/QuestionSheet'
import { isAnswered, useFlags, useQuestionPanel } from '@/attempt/progress'

const ResultView = lazy(() => import('@/screens/ResultView').then((m) => ({ default: m.ResultView })))

const DOMAIN_NAMES: Record<string, string> = { MATH: 'Tư duy Toán học', READING: 'Tư duy Đọc hiểu', SCIENCE: 'Tư duy Khoa học' }

export function AttemptScreen({ api, apiVersion, initial, onExit, onSessionLost }: {
  api: StudentApi
  apiVersion: string
  initial: Attempt
  onExit: (message?: string) => void
  onSessionLost: (message: string) => void
}) {
  const [attempt, setAttempt] = useState(initial)
  const [index, setIndex] = useState(() => {
    try {
      const savedSlot = sessionStorage.getItem(`tsa-student-web:practice-position:${initial.attemptId}`)
      const pos = savedSlot ? initial.slots.findIndex((item) => item.slotId === savedSlot) : -1
      return pos >= 0 ? pos : 0
    } catch { return 0 }
  })
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ tone: 'info' | 'error' | 'success'; text: string } | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [review, setReview] = useState<ReviewSlot[] | null>(null)
  const [dirty, setDirty] = useState(false)
  const [leaveWarned, setLeaveWarned] = useState(false)
  const [boardFilter, setBoardFilter] = useState<'all' | 'unanswered' | 'flagged'>('all')
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [reportedSlots, setReportedSlots] = useState<Set<string>>(() => new Set())
  const [offset, setOffset] = useState(() => Date.parse(initial.serverNow) - Date.now())
  const [now, setNow] = useState(() => Date.now())
  const { flags, toggle } = useFlags(attempt.attemptId)
  const panel = useQuestionPanel()
  const submitDialog = useRef<HTMLDialogElement>(null)

  // The catalog may have been scrolled to reach a section card.
  useLayoutEffect(() => {
    if (attempt.state === 'IN_PROGRESS') window.scrollTo(0, 0)
  }, [attempt.attemptId, attempt.state])

  const adopt = useCallback((next: Attempt) => {
    setAttempt(next)
    if (next.serverNow) setOffset(Date.parse(next.serverNow) - Date.now())
  }, [])

  useEffect(() => {
    try {
      const savedSlot = sessionStorage.getItem(`tsa-student-web:practice-position:${attempt.attemptId}`)
      const pos = savedSlot ? attempt.slots.findIndex((item) => item.slotId === savedSlot) : -1
      setIndex(pos >= 0 ? pos : 0)
    } catch { setIndex(0) }
  }, [attempt.attemptId]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleError = useCallback(async (error: unknown) => {
    const failure = error as ApiError
    if (failure?.code === 'UNAUTHENTICATED' || failure?.code === 'FORBIDDEN') return onSessionLost(failure.message)
    setMessage({ tone: 'error', text: failure?.message || 'Yêu cầu chưa hoàn tất. Hãy thử lại.' })
    if (['ATTEMPT_CLOSED', 'REVISION_CONFLICT', 'DEADLINE_PASSED'].includes(failure?.code ?? '')) {
      try { adopt((await api.readAttempt(attempt.attemptId)).attempt) } catch { /* keep the message */ }
    }
  }, [adopt, api, attempt.attemptId, onSessionLost])

  // Server clock: remaining time is derived from the server's deadline and its reported time.
  useEffect(() => {
    if (attempt.state !== 'IN_PROGRESS' && attempt.state !== 'CREATED') return
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [attempt.state])
  const preparation = attempt.startBefore ? Math.max(0, Math.ceil((Date.parse(attempt.startBefore) - now - offset) / 1000)) : 0
  const remaining = attempt.deadlineAt ? Math.max(0, Math.floor((Date.parse(attempt.deadlineAt) - (now + offset)) / 1000)) : 0

  // At the deadline, or while grading, ask the server for the authoritative state.
  useEffect(() => {
    const waiting = (attempt.state === 'CREATED' && preparation === 0) || attempt.state === 'SUBMITTED' || attempt.state === 'EXPIRED' || (attempt.state === 'IN_PROGRESS' && attempt.deadlineAt && remaining <= 0)
    if (!waiting) return
    const timer = window.setTimeout(async () => {
      try { adopt((await api.readAttempt(attempt.attemptId)).attempt) } catch (error) { void handleError(error) }
    }, attempt.state === 'IN_PROGRESS' ? 300 : 1500)
    return () => window.clearTimeout(timer)
  }, [adopt, api, attempt, handleError, remaining, preparation])

  const answers = useMemo(() => new Map(attempt.answers.map((answer) => [answer.slotId, answer])), [attempt.answers])
  const slots = attempt.slots
  const slot = slots[Math.min(index, Math.max(0, slots.length - 1))]
  const answeredCount = slots.filter((item) => isAnswered(item, answers.get(item.slotId))).length

  const save = async (input: unknown): Promise<boolean> => {
    if (!slot) return false
    setSaving(true); setMessage(null)
    try {
      const result = await api.saveAnswer(attempt.attemptId, slot.slotId, input)
      adopt(result.attempt)
      setSavedAt(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }))
      return true
    } catch (error) { await handleError(error); return false } finally { setSaving(false) }
  }

  // Typed, numeric and matching answers save explicitly; warn once before leaving unsaved changes.
  const go = (next: number) => {
    const target = Math.max(0, Math.min(slots.length - 1, next))
    if (target === index) return
    if (dirty && !leaveWarned) {
      setLeaveWarned(true)
      setMessage({ tone: 'info', text: 'Câu này có thay đổi chưa lưu. Bấm “Lưu câu trả lời”, hoặc chuyển câu lần nữa để bỏ thay đổi.' })
      return
    }
    setLeaveWarned(false); setDirty(false); setMessage(null)
    setIndex(target)
    const targetSlot = slots[target]
    if (targetSlot) {
      try { sessionStorage.setItem(`tsa-student-web:practice-position:${attempt.attemptId}`, targetSlot.slotId) } catch { /* Keep position in memory */ }
    }
  }
  const onDirtyChange = useCallback((value: boolean) => { setDirty(value); if (!value) setLeaveWarned(false) }, [])

  // Keyboard: A–D choose (single choice), N/P next/previous, F flag. Ignored while typing or inside feedback popover.
  useEffect(() => {
    if (attempt.state !== 'IN_PROGRESS' || feedbackOpen) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.ctrlKey || event.metaKey || event.altKey || target.closest('input, textarea, select, dialog, [data-feedback-popover]')) return
      const key = event.key.toLowerCase()
      if (key === 'n') go(index + 1)
      else if (key === 'p') go(index - 1)
      else if (key === 'f' && slot) toggle(slot.slotId)
      else if (slot?.interaction.type === 'SINGLE_CHOICE' && !saving) {
        const option = slot.interaction.options.find((item) => item.id.toLowerCase() === key)
        if (!option) return
        void save({ optionId: option.id })
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const start = async () => {
    setSaving(true)
    try { adopt((await api.startReservedAttempt(attempt.attemptId)).attempt) } catch (error) { await handleError(error) } finally { setSaving(false) }
  }

  const submit = async () => {
    setSaving(true)
    try { adopt((await api.submitAttempt(attempt.attemptId)).attempt); submitDialog.current?.close(); setConfirming(false) }
    catch (error) { await handleError(error) } finally { setSaving(false) }
  }

  const openReview = async () => {
    try { setReview((await api.readReview(attempt.attemptId)).review.slots) } catch (error) { await handleError(error) }
  }

  const title = attempt.practiceProfile?.name || DOMAIN_NAMES[attempt.domain] || 'Bài luyện tập'

  if (attempt.state === 'CREATED') {
    return (
      <main className="flex-1 px-5 py-10 sm:px-10 max-w-[760px]" data-testid="attempt-created">
        <p className="text-sm font-semibold text-ochre-text num" data-testid="preparation-clock">Còn {formatClockMMSS(preparation)} để bắt đầu. Hết giờ, lượt giữ bài sẽ bị hủy.</p>
        <h1 tabIndex={-1} className="mt-2 font-display text-[32px] sm:text-[40px] font-semibold leading-tight">{title}</h1>
        <p className="mt-3 num text-sm text-ink-secondary">{attempt.questionCount} câu · đồng hồ bắt đầu khi bạn bấm “Bắt đầu làm bài”</p>
        {message && <div className="mt-5"><Notice tone={message.tone}>{message.text}</Notice></div>}
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" className={buttonClass.primary} disabled={saving || preparation === 0} onClick={start} data-testid="attempt-start">Bắt đầu làm bài</button>
          <button type="button" className={buttonClass.secondary} onClick={() => onExit()}>Về mục lục</button>
        </div>
      </main>
    )
  }

  if (attempt.state === 'GRADED') {
    return (
      <Suspense fallback={<main className="flex-1 px-8 py-16 text-sm text-ink-secondary" role="status">Đang mở phiếu kết quả…</main>}>
        <ResultView attempt={attempt} apiVersion={apiVersion} review={review} onOpenReview={openReview} onExit={() => onExit()} message={message} />
      </Suspense>
    )
  }

  if (attempt.state !== 'IN_PROGRESS') {
    const closed = attempt.state === 'CANCELLED' || attempt.state === 'INVALIDATED'
    return (
      <main className="flex-1 px-5 py-16 sm:px-10 max-w-[760px]" data-testid="attempt-grading">
        <h1 tabIndex={-1} className="font-display text-[30px] font-semibold">{closed ? 'Bài luyện tập đã khép lại' : 'Đang chấm bài…'}</h1>
        <p className="mt-3 text-sm text-ink-secondary" role="status">
          {closed ? 'Bài này không còn được tiếp tục.' : attempt.state === 'EXPIRED' ? 'Hết giờ. Máy chủ đang chấm các câu trả lời đã được ghi nhận.' : 'Bài đã được nộp. Kết quả sẽ hiện khi máy chủ phát hành.'}
        </p>
        {message && <div className="mt-5"><Notice tone={message.tone}>{message.text}</Notice></div>}
        <button type="button" className={`${buttonClass.secondary} mt-8`} onClick={() => onExit()}>Về mục lục</button>
      </main>
    )
  }

  if (!slot) return <main className="flex-1 p-10"><Notice tone="error">Bài luyện tập không có câu hỏi.</Notice></main>
  const saved = answers.get(slot.slotId)
  const position = slots.indexOf(slot)
  const passage = slot.stimulus?.content?.length ? slot.stimulus.content : null
  const layout = testLayout(panel.open, Boolean(passage))

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-paper-sheet" data-testid="attempt-workspace">
      <header className="sticky top-0 z-30 bg-paper-sheet border-b border-rule">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-2">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-ink truncate">{title}</p>
            <p className="num text-xs text-ink-muted">Đã làm {answeredCount}/{slots.length} câu</p>
          </div>
          <div className="flex items-center gap-2">
            <PanelToggle open={panel.open} onToggle={panel.toggle} />
            <span data-testid="timer"><TimerChip remainingSeconds={remaining} compact /></span>
            <button type="button" className={`${buttonClass.secondary} shrink-0 whitespace-nowrap`} disabled={saving}
              onClick={() => { setConfirming(true); submitDialog.current?.showModal() }} data-testid="submit-open">Nộp bài</button>
          </div>
        </div>
      </header>

      <div className={layout.body}>
        <main className={`exam-question-area min-w-0 ${layout.main}`}>
          <div className={`mx-auto px-4 sm:px-8 py-6 sm:py-8 ${layout.width}`}>
            {message && <div className="mb-5"><Notice tone={message.tone} testId="screen-message">{message.text}</Notice></div>}
            <QuestionSheet slot={slot} position={position} total={slots.length} passage={passage}
              splitClassName={layout.split}
              passageClassName={panel.open
                ? 'xl:sticky xl:top-20 xl:max-h-[calc(100dvh-160px)] xl:overflow-y-auto'
                : 'lg:sticky lg:top-20 lg:max-h-[calc(100dvh-160px)] lg:overflow-y-auto'}
              attemptId={attempt.attemptId} apiVersion={apiVersion}
              flagged={flags.has(slot.slotId)} onToggleFlag={() => toggle(slot.slotId)}
              feedback={{ section: attempt.domain, reported: reportedSlots.has(slot.slotId),
                onReported: (id) => setReportedSlots((prev) => new Set(prev).add(id)), onOpenChange: setFeedbackOpen }}
              saved={saved} disabled={false} pending={saving} onSave={save} onDirtyChange={onDirtyChange}
              saveStatus={saving ? { state: 'saving', text: 'Đang lưu…' }
                : isAnswered(slot, saved) ? { state: 'saved', text: `Đã lưu${savedAt ? ` lúc ${savedAt}` : ''}` }
                : { state: 'empty', text: 'Chưa có câu trả lời được lưu' }} />
          </div>
        </main>

        {panel.open ? (
          <aside className="border-t lg:border-t-0 lg:border-l border-rule bg-paper px-4 py-4 lg:overflow-y-auto" aria-label="Bảng câu hỏi">
            <BoardHeader onHide={panel.hide}>Bảng câu hỏi</BoardHeader>
            <BoardGrid items={slots.map((item) => ({ slotId: item.slotId, done: isAnswered(item, answers.get(item.slotId)), flagged: flags.has(item.slotId) }))}
              position={position} filter={boardFilter} onFilter={setBoardFilter} onGo={go}
              answered={<>Đã làm {answeredCount}/{slots.length}</>} countTestId="answered-count"
              gridClassName="grid-cols-6 sm:grid-cols-10 lg:grid-cols-5" />
          </aside>
        ) : <HiddenBoard summary={<span className="num" data-testid="answered-count">Đã làm {answeredCount}/{slots.length}</span>} onShow={panel.show} />}
      </div>

      <footer className="sticky bottom-0 z-20 bg-paper-sheet border-t border-rule">
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-2">
          <button type="button" className={buttonClass.secondary} disabled={position === 0} onClick={() => go(position - 1)} data-testid="question-previous"><IconArrowLeft /> Câu trước</button>
          <span className="num text-sm text-ink-secondary">Câu <span className="font-semibold text-ink">{position + 1}</span> / {slots.length}</span>
          <button type="button" className={buttonClass.primary} disabled={position >= slots.length - 1} onClick={() => go(position + 1)} data-testid="question-next">Câu sau <IconArrowRight /></button>
        </div>
      </footer>

      <dialog ref={submitDialog} onClose={() => setConfirming(false)} aria-labelledby="submit-title"
        className="m-auto w-[min(440px,calc(100%-32px))] p-6 bg-paper-sheet border border-rule rounded-xl shadow-2xl backdrop:bg-ink/40">
        {confirming && (
          <>
            <h2 id="submit-title" className="text-xl font-semibold text-ink">Nộp bài luyện tập?</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">Câu chưa làm sẽ được tính là chưa đúng. Sau khi nộp, bạn không sửa được câu trả lời.</p>
            {dirty && <p className="mt-2 text-sm font-semibold text-danger" data-testid="submit-unsaved">Câu đang xem có thay đổi chưa lưu và sẽ không được tính.</p>}
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[[answeredCount, 'Đã làm'], [slots.length - answeredCount, 'Chưa làm'], [flags.size, 'Đánh dấu']].map(([value, label]) => (
                <div key={label as string} className="bg-paper px-2 py-2.5 rounded-lg">
                  <dt className="text-xs text-ink-secondary">{label}</dt><dd className="num text-xl font-semibold text-ink">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 grid gap-2">
              <button type="button" className={buttonClass.primary} disabled={saving} onClick={submit} data-testid="submit-confirm">Xác nhận nộp</button>
              <button type="button" className={buttonClass.secondary} onClick={() => submitDialog.current?.close()} data-testid="submit-cancel">Tiếp tục làm</button>
            </div>
          </>
        )}
      </dialog>
    </div>
  )
}
