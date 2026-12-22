---
title: "Mèo Mướp: tên miền mới, tài khoản Google, điểm paw, nạp QR và góc học tập"
description: "Chuyển TSA Practice sang meomuop.me, đăng nhập Google, điểm paw, mời bạn, nâng gói bằng QR, mèo mướp pixel và góc học tập. Hạn: hết ngày 25/12/2026."
status: in-progress
priority: P1
created: 2026-12-22
---

# Mèo Mướp: tên miền mới, tài khoản Google, điểm paw, nạp QR và góc học tập

Yêu cầu của chủ dự án ngày 2026-12-22 ([quyết định](../../docs/decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22)).
Hạn: hết ngày **25/12/2026**. Kiến trúc nằm trong [ADR-018](../../docs/decisions/OPEN_DECISIONS.md#adr-018--google-accounts-paw-ledger-and-qr-orders-approved-2026-12-22) và
[ADR-019](../../docs/decisions/OPEN_DECISIONS.md#adr-019--hand-picked-full-tests-approved-2026-12-22), **đã được duyệt ngày 22/12/2026**.

## Kết quả mong muốn

Học sinh mở `https://meomuop.me`, đăng nhập bằng Google, có số dư paw, dùng paw để làm đề, nhận paw mỗi ngày và khi mời
bạn, học theo chủ đề, và gặp mèo mướp ở các màn hình chờ. Ai chăm tích paw thì học miễn phí; ai cần nhanh thì mua paw bằng QR.
Paw chỉ mở cho học sinh khi chủ dự án thấy hệ thống ổn.

## Bảng giá paw

| Hành động | Paw | Quy tắc đề xuất |
|---|---|---|
| Đăng ký lần đầu | +30 | Một lần cho mỗi tài khoản Google |
| Mỗi ngày | +5 | Bấm nhận, theo ngày giờ Việt Nam, không cộng dồn ngày bỏ lỡ |
| Mời bạn | +50 | Cộng cho người mời khi bạn được mời **nộp bài đầu tiên**; tối đa 5 bạn mỗi tháng (đề xuất) |
| Đề ngẫu nhiên, một phần | −5 | Toán, Đọc hiểu hoặc Khoa học |
| Đề soạn sẵn, một phần | −10 | Làm lại tính như một lượt mới |
| Full đề ngẫu nhiên | −10 | |
| Full đề soạn sẵn | −20 | Đề do chủ dự án ghép tay, học sinh chọn trong danh sách |
| Mua paw bằng QR | Chưa định | Chủ dự án đặt gói và giá trước khi mở bán |

Người mới có 35 paw trong ngày đầu, đủ một full đề soạn sẵn, một full đề ngẫu nhiên và một đề ngẫu nhiên từng phần. Sau đó
5 paw mỗi ngày đủ một đề ngẫu nhiên từng phần. Mời bạn (+50) lớn hơn thưởng đăng ký (+30), nên phải chờ bài nộp đầu tiên và
có trần tháng để tránh tạo tài khoản ảo.

## Lựa chọn dịch vụ

- **Đăng nhập: Google OpenID Connect trực tiếp (đề xuất).** Miễn phí, dùng lại phiên cookie đang có và không phụ thuộc bên
  thứ ba. GitHub Student Pack **có** Clerk: gói Pro miễn phí khi còn là sinh viên, hỗ trợ Google (VERIFIED 2026-12-22 trên
  education.github.com/pack). Không chọn vì ưu đãi hết khi tốt nghiệp, danh tính học sinh nằm ở bên ngoài và vẫn phải nối với
  phiên làm bài. Appwrite cũng có trong pack nhưng là cả một backend riêng. Không thấy Auth0 trong pack.
- **QR: SePay.** Gói miễn phí 50 giao dịch mỗi tháng, có webhook và chế độ thử, ký HMAC-SHA256 (VERIFIED 2026-12-22 trên
  sepay.vn và developer.sepay.vn).

## Phases

| # | Phase | When | Status |
|---|---|---|---|
| 1 | [Chốt quyết định và ADR-018](phase-01-decisions-and-adr.md) | 22/12 | done |
| 2 | [Chuyển sang meomuop.me](phase-02-domain-cutover.md) | 23/12 | todo |
| 3 | [Đăng nhập Google](phase-03-google-accounts.md) | 23/12 | todo |
| 4 | [Mèo mướp pixel](phase-04-tabby-mascot.md) | 23/12 | todo |
| 5 | [Sổ điểm paw và mời bạn](phase-05-paw-ledger.md) | 24/12 | todo |
| 6 | [Mua paw bằng QR, chạy thử](phase-06-qr-packages.md) | 24/12 | todo |
| 7 | [Góc học tập](phase-07-learning-corner.md) | 25/12 | todo |
| 8 | [Kiểm tra và phát hành](phase-08-release.md) | 25/12 | todo |

Thứ tự: 1 → 2 → 3 → 5 → 6 → 8. Phase 4 làm song song. Phase 7 sau phase 5. Nếu trễ, cắt theo thứ tự: luyện tập trong góc học
tập, rồi phase 6; đăng nhập và paw được giữ.

**Thời gian.** Bộ kiểm tra CI nay mất 4–5 phút mỗi lượt (trước là khoảng 15 phút). Đường găng là các bước của chủ dự án và bên
ngoài: DNS, Google Cloud, SePay và lệnh trên VPS.

## Việc của chủ dự án

| Hạn | Việc |
|---|---|
| 22/12 | Xong: trả lời các câu hỏi và duyệt ADR-018 |
| 23/12 trưa | Gỡ tên miền khỏi trang Pages của repo `GamBug/GamBug` (đang chạy game xúc xắc); đổi DNS ở Namecheap theo phase 2 |
| 23/12 trưa | Tạo OAuth client trên Google Cloud, đặt mã vào `/etc/tsa/demo.env` (không gửi qua chat) |
| 24/12 | Tạo tài khoản SePay, bật chế độ thử, đặt khóa webhook vào `/etc/tsa/demo.env` |
| Trước lần phát hành tới | Ghép các full đề soạn sẵn ở tab **Đề gốc** của trang quản trị; chưa ghép thì học sinh chỉ thấy full đề ngẫu nhiên |
| 23/12 và 25/12 tối | Nạp khóa SSH và duyệt từng lần phát hành |

## Thu tiền

Tiền thật dùng để mua paw. Phần mua chạy bằng công tắc riêng: bản live chỉ hiện đơn thử quét QR 1.000 đ có nhãn của admin (không cộng paw), còn giá paw
của từng đề chưa áp dụng cho học sinh cho tới khi chủ dự án bật. Thuế và đăng ký kinh doanh trực tuyến do chủ dự án lo.

## Ràng buộc

- Không sửa câu hỏi, đáp án hay lượt làm cũ; đáp án không lộ trước khi có kết quả; mọi chữ học sinh thấy là tiếng Việt.
- Paw chỉ thay đổi qua sổ ghi thêm; không sửa hay xóa dòng; số dư không bao giờ âm.
- Chỉ lưu mã Google, email và tên hiển thị. Không đưa khóa, email hay dữ liệu học sinh lên GitHub.
- Mỗi phần có công tắc riêng, mặc định tắt: `DEMO_ACCOUNTS_ENABLED`, `DEMO_PAW_ENABLED`, `DEMO_PAYMENTS_ENABLED`,
  `DEMO_LEARNING_ENABLED`.
- Giữ giao diện vở ô ly, màu đỏ và Magic Cards.

Ngoài phạm vi: ứng dụng di động, thanh toán thẻ, bảng xếp hạng, đăng nhập bằng mật khẩu.

## Tiêu chí hoàn thành

1. `https://meomuop.me` mở trang học sinh; tên miền cũ chuyển hướng 301; `/healthz` trả 200.
2. Đăng nhập Google trên hai thiết bị cho cùng lịch sử và cùng số dư.
3. Mỗi dòng của bảng giá có kiểm thử; gửi lặp hay gửi đồng thời không trừ hoặc cộng hai lần.
4. Ở chế độ thử SePay, một giao dịch đúng số tiền được xác nhận đúng một lần (đơn mua paw thì cộng paw đúng một lần); sai chữ ký hoặc thiếu tiền thì không.
5. Tài khoản và sổ paw còn nguyên sau khi khởi động lại, sao lưu, khôi phục và xoay kho phục vụ.
6. Mèo mướp hiện ở mọi màn hình chờ, đứng yên khi bật giảm chuyển động.
7. Góc học tập có ghi chú cho mọi chủ đề trong bản đồ kiến thức.
8. `npm run verify`, `verify:student`, `verify:db` và các bộ kiểm tra trình duyệt đều đạt.

## Câu trả lời của chủ dự án

Trả lời ngày 22/12/2026 lúc 16:22–16:24 ([quyết định](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-paid-paw-guest-limit-and-hand-picked-full-tests--2026-12-22)).

| # | Câu hỏi | Trả lời |
|---|---|---|
| Q1 | Duyệt ADR-018 (hai migration, API v7, đăng nhập Google trực tiếp)? | Duyệt |
| Q2 | Thu tiền thật? | Có: tiền thật mua paw, đề vẫn làm miễn phí nếu chăm tích paw. Bỏ điều kiện "phi lợi nhuận, không gói trả phí" |
| Q3 | Khách chưa đăng nhập được làm gì? | Một đề soạn sẵn, sau đó được mời đăng nhập |
| Q4 | Có những gói nào, giá bao nhiêu? | Chưa định. 1.000 đ chỉ để thử hệ thống quét QR, không cộng paw; được đưa lên bản live với dòng "Test của admin, người dùng vui lòng bỏ qua" |
| Q5 | Mời bạn: ai nhận 50 paw, trần bao nhiêu? | Như đề xuất: người mời, tối đa 5 bạn mỗi tháng |
| Q6 | Góc học tập bản đầu gồm gì? | Bản live ghi "Sắp có"; xây và thử ở máy cục bộ trước |
| Thêm | Full đề soạn sẵn 100 câu | Chủ dự án ghép tay, học sinh chọn trong danh sách |
