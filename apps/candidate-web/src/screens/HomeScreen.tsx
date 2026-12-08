import React from 'react'
import type { CatalogProfile, Domain } from '@/api/types'
import { modeHref } from '@/api/mode'
import { DeckHero, DeckStatus, FullTestCard, SectionCards, type DeckMessage } from '@/components/MagicCards'
import { DemoNoticePanel } from '@/ui/Shell'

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
export function HomeScreen({ profiles, busy, opening, fullTestClosed, message, intro, onOpenSection, onOpenFullTest }: {
  profiles: CatalogProfile[] | null
  busy: boolean
  opening: string | null
  fullTestClosed: boolean
  message: DeckMessage | null
  intro: HomeIntro
  onOpenSection: (domain: Domain) => void
  onOpenFullTest: (event: React.MouseEvent<HTMLElement>) => void
}) {
  return (
    <main className="flex-1">
      <section className="mx-auto w-full max-w-[1320px] px-5 sm:px-8 lg:px-10 pt-10 sm:pt-14 pb-14" data-testid="home">
        <DeckHero kicker="Vở luyện tập đánh giá tư duy THPT"
          title={<>Luyện tập TSA, <span className="magic-pen">không cần đăng ký</span></>}
          lead="Chọn một thẻ để bắt đầu." />
        <DeckStatus opening={opening !== null} message={message} testId="home-message" />
        <ol className="magic-deck magic-deck--4" aria-label="Bài thi">
          <SectionCards profiles={profiles} busy={busy} opening={opening} total={4} onOpen={onOpenSection} />
          <FullTestCard index={4} total={4} busy={busy} opening={opening === 'FULL'} closed={fullTestClosed} href={modeHref('simulation')}
            onSelect={onOpenFullTest} />
        </ol>
        <div className="mt-14 grid gap-6 border-t border-rule pt-8 lg:grid-cols-2 lg:gap-10 items-start">
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">Về trang luyện tập này</h2>
            <Intro intro={intro} />
          </div>
          <DemoNoticePanel />
        </div>
      </section>
    </main>
  )
}
