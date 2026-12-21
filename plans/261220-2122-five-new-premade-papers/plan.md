# Thêm năm đề mới vào kho đề soạn sẵn

Status: DONE

Yêu cầu của chủ dự án (2026-12-20 21:22): "thêm vào kho đề soạn sẵn đi", nguồn `TSA_Example_Questions/Đề mẫu mới`.

## Outcome

Học sinh thấy năm đề mới trong kho đề soạn sẵn, mỗi phần đủ câu và đúng thứ tự của đề gốc:

| Mã đề | Nguồn (file PDF) | Phần | Tiền tố câu hỏi |
|---|---|---|---|
| `DGTD-2K9-TOAN-02` | `ĐỀ TSA 02.pdf` (danhgiatuduy.online, khóa 10 đề 2K9, đề 2) | Toán 40 | `MATH-S261220A-` |
| `DGTD-2K9-TOAN-03` | `ĐỀ TSA 03.pdf` (đề 3) | Toán 40 | `MATH-S261220B-` |
| `DGTD-2K9-TOAN-04` | `ĐỀ 4.pdf` (đề 4) | Toán 40 | `MATH-S261220C-` |
| `LAB-TSA2027-DOT03` | `De_TSA_Dot03 (1).pdf` (LABSTUDY, đề trải nghiệm TSA 2027 đợt 03) | 40/20/40 | `*-S261220D-` (đánh số 1–100) |
| `VTCG-TSA2027-L3` | `VTCG_De_Thi_Thu_Lan_3_TSA.pdf` (VTCG, đề thi thử lần 3, mã TSA-03) | 40/20/40 | `*-S261220E-` (đánh số 1–100) |

Cả năm là đề luyện của bên thứ ba, không phải đề thi chính thức; tên và dòng nguồn phải nói rõ điều đó.

## Constraints

- Bank máy chủ là bản chính (chế độ Bank dùng chung). Không ghi vào `.local/track-b`; tập dượt trên bản sao.
- Đáp án lấy từ nguồn, tác tử giải lại từng câu; câu lệch đáp án gắn tag `key-disagreement`/`key-uncertain`/`source-corrected`
  và liệt kê cho chủ dự án duyệt. Không đăng câu nào khi chưa có duyệt.
- Mọi thao tác máy chủ (nhập, đăng câu, đăng ký đề, đăng phần đề, khởi động lại) cần chủ dự án nạp khóa SSH và đồng ý.
- Văn bản cho học sinh bằng tiếng Việt. Hình cắt từ PDF, kiểm bằng mắt.

## Steps

1. Chép đề sang file trao đổi `tsa-question-set/1` (bản nháp ở `.local/paper-intake-261220/`), kèm hình; `validate.mjs` sạch.
2. Thêm năm đề vào `data/original-papers.json`; `npm run verify`; commit, PR.
3. Tập dượt trên bản sao Bank máy chủ: nhập, đăng câu, `bank:papers apply`, `status` không còn ô trống.
4. Chủ dự án duyệt đáp án (danh sách câu lệch) và cho phép chạy trên máy chủ.
5. Máy chủ: nhập và đăng câu qua kênh Bank, đăng ký đề (cửa sổ đã xả), đăng các phần đề, khởi động lại, kiểm tra như khách.
6. Ghi báo cáo, quyết định, trạng thái; commit.

## Progress (agent notes)

- Drafts: `.local/paper-intake-261220/{math,reading,science}/SRC-*.json` + figures `<id>_NEW-IMG-00n.png`; all validate.
- Done: all five papers, 320 questions, 52 figures: A (Đề 2), B (Đề 3), C (Đề 4), D (LAB) and E (VTCG). Every source
  key re-solved; all 100 VTCG keys agree with the source.
- `data/original-papers.json`: the five papers added (numbered rules; Reading from 41, Science from 61). `npm run verify` passed.
- For the owner: D Toán câu 9 ý a, the key says Sai but the identity holds for n ≥ 2; the statement now says "Với mọi n ≥ 2"
  and the answer is Đúng (`key-disagreement`, `source-corrected`). B câu 11 ý b adds "(kể cả thời điểm t = 0)", as in
  the source's own solution. B câu 23 figure redrawn (source image 167×140 px). C câu 13 drag labels "<"/">" became
  "nhỏ hơn"/"lớn hơn" (labels must be plain text).
- For the owner: D Khoa học câu 96 (longest food chain, 6 links) is kept as the source key but tagged `key-uncertain`:
  the figure does not show clearly which arrow leaves "rận nước xâm lấn". D câu 90 shows the four answer trees as one
  picture labelled A–D (`format-adapted`).
- VTCG: drag-and-drop items are MATCHING, two-number blanks are CLOZE (as in earlier papers). Science tables became
  table blocks (Bảng 1 of ngữ liệu 5 got a caption, the source has none). Figures keep their English labels; the
  passages already give the Vietnamese terms. Reference URLs became "Tài liệu tham khảo: PubMed Central PMC…".
- Rehearsal 2026-12-20 on a `cp -a` copy of the PC retained Bank (scratchpad): dry run 9 files OK, "IMPORT 320" into
  taxonomy `d1cecc40` with 52 figures, "PUBLISH 320 ALL" (20 passage bundles), `bank:papers apply` with 0 problems and
  every new section 40/20/40 filled, all nine sections published. Every section has one taxonomy (`d1cecc40`). The copy
  cannot show the student catalog: it has no blueprint offerings and its NUMERIC/CLOZE/MATCHING questions are not
  deliverable there (the PC Bank is behind the server). Check the catalog as a guest after the live restart.
- Decorative pictures left out: B câu 19 (milk cans), B câu 22 (boat), D câu 14 (bulbs); D câu 21/26/28 figures left out
  because the text gives every number.
- Owner approved the keys and the server steps on 2026-12-21 09:28 ("Duyệt và deploy 5 đề đi"). Live since 10:11: 320
  questions published, five papers registered, nine sections published, checked as a fresh guest
  ([rollout report](../reports/live-rollout-261221-0928-five-new-papers.md)). The first registration dry run wanted 9 extra
  rows over the Kíp 1/3 substitutes; the guard skipped it and a five-paper definitions file was used ([issue #50](https://github.com/GamBug/TSA-Platform/issues/50)).

## Acceptance criteria

- `bank:papers -- status` trên máy chủ: mỗi phần của năm đề đủ ô và đã đăng.
- `/api/v6/papers` (khách mới) liệt kê năm đề ở đúng phần với đủ số câu.
- `npm run verify` qua trước mỗi commit.
