import React, { useEffect, useState } from 'react'
import type { Attempt, ReviewSlot } from '@/api/types'
import { recordPracticeHistory } from '@/attempt/history'
import { ReviewList } from '@/attempt/ReviewList'
import { GeneralFeedbackModal } from '@/components/FeedbackWidgets'
import { buttonClass, DemoNoticePanel, Notice } from '@/ui/Shell'
import { SupportContact } from '@/ui/SupportContact'
import { IconArrowLeft } from '@/components/Icons'

const DOMAIN_NAMES: Record<string, string> = { MATH: 'Tư duy Toán học', READING: 'Tư duy Đọc hiểu', SCIENCE: 'Tư duy Khoa học' }

/** A share of the total as a thin bar; the numbers beside it carry the value. */
function Meter({ value, total }: { value: number; total: number }) {
  return (
    <div className="h-1.5 rounded-full bg-paper-recessed overflow-hidden" aria-hidden="true">
      <div className="h-full rounded-full bg-accent" style={{ width: `${total ? Math.min(100, (value / total) * 100) : 0}%` }} />
    </div>
  )
}

/**
 * The score panel of a result: the correct count (neutral ink; it is a count, not a verdict), an optional breakdown
 * by section with bars, facts, and the result's actions.
 */
export function ScoreCard({ label, correct, total, sections, facts, children }: {
  label: string
  correct: number | null
  total: number
  sections?: { id: string; name: string; correct: number; total: number }[]
  facts?: [string, React.ReactNode][]
  children: React.ReactNode
}) {
  return (
    <aside className="bg-paper-sheet border border-rule rounded-xl p-5 lg:sticky lg:top-24">
      <p className="text-sm font-semibold text-ink-secondary">{label}</p>
      <p className="mt-1 num text-ink leading-none" data-testid="result-score">
        <span className="text-[52px] font-semibold tracking-tight">{correct ?? '—'}</span>
        <span className="text-xl font-medium text-ink-muted"> /{total}</span>
      </p>
      {correct !== null && <div className="mt-4"><Meter value={correct} total={total} /></div>}
      {sections && (
        <ul className="mt-5 space-y-3">
          {sections.map((item) => (
            <li key={item.id} data-testid={`result-${item.id}`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-ink">{item.name}</span>
                <span className="num font-semibold text-ink">{item.correct}/{item.total}</span>
              </div>
              <div className="mt-1.5"><Meter value={item.correct} total={item.total} /></div>
            </li>
          ))}
        </ul>
      )}
      {facts && (
        <dl className="mt-5 divide-y divide-rule border-y border-rule text-sm">
          {facts.map(([term, value]) => (
            <div key={term} className="flex justify-between gap-3 py-2"><dt className="text-ink-secondary">{term}</dt><dd className="num text-right text-ink">{value}</dd></div>
          ))}
        </dl>
      )}
      <div className="mt-5 grid gap-2 print:hidden">{children}</div>
    </aside>
  )
}

export function ResultView({ attempt, apiVersion, review, onOpenReview, onExit, message }: {
  attempt: Attempt
  apiVersion: string
  review: ReviewSlot[] | null
  onOpenReview: () => void
  onExit: () => void
  message: { tone: 'info' | 'error' | 'success'; text: string } | null
}) {
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const result = attempt.result
  const title = attempt.practiceProfile?.name || DOMAIN_NAMES[attempt.domain] || 'Bài luyện tập'

  useEffect(() => {
    if (!result) return
    recordPracticeHistory({
      id: attempt.attemptId,
      at: attempt.closedAt ?? attempt.serverNow ?? new Date().toISOString(),
      mode: 'practice',
      title,
      correctCount: result.correctCount,
      totalCount: result.totalCount,
    })
  }, [attempt.attemptId, attempt.closedAt, attempt.serverNow, result, title])

  return (
    <main className="flex-1" data-testid="result">
      <div className="mx-auto w-full max-w-[1160px] px-4 sm:px-8 py-8 lg:py-10 grid grid-cols-1 gap-8 lg:grid-cols-[288px_minmax(0,1fr)] items-start">
        <ScoreCard label="Số câu đúng" correct={result?.correctCount ?? null} total={result?.totalCount ?? attempt.questionCount}
          facts={[['Phần thi', DOMAIN_NAMES[attempt.domain]], ['Đã làm', `${attempt.answeredCount}/${attempt.questionCount}`]]}>
          <button type="button" className={`${buttonClass.secondary} w-full`} onClick={onExit} data-testid="result-exit">
            <IconArrowLeft /> Về mục lục
          </button>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={buttonClass.quiet} onClick={() => window.print()} data-testid="print-result">In / Lưu PDF</button>
            <button type="button" className={buttonClass.quiet} onClick={() => setFeedbackOpen(true)} data-testid="result-feedback-btn">Góp ý bài thi</button>
          </div>
        </ScoreCard>

        <section className="min-w-0">
          <p className="text-sm font-semibold text-accent-strong">Kết quả tự luyện</p>
          <h1 tabIndex={-1} className="mt-1 font-display text-[30px] sm:text-[38px] font-semibold leading-tight text-ink">{title}</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-secondary max-w-[62ch]">Số câu đúng do máy chủ chấm cho bài luyện tập này. Đây không phải điểm TSA chính thức và không quy đổi sang thang điểm nào.</p>
          {message && <div className="mt-4 print:hidden"><Notice tone={message.tone}>{message.text}</Notice></div>}

          {!review ? (
            <button type="button" className={`${buttonClass.primary} mt-6 print:hidden`} onClick={onOpenReview} data-testid="review-open">Xem lại đáp án và lời giải</button>
          ) : (
            <ReviewList
              attemptId={attempt.attemptId}
              apiVersion={apiVersion}
              slots={attempt.slots}
              answers={attempt.answers}
              review={review}
              domain={attempt.domain}
            />
          )}
          <div className="mt-12 grid gap-3 print:hidden">
            <DemoNoticePanel />
            <SupportContact />
          </div>
        </section>
      </div>
      <GeneralFeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </main>
  )
}
