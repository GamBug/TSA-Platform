---
phase: 7
title: "Góc học tập"
status: todo
priority: P1
effort: "25/12"
dependencies: [5]
---

# Phase 7: Góc học tập

Backlog cards: WEB-120

## Overview

Trang học theo chủ đề dựng trên bản đồ kiến thức 75 chủ đề con đã có, với ghi chú ngắn bằng lời của mình và bài luyện nhỏ. Bản live chỉ ghi "Sắp có" (đã có ở trang chủ); phần này xây và thử ở máy cục bộ, bật bằng `DEMO_LEARNING_ENABLED`.

## Thiết kế

- Danh sách Toán, Đọc hiểu, Khoa học → chủ đề → chủ đề con, lấy từ `data/knowledge/tsa-knowledge-map.json`.
- Ghi chú gồm ý chính, dạng bài hay gặp và lỗi thường mắc. AI soạn, chủ dự án duyệt trước khi hiện; không chép cẩm nang hay đề gốc.
  Hạn 25/12: mỗi chủ đề có một ghi chú; ghi chú cho chủ đề con làm tiếp sau.
- Luyện 10 câu theo chủ đề: dùng lại `src/modules/topic-practice` (đang tạm dừng). Phải kiểm tra nó hỗ trợ đủ sáu dạng câu và cửa sổ
  không lặp câu; nếu cần đổi hợp đồng thì tách sang đợt sau.
- Sau khi nộp bài, gợi ý chủ đề sai nhiều nhất. Tiến độ tính từ lượt làm đã chấm, chỉ hiện sau khi có kết quả.

## Todo

- [ ] Trang danh mục và trang chủ đề
- [ ] Ghi chú cho mọi chủ đề, chủ dự án duyệt
- [ ] Luyện 10 câu theo chủ đề
- [ ] Gợi ý chủ đề yếu sau khi xem kết quả

## Kiểm tra

`node --test tests/ai/knowledge-map.test.mjs`, bộ topic-practice, `npm run verify:student`, `test:student-web:browser`, `verify`.
