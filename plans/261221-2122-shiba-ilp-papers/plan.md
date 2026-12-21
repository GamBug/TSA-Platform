# Thêm ba đề SHIBA (AECK) và đề Toán ILP số 01 vào kho đề soạn sẵn

Status: DONE (live since 2026-12-22 00:37, [rollout report](../reports/live-rollout-261221-2215-shiba-ilp-papers.md))

Yêu cầu của chủ dự án (2026-12-21 21:22): "[SUBAI] thêm đề nào", nguồn
`TSA_Example_Questions/drive-download-20261221T142040Z-1-001` (4 file PDF).

## Outcome

Học sinh thấy bốn đề mới trong kho đề soạn sẵn, mỗi phần đủ câu và đúng thứ tự của đề gốc.

| Mã đề | Nguồn (file PDF) | Phần | Tiền tố câu hỏi |
|---|---|---|---|
| `AECK-SHIBA-2027-01` | `[HS] Đề SHIBA 01 - FULL.pdf` (AECK, thi thử TSA 2027 đợt 1, đề SHIBA 01; 43 trang) | 40/20/40 | `*-S261221B-` (đánh số 1–100) |
| `AECK-SHIBA-2027-02` | `[HS] Đề SHIBA 02 - FULL.pdf` (đề SHIBA 02; 40 trang) | 40/20/40 | `*-S261221C-` (đánh số 1–100) |
| `AECK-SHIBA-2027-03` | `[HS] Đề SHIBA 03 - FULL.pdf` (đề SHIBA 03; 42 trang) | 40/20/40 | `*-S261221D-` (đánh số 1–100) |
| `ILP-TSA-TOAN-01` | `Bản sao của ĐỀ TƯ DUY TOÁN HỌC TSA SỐ 01.pdf` (ILP, bản quét 8 trang) | Toán 40 | `MATH-S261221E-` |

Cả bốn là đề luyện của bên thứ ba, không phải đề thi chính thức; tên và dòng nguồn phải nói rõ điều đó. Bản chụp Bank
máy chủ lúc 17:12 ngày 2026-12-21 chưa dùng các tiền tố `S261221B`–`E`, và dò thử nội dung không thấy câu nào của bốn đề.

## Constraints

- Cả bốn file là bản học sinh, không có đáp án hay lời giải (SHIBA 01 còn sót 8 dòng đáp án ẩn trong lớp chữ, SHIBA 03
  một dòng). Chủ dự án chọn 2026-12-21 21:28: "Subagent tự giải". Mỗi câu do một subagent chép và giải (tag `key-solved`,
  hoặc `key-uncertain` khi không chắc; dòng đáp án ẩn thì `key-from-source`), rồi một subagent khác giải lại độc lập từ
  bảng câu hỏi không có đáp án. Câu hai bên lệch được liệt kê cho chủ dự án duyệt. Không đăng câu nào khi chưa có duyệt.
- Bank máy chủ là bản chính. Không ghi vào `.local/track-b`; tập dượt trên bản sao.
- Mọi thao tác máy chủ (nhập, đăng câu, đăng ký đề, đăng phần đề, khởi động lại) cần chủ dự án nạp khóa SSH và đồng ý.
- Văn bản cho học sinh bằng tiếng Việt. Hình cắt từ PDF, kiểm bằng mắt.
- Bản đang chạy trên máy chủ chưa có bản sửa của issue #50: `bank:papers apply` trên máy chủ chỉ dùng file định nghĩa chứa
  riêng các đề mới.

## Steps

1. Chép đề sang `tsa-question-set/1` (bản nháp ở `.local/paper-intake-261221b/`): 34 subagent, mỗi subagent 10 câu
   (`parts/<L>-<SUBJECT>-<first>-<last>.mjs`), `check-part.mjs` phải in `PART OK`.
2. Giải lại độc lập: 17 subagent, mỗi subagent 20 câu từ `blind/<unit>.md` (không có đáp án), ghi `verify/<unit>.json`;
   `compare.mjs` liệt kê câu lệch. Phiên chính xử lý từng câu lệch.
3. `build-set.mjs` gộp 10 file trao đổi; kiểm trùng với bản chụp Bank máy chủ.
4. Thêm bốn đề vào `data/original-papers.json`; `npm run verify`; commit, PR.
5. Tập dượt trên bản sao Bank: nhập, đăng câu, `bank:papers apply` (chỉ đề mới), `status` không còn ô trống.
6. Chủ dự án duyệt đáp án (danh sách câu lệch, câu không chắc) và cho phép chạy trên máy chủ.
7. Máy chủ: nhập và đăng câu qua kênh Bank, đăng ký đề (cửa sổ đã xả), đăng các phần đề, khởi động lại, kiểm tra như khách.
8. Ghi báo cáo, quyết định, trạng thái; commit.

## Progress (agent notes)

- 2026-12-21 21:34: thư mục làm việc, `helpers.js`, `common.mjs`, `check-part.mjs`, `crop-figure.py`, `blind.mjs`,
  `compare.mjs`, `build-set.mjs`, ảnh trang 110 dpi sẵn sàng; 34 subagent chép đề đang chạy.
- 2026-12-21 21:40: bước 1 xong. 34 phần đều `PART OK`; 39 hình cắt từ PDF, đã xem bằng mắt.
- 2026-12-21 21:45: bước 2 xong. 17 lượt giải lại độc lập, 337/340 câu trùng khóa. Lệch: Toán SHIBA 02 câu 2 và Đọc hiểu
  SHIBA 02 câu 14 (đã gắn `key-uncertain`), Toán SHIBA 01 câu 28 (khóa sót trong PDF là 22,08 nhưng sai vì biến đổi nhầm
  $\sqrt{112{,}25}=\frac{7\sqrt{13}}{2}$; cả hai người giải ra 18,54, đã đổi khóa thành 18.54 và gắn `source-corrected`).
  Sửa thêm mô tả hình của Khoa học SHIBA 02 câu 38 (đường 100 ml) cho khớp hình.
- 2026-12-21 21:46: bước 3 xong. `build-set.mjs`: 10 file hợp lệ (340 câu, 39 hình). Kiểm trùng với bản chụp Bank máy chủ:
  không có câu trùng y hệt. Gần giống: ILP câu 26 cùng đề bài với `MATH-S261220B-000012` (đề `DGTD-2K9-TOAN-03`) nhưng
  nhãn và thứ tự khác nên không phải bản sao; SHIBA 02 Toán câu 6 gần giống ILP câu 33.
- 2026-12-21 21:47: bước 4: bốn đề thêm vào `data/original-papers.json`; `npm run verify` exit 0.
- 2026-12-21 21:50: bước 5 xong trên bản sao `cp -a` của Bank PC (thư mục scratchpad, quyền 700):
  `questions:inbox --confirm "IMPORT 340"` nhập 340 câu và 39 hình; `bank:owner-publish --confirm "PUBLISH 340 ALL"` đăng
  340 câu (30 cụm ngữ liệu); `bank:papers apply` với file chỉ chứa bốn đề mới: `PAPERS 4 SLOTS 340`, 0 vấn đề; đăng 10
  phần đề; `status`: cả 10 phần đủ ô (40/20/40 và 40) và đã đăng. Bản sao đã xóa sau khi tập dượt.
- Trang duyệt đáp án cho chủ dự án: `.local/paper-intake-261221b/review.html` (340 câu kèm khóa và lời giải; 107 câu
  có nhãn cần xem, trong đó 22 `key-uncertain`).
- 2026-12-21 22:00: PR #55 (đăng ký bốn đề) merge vào main.
- 2026-12-21 22:15: chủ dự án trả lời "duyệt" (duyệt đáp án và các bước máy chủ). Bước 6 xong.
- 2026-12-22 00:37: bước 7 xong. Đã nhập và đăng 340 câu qua kênh Bank; đăng ký bốn đề trong cửa sổ đã xả (`PAPERS 4 SLOTS 340`);
  đăng 10 phần đề; khởi động lại. Khách mới thấy đủ bốn đề. Chi tiết trong báo cáo.

## Acceptance criteria

- `bank:papers -- status` trên máy chủ: mỗi phần của bốn đề đủ ô và đã đăng.
- `/api/v6/papers` (khách mới) liệt kê bốn đề ở đúng phần với đủ số câu.
- `npm run verify` qua trước mỗi commit.
