---
title: "Mèo Mướp: tên miền mới, tài khoản Google, điểm paw, nạp QR và góc học tập"
description: "Chuyển TSA Practice sang meomuop.me, đăng nhập Google, điểm paw, mời bạn, nâng gói bằng QR, mèo mướp pixel và góc học tập. Hạn: hết ngày 25/12/2026."
status: in-progress
priority: P1
created: 2026-12-22
---

# Mèo Mướp: tên miền mới, tài khoản Google, điểm paw, nạp QR và góc học tập

Yêu cầu của chủ dự án ngày 2026-12-22 ([quyết định](../../docs/decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22)).
Hạn: hết ngày **25/12/2026**. Kiến trúc nằm trong [ADR-018](../../docs/decisions/OPEN_DECISIONS.md#adr-018--google-accounts-paw-ledger-and-qr-orders-proposed-2026-12-22),
**chưa được duyệt**; chưa viết code nào.

## Kết quả mong muốn

Học sinh mở `https://meomuop.me`, đăng nhập bằng Google, có số dư paw, dùng paw để làm đề, nhận paw mỗi ngày và khi mời
bạn, học theo chủ đề, và gặp mèo mướp ở các màn hình chờ. Phần nâng gói bằng QR chạy trọn vẹn ở chế độ thử; chỉ bật tiền
thật khi chủ dự án đã giải quyết [điều kiện phi lợi nhuận](#việc-chặn-thu-tiền-thật).

## Bảng giá paw

| Hành động | Paw | Quy tắc đề xuất |
|---|---|---|
| Đăng ký lần đầu | +30 | Một lần cho mỗi tài khoản Google |
| Mỗi ngày | +5 | Bấm nhận, theo ngày giờ Việt Nam, không cộng dồn ngày bỏ lỡ |
| Mời bạn | +50 | Cộng cho người mời khi bạn được mời **nộp bài đầu tiên**; tối đa 5 bạn mỗi tháng (đề xuất) |
| Đề ngẫu nhiên, một phần | −5 | Toán, Đọc hiểu hoặc Khoa học |
| Đề soạn sẵn, một phần | −10 | Làm lại tính như một lượt mới |
| Full đề ngẫu nhiên | −10 | |
| Full đề soạn sẵn | −20 | |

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
| 1 | [Chốt quyết định và ADR-018](phase-01-decisions-and-adr.md) | 22/12 | todo |
| 2 | [Chuyển sang meomuop.me](phase-02-domain-cutover.md) | 23/12 | todo |
| 3 | [Đăng nhập Google](phase-03-google-accounts.md) | 23/12 | todo |
| 4 | [Mèo mướp pixel](phase-04-tabby-mascot.md) | 23/12 | todo |
| 5 | [Sổ điểm paw và mời bạn](phase-05-paw-ledger.md) | 24/12 | todo |
| 6 | [Nâng gói bằng QR, chạy thử](phase-06-qr-packages.md) | 24/12 | todo |
| 7 | [Góc học tập](phase-07-learning-corner.md) | 25/12 | todo |
| 8 | [Kiểm tra và phát hành](phase-08-release.md) | 25/12 | todo |

Thứ tự: 1 → 2 → 3 → 5 → 6 → 8. Phase 4 làm song song. Phase 7 sau phase 5. Nếu trễ, cắt theo thứ tự: luyện tập trong góc học
tập, rồi phase 6; đăng nhập và paw được giữ.

**Thời gian.** Claude Code cần khoảng 8–10 giờ chạy cho cả tám phase; phần lớn là chờ bộ kiểm tra (CI mất 14–16 phút mỗi
lượt). Đường găng là các bước của chủ dự án và bên ngoài: duyệt ADR, DNS, Google Cloud, SePay và lệnh trên VPS.

## Việc của chủ dự án

| Hạn | Việc |
|---|---|
| 22/12 | Trả lời các câu hỏi bên dưới; duyệt hoặc sửa ADR-018 |
| 23/12 trưa | Gỡ tên miền khỏi trang Pages của repo `GamBug/GamBug` (đang chạy game xúc xắc); đổi DNS ở Namecheap theo phase 2 |
| 23/12 trưa | Tạo OAuth client trên Google Cloud, đặt mã vào `/etc/tsa/demo.env` (không gửi qua chat) |
| 24/12 | Tạo tài khoản SePay, bật chế độ thử, đặt khóa webhook vào `/etc/tsa/demo.env` |
| 23/12 và 25/12 tối | Nạp khóa SSH và duyệt từng lần phát hành |

## Việc chặn thu tiền thật

Quyền dùng bộ đề được ghi với điều kiện "phi lợi nhuận, không quảng cáo, **không gói trả phí**"
([2026-11-07](../../docs/decisions/OPEN_DECISIONS.md#university-demo-product-direction--2026-11-07), giữ nguyên ở
[2026-11-11](../../docs/decisions/OPEN_DECISIONS.md#corpus-permission-attestation-and-owner-publication--2026-11-11)), và trang đang ghi cho học sinh "sử dụng phi
lợi nhuận". Bán gói mở thêm lượt làm các đề này trái với điều kiện đó. Các lựa chọn:

1. **Đề xuất:** làm xong và chạy thử phần QR trước 25/12, giữ `DEMO_PAYMENTS_ENABLED=false`, xin nguồn đề đồng ý cho thu phí
   rồi mới bật.
2. Gói trả phí chỉ mở nội dung tự soạn, không chạm bộ đề được cấp quyền.
3. Không thu tiền; paw chỉ đến từ việc học và mời bạn.

Nghĩa vụ thuế và đăng ký khi bán hàng trực tuyến: REQUIRES_VERIFICATION, chủ dự án kiểm tra trước khi bật.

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
4. Ở chế độ thử SePay, một giao dịch đúng số tiền nâng gói đúng một lần; sai chữ ký hoặc thiếu tiền thì không.
5. Tài khoản và sổ paw còn nguyên sau khi khởi động lại, sao lưu, khôi phục và xoay kho phục vụ.
6. Mèo mướp hiện ở mọi màn hình chờ, đứng yên khi bật giảm chuyển động.
7. Góc học tập có ghi chú cho mọi chủ đề trong bản đồ kiến thức.
8. `npm run verify`, `verify:student`, `verify:db` và các bộ kiểm tra trình duyệt đều đạt.

## Câu hỏi cho chủ dự án

| # | Câu hỏi | Mặc định nếu đồng ý |
|---|---|---|
| Q1 | Duyệt ADR-018 (hai migration, API v7, đăng nhập Google trực tiếp)? | Chưa có mặc định, cần duyệt |
| Q2 | Thu tiền thật: chọn hướng 1, 2 hay 3 ở trên? | Hướng 1 |
| Q3 | Khách chưa đăng nhập được làm gì? | Một đề ngẫu nhiên từng phần miễn phí, sau đó phải đăng nhập |
| Q4 | Có những gói nào, giá bao nhiêu, được gì? | Chưa có mặc định; bản thử dùng gói mẫu 10.000 đ |
| Q5 | Mời bạn: ai nhận 50 paw, trần bao nhiêu? | Chỉ người mời, tối đa 5 bạn mỗi tháng |
| Q6 | Góc học tập bản đầu gồm gì? | Ghi chú theo chủ đề miễn phí; luyện 10 câu theo chủ đề, 2 paw |
