# Student exam experience redesign — 2026-12-16

Status: implemented and verified locally; not pushed or deployed. Scope: `apps/candidate-web` student pages only
(home, section catalog, full-test gate and home, active test, submit dialog, results, review, history, about).
No change to contracts, migrations, routes, grading, timing, saving or question content.

## References and what transferred

| Reference | Lesson used |
|---|---|
| College Board Bluebook (official help pages) | One clock at the top, alert under 5 minutes; "mark for review" bookmark; a question navigator showing answered, unanswered and marked; option eliminator (not adopted, see open questions). |
| GOV.UK Design System layout/typography guidance | Body text near 75 characters a line: stems and passages now sit in a 68ch measure. |
| Carbon (IBM) colour layering | Neutral layers separate regions; colour is kept for meaning, not decoration. |
| Khan Academy Wonder Blocks colour rebuild | Semantic tokens by role (background, border, foreground) so each colour has one job. |
| Split-attention research in computer-based testing (Open Universiteit; Leibniz IPN; Ofqual "mode effects") | Remove information that competes with the item; keep passage and question side by side on wide screens. Evidence is small/older; treated as a hypothesis, not proof. |
| WCAG 2.2 (1.4.3, 1.4.11, 2.4.7, 2.5.8) | 4.5:1 text, 3:1 control lines, visible 3 px focus ring, 24 px minimum targets (44 px kept). |

## Problems found in the original interface

- Decoration in the test itself: a grid-paper (ô ly) background under every question and a red double "notebook margin"
  beside it, visible for up to 150 minutes.
- Red meant five things: brand accent, selected answer, primary "Nộp bài", current question, low time, and wrong answers
  in review. A selected answer looked like an error.
- Home: four "collectible" cards in four hues with spinning foil, glow, tilt, sheen and floating art.
- Redundancy: the question number appeared three times (margin "C.01", "1/40", footer) and the clock twice
  (header chip and a large board clock).
- Stems set entirely in semibold; monospace used for Vietnamese sentences ("Đã lưu lúc…", "40 câu · Luyện tập…").
- Answered questions on the board were solid black squares: 40 heavy blocks pulling the eye.
- Review was incomplete for typed questions: true/false, matching and cloze showed one compressed line
  ("1: Đúng · 2: Sai", "−½ · Đồ thị C₁") without the statements, rows or fields; a skipped question was labelled
  "Chưa đúng"; the student's own wrong choice was not marked in choice questions.
- Results: the score in red regardless of outcome; disclaimers above the review.

## Direction

"Quiet exam sheet": white question sheets on a soft neutral page (#F6F5F2), one ink-blue interaction colour (#2B59A8)
for selection, the main action, the current question and focus; red only for errors/time-out/wrong, green only for
correct, amber for flags and low time. Be Vietnam Pro for all text (built for Vietnamese diacritics); Fraunces only for
page titles off the test; JetBrains Mono only for clock digits. Motion only for 150 ms state changes.

## Implemented

- Tokens rewritten at the top of `src/index.css`; grid paper, notebook margins, foil/tilt/sheen and all looping
  animation removed. The admin accent (`pen-red`) is kept for the owner pages.
- One shared `QuestionSheet` (`src/attempt/QuestionSheet.tsx`) and one shared `BoardGrid` (`src/ui/Shell.tsx`)
  replace two copies in the section test and the full test.
- Workspace: single clock; header shows "Đã làm n/N câu"; stem in regular weight at 17–18 px; quiet report/flag tools;
  options with a filled letter when selected; "Câu sau" is the primary action, "Nộp bài" secondary (confirmed in a
  dialog). Board: answered = tinted with a solid edge, unanswered = white with a dashed edge, current = ink ring,
  flagged = amber bookmark shape (not colour alone), progress bar.
- Full test: section tabs show name, clock and state; the open section has a green dot and an accent edge; low time
  turns amber, time-out red with a lock.
- Review: per-type comparison — choice options marked "Bạn chọn" / "Đáp án đúng"; true/false, matching and cloze as
  rows (stacked on phones); numeric as two tiles; "Bỏ trống" distinguished from "Chưa đúng".
- Results: one `ScoreCard` (neutral count, bars per section), disclaimers moved below the review.
- Home, catalog, gate, full-test home, about and sign-in: one card style, left-aligned headings, no decorative columns.

## Evidence

Before/after screenshots (not committed; `tmp/` is ignored): `tmp/ui-redesign-2026-12-16/before/` and
`.../after/` (same 37 names from the browser suite, e.g. `desktop-question.png`, `mobile-simulation.png`,
`desktop-simulation-result.png`), audit shots and scripts in `.../audit/`.

## Verification (commands run 2026-12-16)

- `npm run verify:student` — typecheck, build, 45/45 unit tests pass.
- `npm run test:student-web:browser` — passes (exit 0) at 1440, 390 and 360 px.
- `npm run test:student-web:public` — passes (exit 0).
- `npm run verify` — passes (exit 0).
- Audit script (`tmp/ui-redesign-2026-12-16/audit*.mjs`, rehearsal demo on port 4183, stopped afterwards):
  computed text contrast against the real composited background on 26 states at 1440 and 390 px — 4,018 text
  element checks, 0 below WCAG AA; 0 interactive targets under 24 px; keyboard focus ring visible.
- Test changes: the browser suite now selects `main.exam-question-area`; the CSS unit test now asserts one card style
  and no looping animation instead of the old per-section card hues; the matching review test expects 3 formulas
  (row label, answer, key) since row labels are now shown.
- Three regressions found by the suite during the work and fixed: Tab order (report → flag → answers), board
  Tab order (grid before filter), and a mobile horizontal overflow caused by screen-reader labels escaping a scroll box.

## Limitations

- The rehearsal content has no reading passages and no true/false items, so the split passage view and the
  true/false review table were checked in code and layout only, not in a rendered screenshot with real content.
- No screen-reader session (NVDA/VoiceOver) and no real-student usability test were run.
- Admin pages inherit the new neutrals; only the admin sign-in page was inspected visually (admin unit tests pass).
- The live site was not touched; nothing is deployed.

## Open questions

- Should the clock be hideable until the last 5 minutes, as in Bluebook? Not added: it changes the exam rules students see.
- Should an option eliminator (cross out choices) be added? Not added: new behaviour beyond a redesign.
