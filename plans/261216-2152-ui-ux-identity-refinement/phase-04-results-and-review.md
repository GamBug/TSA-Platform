# Phase 4: Results and review

Priority P1 · Size M · Depends on Phase 3.

## Goal

Keep "Phiếu chấm bút đỏ": the result is the teacher's marked sheet. Make it fair (the score is not red by default) and complete.

## Files

`screens/ResultView.tsx`, `attempt/ReviewList.tsx`, `screens/SimulationScreen.tsx` (full-test result), `index.css` (print sheet),
`test/simulation-review.test.mjs` and related unit tests.

## Steps

1. Score in ink with a hand-drawn red-pen circle around it (an SVG stroke, the same pen as the home underline); per-section bars in ink.
2. Review marks: wrong = teacher-red cross and label "Chưa đúng"; correct = green tick and "Đúng"; skipped = neutral "Bỏ trống".
   Shape and label carry meaning, colour reinforces it.
3. Choice questions mark both "Bạn chọn" and "Đáp án đúng"; true/false, matching and cloze compare row by row; numeric shows both
   values (reuse `e241c13`'s `ReviewList` logic if decision 3 is yes).
4. Default filter: "Chưa đúng" only when there is at least one; otherwise "Tất cả" (today a perfect score opens an empty list).
5. Move disclaimers and the demo notice below the review; keep them in the print sheet.
6. Prose in Be Vietnam Pro ("Bài làm: Chọn C · Đáp án: C" is mono today).

## Validation

Unit tests for each review type; browser suite result states; print preview to PDF on desktop.

## Risks and rollback

Answer keys and explanations appear only after release, as today; do not change what the API returns or when.
