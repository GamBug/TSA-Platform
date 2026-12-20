import { PixelCat } from '@/components/PixelCat'
import React from 'react'
import { buttonClass, DemoNoticePanel, Notice } from '@/ui/Shell'

const ACCOUNTS = [
  { key: 'studentA' as const, label: 'Hồ sơ tổng hợp A' },
  { key: 'studentB' as const, label: 'Hồ sơ tổng hợp B' },
]

/** The synthetic A/B sign-in, for servers that do not start one-click guests (the demos show the cards instead). */
export function LoginScreen({ busy, message, onLogin }: {
  busy: boolean
  message: string | null
  onLogin: (actor: 'studentA' | 'studentB') => void
}) {
  return (
    <main className="flex-1 student-frame student-page">
      <section className="student-sheet" data-testid="login">
        <p className="text-[13px] font-semibold text-ink-secondary mb-3">Đăng nhập</p>
        <h1 tabIndex={-1} className="font-display text-[32px] sm:text-[44px] leading-[1.1] font-semibold text-ink tracking-[-0.02em]">
          Chọn hồ sơ luyện tập
        </h1>
        <p className="mt-4 text-[16px] leading-[1.68] text-ink-secondary max-w-[60ch]">
          Đây là hồ sơ thử nghiệm. Máy chủ ghi nhận thời gian và câu trả lời của bạn.
        </p>
        {message && <div className="mt-6"><Notice tone="info" testId="login-message">{message}</Notice></div>}
        <div className="mt-8 flex flex-wrap gap-3">
          {ACCOUNTS.map((account) => (
            <button key={account.key} type="button" disabled={busy} data-testid={`login-${account.key}`}
              onClick={() => onLogin(account.key)} className={buttonClass.secondary}>
              Đăng nhập · {account.label}
            </button>
          ))}
        </div>
        {busy && <div role="status" className="mt-4 flex items-center gap-2"><PixelCat animation="walk" size={48} />Đang đăng nhập…</div>}
        <div className="mt-10"><DemoNoticePanel /></div>
      </section>
    </main>
  )
}
