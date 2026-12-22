---
phase: 2
title: "Chuyển sang meomuop.me"
status: todo
priority: P1
effort: "23/12"
dependencies: [1]
---

# Phase 2: Chuyển sang meomuop.me

Backlog cards: OPS-114

## Overview

Trang học sinh chạy ở https://meomuop.me, tên miền cũ chuyển hướng sang. Phần chuẩn bị làm được ngay; đổi DNS và chạy lệnh trên VPS là việc chủ dự án duyệt.

## Hiện trạng (VERIFIED 2026-12-22)

- `meomuop.me` trỏ tới GitHub Pages của repo `GamBug/GamBug` và đang hiện một game xúc xắc. Trang tiến độ không bị ảnh hưởng.
- Ứng dụng chỉ nhận một tên miền (`DEMO_PUBLIC_ORIGIN`), nên hai tên miền không chạy song song được: tên cũ phải chuyển hướng.
- Cookie không đi theo tên miền mới. Khách cũ mất liên kết tới lịch sử của mình; dữ liệu vẫn nằm trên máy chủ.

## Các bước

1. DNS ở Namecheap: xóa bốn bản ghi `A` 185.199.x.153 và `CNAME www`, thêm `A @` và `A www` trỏ tới IP của VPS trong
   [runbook](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md#one-time-setup). Giảm TTL trước nếu được.
2. nginx: thêm `server_name meomuop.me`; `www` và tên miền cũ trả 301 giữ nguyên đường dẫn; lấy chứng chỉ bằng Certbot.
3. Trong cửa sổ không còn lượt làm bài: đổi `DEMO_PUBLIC_ORIGIN`, khởi động lại, kiểm tra. Đăng nhập admin trên tên miền mới.
4. Thay tên miền cũ trong `install.sh`, runbook, đích phát hành và header OpenRouter.

**Quay lại:** đặt lại `DEMO_PUBLIC_ORIGIN` và cấu hình nginx cũ; giữ tên miền cũ hoạt động ít nhất 30 ngày.

## Todo

- [ ] Sửa nginx, install.sh, runbook và các chỗ ghi cứng tên miền, kèm kiểm thử
- [ ] Chủ dự án gỡ tên miền khỏi repo GamBug/GamBug và đổi DNS
- [ ] Lấy chứng chỉ cho meomuop.me và www
- [ ] Chuyển tên miền trong cửa sổ bảo trì
- [ ] Chạy verify-public-live với https://meomuop.me và kiểm tra chuyển hướng 301

## Kiểm tra

`npm run verify`, `npm run test:demo:public`, `node scripts/verify-public-live.mjs https://meomuop.me --skip-load`.
