---
phase: 5
title: "Sổ điểm paw và mời bạn"
status: todo
priority: P1
effort: "24/12"
dependencies: [3]
---

# Phase 5: Sổ điểm paw và mời bạn

Backlog cards: PAY-101, PAY-102

## Overview

Mỗi tài khoản có số dư paw trong một sổ chỉ ghi thêm. Máy chủ trừ paw trong cùng giao dịch tạo lượt làm bài, nên lỗi tạo đề không làm mất paw.

## Thiết kế

- Migration 042 (chung với tài khoản): `paw_ledger` (tài khoản, số paw, lý do, khóa chống lặp duy nhất, lượt làm, thời điểm) và
  `paw_balance` được khóa khi ghi, có ràng buộc `>= 0`. Bảng giá nằm ở một chỗ trong mã máy chủ; trình duyệt chỉ hiển thị.
- Trừ paw ở hai nơi tạo lượt: đề ngẫu nhiên (`src/modules/attempts`) và đề soạn sẵn (`src/modules/papers`). Khóa chống lặp là khóa
  của yêu cầu tạo đề, nên gửi lại không trừ lần hai. Mở lại bài đang làm không mất paw.
- Lượt được tạo nhưng chưa bắt đầu mà hết hạn thì hoàn paw. Bài đã bắt đầu rồi bỏ thì không hoàn.
- Thiếu paw: HTTP 402 `INSUFFICIENT_PAW` kèm giá và số dư; màn hình chỉ cách nhận thêm paw.
- Nhận paw ngày: khóa `daily:<tài khoản>:<ngày Việt Nam>`.
- Mời bạn: liên kết `/student/?ref=<mã>`, chỉ gắn khi tạo tài khoản mới; cộng khi bài đầu tiên được nộp và chấm; không tự mời;
  trần tháng; admin xem được các lượt mời bất thường.
- `DEMO_PAW_ENABLED=false` cho tới khi chủ dự án thấy hệ thống ổn: học sinh chưa thấy giá và không bị trừ paw.
- Admin (chỉ chủ dự án): tra số dư, cộng hoặc trừ có lý do, xem sổ.

## Todo

- [ ] Sổ paw, bảng giá và API v7: số dư, lịch sử, nhận hằng ngày
- [ ] Trừ paw khi tạo đề ngẫu nhiên và đề soạn sẵn; hoàn khi chưa bắt đầu
- [ ] Kiểm thử gửi lặp, hai yêu cầu cùng lúc, số dư 0 và nửa đêm giờ Việt Nam
- [ ] Mời bạn, trần tháng và chống tự mời
- [ ] Giá trên từng nút, số dư ở đầu trang, màn hình hết paw, lịch sử paw
- [ ] Trang admin tra cứu và điều chỉnh có lý do

## Kiểm tra

Bộ PostgreSQL mới cho sổ paw, `npm run test:assembly`, `test:simulation`, `verify:db`, `verify:student`, `test:student-web:browser`, `verify`.
