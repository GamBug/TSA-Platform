# Đưa hai đề thi thử lên máy chủ và bù câu cho đề gốc

Status: DONE_WITH_CONCERNS (Kíp 2 và Kíp 3 còn ẩn, xem [báo cáo](../reports/live-rollout-261220-1225-original-paper-gaps.md)) · Owner approval: 2026-12-19 09:53 (+07:00), "Duyệt cả bốn, câu bù viết mới bằng xưởng AI"

## Outcome

- `THITHU-2027-WEB` (100 câu) và `AECK-2026-L2-02A` (99 câu + câu 84 chép từ PDF, đáp án O₂) có trên Bank máy chủ và đủ ô.
- Năm câu lỗi đề có phiên bản sửa và lấp lại ô của chúng: Kíp 1 câu 15, Kíp 2 câu 13, Kíp 3 câu 8, 24, 30.
- Chín câu Toán viết mới bằng xưởng AI, chủ dự án duyệt, lấp Kíp 1 câu 36–40 và Kíp 3 câu 37–40.
- Không đăng phần đề nào cho học sinh khi chưa có duyệt riêng (đã duyệt 2026-12-20 12:04: "Duyệt luôn đi").

## Constraints

- Bank máy chủ là bản chính (chế độ Bank dùng chung). Không ghi vào `.local/track-b`.
- Lệnh chạy thẳng trên Bank máy chủ chỉ chạy khi dịch vụ đã xả và dừng (runbook, Pre-made tests).
- Mọi bước tập dượt trước trên bản sao Bank máy chủ trong scratchpad.

## Steps

1. Tập dượt trên bản sao: nhập file, đăng câu, khôi phục và sửa 5 câu, `bank:papers apply`, lấp ô.
2. Xưởng AI (máy anh, chế độ dùng chung): viết 9 câu, chủ dự án duyệt, đăng qua kênh Bank.
3. Cửa sổ bảo trì trên máy chủ: các bước của mục 1 rồi lấp 9 ô, khởi động lại.
4. Ghi báo cáo, quyết định, trạng thái; commit.
