# Round 2: owner feedback and review findings (2026-12-20)

Implementer: Codex CLI `gpt-6.3-astra`, effort `low`. Same worktree and branch, same constraints as [plan.md](plan.md)
(Vietnamese student text, keep every `data-testid`, no new dependency, no commit, push, deploy or publish).

## Result

Codex ran out of credits ("Your workspace is out of credits") after implementing A–C and while running the browser
suites, so it wrote no report. Claude Code reviewed the uncommitted work against `main` with real Bank content and papers
on (`tmp/ui-review/round2/` in the worktree, ignored), changed one line (the full-test card on the signed-in page showed
"Chưa mở" while its offers were still loading; it now waits for them, as the section cards do) and ran
`npm run verify:student` (60/60), `npm run test:student-web:browser`, `npm run test:student-web:public`,
`npm run test:demo:uni:browser` and `npm run verify`: all PASS. No side or top stripe remains except the brand mark beside
"TSA Practice". The local Bank copy has no published pre-made paper, so the paper journeys were checked by the browser
suite's synthetic papers. Waiting for the owner's visual check.

## What the owner said

The owner likes the calmer, even look of round 1 and wants it kept. The owner reported:

1. **Pre-made tests looked missing.** Cause: the reviewer's preview ran the rehearsal demo without
   `DEMO_PAPERS_ENABLED=true`. With papers on, both `main` and this branch show "Đề soạn sẵn / Đề ngẫu nhiên" on every
   card. Not a code regression, but every check in this round must run with papers on (see "How to check").
2. **The big full-test card is missing on the signed-in full-test page** (`simulation-home`, after "Đăng xuất" appears).
   `main` never had it there either, but the owner wants it: show the full-test Magic Card on that page as on the gate,
   with the reserve actions. Keep `simulation-home`, `simulation-create`, `simulation-paper-create`, `simulation-empty`
   and the history list working and testable.
3. **"AI slop": a card with a coloured stripe on one side.** The owner dislikes it. Design catalogues (Impeccable "Lazy
   Border Accent" / "side-stripe border", Hallmark) list a thick coloured border on one side of a rounded card as the most
   recognisable AI-generated UI tell. Remove every instance, student and admin, including top stripes.
4. "Check much more carefully." Round 1 shipped visible layout defects (listed below).

## Required changes

### A. Remove side and top stripes everywhere

Replace each with a full 1 px border, a tinted background, an icon plus text, or nothing. Never a 2 px or thicker coloured
edge on one side of a box. Known places (grep for more: `border-l-[`, `border-l-4`, `border-left`, `border-t-[3px]`,
`border-top:4px`):

- `ui/Shell.tsx`: `DemoNoticePanel` (ochre left bar) and `Notice` (info, error, success left bars).
- `index.css` around line 146: the `student-sheet` red left edge (`--margin-red-line`).
- `screens/SimulationScreen.tsx`: section clock tabs (`border-t-[3px]`); show the selected tab with a full border and fill.
- `infra/server/waiting-room.html`: `border-top:4px solid` on the card.
- Admin (class changes only, keep layouts): `admin/SectionChip.tsx`, `admin/GeoExportModal.tsx`, `screens/AdminScreen.tsx`
  (login note, selected list row, section block), `screens/AiStudio.tsx`, `screens/CoveragePanel.tsx`,
  `screens/PapersPanel.tsx`, `screens/PublishLivePanel.tsx`, `screens/TrafficPanel.tsx`. A section colour can be a
  small filled dot or swatch before the label.

Keep the brand mark beside "TSA Practice" and the thin notebook margin line inside the exam question sheet (owner
decision of 2026-12-16): they are not stripes on a card edge. Do not add a new stripe anywhere.

### B. Fewer boxes (no cards on cards, no box around every page)

- The demo notice must not be a box inside another box. On pages make it a quiet text block (small text, a top rule or
  nothing), aligned with the content column.
- Do not wrap whole pages in a white card (`student-sheet`) when nothing sits beside it: the full-test gate, the
  signed-in full-test page, the reserved and grading states and the about page. Use the page itself with a content
  column. Cards stay for things that are objects: the Magic Cards, the question sheet, review items, dialogs.
- Small uppercase red labels above headings ("THI THỬ ĐẦY ĐỦ", "100 CÂU · 150 PHÚT", "KẾT QUẢ") are another template
  tell. Keep at most one short kicker per page, in sentence case, and only where it adds information. Do not repeat the
  heading in the lead sentence.
- Keep the rehearsal title "DIỄN TẬP · NỘI DUNG TỔNG HỢP" text exactly as it is (tests read it).

### C. Fix these defects seen in round 1 screenshots (`tmp/ui-review/round1/pairs/`)

1. Phone footer: "Giới thiệu" and "Góp ý" wrap onto separate, misaligned lines. Keep both links on one line, aligned.
2. Full-test gate, desktop: the section list stops at about two thirds of its column while its rule and the text run
   wider. Make the list, rules and text share one width.
3. Full-test gate, phone: a large empty space at the bottom of the white sheet under the section list.
4. Pre-made paper list ("Đề soạn sẵn" of a section with no paper): the "Quay lại chọn phần thi" button is centred in a wide
   column while everything else is left-aligned. Align it.
5. "Thi từng phần" and home: the demo notice is narrower than the card grid and not aligned with it.
6. Result pages: "In / Lưu PDF phiếu chấm" became the red primary. Red is the score mark there; make printing a
   secondary button. On phones put the page title "Kết quả thi thử" (or the section result title) above the score panel.
7. Signed-in full-test page: see owner point 2.

### D. Look again, as the owner will

Walk every state below at 1440 × 900 and 390 × 844 and fix anything misaligned, cramped, oddly empty or repeated.

## How to check

1. A copy of the real Bank is in `.local/track-b` (ignored, a copy, never the retained Bank). Start the branch demo
   with pre-made papers on:
   `npm run build && npm run build:student` then
   `DEMO_UNI_PORT=4191 DEMO_PAPERS_ENABLED=true DEMO_BANK_SYNC=false DEMO_UNI_SOURCE_CREDIT="Câu hỏi được sưu tầm từ các nguồn công khai trên Internet, sử dụng phi lợi nhuận." node scripts/start-uni-demo.mjs`.
   The reviewer keeps a `main` demo with the same settings on port 4190 as the reference. Do not stop it.
2. Capture both: `node tmp/ui-review/capture.mjs apps/candidate-web/package.json tmp/ui-review/round2`, then
   `node tmp/ui-review/compose.mjs apps/candidate-web/package.json tmp/ui-review/round2`. Look at every image in
   `tmp/ui-review/round2/pairs/` (left `main`, right this branch). Some local sections have no pre-made paper; that is data,
   not a defect.
3. `grep` the student and admin sources for the stripe patterns in A; none may remain except the two kept above.
4. Run `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:student-web:public`,
   `npm run test:demo:uni:browser` and `npm run verify`. Stop your demo on 4191 before the browser suites if ports clash,
   and stop every process you started at the end.
5. Report: each item A–D with what changed, the commands and results, and anything left.
