import React, { useEffect, useRef, useState } from 'react'
import { loadDemoNotice, type DemoNoticeSupport } from '@legacy/demo-notice.js'
import { buttonClass } from '@/ui/Shell'

export interface SupportContactProps {
  /** Optional explicit support config (used in unit/SSR tests); defaults to /local/demo-notice. */
  support?: DemoNoticeSupport | null
  /** Optional clipboard writer override for tests. */
  copyText?: (text: string) => Promise<void>
}

export function SupportContact({ support: explicitSupport, copyText }: SupportContactProps = {}) {
  const [loadedSupport, setLoadedSupport] = useState<DemoNoticeSupport | null>(explicitSupport ?? null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'fallback'>('idle')
  const fallbackInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (explicitSupport !== undefined) {
      setLoadedSupport(explicitSupport)
      return
    }
    let alive = true
    loadDemoNotice().then((notice) => {
      if (alive) setLoadedSupport(notice?.support ?? null)
    }, () => {})
    return () => { alive = false }
  }, [explicitSupport])

  const email = loadedSupport?.email ?? null
  const zaloUrl = loadedSupport?.zaloUrl ?? null
  if (!email && !zaloUrl) return null

  const handleCopyEmail = async () => {
    if (!email) return
    try {
      if (copyText) {
        await copyText(email)
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(email)
      } else {
        throw new Error('Clipboard unavailable')
      }
      setCopyState('copied')
    } catch {
      setCopyState('fallback')
      requestAnimationFrame(() => {
        fallbackInputRef.current?.focus()
        fallbackInputRef.current?.select()
      })
    }
  }

  return (
    <section
      data-testid="support-contact"
      aria-labelledby="support-contact-heading"
      className="print:hidden border border-rule bg-paper-sheet rounded-[4px] px-4 py-3.5 text-[13px] leading-relaxed text-ink space-y-2.5"
    >
      <div>
        <h2 id="support-contact-heading" className="font-display text-base font-semibold text-ink">
          Liên hệ hỗ trợ
        </h2>
        <p className="mt-0.5 text-[13px] text-ink-secondary">
          Cần hỗ trợ chung hoặc góp ý về trang luyện tập? Với lỗi cụ thể của từng câu hỏi, bạn vẫn có thể dùng nút Góp ý trong bài làm hoặc phiếu chấm.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {email && (
          <>
            <a
              href={`mailto:${email}`}
              data-testid="support-email-link"
              className={`${buttonClass.secondary} min-h-[40px] text-[13px]`}
            >
              Gửi email
            </a>
            <button
              type="button"
              onClick={() => void handleCopyEmail()}
              data-testid="support-copy-email"
              className={`${buttonClass.secondary} min-h-[40px] text-[13px]`}
            >
              Sao chép email
            </button>
          </>
        )}
        {zaloUrl && (
          <a
            href={zaloUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="support-zalo-link"
            className={`${buttonClass.secondary} min-h-[40px] text-[13px]`}
          >
            Tham gia nhóm Zalo
          </a>
        )}
      </div>

      {email && (
        <p className="text-[13px] text-ink-secondary">
          Email hỗ trợ:{' '}
          <code className="font-mono text-ink break-all select-all" data-testid="support-email-text">
            {email}
          </code>
        </p>
      )}

      {zaloUrl && (
        <p className="text-[13px] text-ink-secondary" data-testid="support-zalo-note">
          Liên kết mở nhóm hỗ trợ bên ngoài trên Zalo ở tab mới (không gửi kèm bài làm hay thông tin phiên của bạn).
        </p>
      )}

      <div aria-live="polite" className="space-y-1.5">
        {copyState === 'copied' && (
          <p className="text-[13px] font-semibold text-ink-green" data-testid="support-copy-status">
            Đã sao chép địa chỉ email.
          </p>
        )}
        {copyState === 'fallback' && email && (
          <div className="space-y-1" data-testid="support-copy-fallback">
            <label htmlFor="support-email-fallback-input" className="block text-[13px] text-ochre-text font-semibold">
              Trình duyệt không hỗ trợ sao chép tự động — hãy chọn và sao chép thủ công:
            </label>
            <input
              id="support-email-fallback-input"
              ref={fallbackInputRef}
              type="text"
              readOnly
              value={email}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full max-w-[320px] h-9 px-2.5 text-[13px] font-mono bg-paper text-ink border border-rule-strong rounded-[4px]"
            />
          </div>
        )}
      </div>
    </section>
  )
}
