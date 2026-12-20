import React, { useEffect, useState } from 'react'
import type { Attempt, ReviewSlot } from '@/api/types'
import { recordPracticeHistory } from '@/attempt/history'
import { ReviewList } from '@/attempt/ReviewList'
import { ScoreMark } from '@/attempt/ScoreMark'
import { GeneralFeedbackModal } from '@/components/FeedbackWidgets'
import { buttonClass, DemoNoticePanel, Notice } from '@/ui/Shell'
import { SupportContact } from '@/ui/SupportContact'
import { IconArrowLeft } from '@/components/Icons'

const DOMAIN_NAMES: Record<string, string> = { MATH: 'Tư duy Toán học', READING: 'Tư duy Đọc hiểu', SCIENCE: 'Tư duy Khoa học' }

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
    <main className="student-frame student-page flex-1 grid grid-cols-1 content-start items-start gap-x-6 gap-y-4 lg:gap-y-0 lg:grid-cols-[280px_minmax(0,1fr)]" data-testid="result">
      <h1 tabIndex={-1} className="lg:col-start-2 font-display text-[30px] sm:text-[38px] font-semibold leading-tight text-balance">Kết quả · {title}</h1>
      <aside className="bg-paper-sheet rounded-lg border border-rule p-5 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-6">
        <div>
          <ScoreMark label="Số câu đúng" correct={result?.correctCount} total={result?.totalCount ?? attempt.questionCount} />
        </div>
        <dl className="mt-4 border-t border-rule divide-y divide-rule text-sm">
          <div className="flex justify-between py-2"><dt>Phần thi</dt><dd className="text-right">{DOMAIN_NAMES[attempt.domain]}</dd></div>
          <div className="flex justify-between py-2"><dt>Đã làm</dt><dd className="tabular-figures">{attempt.answeredCount}/{attempt.questionCount}</dd></div>
        </dl>
        <div className="mt-6 grid gap-2 print:hidden">
          <button type="button" className={`${buttonClass.secondary} w-full`} onClick={() => window.print()} data-testid="print-result">
            In / Lưu PDF phiếu chấm
          </button>
          <button type="button" className={`${buttonClass.secondary} w-full`} onClick={() => setFeedbackOpen(true)} data-testid="result-feedback-btn">
            Góp ý bài thi
          </button>
          <button type="button" className={`${buttonClass.secondary} w-full`} onClick={onExit} data-testid="result-exit">
            <IconArrowLeft /> Về mục lục
          </button>
        </div>
      </aside>

      <section className="min-w-0">
        <p className="mt-2 text-base text-ink-secondary max-w-[62ch]">Số câu đúng chỉ dùng để tự luyện, không quy đổi thành điểm TSA chính thức.</p>
        {message && <div className="mt-4 print:hidden"><Notice tone={message.tone}>{message.text}</Notice></div>}

        {!review ? (
          <button type="button" className={`${buttonClass.primary} mt-8 print:hidden`} onClick={onOpenReview} data-testid="review-open">Xem lại đáp án và lời giải</button>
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
        <div className="mt-10 space-y-3">
          <DemoNoticePanel />
          <SupportContact />
        </div>
      </section>
      <GeneralFeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </main>
  )
}
