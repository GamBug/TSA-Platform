# Thêm Đề 05 (bộ 40 đề thi thử TSA, Phạm Tú Khanh) vào kho đề soạn sẵn

Status: DONE

Yêu cầu của chủ dự án (2026-12-21 14:53): "[SUBAI] thêm vào kho đề soạn sẵn", nguồn
`TSA_Example_Questions/Đề mẫu mới/tai_lieu.pdf`.

## Outcome

Học sinh thấy đề mới trong kho đề soạn sẵn, phần Toán đủ 40 câu, đúng thứ tự của đề gốc.

| Mã đề | Nguồn | Phần | Tiền tố câu hỏi | Lô |
|---|---|---|---|---|
| `PTK-40DE-TSA-05` | `tai_lieu.pdf` ("40 Đề Thi Thử TSA", đề 05, sưu tầm và biên soạn: Phạm Tú Khanh; 13 trang: đề trang 1–6, đáp án và lời giải trang 7–13) | Toán 40 | `MATH-S261221A-` | `SRC-MATH-261221-A` |

Đề luyện của bên thứ ba, không phải đề thi chính thức; tên và dòng nguồn phải nói rõ điều đó. Bản chụp Bank máy chủ
ngày 2026-12-20 không có câu nào của đề này, và tiền tố `S261221` chưa được dùng.

## Constraints

- Bank máy chủ là bản chính. Không ghi vào `.local/track-b`; tập dượt trên bản sao.
- Đáp án lấy từ nguồn, tác tử giải lại từng câu; câu lệch đáp án gắn tag `key-disagreement`/`key-uncertain`/`source-corrected`
  và liệt kê cho chủ dự án duyệt. Không đăng câu nào khi chưa có duyệt.
- Mọi thao tác máy chủ (nhập, đăng câu, đăng ký đề, đăng phần đề, khởi động lại) cần chủ dự án nạp khóa SSH và đồng ý.
- Văn bản cho học sinh bằng tiếng Việt. Hình cắt từ PDF, kiểm bằng mắt.
- Bản đang chạy trên máy chủ chưa có bản sửa của issue #50: `bank:papers apply` trên máy chủ chỉ dùng file định nghĩa chứa
  riêng đề mới.

## Steps

1. Chép đề sang file trao đổi `tsa-question-set/1` (bản nháp ở `.local/paper-intake-261221/`). Chủ dự án cho dùng
   subagent (`[SUBAI]`): bốn subagent chạy song song, mỗi subagent 10 câu (1–10, 11–20, 21–30, 31–40), ghi
   `parts/part-N.mjs` và hình `math/<id>_NEW-IMG-00n.png`; `check-part.mjs` phải in `PART OK`. Phiên chính gộp bằng
   `build-set.mjs`, soát lại kiểu câu, đáp án, hình.
2. Thêm đề vào `data/original-papers.json`; `npm run verify`; commit, PR.
3. Tập dượt trên bản sao Bank: nhập, đăng câu, `bank:papers apply` (chỉ đề mới), `status` không còn ô trống.
4. Chủ dự án duyệt đáp án (danh sách câu lệch) và cho phép chạy trên máy chủ.
5. Máy chủ: nhập và đăng câu qua kênh Bank, đăng ký đề (cửa sổ đã xả), đăng phần đề, khởi động lại, kiểm tra như khách.
6. Ghi báo cáo, quyết định, trạng thái; commit.

## Progress (agent notes)

- 2026-12-21 14:56: thư mục làm việc, `helpers.js`, `check-part.mjs`, `build-set.mjs` và ảnh trang (110 dpi) sẵn sàng.
- 15:09–15:14: bốn subagent chạy song song, mỗi subagent khoảng 4–5 phút (lần trước một tác tử chép 9 file mất khoảng 45 phút).
  Bộ đề gộp: `.local/paper-intake-261221/math/SRC-MATH-261221-A.json`, 40 câu (MULTIPLE_CHOICE 1, SINGLE_CHOICE 14,
  TRUE_FALSE_GROUP 6, NUMERIC 14, CLOZE 1, MATCHING 4), 6 hình (câu 1, 3, 16, 25, 30, 39), đã xem bằng mắt.
  `check-part.mjs` lúc đầu coi cảnh báo `NEEDS_NEW_IMAGE_ASSET` là lỗi; đã sửa (tệp hình vẫn được kiểm riêng).
- Tác tử giải lại 40 câu. Cần chủ dự án duyệt:
  - Câu 2: đáp án nguồn ghi "Chọn C" nhưng lời giải của chính nguồn ra $6$, "Chọn B". Dùng B (`key-disagreement`, `source-corrected`).
  - Câu 6: đề hỏi đường kính $r$; quỹ tích có bán kính $8/9$ nên $9r=16$, nguồn ra 8 vì dùng bán kính. Dùng 16
    (`key-disagreement`, `source-corrected`); cách khác: sửa đề thành "bán kính" và giữ 8.
  - Câu 8: giá trị đúng $\approx 2{,}557$; nguồn ghi 2,55 "(Không làm tròn)" dù đề nói "lấy kết quả đến hàng phần trăm".
    Đề thêm ", không làm tròn", giữ 2.55 (`format-adapted`); cách khác: "làm tròn đến hàng phần trăm" và đáp án 2.56.
  - Câu 34: giả thiết $f(kx)=\frac{k}{2}f(x)$ với mọi $k$ tự mâu thuẫn ($k=1$ cho $f\equiv 0$). Giữ đáp án nguồn B,
    gắn `key-uncertain`, lời giải có ghi chú; cách khác: sửa giả thiết thành $f(2x)=f(x)$ và $f(3x)=\frac{3}{2}f(x)$ (đáp án vẫn B).
  - Không đổi đáp án: câu 15 dùng ký hiệu phần nguyên $[x]$ và sửa định nghĩa "bé hơn" thành "không vượt quá" (`format-adapted`);
    câu 18 dòng đáp án nguồn đảo thứ tự hai thẻ, theo lời giải chi tiết của nguồn.
- 15:15–15:18 tập dượt trên bản sao `cp -a` của Bank giữ lại trên PC (scratchpad): "IMPORT 40" vào taxonomy `d1cecc40`
  với 6 hình, "PUBLISH 40 ALL", `bank:papers apply` với file định nghĩa chỉ có đề mới ("PAPERS 1 SLOTS 40", 0 problems),
  "PUBLISH PTK-40DE-TSA-05 MATH"; `status`: 40/40 filled, published. Bản sao không cho thấy danh mục của học sinh
  (như lần trước); kiểm tra như khách sau khi khởi động lại trên máy chủ.
- Chủ dự án duyệt 2026-12-21 15:40 ("theo đề xuất. cho lên vps đi"): câu 2 = B, câu 6 = 16, câu 8 giữ "không làm tròn"
  và 2.55, câu 34 đổi giả thiết thành $f(2x)=f(x)$ và $f(3x)=\frac{3}{2}f(x)$ (đáp án B, tag `source-corrected`, `format-adapted`).
- Lên máy chủ 15:41–17:15: nhập 40 câu, đăng 40 câu, đăng ký đề (cửa sổ 17:08–17:11), đăng phần Toán, khởi động lại
  (17:13–17:15); khách mới thấy đề trong phần Toán ([báo cáo](../reports/live-rollout-261221-1540-ptk-paper-05.md)).

## Acceptance criteria

- `bank:papers -- status` trên máy chủ: phần Toán của `PTK-40DE-TSA-05` đủ 40 ô và đã đăng. Đạt (17:12).
- `/api/v6/papers?scope=MATH` (khách mới) liệt kê đề mới với 40 câu. Đạt (17:15).
- `npm run verify` qua trước mỗi commit.
