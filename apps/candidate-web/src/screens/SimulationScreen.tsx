import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { normalizeSimulationReview, simulationApi, SimulationError, toAnswerValue, toRawValue, type SectionId, type SimulationOffer, type SimulationResult, type SimulationView, type SimulationHistoryItem } from '@/api/simulation'
import { recordPracticeHistory } from '@/attempt/history'
import { isAnswered, useFlags, useQuestionPanel } from '@/attempt/progress'
import { ReviewList } from '@/attempt/ReviewList'
import { GeneralFeedbackModal } from '@/components/FeedbackWidgets'
import { formatClockMMSS } from '@/components/TimerChip'
import { IconArrowLeft, IconArrowRight, IconClock, IconLock } from '@/components/Icons'
import { BoardGrid, BoardHeader, buttonClass, DemoNoticePanel, HiddenBoard, Notice, PanelToggle, testLayout } from '@/ui/Shell'
import { QuestionSheet } from '@/attempt/QuestionSheet'
import { SupportContact } from '@/ui/SupportContact'
import { ScoreCard } from '@/screens/ResultView'

export { FullTestGate } from './FullTestGate'

const SECTION_NAMES: Record<SectionId, string> = { math: 'Tư duy Toán học', reading: 'Tư duy Đọc hiểu', science: 'Tư duy Khoa học' }
const SECTION_SHORT: Record<SectionId, string> = { math: 'Toán', reading: 'Đọc hiểu', science: 'Khoa học' }
const SECTION_TO_DOMAIN: Record<SectionId, string> = { math: 'MATH', reading: 'READING', science: 'SCIENCE' }
const SECTION_PLAN: [SectionId, number, number][] = [['math', 40, 60], ['reading', 20, 30], ['science', 40, 60]]

/** The signed-in full test. While a test is in progress it is the whole screen: `onFocusChange(true)` hides the site header. */
export function SimulationScreen({ onSessionLost, onFocusChange }: { onSessionLost: (message: string) => void; onFocusChange?: (focused: boolean) => void }) {
  const [view, setView] = useState<SimulationView | null>(null)
  const [offers, setOffers] = useState<SimulationOffer[] | null>(null)
  const [history, setHistory] = useState<SimulationHistoryItem[]>([])
  const [result, setResult] = useState<SimulationResult | null>(null)
  const [section, setSection] = useState<SectionId>('math')
  const panel = useQuestionPanel()
  const [index, setIndex] = useState(0)
  const loadedAttempt = useRef<string | null>(null)
  // The attempt on screen, so that a repeated home() keeps it instead of showing the full-test home.
  const shownAttempt = useRef<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'info' | 'error' | 'success'; text: string } | null>(null)
  const [dirty, setDirty] = useState(false)
  const [leaveWarned, setLeaveWarned] = useState(false)
  const [boardFilter, setBoardFilter] = useState<'all' | 'unanswered' | 'flagged'>('all')
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [resultFeedbackOpen, setResultFeedbackOpen] = useState(false)
  const [reportedSlots, setReportedSlots] = useState<Set<string>>(() => new Set())
  const [syncedAt, setSyncedAt] = useState(() => performance.now())
  const [, setTick] = useState(0)
  const submitDialog = useRef<HTMLDialogElement>(null)
  const { flags, toggle } = useFlags(view?.attemptId ?? '')
  const onDirtyChange = useCallback((value: boolean) => { setDirty(value); if (!value) setLeaveWarned(false) }, [])

  // The parent's latest callbacks. Reading them through refs keeps fail, home and the mount effect independent of the
  // callbacks' identity, so a parent render (the header hiding while a test is in progress) never reloads the test.
  const sessionLost = useRef(onSessionLost)
  const focusChange = useRef(onFocusChange)
  useLayoutEffect(() => {
    sessionLost.current = onSessionLost
    focusChange.current = onFocusChange
  })

  const fail = useCallback((error: unknown) => {
    const failure = error as SimulationError
    if (failure?.status === 401 || failure?.code === 'UNAUTHENTICATED') return sessionLost.current(failure.message)
    setMessage({ tone: 'error', text: failure?.message || 'Yêu cầu chưa hoàn tất. Hãy thử lại.' })
  }, [])

  const load = useCallback(async (attemptId: string) => {
    const next = await simulationApi.read(attemptId)
    shownAttempt.current = attemptId
    setView(next)
    setSyncedAt(performance.now())
    setResult(next.state === 'GRADED' ? await simulationApi.result(attemptId) : null)
    if (next.state === 'IN_PROGRESS' && loadedAttempt.current !== attemptId) {
      loadedAttempt.current = attemptId
      let restoredSection = next.activeSectionId ?? next.sections.find((item) => item.firstOpenedAt)?.sectionId ?? 'math'
      let restoredIndex = 0
      try {
        const slotId = sessionStorage.getItem(`tsa-student-web:position:${attemptId}`)
        const slot = next.slots.find((item) => item.slotId === slotId)
        if (slot && next.sections.some((item) => item.sectionId === slot.sectionId && item.firstOpenedAt)) {
          restoredSection = slot.sectionId
          restoredIndex = next.slots.filter((item) => item.sectionId === restoredSection).findIndex((item) => item.slotId === slotId)
        }
      } catch { /* Browser storage may be unavailable. */ }
      setSection(restoredSection)
      setIndex(restoredIndex)
    }
    return next
  }, [])

  // The open attempt, else the attempt already on screen (a graded one shows its result), else the full-test home.
  const home = useCallback(async () => {
    try {
      const [catalog, attempts] = await Promise.all([simulationApi.catalog(), simulationApi.history()])
      setOffers(catalog); setHistory(attempts)
      const active = attempts.find((item) => ['CREATED', 'IN_PROGRESS', 'SUBMITTED', 'EXPIRED'].includes(item.state))
        ?? attempts.find((item) => item.attemptId === shownAttempt.current)
      if (active) await load(active.attemptId); else setView(null)
    } catch (error) { fail(error) }
  }, [fail, load])

  useEffect(() => { void home() }, [home])

  const focused = view?.state === 'IN_PROGRESS'
  useLayoutEffect(() => {
    if (!focused) return
    focusChange.current?.(true)
    return () => focusChange.current?.(false)
  }, [focused])

  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true); setMessage(null)
    try { await action() } catch (error) {
      fail(error)
      if (view && (error as SimulationError).code !== 'NETWORK') { try { await load(view.attemptId) } catch { /* keep message */ } }
    } finally { setBusy(false) }
  }

  // Only the open section's clock runs; at zero, or while grading, read the authoritative state.
  const remaining = (clock: SimulationView['sections'][number]) =>
    Math.max(0, clock.remainingSeconds - (clock.isOpen ? (performance.now() - syncedAt) / 1000 : 0))
  const waiting = view?.state === 'CREATED' || (view?.state === 'IN_PROGRESS' && !view.activeSectionId)
  const preparation = () => {
    if (!view || !waiting) return 0
    const spent = view.sections.reduce((sum, item) => sum + item.budgetSeconds - item.remainingSeconds, 0)
    const end = view.startBefore ? Date.parse(view.startBefore) : Date.parse(view.startedAt!) + (spent + 300) * 1000
    return Math.max(0, Math.ceil((end - Date.parse(view.serverNow) - (performance.now() - syncedAt)) / 1000))
  }
  useEffect(() => {
    if (!view || !['CREATED', 'IN_PROGRESS', 'SUBMITTED', 'EXPIRED'].includes(view.state)) return
    const timer = window.setInterval(() => {
      setTick((value) => value + 1)
      const due = view.state === 'IN_PROGRESS' && view.sections.some((clock) => clock.isOpen && remaining(clock) <= 0)
      if ((due || (waiting ? preparation() === 0 : view.state !== 'IN_PROGRESS')) && !busy) void load(view.attemptId).catch(fail)
    }, waiting || view.state === 'IN_PROGRESS' ? 1000 : 2000)
    return () => window.clearInterval(timer)
  })

  const slots = useMemo(() => view?.slots.filter((slot) => slot.sectionId === section) ?? [], [view, section])
  const answers = useMemo(() => new Map((view?.answers ?? []).map((item) => [item.slotId, toAnswerValue(item.slotId, item.value, item.revision)])), [view])
  const normalizedReview = useMemo(() => normalizeSimulationReview(result), [result])

  useEffect(() => {
    if (view?.state !== 'GRADED' || !result) return
    recordPracticeHistory({
      id: view.attemptId,
      at: result.releasedAt ?? new Date().toISOString(),
      mode: 'simulation',
      title: 'Thi thử đầy đủ (100 câu)',
      correctCount: result.correctCount,
      totalCount: result.totalCount,
      sections: result.sections,
    })
  }, [result, view?.attemptId, view?.state])

  // Keyboard shortcuts during active simulation: A-D select single choice, N/P next/prev, F flag.
  useEffect(() => {
    if (view?.state !== 'IN_PROGRESS' || feedbackOpen || resultFeedbackOpen) return
    const currentClock = view.sections.find((item) => item.sectionId === section)
    const sectionLocked = !currentClock || currentClock.isLocked || (currentClock.remainingSeconds - (currentClock.isOpen ? (performance.now() - syncedAt) / 1000 : 0)) <= 0
    const pos = Math.min(index, Math.max(0, slots.length - 1))
    const currentSlot = slots[pos]

    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.ctrlKey || event.metaKey || event.altKey || target.closest('input, textarea, select, dialog, [data-feedback-popover]')) return
      const key = event.key.toLowerCase()
      if (key === 'n') {
        const nextIdx = pos + 1
        const nextSlot = slots[nextIdx]
        if (!nextSlot) return
        if (dirty && !leaveWarned) {
          setLeaveWarned(true)
          setMessage({ tone: 'info', text: 'Câu này có thay đổi chưa lưu. Bấm “Lưu câu trả lời”, hoặc chuyển câu lần nữa để bỏ thay đổi.' })
          event.preventDefault()
          return
        }
        setLeaveWarned(false); setDirty(false); setMessage(null)
        setIndex(nextIdx)
        try { sessionStorage.setItem(`tsa-student-web:position:${view.attemptId}`, nextSlot.slotId) } catch { /* keep in memory */ }
      } else if (key === 'p') {
        const prevIdx = pos - 1
        const prevSlot = slots[prevIdx]
        if (!prevSlot) return
        if (dirty && !leaveWarned) {
          setLeaveWarned(true)
          setMessage({ tone: 'info', text: 'Câu này có thay đổi chưa lưu. Bấm “Lưu câu trả lời”, hoặc chuyển câu lần nữa để bỏ thay đổi.' })
          event.preventDefault()
          return
        }
        setLeaveWarned(false); setDirty(false); setMessage(null)
        setIndex(prevIdx)
        try { sessionStorage.setItem(`tsa-student-web:position:${view.attemptId}`, prevSlot.slotId) } catch { /* keep in memory */ }
      } else if (key === 'f' && currentSlot) {
        toggle(currentSlot.slotId)
      } else if (!sectionLocked && !busy && currentSlot?.interaction.type === 'SINGLE_CHOICE') {
        const option = currentSlot.interaction.options.find((item) => item.id.toLowerCase() === key)
        if (!option) return
        void (async () => {
          setBusy(true); setMessage(null)
          try {
            const prior = view.answers.find((item) => item.slotId === currentSlot.slotId)
            await simulationApi.save(view.attemptId, currentSlot.slotId, prior?.revision ?? 0, toRawValue(currentSlot, { optionId: option.id }))
            await load(view.attemptId)
          } catch (error) { fail(error) } finally { setBusy(false) }
        })()
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, dirty, fail, feedbackOpen, index, leaveWarned, load, resultFeedbackOpen, section, slots, syncedAt, toggle, view])

  if (offers === null && !view) return <main className="flex-1 px-8 py-16 text-sm text-ink-secondary" role="status">Đang tải bài thi thử…</main>

  if (!view) {
    return (
      <main className="flex-1">
        <section className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 lg:px-10 pt-10 sm:pt-14 pb-14" data-testid="simulation-home">
          <div className="max-w-[46rem]">
            <p className="text-sm font-semibold text-accent-strong">Giả lập đủ thời lượng</p>
            <h1 tabIndex={-1} className="mt-2 font-display text-[32px] sm:text-[42px] leading-[1.1] font-semibold text-ink">Thi thử đầy đủ — 100 câu, 3 đồng hồ</h1>
            <p className="mt-3 text-base leading-[1.65] text-ink-secondary max-w-[62ch]">Mỗi phần thi có đồng hồ riêng; chỉ phần đang mở mới tính giờ. Bạn được quay lại phần khác khi đồng hồ phần đó còn thời gian; hết giờ thì phần đó chỉ còn xem lại.</p>
            {message && <div className="mt-4"><Notice tone={message.tone}>{message.text}</Notice></div>}
            <ol className="mt-6 bg-paper-sheet border border-rule rounded-xl divide-y divide-rule text-sm">
              {SECTION_PLAN.map(([id, count, minutes], position) => (
                <li key={id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="font-semibold text-ink">{position + 1}. {SECTION_NAMES[id]}</span>
                  <span className="inline-flex items-center gap-1.5 num text-ink-secondary"><IconClock size={13} />{count} câu · {minutes} phút</span>
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-wrap gap-3">
              {offers?.map((offer) => (
                <button key={offer.blueprintVersionId} type="button" className={buttonClass.primary} disabled={busy} data-testid="simulation-create"
                  onClick={() => run(async () => { const receipt = await simulationApi.create(offer.blueprintVersionId); await load(receipt.attemptId) })}>
                  Giữ chỗ bài thi thử (100 câu) <IconArrowRight />
                </button>
              ))}
              {offers?.length === 0 && <p className="text-sm text-ink-secondary" data-testid="simulation-empty">Hiện chưa có bài thi thử đầy đủ nào được mở.</p>}
            </div>
            {busy && <p className="mt-3 text-sm text-ink-secondary" role="status">Đang chuẩn bị bài thi, có thể mất khoảng 15 giây. Vui lòng không đóng trang.</p>}
            {history.some((item) => item.state === 'GRADED') && (
              <div className="mt-10">
                <h2 className="text-lg font-semibold text-ink">Bài đã làm</h2>
                <ul className="mt-2 bg-paper-sheet border border-rule rounded-xl divide-y divide-rule">
                  {history.filter((item) => item.state === 'GRADED').map((item) => (
                    <li key={item.attemptId} className="flex justify-between items-center gap-3 px-4 py-2 text-sm">
                      <span className="num text-ink">{item.score ? `${item.score.correctCount}/100 câu đúng` : 'Đã chấm'}</span>
                      <button type="button" className={buttonClass.quiet} onClick={() => run(async () => { await load(item.attemptId) })}>Xem kết quả</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-10"><DemoNoticePanel /></div>
          </div>
        </section>
      </main>
    )
  }

  if (view.state === 'CREATED') {
    return (
      <main className="flex-1 mx-auto w-full max-w-[1120px] px-5 sm:px-8 lg:px-10 py-10 sm:py-14">
        <div className="max-w-[46rem]">
        <h1 tabIndex={-1} className="font-display text-[32px] sm:text-[40px] leading-tight font-semibold text-ink">Bài thi thử đã được giữ</h1>
        <p className="mt-4 inline-flex rounded-lg bg-ochre-wash px-3 py-2 font-semibold text-ochre-text num" data-testid="preparation-clock">Còn {formatClockMMSS(preparation())} để bắt đầu. Hết giờ, lượt giữ bài sẽ bị hủy.</p>
        <p className="mt-4 text-[15px] leading-relaxed text-ink">Khi một phần hết giờ, bạn có tổng cộng 5 phút cho cả bài để chọn phần tiếp theo. Hết thời gian chờ, hệ thống sẽ tự nộp bài.</p>
        <p className="mt-3 text-sm text-ink-secondary">Đồng hồ phần Toán học bắt đầu khi bạn bấm “Bắt đầu”.</p>
        {message && <div className="mt-4"><Notice tone={message.tone}>{message.text}</Notice></div>}
        <button type="button" className={`${buttonClass.primary} mt-8`} disabled={busy || preparation() === 0} data-testid="demo-start"
          onClick={() => run(async () => { await simulationApi.start(view.attemptId); await load(view.attemptId) })}>Bắt đầu bài thi thử</button>
        </div>
      </main>
    )
  }

  if (view.state === 'GRADED' && result) {
    return (
      <main className="flex-1" data-testid="result">
        <div className="mx-auto w-full max-w-[1160px] px-4 sm:px-8 py-8 lg:py-10 grid grid-cols-1 gap-8 lg:grid-cols-[288px_minmax(0,1fr)] items-start">
          <ScoreCard label="Tổng số câu đúng" correct={result.correctCount} total={result.totalCount}
            sections={result.sections.map((item) => ({ id: item.sectionId, name: SECTION_NAMES[item.sectionId], correct: item.correctCount, total: item.totalCount }))}>
            <button type="button" className={`${buttonClass.secondary} w-full`} data-testid="simulation-home-button"
              onClick={() => { shownAttempt.current = null; setView(null); setResult(null); void home() }}><IconArrowLeft /> Về trang thi thử</button>
            <div className="flex flex-wrap gap-1">
              <button type="button" className={buttonClass.quiet} onClick={() => window.print()} data-testid="print-result">In / Lưu PDF</button>
              <button type="button" className={buttonClass.quiet} onClick={() => setResultFeedbackOpen(true)} data-testid="result-feedback-btn">Góp ý bài thi</button>
            </div>
          </ScoreCard>
          <section className="min-w-0">
            <p className="text-sm font-semibold text-accent-strong">Kết quả thi thử</p>
            <h1 tabIndex={-1} className="mt-1 font-display text-[30px] sm:text-[38px] font-semibold leading-tight text-ink">Thi thử đầy đủ · 100 câu</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-secondary max-w-[62ch]">Số câu đúng theo từng phần và tổng 100 câu, chấm đúng/sai từng câu. Đây là luyện tập không chính thức, không phải điểm TSA và không quy đổi sang thang điểm nào.</p>
            {normalizedReview.review.length > 0 && (
              <ReviewList
                attemptId={view.attemptId}
                apiVersion="v5"
                slots={normalizedReview.slots}
                answers={normalizedReview.answers}
                review={normalizedReview.review}
                sections={SECTION_PLAN.map(([id]) => ({ id, label: SECTION_NAMES[id] }))}
              />
            )}
            <div className="mt-12 grid gap-3 print:hidden">
              <DemoNoticePanel />
              <SupportContact />
            </div>
          </section>
        </div>
        <GeneralFeedbackModal open={resultFeedbackOpen} onClose={() => setResultFeedbackOpen(false)} />
      </main>
    )
  }

  if (view.state !== 'IN_PROGRESS') {
    return (
      <main className="flex-1 px-5 py-16 sm:px-10 max-w-[760px]" data-testid="attempt-grading">
        <h1 tabIndex={-1} className="font-display text-[30px] font-semibold">{['SUBMITTED', 'EXPIRED'].includes(view.state) ? 'Đang chấm bài thi thử…' : 'Bài thi thử đã khép lại'}</h1>
        <p className="mt-3 text-sm text-ink-secondary" role="status">Câu trả lời đã được máy chủ ghi nhận. Trang sẽ tự cập nhật khi có kết quả.</p>
        {message && <div className="mt-4"><Notice tone={message.tone}>{message.text}</Notice></div>}
      </main>
    )
  }

  const clock = view.sections.find((item) => item.sectionId === section)!
  const locked = clock.isLocked || remaining(clock) <= 0
  const position = Math.min(index, Math.max(0, slots.length - 1))
  const slot = slots[position]
  const answeredTotal = view.slots.filter((item) => isAnswered(item, answers.get(item.slotId))).length
  const answeredHere = slots.filter((item) => isAnswered(item, answers.get(item.slotId))).length
  const layout = testLayout(panel.open, Boolean(slot?.stimulus?.content?.length))

  function goTo(target: SectionId, itemIndex: number, attempt = view, force = false) {
    const targetSlot = attempt?.slots.filter((item) => item.sectionId === target)[itemIndex]
    if (!attempt || !targetSlot) return
    if (!force && dirty && !leaveWarned) {
      setLeaveWarned(true)
      setMessage({ tone: 'info', text: 'Câu này có thay đổi chưa lưu. Bấm “Lưu câu trả lời”, hoặc chuyển câu lần nữa để bỏ thay đổi.' })
      return
    }
    setLeaveWarned(false); setDirty(false); setMessage(null)
    setSection(target)
    setIndex(itemIndex)
    try { sessionStorage.setItem(`tsa-student-web:position:${attempt.attemptId}`, targetSlot.slotId) } catch { /* Keep the position in memory. */ }
  }

  const switchTo = (target: SectionId) => run(async () => {
    if (dirty && !leaveWarned) {
      setLeaveWarned(true)
      setMessage({ tone: 'info', text: 'Câu này có thay đổi chưa lưu. Bấm “Lưu câu trả lời”, hoặc chuyển phần lần nữa để bỏ thay đổi.' })
      return
    }
    setLeaveWarned(false); setDirty(false)
    const targetClock = view.sections.find((item) => item.sectionId === target)!
    if (!targetClock.isLocked && !targetClock.isOpen) await simulationApi.switchSection(view.attemptId, target)
    const next = await load(view.attemptId)
    goTo(target, 0, next, true)
  })

  const save = async (input: unknown) => {
    if (!slot) return false
    let ok = false
    await run(async () => {
      const prior = view.answers.find((item) => item.slotId === slot.slotId)
      await simulationApi.save(view.attemptId, slot.slotId, prior?.revision ?? 0, toRawValue(slot, input))
      await load(view.attemptId)
      ok = true
    })
    return ok
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-paper-sheet" data-testid="attempt-workspace">
      <div className="sticky top-0 z-30 bg-paper-sheet border-b border-rule xl:flex xl:items-center xl:gap-4 xl:px-6">
      <header className="px-4 sm:px-6 py-2 flex items-center justify-between gap-3 xl:contents">
        <div className="min-w-0 xl:order-1 xl:w-44 xl:shrink-0">
          <p className="text-[15px] font-semibold text-ink">Thi thử đầy đủ</p>
          <p className="num text-xs text-ink-muted">Đã làm {answeredTotal}/100 câu</p>
        </div>
        <div className="flex items-center gap-2 xl:order-3 xl:py-2">
          <PanelToggle open={panel.open} onToggle={panel.toggle} />
          <button type="button" className={`${buttonClass.secondary} shrink-0 whitespace-nowrap`} disabled={busy} data-testid="submit-open"
            onClick={() => submitDialog.current?.showModal()}>Nộp cả bài</button>
        </div>
      </header>

      <nav role="tablist" aria-label="Các phần thi" className="grid grid-cols-3 gap-1.5 px-4 sm:px-6 pb-2 xl:order-2 xl:flex-1 xl:max-w-[760px] xl:mx-auto xl:px-0 xl:py-2">
        {view.sections.map((item) => {
          const selected = item.sectionId === section
          const time = remaining(item)
          const out = item.isLocked || time <= 0
          const low = item.isOpen && !out && time <= 300
          const status = out ? 'Hết giờ · chỉ xem' : item.isOpen ? 'Đang tính giờ' : item.firstOpenedAt ? 'Tạm dừng' : 'Chưa mở'
          return (
            <button key={item.sectionId} type="button" role="tab" aria-selected={selected} disabled={busy}
              data-testid={`section-${item.sectionId}`} onClick={() => !selected && switchTo(item.sectionId)}
              className={`grid grid-rows-[1fr_auto] gap-0.5 text-left px-2.5 sm:px-3 py-1.5 border rounded-lg cursor-pointer min-w-0 min-h-[44px] transition-colors ${
                selected ? 'border-accent bg-accent-wash shadow-[inset_0_-2px_0_var(--accent)]' : 'border-rule bg-paper-sheet hover:border-control'}`}>
              <span className={`text-xs font-semibold leading-tight ${selected ? 'text-accent-strong' : 'text-ink'}`}>{SECTION_NAMES[item.sectionId]}</span>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className={`clock-figures text-base font-semibold leading-tight ${out ? 'text-danger' : low ? 'text-ochre-text' : 'text-ink'}`}>{formatClockMMSS(time)}</span>
                <span className={`flex items-center gap-1 text-[11px] leading-tight ${item.isOpen ? 'text-ink font-semibold' : 'text-ink-muted'}`}>
                  {out ? <IconLock size={11} className="shrink-0" /> : item.isOpen ? <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-ink-green shrink-0" /> : null}{status}
                </span>
              </span>
            </button>
          )
        })}
      </nav>
      </div>

      <div className={layout.body}>
        <main className={`exam-question-area min-w-0 ${layout.main}`} role="tabpanel" aria-label={SECTION_NAMES[section]}>
          <div className={`mx-auto px-4 sm:px-8 py-6 sm:py-8 ${layout.width}`}>
            {message && <div className="mb-5"><Notice tone={message.tone} testId="simulation-notice">{message.text}</Notice></div>}
            {waiting && <div className="mb-5 num" data-testid="preparation-clock"><Notice tone="info">Chọn phần tiếp theo trong {formatClockMMSS(preparation())}. Hết thời gian chờ, hệ thống sẽ tự nộp bài.</Notice></div>}
            {locked && <div className="mb-5"><Notice tone="info">Phần thi này đã hết giờ. Bạn chỉ xem lại được, không sửa câu trả lời.</Notice></div>}
            {slot && (
              <QuestionSheet slot={slot} position={position} total={slots.length}
                passage={slot.stimulus?.content?.length ? slot.stimulus.content : null}
                splitClassName={layout.split}
                passageClassName={panel.open
                  ? 'xl:sticky xl:top-[84px] xl:max-h-[calc(100dvh-164px)] xl:overflow-y-auto'
                  : 'lg:sticky lg:top-[136px] lg:max-h-[calc(100dvh-216px)] lg:overflow-y-auto xl:top-[84px] xl:max-h-[calc(100dvh-164px)]'}
                attemptId={view.attemptId} apiVersion="v5"
                flagged={flags.has(slot.slotId)} onToggleFlag={() => toggle(slot.slotId)}
                feedback={{ section: SECTION_TO_DOMAIN[section], reported: reportedSlots.has(slot.slotId),
                  onReported: (id) => setReportedSlots((prev) => new Set(prev).add(id)), onOpenChange: setFeedbackOpen }}
                saved={answers.get(slot.slotId)} disabled={locked} pending={busy} onSave={save} onDirtyChange={onDirtyChange}
                saveStatus={busy ? { state: 'saving', text: 'Đang lưu…' }
                  : isAnswered(slot, answers.get(slot.slotId)) ? { state: 'saved', text: 'Đã lưu' }
                  : { state: 'empty', text: 'Chưa có câu trả lời được lưu' }} />
            )}
          </div>
        </main>
        {panel.open ? (
          <aside className="border-t lg:border-t-0 lg:border-l border-rule bg-paper px-4 py-4 lg:overflow-y-auto" aria-label="Bảng câu hỏi của phần">
            <BoardHeader onHide={panel.hide}>{SECTION_NAMES[section]}</BoardHeader>
            <BoardGrid items={slots.map((item) => ({ slotId: item.slotId, done: isAnswered(item, answers.get(item.slotId)), flagged: flags.has(item.slotId) }))}
              position={position} filter={boardFilter} onFilter={setBoardFilter} onGo={(itemIndex) => goTo(section, itemIndex)}
              answered={<>Đã làm {answeredHere}/{slots.length} câu của phần</>}
              gridClassName="grid-cols-6 sm:grid-cols-10 lg:grid-cols-5" />
          </aside>
        ) : <HiddenBoard summary={<span className="num">Đã làm {answeredHere}/{slots.length}</span>} onShow={panel.show} />}
      </div>

      <footer className="sticky bottom-0 z-20 bg-paper-sheet border-t border-rule flex items-center justify-between gap-2 px-4 sm:px-6 py-2">
        <button type="button" className={buttonClass.secondary} disabled={position === 0} onClick={() => goTo(section, position - 1)} data-testid="question-previous"><IconArrowLeft /> Câu trước</button>
        <span className="num text-sm text-ink-secondary">Câu <span className="font-semibold text-ink">{position + 1}</span> / {slots.length}</span>
        <button type="button" className={buttonClass.primary} disabled={position >= slots.length - 1} onClick={() => goTo(section, position + 1)} data-testid="question-next">Câu sau <IconArrowRight /></button>
      </footer>

      <dialog ref={submitDialog} aria-labelledby="sim-submit-title" className="m-auto w-[min(480px,calc(100%-32px))] p-6 bg-paper-sheet border border-rule rounded-xl shadow-2xl backdrop:bg-ink/40">
        <h2 id="sim-submit-title" className="text-xl font-semibold text-ink">Nộp cả 100 câu?</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">Bạn đã làm <span className="num font-semibold text-ink">{answeredTotal}/100</span> câu. Sau khi nộp, mọi phần thi đều khóa và không sửa được.</p>
        {dirty && <p className="mt-2 text-sm font-semibold text-danger" data-testid="submit-unsaved">Câu đang xem có thay đổi chưa lưu và sẽ không được tính.</p>}
        <dl className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          {SECTION_PLAN.map(([secId, secTotal]) => {
            const secAnswered = view.slots.filter((item) => item.sectionId === secId && isAnswered(item, answers.get(item.slotId))).length
            return (
              <div key={secId} className="bg-paper px-2 py-2.5 rounded-lg">
                <dt className="text-xs text-ink-secondary">{SECTION_SHORT[secId]}</dt>
                <dd className="num text-base font-semibold text-ink">{secAnswered}/{secTotal}</dd>
              </div>
            )
          })}
          <div className="bg-paper px-2 py-2.5 rounded-lg">
            <dt className="text-xs text-ink-secondary">Đánh dấu</dt>
            <dd className="num text-base font-semibold text-ink">{flags.size}</dd>
          </div>
        </dl>
        <div className="mt-5 grid gap-2">
          <button type="button" className={buttonClass.primary} disabled={busy} data-testid="submit-confirm"
            onClick={() => run(async () => { await simulationApi.submit(view.attemptId); submitDialog.current?.close(); await load(view.attemptId) })}>Xác nhận nộp</button>
          <button type="button" className={buttonClass.secondary} onClick={() => submitDialog.current?.close()}>Tiếp tục làm</button>
        </div>
      </dialog>
    </div>
  )
}
