import React, { useEffect, useState } from 'react'
import type { Attempt, ReviewSlot } from '@/api/types'
import { recordPracticeHistory } from '@/attempt/history'
import { ReviewList } from '@/attempt/ReviewList'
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
    <main className="flex-1 grid grid-cols-1 lg:grid-cols-[260px_1fr]" data-testid="result">
      <aside className="notebook-margin-lg border-b lg:border-b-0 border-rule px-5 py-8">
        <p className="text-[13px] font-bold text-pen-red uppercase tracking-wide">Phần chấm của bút đỏ</p>
        <p className="mt-1 text-[13px] text-ink-secondary">Kết quả luyện tập không chính thức</p>
        <div className="mt-5 pt-4 border-t-2 border-pen-red">
          <p className="text-[13px] font-semibold text-pen-red">Số câu đúng</p>
          <p className="tabular-figures text-pen-red leading-none mt-1" data-testid="result-score">
            <span className="text-[56px] font-bold">{result?.correctCount ?? '—'}</span>
            <span className="text-xl font-semibold"> /{result?.totalCount ?? attempt.questionCount}</span>
          </p>
        </div>
        <dl className="mt-4 border-t border-rule divide-y divide-rule text-sm">
          <div className="flex justify-between py-2"><dt>Phần thi</dt><dd className="text-right">{DOMAIN_NAMES[attempt.domain]}</dd></div>
          <div className="flex justify-between py-2"><dt>Đã làm</dt><dd className="tabular-figures">{attempt.answeredCount}/{attempt.questionCount}</dd></div>
        </dl>
        <div className="mt-6 grid gap-2 print:hidden">
          <button type="button" className={`${buttonClass.ink} w-full`} onClick={() => window.print()} data-testid="print-result">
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

      <section className="px-5 py-8 sm:px-10 max-w-[980px] min-w-0">
        <p className="text-[13px] font-semibold text-ink-secondary">Kết quả tự luyện</p>
        <h1 tabIndex={-1} className="mt-1 font-display text-[30px] sm:text-[38px] font-semibold leading-tight">{title}</h1>
        <p className="mt-2 text-sm text-ink-secondary max-w-[62ch]">Số câu đúng do máy chủ chấm cho bài luyện tập này. Đây không phải điểm TSA chính thức và không quy đổi sang thang điểm nào.</p>
        <div className="mt-5 space-y-3">
          <DemoNoticePanel />
          <SupportContact />
        </div>
        {message && <div className="mt-4 print:hidden"><Notice tone={message.tone}>{message.text}</Notice></div>}

        {!review ? (
          <button type="button" className={`${buttonClass.ink} mt-8 print:hidden`} onClick={onOpenReview} data-testid="review-open">Xem lại đáp án và lời giải</button>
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
      </section>
      <GeneralFeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </main>
  )
}
