import React, { useState } from 'react'
import type { CatalogProfile, Domain } from '@/api/types'
import { modeHref } from '@/api/mode'
import { clearPracticeHistory, readPracticeHistory } from '@/attempt/history'
import { DeckHero, DeckStatus, FullTestCard, SectionCards, type DeckMessage } from '@/components/MagicCards'
import { buttonClass, DemoNoticePanel } from '@/ui/Shell'
import { SupportContact } from '@/ui/SupportContact'

/** Which server the visitor is on: the public site, the local demo with one-click guests, or synthetic accounts. */
export type HomeIntro = 'public' | 'guest' | 'accounts'

function Intro({ intro }: { intro: HomeIntro }) {
  if (intro === 'public') {
    return (
      <ul className="mt-3 text-[15px] leading-[1.68] text-ink-secondary list-disc pl-5 space-y-1" data-testid="landing-intro">
        <li>Đây là trang luyện tập không chính thức, phi lợi nhuận, dành cho học sinh THPT tự ôn bài đánh giá tư duy.</li>
        <li>Bạn có thể làm một bài thi thử đầy đủ 100 câu (Toán, Đọc hiểu, Khoa học) hoặc luyện riêng từng phần; mỗi phần có đồng hồ do máy chủ tính.</li>
        <li>Không cần tài khoản hay thông tin cá nhân. Phiên luyện tập là tạm thời: bài làm không được lưu lâu dài và có thể mất khi máy chủ khởi động lại.</li>
      </ul>
    )
  }
  return (
    <p className="mt-3 text-[15px] leading-[1.68] text-ink-secondary" data-testid={intro === 'guest' ? 'landing-intro' : undefined}>
      {intro === 'guest'
        ? 'Bản demo cục bộ: mỗi trình duyệt nhận một phiên khách riêng, không cần tài khoản. Đồng hồ và câu trả lời do máy chủ ghi nhận.'
        : 'Bản demo cục bộ dùng tài khoản kiểm thử tổng hợp. Đồng hồ và câu trả lời do máy chủ ghi nhận; không có tài khoản thật nào được tạo.'}
    </p>
  )
}

/**
 * The student home: four cards for every visitor. A click signs a new visitor in as a guest and opens that test. The
 * full-test card is closed ("Chưa mở") once the server is known to offer no full test.
 */
export function HomeScreen({ profiles, busy, opening, fullTestClosed, message, intro, onOpenSection, onOpenFullTest, onOpenPapers, onOpenFullPaper }: {
  profiles: CatalogProfile[] | null
  busy: boolean
  opening: string | null
  fullTestClosed: boolean
  message: DeckMessage | null
  intro: HomeIntro
  onOpenSection: (domain: Domain) => void
  onOpenFullTest: (event: React.MouseEvent<HTMLElement>) => void
  /** Set when the server serves pre-made papers: every card then offers them beside the random test. */
  onOpenPapers?: (domain: Domain) => void
  onOpenFullPaper?: () => void
}) {
  const [history, setHistory] = useState(() => readPracticeHistory())
  const clearHistory = () => { clearPracticeHistory(); setHistory([]) }

  return (
    <main className="flex-1">
      <section className="mx-auto w-full max-w-[1320px] px-5 sm:px-8 lg:px-10 pt-10 sm:pt-14 pb-14" data-testid="home">
        <DeckHero kicker="Vở luyện tập đánh giá tư duy THPT"
          title={<>Luyện tập TSA, <span className="magic-pen">không cần đăng ký</span></>}
          lead="Chọn một thẻ để bắt đầu." />
        <DeckStatus opening={opening !== null} message={message} testId="home-message" />
        <ol className="magic-deck magic-deck--4" aria-label="Bài thi">
          <SectionCards profiles={profiles} busy={busy} opening={opening} total={4} onOpen={onOpenSection} onOpenPapers={onOpenPapers} />
          <FullTestCard index={4} total={4} busy={busy} opening={opening === 'FULL'} closed={fullTestClosed} href={modeHref('simulation')}
            onSelect={onOpenFullTest} onSelectPaper={onOpenFullPaper} />
        </ol>
        {history.length > 0 && (
          <section className="mt-10 border border-rule-strong rounded-[4px] bg-paper-sheet p-4 sm:p-5" data-testid="local-history" aria-label="Lịch sử luyện tập trên máy này">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-rule">
              <div>
                <h2 className="font-display text-lg font-semibold text-ink">Lịch sử luyện tập trên máy này</h2>
                <p className="text-[13px] text-ink-secondary">Lưu tạm trên trình duyệt của bạn (tối đa 50 lượt gần nhất).</p>
              </div>
              <button type="button" onClick={clearHistory} data-testid="clear-local-history" className={buttonClass.secondary}>
                Xóa lịch sử trên máy này
              </button>
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {history.slice(0, 6).map((item) => (
                <li key={item.id} className="border border-rule bg-paper rounded-[3px] px-3 py-2.5 text-[13px] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink truncate">{item.title}</span>
                    <span className="tabular-figures font-bold text-pen-red shrink-0">{item.correctCount}/{item.totalCount}</span>
                  </div>
                  <p className="tabular-figures text-[13px] text-ink-secondary">
                    {new Date(item.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}
                    {item.sections?.length ? ` · ${item.sections.map((s) => `${s.correctCount}/${s.totalCount}`).join(' · ')}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="mt-14 grid gap-6 border-t border-rule pt-8 lg:grid-cols-2 lg:gap-10 items-start">
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">Về trang luyện tập này</h2>
            <Intro intro={intro} />
          </div>
          <div className="space-y-4">
            <DemoNoticePanel />
            <SupportContact />
          </div>
        </div>
      </section>
    </main>
  )
}
