---
phase: 4
title: "Mèo mướp pixel"
status: todo
priority: P1
effort: "23/12"
dependencies: []
---

# Phase 4: Mèo mướp pixel

Backlog cards: WEB-119

## Overview

Codex vẽ mèo mướp mới thay mèo cam hiện tại, theo ảnh tham khảo của chủ dự án. Không cần migration hay route, làm song song được ngay.

## Thiết kế

- Ảnh tham khảo ở `.local/mascot-261222/meo-muop-reference.png` (không đưa vào Git); chỉ dùng để lấy đặc điểm, không chép ảnh.
- Đặc điểm: lông nâu xám, sọc đen, chữ M trên trán, mắt xanh xám, mõm và ngực kem, đuôi khoanh vằn.
- Giữ định dạng 32 × 20 của `pixel-cat-frames.json` để `PixelCat` không phải đổi. Hoạt cảnh: đi, ngủ, học (thay ba cái cũ), thêm
  vui khi nhận paw và buồn khi hết paw; kèm biểu tượng dấu chân và favicon.
- Phòng chờ `waiting-room.html` có bản vẽ riêng, phải đổi cùng lúc.
- Codex hết lượt ngày 20/12: kiểm tra trước; nếu vẫn hết, Claude Code vẽ và chủ dự án duyệt.

## Todo

- [ ] Codex vẽ các khung hình theo ảnh tham khảo
- [ ] Trang xem trước trên máy để chủ dự án duyệt
- [ ] Thay ở ứng dụng, phòng chờ và favicon
- [ ] Kiểm thử số hàng, số cột, bảng màu và chế độ giảm chuyển động

## Kiểm tra

`npm run verify:student`, `npm run test:student-web:browser`, `npm run verify`.
