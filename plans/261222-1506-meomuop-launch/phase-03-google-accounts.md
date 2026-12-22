---
phase: 3
title: "Đăng nhập Google"
status: todo
priority: P1
effort: "23/12"
dependencies: [1, 2]
---

# Phase 3: Đăng nhập Google

Backlog cards: AUTH-102

## Overview

Học sinh đăng nhập bằng Google và giữ lịch sử trên mọi thiết bị. Tài khoản là một bảng riêng nối với thí sinh ẩn danh đang có, nên động cơ thi và lịch sử cũ không đổi.

## Thiết kế

- Migration 042: `tsa_private.accounts` (mã Google, email, tên, thí sinh được nối, thời điểm tạo và xóa). Hàng trong
  `tsa.users` vẫn là thí sinh ẩn danh do `mint_synthetic_guest()` tạo; bước kiểm tra danh tính lúc khởi động không phải nới lỏng.
- Lần đăng nhập đầu nối luôn khách hiện tại của trình duyệt, nên lịch sử khách được giữ. Đăng nhập lần sau ở máy khác mở
  phiên cho đúng thí sinh đó.
- Route: `GET /auth/google/start`, `GET /auth/google/callback`, `POST /auth/logout`, `GET /api/v7/me`, `DELETE /api/v7/me`.
- Authorization Code kèm PKCE, `state` và `nonce` dùng một lần, chỉ xin `openid email profile`. Kiểm tra `iss`, `aud`, `exp`,
  `nonce`, `email_verified`. Phiên được tạo mới sau khi đăng nhập. Chỉ chuyển hướng về đường dẫn nội bộ.
- Khách làm được một đề soạn sẵn; lần bắt đầu đề soạn sẵn tiếp theo trả lỗi có mã riêng và màn hình mời đăng nhập.
- Kiểm thử dùng một máy chủ OpenID giả chạy cục bộ; không gọi Google.
- Trang quyền riêng tư tiếng Việt và nút xóa tài khoản: xóa email, tên, mã Google; lượt làm bài ẩn danh được giữ.
- `rotateServingDbEpoch` lưu kho cũ và tạo kho mới, nên phải chép tài khoản và sổ paw sang trước khi mở lại; tắt kho bền khi
  đang bật tài khoản thì từ chối khởi động.

**Google:** ứng dụng chỉ xin phạm vi cơ bản không phải qua vòng xét duyệt đầy đủ. Muốn hiện tên và logo trên màn hình đồng ý
thì phải xác minh thương hiệu, thường 2–3 ngày làm việc; nộp ngày 23/12 có thể xong sau hạn, đăng nhập vẫn dùng được trong lúc chờ.

## Todo

- [ ] Migration 042, hợp đồng account-v1 và dịch vụ tài khoản
- [ ] Luồng Google với máy chủ OpenID giả; kiểm thử state, nonce, aud, exp, gửi lại và chuyển hướng ngoài
- [ ] Giới hạn khách: một đề soạn sẵn, rồi mời đăng nhập
- [ ] Nối khách hiện tại; hai thiết bị cho cùng lịch sử
- [ ] Giữ tài khoản qua sao lưu, khôi phục và xoay kho
- [ ] Màn hình đăng nhập, menu tài khoản, trang quyền riêng tư, xóa tài khoản
- [ ] Chủ dự án tạo OAuth client và nộp xác minh thương hiệu

## Kiểm tra

Bộ PostgreSQL mới cho tài khoản, `npm run verify:db`, `verify:student`, `test:student-web:public`, `verify`; rà soát bảo mật trước khi hợp nhất.
