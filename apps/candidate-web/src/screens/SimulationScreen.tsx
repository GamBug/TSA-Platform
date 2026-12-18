import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { normalizeSimulationReview, simulationApi, SimulationError, toAnswerValue, toRawValue, type SectionId, type SimulationOffer, type SimulationResult, type SimulationView, type SimulationHistoryItem } from '@/api/simulation'
import { papersApi } from '@/api/papers'
import { recordPracticeHistory } from '@/attempt/history'
import { QuestionBoard, type BoardFilter } from '@/attempt/QuestionBoard'
import { QuestionSheet } from '@/attempt/QuestionSheet'
import { isAnswered, useFlags, useQuestionPanel } from '@/attempt/progress'
import { ReviewList } from '@/attempt/ReviewList'
import { ScoreMark, SectionBar } from '@/attempt/ScoreMark'
import { GeneralFeedbackModal } from '@/components/FeedbackWidgets'
import { formatClockMMSS } from '@/components/TimerChip'
import { IconArrowLeft, IconArrowRight, IconClock, IconLock } from '@/components/Icons'
import { PixelCat } from '@/components/PixelCat'
import { BoardHeader, buttonClass, DemoNoticePanel, HiddenBoard, Notice, PanelToggle, testLayout } from '@/ui/Shell'
import { SupportContact } from '@/ui/SupportContact'

export { FullTestGate } from './FullTestGate'

const SECTION_NAMES: Record<SectionId, string> = { math: 'Tư duy Toán học', reading: 'Tư duy Đọc hiểu', science: 'Tư duy Khoa học' }
const SECTION_SHORT: Record<SectionId, string> = { math: 'Toán', reading: 'Đọc hiểu', science: 'Khoa học' }
const SECTION_TO_DOMAIN: Record<SectionId, string> = { math: 'MATH', reading: 'READING', science: 'SCIENCE' }
const SECTION_PLAN: [SectionId, number, number][] = [['math', 40, 60], ['reading', 20, 30], ['science', 40, 60]]

/** The signed-in full test. While a test is in progress it is the whole screen: `onFocusChange(true)` hides the site header. */
export function SimulationScreen({ onSessionLost, onFocusChange, papers = false }: {
  onSessionLost: (message: string) => void
  onFocusChange?: (focused: boolean) => void
  /** The server serves pre-made papers: the full test combined from them is offered beside the random one. */
  papers?: boolean
}) {
  const [view, setView] = useState<SimulationView | null>(null)
  const [offers, setOffers] = useState<SimulationOffer[] | null>(null)
  const [paperReady, setPaperReady] = useState(false)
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
  const [boardFilter, setBoardFilter] = useState<BoardFilter>('all')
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
      const [catalog, attempts, paperCatalog] = await Promise.all([simulationApi.catalog(), simulationApi.history(),
        papers ? papersApi.list('FULL').catch(() => null) : null])
      setOffers(catalog); setHistory(attempts); setPaperReady(paperCatalog?.full?.available === true)
      const active = attempts.find((item) => ['CREATED', 'IN_PROGRESS', 'SUBMITTED', 'EXPIRED'].includes(item.state))
        ?? attempts.find((item) => item.attemptId === shownAttempt.current)
      if (active) await load(active.attemptId); else setView(null)
    } catch (error) { fail(error) }
  }, [fail, load, papers])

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

  if (offers === null && !view) return <main className="flex-1 grid place-items-center px-8 py-16" role="status"><PixelCat animation="walk" caption="Đang tải bài thi thử…" /></main>

  if (!view) {
    return (
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-[176px_1fr]">
        <div className="hidden lg:block notebook-margin-lg px-5 py-10 text-[13px] font-semibold text-ink-secondary">Trang 02 · Thi thử</div>
        <section className="px-5 py-8 sm:px-10 sm:py-12 max-w-[900px]" data-testid="simulation-home">
          <p className="text-[13px] font-semibold text-pen-red uppercase tracking-wide">Giả lập đủ thời lượng</p>
          <h1 tabIndex={-1} className="mt-2 font-display text-[32px] sm:text-[44px] leading-[1.1] font-semibold">Thi thử đầy đủ — 100 câu, 3 đồng hồ</h1>
          <p className="mt-3 text-[15px] leading-[1.68] text-ink-secondary max-w-[62ch]">Mỗi phần thi có đồng hồ riêng; chỉ phần đang mở mới tính giờ. Bạn được quay lại phần khác khi đồng hồ phần đó còn thời gian; hết giờ thì phần đó chỉ còn xem lại.</p>
          <div className="mt-6"><DemoNoticePanel /></div>
          {message && <div className="mt-4"><Notice tone={message.tone}>{message.text}</Notice></div>}
          <table className="mt-8 w-full text-sm border-t border-ink">
            <tbody className="divide-y divide-rule">
              {SECTION_PLAN.map(([id, count, minutes], position) => (
                <tr key={id}><td className="py-3 font-semibold">{position + 1}. {SECTION_NAMES[id]}</td>
                  <td className="py-3 text-right tabular-figures text-ink-secondary">{count} câu · {minutes} phút</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-6 flex flex-wrap gap-3">
            {offers?.map((offer) => (
              <button key={offer.blueprintVersionId} type="button" className={buttonClass.ink} disabled={busy} data-testid="simulation-create"
                onClick={() => run(async () => { const receipt = await simulationApi.create(offer.blueprintVersionId); await load(receipt.attemptId) })}>
                {papers ? 'Giữ chỗ đề ngẫu nhiên (100 câu)' : 'Giữ chỗ bài thi thử (100 câu)'} <IconArrowRight />
              </button>
            ))}
            {paperReady && (
              <button type="button" className={buttonClass.secondary} disabled={busy} data-testid="simulation-paper-create"
                onClick={() => run(async () => { const receipt = await papersApi.create('full', 'FULL'); await load(receipt.attemptId) })}>
                Giữ chỗ đề soạn sẵn (ghép ba đề gốc)
              </button>
            )}
            {offers?.length === 0 && !paperReady && <p className="text-sm text-ink-secondary" data-testid="simulation-empty">Hiện chưa có bài thi thử đầy đủ nào được mở.</p>}
          </div>
          {busy && <p className="mt-3 flex items-center gap-3 text-sm text-ink-secondary" role="status"><PixelCat animation="study" size={64} />Đang chuẩn bị bài thi, có thể mất khoảng 15 giây. Vui lòng không đóng trang.</p>}
          {history.some((item) => item.state === 'GRADED') && (
            <div className="mt-10">
              <h2 className="font-display text-xl font-semibold">Bài đã làm</h2>
              <ul className="mt-2 divide-y divide-rule border-t border-rule">
                {history.filter((item) => item.state === 'GRADED').map((item) => (
                  <li key={item.attemptId} className="flex justify-between items-center py-2 text-sm">
                    <span className="tabular-figures">{item.formMode === 'PUBLISHED_FIXED' ? 'Đề soạn sẵn · ' : ''}{item.score ? `${item.score.correctCount}/100 câu đúng` : 'Đã chấm'}</span>
                    <button type="button" className={buttonClass.secondary} onClick={() => run(async () => { await load(item.attemptId) })}>Xem kết quả</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </main>
    )
  }

  if (view.state === 'CREATED') {
    return (
      <main className="flex-1 px-5 py-10 sm:px-10 max-w-[760px]">
        <h1 tabIndex={-1} className="font-display text-[34px] font-semibold">Bài thi thử đã được giữ</h1>
        <p className="mt-3 font-semibold text-pen-red" data-testid="preparation-clock">Còn <span className="tabular-figures">{formatClockMMSS(preparation())}</span> để bắt đầu. Hết giờ, lượt giữ bài sẽ bị hủy.</p>
        <p className="mt-2 text-sm">Khi một phần hết giờ, bạn có tổng cộng 5 phút cho cả bài để chọn phần tiếp theo. Hết thời gian chờ, hệ thống sẽ tự nộp bài.</p>
        <p className="mt-3 text-sm text-ink-secondary">Đồng hồ phần Toán học bắt đầu khi bạn bấm “Bắt đầu”.</p>
        {message && <div className="mt-4"><Notice tone={message.tone}>{message.text}</Notice></div>}
        <button type="button" className={`${buttonClass.primary} mt-8`} disabled={busy || preparation() === 0} data-testid="demo-start"
          onClick={() => run(async () => { await simulationApi.start(view.attemptId); await load(view.attemptId) })}>Bắt đầu bài thi thử</button>
      </main>
    )
  }

  if (view.state === 'GRADED' && result) {
    return (
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-[260px_1fr]" data-testid="result">
        <aside className="notebook-margin-lg px-5 py-8 border-b lg:border-b-0 border-rule">
          <p className="text-[13px] font-bold text-pen-red uppercase tracking-wide">Phần chấm của bút đỏ</p>
          <div className="mt-4"><ScoreMark label="Tổng số câu đúng" correct={result.correctCount} total={result.totalCount} /></div>
          <table className="mt-5 w-full text-sm border-t border-rule">
            <tbody className="divide-y divide-rule">
              {result.sections.map((item) => (
                <tr key={item.sectionId} data-testid={`result-${item.sectionId}`}>
                  <td className="py-2 pr-3">{SECTION_NAMES[item.sectionId]}<SectionBar correct={item.correctCount} total={item.totalCount} /></td>
                  <td className="py-2 text-right align-top tabular-figures font-bold text-ink">{item.correctCount}/{item.totalCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-6 grid gap-2 print:hidden">
            <button type="button" className={`${buttonClass.ink} w-full`} onClick={() => window.print()} data-testid="print-result">
              In / Lưu PDF phiếu chấm
            </button>
            <button type="button" className={`${buttonClass.secondary} w-full`} onClick={() => setResultFeedbackOpen(true)} data-testid="result-feedback-btn">
              Góp ý bài thi
            </button>
            <button type="button" className={`${buttonClass.secondary} w-full`} data-testid="simulation-home-button"
              onClick={() => { shownAttempt.current = null; setView(null); setResult(null); void home() }}><IconArrowLeft /> Về trang thi thử</button>
          </div>
        </aside>
        <section className="px-5 py-8 sm:px-10 max-w-[980px] min-w-0">
          <p className="text-[13px] font-semibold text-ink-secondary">Kết quả thi thử</p>
          <h1 tabIndex={-1} className="mt-1 font-display text-[32px] sm:text-[40px] font-semibold leading-tight">Phiếu chấm bút đỏ</h1>
          <p className="mt-2 text-sm text-ink-secondary max-w-[62ch]">Số câu đúng theo từng phần và tổng 100 câu, chấm đúng/sai từng câu. Đây là luyện tập không chính thức, không phải điểm TSA và không quy đổi sang thang điểm nào.</p>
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
          <div className="mt-10 space-y-3">
            <DemoNoticePanel />
            <SupportContact />
          </div>
        </section>
        <GeneralFeedbackModal open={resultFeedbackOpen} onClose={() => setResultFeedbackOpen(false)} />
      </main>
    )
  }

  if (view.state !== 'IN_PROGRESS') {
    return (
      <main className="flex-1 px-5 py-16 sm:px-10 max-w-[760px]" data-testid="attempt-grading">
        {['SUBMITTED', 'EXPIRED'].includes(view.state) && <PixelCat animation="study" size={112} className="mb-6" />}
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
    <div className="flex-1 flex flex-col min-h-0" data-testid="attempt-workspace">
      <div className="sticky top-0 z-30 bg-paper border-b border-ink xl:flex xl:items-center xl:gap-4 xl:px-6">
      <header className="px-4 sm:px-6 py-1.5 flex items-center justify-between gap-3 xl:contents">
        <div className="min-w-0 xl:order-1">
          <p className="font-display text-base sm:text-lg font-semibold">Thi thử đầy đủ</p>
          <p className="text-[13px] text-ink-secondary">Đã làm <span className="tabular-figures">{answeredTotal}/100</span> · Luyện tập không chính thức</p>
        </div>
        <div className="flex items-center gap-2 xl:order-3 xl:py-1.5">
          <PanelToggle open={panel.open} onToggle={panel.toggle} />
          <button type="button" className={`${buttonClass.primary} shrink-0 whitespace-nowrap`} disabled={busy} data-testid="submit-open"
            onClick={() => submitDialog.current?.showModal()}>Nộp cả bài</button>
        </div>
      </header>

      <nav role="tablist" aria-label="Các phần thi" className="grid grid-cols-3 gap-2 px-4 sm:px-6 pb-1.5 xl:order-2 xl:flex-1 xl:px-0 xl:py-1.5">
        {view.sections.map((item) => {
          const selected = item.sectionId === section
          const time = remaining(item)
          const status = item.isLocked || time <= 0 ? 'Hết giờ · chỉ xem' : item.isOpen ? 'Đang tính giờ' : item.firstOpenedAt ? 'Tạm dừng' : 'Chưa mở'
          return (
            <button key={item.sectionId} type="button" role="tab" aria-selected={selected} disabled={busy}
              data-testid={`section-${item.sectionId}`} onClick={() => !selected && switchTo(item.sectionId)}
              className={`grid grid-rows-[1fr_auto] text-left px-2 sm:px-3 py-1 border border-t-[3px] rounded-[3px] cursor-pointer min-w-0 min-h-[44px] ${
                selected ? 'border-ink border-t-pen-red bg-paper-sheet shadow-[0_2px_0_0_var(--ink-primary)]' : 'border-control border-t-control bg-paper hover:border-ink'}`}>
              <span className="text-[13px] font-semibold leading-tight">{SECTION_NAMES[item.sectionId]}</span>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className={`tabular-figures text-lg font-bold leading-tight ${item.isOpen && time <= 300 ? 'text-pen-red' : 'text-ink'}`}>{formatClockMMSS(time)}</span>
                <span className="flex items-center gap-1 text-[13px] leading-tight text-ink-secondary">{(item.isLocked || time <= 0) && <IconLock size={11} className="shrink-0" />}{status}</span>
              </span>
            </button>
          )
        })}
      </nav>
      </div>

      <div className={layout.body}>
        <main className={`question-oly-surface min-w-0 ${layout.main}`} role="tabpanel" aria-label={SECTION_NAMES[section]}>
          <div className={`mx-auto px-4 sm:px-8 py-4 ${layout.width}`}>
            {message && <div className="mb-4"><Notice tone={message.tone} testId="simulation-notice">{message.text}</Notice></div>}
            {waiting && <div className="mb-4 tabular-figures" data-testid="preparation-clock"><Notice tone="info">Chọn phần tiếp theo trong {formatClockMMSS(preparation())}. Hết thời gian chờ, hệ thống sẽ tự nộp bài.</Notice></div>}
            {locked && <div className="mb-4"><Notice tone="info">Phần thi này đã hết giờ. Bạn chỉ xem lại được, không sửa câu trả lời.</Notice></div>}
            {slot && (
              <QuestionSheet slot={slot} position={position} passage={slot.stimulus?.content?.length ? slot.stimulus.content : null} splitClassName={layout.split}
                passageClassName={panel.open
                  ? 'xl:sticky xl:top-[76px] xl:max-h-[calc(100dvh-152px)] xl:overflow-y-auto'
                  : 'lg:sticky lg:top-[128px] lg:max-h-[calc(100dvh-204px)] lg:overflow-y-auto xl:top-[76px] xl:max-h-[calc(100dvh-152px)]'}
                attemptId={view.attemptId} apiVersion="v5" flagged={flags.has(slot.slotId)} onToggleFlag={() => toggle(slot.slotId)}
                feedback={{ section: SECTION_TO_DOMAIN[section], reported: reportedSlots.has(slot.slotId), onReported: (id) => setReportedSlots((prev) => new Set(prev).add(id)), onOpenChange: setFeedbackOpen }}
                saved={answers.get(slot.slotId)} disabled={locked} pending={busy} onSave={save} onDirtyChange={onDirtyChange}
                saveStatus={busy ? { state: 'saving', text: 'Đang lưu…' } : isAnswered(slot, answers.get(slot.slotId))
                  ? { state: 'saved', text: 'Đã lưu' } : { state: 'empty', text: 'Chưa có câu trả lời được lưu' }} />
            )}
          </div>
        </main>
        {panel.open ? (
          <aside className="border-t lg:border-t-0 lg:border-r border-ink bg-paper px-4 py-4 lg:order-first" aria-label="Bảng câu hỏi của phần">
            <BoardHeader onHide={panel.hide}>Bảng câu hỏi</BoardHeader>
            <p className="mt-1 text-[13px] text-ink-secondary"><span className="font-semibold text-ink">{SECTION_NAMES[section]}</span> · Đã làm <span className="tabular-figures">{answeredHere}/{slots.length}</span></p>
            <QuestionBoard slots={slots} answers={answers} flags={flags} position={position} filter={boardFilter} onFilter={setBoardFilter} onJump={(index) => goTo(section, index)} />
          </aside>
        ) : <HiddenBoard summary={<span>Đã làm <span className="tabular-figures">{answeredHere}/{slots.length}</span></span>} onShow={panel.show} />}
      </div>

      <footer className="sticky bottom-0 z-20 bg-paper border-t border-ink flex items-center justify-between gap-2 px-4 sm:px-6 py-1.5">
        <button type="button" className={buttonClass.secondary} disabled={position === 0} onClick={() => goTo(section, position - 1)} data-testid="question-previous"><IconArrowLeft /> Câu trước</button>
        <span aria-hidden="true" />
        <button type="button" className={buttonClass.secondary} disabled={position >= slots.length - 1} onClick={() => goTo(section, position + 1)} data-testid="question-next">Câu sau <IconArrowRight /></button>
      </footer>

      <dialog ref={submitDialog} aria-labelledby="sim-submit-title" className="m-auto w-[min(460px,calc(100%-32px))] p-6 bg-paper-sheet border border-ink rounded-[4px] backdrop:bg-ink/45">
        <h2 id="sim-submit-title" className="font-display text-2xl font-semibold">Nộp cả 100 câu?</h2>
        <p className="mt-2 text-sm text-ink-secondary">Bạn đã làm <span className="tabular-figures font-semibold text-ink">{answeredTotal}/100</span> câu. Sau khi nộp, mọi phần thi đều khóa và không sửa được.</p>
        {dirty && <p className="mt-2 text-sm font-semibold text-pen-red" data-testid="submit-unsaved">Câu đang xem có thay đổi chưa lưu và sẽ không được tính.</p>}
        <dl className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          {SECTION_PLAN.map(([secId, secTotal]) => {
            const secAnswered = view.slots.filter((item) => item.sectionId === secId && isAnswered(item, answers.get(item.slotId))).length
            return (
              <div key={secId} className="border border-rule bg-paper px-2 py-2 rounded-[3px]">
                <dt className="text-[13px] text-ink-secondary">{SECTION_SHORT[secId]}</dt>
                <dd className="tabular-figures text-sm font-bold">{secAnswered}/{secTotal}</dd>
              </div>
            )
          })}
          <div className="border border-rule bg-paper px-2 py-2 rounded-[3px]">
            <dt className="text-[13px] text-ink-secondary">Đánh dấu</dt>
            <dd className="tabular-figures text-sm font-bold">{flags.size}</dd>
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
