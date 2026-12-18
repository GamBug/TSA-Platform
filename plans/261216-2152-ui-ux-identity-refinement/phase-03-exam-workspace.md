# Phase 3: Exam workspace

Priority P0 · Size L · Depends on Phase 2. This is the students' main complaint.

## Goal

A question sheet that reads like a clean exam paper resting on the student's notebook: one number, one clock, quiet tools,
the student's answer in their own ink.

## Files

`screens/AttemptScreen.tsx`, `screens/SimulationScreen.tsx`, `attempt/Interactions.tsx`, `components/TimerChip.tsx`,
`components/FeedbackWidgets.tsx` (report button), `ui/Shell.tsx` (board header, hidden board, `testLayout`),
`content/ContentBlocks.tsx` (stem and passage typography), `index.css`; if decision 3 is yes, a shared
`attempt/QuestionSheet.tsx` and board grid as in `e241c13`.

## Steps

1. Layout: the page (`.notebook-desk`) carries a faint ô ly grid; the question and the passage sit on plain sheets
   (`.notebook-sheet`) with one red margin line. The grid never runs behind text (today `.question-oly-surface` covers the
   whole question area: `AttemptScreen.tsx:226`, `SimulationScreen.tsx:417`).
2. Number once: keep the margin number ("Câu 1", the notebook convention) and drop "1/40" in the sheet header and "Câu 1 / 40"
   in the footer; progress lives in the board and the header ("Đã làm 12/40").
3. One clock: the header chip; remove the large board clock (section test). Low time: amber from 5 minutes, red at 1 minute and
   on time-out, each with text, not colour alone.
4. Stem 18 px regular, 1.65 line height, at most 68 characters a line; options 16–17 px. Passages and questions side by side from
   1280 px (1024 px with the board hidden), as today.
5. Selection in student ink: a selected option gets the blue-ink letter disc filled, a 2 px ink edge and a light ink wash. Red
   appears only for "Nộp bài" (primary), the deadline and errors.
6. Board: unanswered = paper cell with a plain edge; answered = ink wash with a solid ink bottom edge (not 40 solid black blocks);
   current = 2 px ink ring; flagged = highlighter corner. The legend uses the same shapes. Filters become one segmented control.
7. Tools: "Báo lỗi" and "Đánh dấu (F)" become quiet icon-and-label buttons; the reported state is a small badge, not a green button.
   Save status reads "Đã lưu lúc 21:04" in the prose font with mono digits only; the disabled "Lưu câu trả lời" button gets a clear
   saved state instead of grey.
8. Full test: section tabs keep name, clock and state; the active section uses an ink edge and the red margin accent; locked or
   timed-out sections use a lock icon plus text.
9. Phones: header with title, clock and "Nộp bài"; the board stays below the sheet but collapsed to a one-line summary by default
   on screens under 640 px (the existing hidden-board row), so the question comes first.

## Validation

`npm run verify:student`; `npm run test:student-web:browser` at 1440, 390 and 360 px (keyboard shortcuts A–D, N, P, F; Tab order report → flag → answers;
no horizontal scroll); `npm run test:student-web:public`; contrast and target audit on every exam state; screenshots of a reading
passage and every interaction type (the rehearsal set lacks passages and true/false items: add a fixture or check on a disposable
copy of the real pool, never the retained Bank).

## Risks and rollback

The browser suite selects `main` elements and board cells: keep `data-testid`s and roles. KaTeX sizing and diacritics must not
clip at the new line height. Revert per step commit.
