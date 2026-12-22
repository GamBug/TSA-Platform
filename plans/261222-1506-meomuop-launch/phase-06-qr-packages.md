---
phase: 6
title: "Mua paw bằng QR, chạy thử"
status: todo
priority: P1
effort: "24/12"
dependencies: [5]
---

# Phase 6: Mua paw bằng QR, chạy thử

Backlog cards: PAY-103

## Overview

Học sinh chọn gói, quét VietQR, hệ thống nhận webhook SePay và cộng paw tự động. Trước đó có một đơn thử 1.000 đ chỉ để kiểm tra việc quét QR và tự xác nhận tiền về: không cộng paw, được phép hiện trên bản live với dòng "Test của admin, người dùng vui lòng bỏ qua".

## Thiết kế

- Migration 043: `payment_orders` (mã đơn, tài khoản, gói, số tiền, trạng thái, hạn) và `payment_events` (mã giao dịch SePay duy nhất,
  nội dung gốc). Gói, giá và số paw lấy từ cấu hình và chưa có gói bán nào cho tới khi chủ dự án đặt giá; đơn thử 1.000 đ chỉ
  chuyển sang "Đã nhận tiền".
- `GET /api/v7/packages`, `POST /api/v7/orders`, `GET /api/v7/orders/{id}` và `POST /webhooks/sepay`. Mã QR chứa số tiền và mã đơn ngắn.
- Webhook: đọc nội dung thô, kiểm tra HMAC-SHA256 với `X-SePay-Signature` và `X-SePay-Timestamp`, từ chối lệch quá 5 phút, chỉ nhận tiền
  vào đúng tài khoản. Giao dịch lặp trả 200 mà không cộng lại.
- Thiếu tiền, sai mã hoặc đơn hết hạn: không cộng paw, vào danh sách admin xử lý tay. Thừa tiền: cộng đúng số paw của gói và ghi chú để hoàn.
- Lệnh đối soát định kỳ hỏi lại SePay các giao dịch lỡ webhook. Lưu tối thiểu nội dung chuyển khoản vì có tên người gửi.
- `DEMO_PAYMENTS_ENABLED=false` ẩn mọi nút mua và trả 404 cho route.

## Todo

- [ ] Đơn hàng, webhook và cộng paw đúng một lần, có kiểm thử chữ ký sai, lặp, trễ, thiếu và thừa tiền
- [ ] Màn hình chọn gói và mã QR, tự cập nhật khi tiền về
- [ ] Danh sách giao dịch cần xử lý và lệnh đối soát
- [ ] Chủ dự án mở SePay chế độ thử; chạy một giao dịch thử trọn vẹn
- [ ] Nhãn "Test của admin, người dùng vui lòng bỏ qua" trên đơn thử quét QR ở bản live

## Kiểm tra

Bộ PostgreSQL mới cho thanh toán, `npm run test:demo:public`, `verify:db`, `verify:student`, `verify`; rà soát bảo mật trước khi hợp nhất.
