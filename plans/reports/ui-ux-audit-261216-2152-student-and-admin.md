# UI/UX audit and design research: Student Portal and Admin Panel — 2026-12-16

Status: research and planning only; no source change. Plan: [UI/UX identity refinement](../261216-2152-ui-ux-identity-refinement/plan.md).

Labels: **VERIFIED** (read in code, seen in a screenshot or measured), **SUPPORTED_BY_RESEARCH** (published guidance),
**ASSUMPTION** (not yet confirmed), **JUDGMENT** (a subjective design call), **REQUIRES_VERIFICATION**.

## Evidence used

- Code: `apps/candidate-web/src` in the current working tree (an uncommitted, exact revert of `e241c13`; VERIFIED with
  `git diff e241c13^ -- apps docs scripts`).
- Student screenshots of this design: `tmp/ui-redesign-2026-12-16/before/` (37 states at 1440, 390 and 360 px, taken by the
  browser suite at 21:28 before `e241c13` was committed) and the live home `tmp/ui-plan-2026-12-16/live-*-home.png` (it matches).
- Admin screenshots of the current tree: `tmp/ui-plan-2026-12-16/` (Vite dev build of the working tree against a disposable
  rehearsal demo on port 4185; the demo and its database were stopped afterwards; the owner's server on 4180 was not touched).
- Measurements: WCAG contrast computed from the token hex values; class counts with `grep` over `src`.

## Root causes

1. **Decoration in the reading area.** The notebook motif, a strength on entry pages, is applied where students read: the ô ly
   grid fills the whole question area for up to 150 minutes, with a double red margin beside every question. (VERIFIED:
   `.question-oly-surface` on `<main>` in `AttemptScreen.tsx:226` and `SimulationScreen.tsx:417`.)
2. **Red has too many jobs.** Brand, primary action, selected answer, current question, focus ring, low time, wrong answer,
   score, sign-out and error all use the same red. A correct selection looks like an error. (VERIFIED in screenshots and code:
   `pen-red` appears in 24 files.)
3. **Repetition.** The question number appears three times (margin "C.01", "1/40", footer "Câu 1 / 40") and the section-test
   clock twice (header chip and board). (VERIFIED, `desktop-question.png`.)
4. **Heavy weights and mono prose.** Stems in semibold (22 px bold-looking on phones); JetBrains Mono used for Vietnamese sentences
   ("Đã lưu lúc…", "40 câu · Luyện tập không chính thức", "Bài làm: Chọn C · Đáp án…", the footer shortcuts, many admin labels).
   (VERIFIED; that mono prose reads slower is SUPPORTED_BY_RESEARCH as general typography guidance.)
5. **No system underneath.** 25 arbitrary text sizes, 14 radius values, three button systems, per-screen badges. Admin uses
   `text-[11px]` 96 times and 9–10 px text 9 times. (VERIFIED counts.)
6. **Too many hues on the home.** Four card hues plus gold and red, a grid on every face and three looping animations per card
   (8 s foil spin, 6 s glyph float, 4 s glow on the full card). The brand red is only a small kicker and an underline there.
   (VERIFIED in `index.css` and `desktop-home.png`; that this distracts is JUDGMENT, consistent with student reports.)
7. **Weak control edges.** Input and option borders: `#B9AE99` on `#FBF8F1` = 2.07:1 and `#D9D0BF` = 1.44:1, below the 3:1
   of WCAG 1.4.11. Text contrast is fine (secondary 7.08:1, muted 5.79:1, red on paper 4.86:1). (VERIFIED, computed.)

## Student Portal findings

| # | Finding | Label |
|---|---|---|
| S1 | Grid paper behind every question, double red margin beside it | VERIFIED |
| S2 | Question number ×3, clock ×2 | VERIFIED |
| S3 | Selected answer shown in red wash and red edge; current board cell red ring | VERIFIED |
| S4 | Answered board cells are solid ink-black squares: a block of 40 dark tiles in a finished section | VERIFIED |
| S5 | Stems semibold; long stems feel heavy, especially at 390 px | VERIFIED (render), JUDGMENT (effect) |
| S6 | Mono font for Vietnamese prose | VERIFIED |
| S7 | Disabled grey "Lưu câu trả lời" after a save reads as broken; "Đã báo lỗi" is a green button competing with the stem | VERIFIED (render), JUDGMENT |
| S8 | Result score is red even at 40/40; a perfect score opens an empty "Chưa đúng (0)" list; disclaimers sit above the review | VERIFIED |
| S9 | Review of true/false, matching and cloze compresses to one line; skipped reads "Chưa đúng" | SUPPORTED by the `e241c13` audit; REQUIRES_VERIFICATION on current tree |
| S10 | Phone masthead wraps to two rows of boxed buttons | VERIFIED (`live-mobile-home.png`) |
| S11 | Control borders below 3:1 | VERIFIED |
| S12 | Strengths to keep: hero with the red-pen underline, Magic Card art, the "Phiếu chấm bút đỏ" concept, 44 px targets, keyboard shortcuts, reduced-motion support | VERIFIED |

## Admin Panel findings

| # | Finding | Label |
|---|---|---|
| A1 | Two stacked bars (student masthead with student modes, then admin tabs and tools), about 92 px before content | VERIFIED |
| A2 | Phone admin shows about 290 px of navigation in five rows before the Bank | VERIFIED |
| A3 | 11 px text everywhere (96 uses), 9–10 px in places | VERIFIED |
| A4 | Mono for prose ("135 đang dùng / 240 mục tiêu · 0 chờ duyệt", traffic card captions, history meta) | VERIFIED |
| A5 | Red for active tab, primary action, "Khó", negative gaps, "Mới" counter, sign-out; difficulty as a traffic light reads as good/bad | VERIFIED (render), JUDGMENT (reading) |
| A6 | Coverage cells "0 / 22 -22" over coloured column washes | VERIFIED |
| A7 | English leaks in Vietnamese mode: "Next batch (10)", "Target EASY · not rated", "Looking for AI agents on this computer…", "Rehearsal mode: …" | VERIFIED |
| A8 | Traffic: zeros in red, green and amber; two notices stacked; dates shown mm/dd/yyyy | VERIFIED in headless Chromium; owner's browser REQUIRES_VERIFICATION |
| A9 | History filters of uneven widths; placeholder clipped ("Tài khoản hoặc tên nh") | VERIFIED |
| A10 | Strengths: Bank list and pinned detail, keyboard ↑↓ navigation, AI studio chat layout, empty states with guidance | VERIFIED |

## Design references and lessons

| Reference | What they do | Lesson for TSA | Label |
|---|---|---|---|
| [College Board Bluebook](https://bluebook.collegeboard.org/students/tools) (digital SAT) | One timer at the top, "Mark for Review", a question navigator showing answered, unanswered and marked; tools tucked into a bar | One clock; a navigator whose states differ by shape; quiet tools | SUPPORTED_BY_RESEARCH |
| [GOV.UK type scale](https://design-system.service.gov.uk/styles/type-scale) and [typography notes](https://designnotes.blog.gov.uk/2015/09/16/tips-for-creating-good-typography) | 19 px body, line length near 75 characters | 18 px stems, measure of at most 68–70 characters | SUPPORTED_BY_RESEARCH |
| [Khan Academy colour rebuild](https://blog.khanacademy.org/how-we-rebuilt-khan-academys-color-system-from-the-ground-up) | Semantic tokens by role on top of primitives | Two token layers; each colour one job | SUPPORTED_BY_RESEARCH |
| [Radix Colors scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale) | 12 steps with fixed roles: backgrounds, component fills, borders, solid, text | Build paper, ink, red and blue scales whose border steps reach 3:1 | SUPPORTED_BY_RESEARCH |
| [Material 3 colour roles](https://material.io/color) | Primary and error are separate roles; brand hue does not stand in for error | With a red brand, mark errors by icon, label and shape too, and never use red for selection | SUPPORTED_BY_RESEARCH |
| [Carbon data table](https://carbondesignsystem.com/components/data-table/style) | Row sizes from 24 to 64 px; compact and default densities | Admin tables at 32 and 40 px rows | SUPPORTED_BY_RESEARCH |
| [Linear UI redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) | Neutral chrome, fewer accent uses, generated neutral steps | Admin chrome in neutrals; one accent per screen | SUPPORTED_BY_RESEARCH |
| WCAG 2.2 (1.4.3, 1.4.11, 2.4.7, 2.5.8, 2.3.3) | Contrast, non-text contrast, focus, target size, motion from interaction | Acceptance criteria in the plan | SUPPORTED_BY_RESEARCH |
| Vietnamese school notebooks | Ô ly 4 mm grid, red margin line, students write in blue or purple ink, teachers mark in red | Student ink for the student's marks, red pen for the teacher's; the grid as the desk, not behind the text | JUDGMENT; student resonance is an ASSUMPTION |
| In-repo `e241c13` report | One clock, shape-coded navigator, per-type review, 68ch measure | Reuse its behaviour fixes under the brand, not its neutral identity | VERIFIED (history) |

Split-attention findings in computer-based testing support removing competing information near the item, but the evidence is
small and older; treat it as a hypothesis (SUPPORTED_BY_RESEARCH with low confidence, as the `e241c13` report also noted).

## Proposed direction: "Student ink, teacher's red pen"

The product is a notebook. The student writes in ink; the teacher marks in red. Every colour follows from who is "writing":

- **Paper**: warm page `#F6F1E7` (kept), a brighter sheet for reading, a recessed step for wells.
- **Ink**: `#1B2230` text (kept) with secondary and muted steps.
- **Student ink (blue)**: the student's marks: selected answers, answered questions, focus. Reuses the Math card ink `#2E4A7D` family.
- **Teacher red (brand)**: `#C4322B` (kept): the brand mark, one primary action per screen, the teacher's marks (wrong answers,
  deadlines), destructive actions, the active admin tab underline.
- **Green**: correct. **Highlighter amber**: flags and early time warnings.
- **Notebook**: the ô ly grid becomes the desk around sheets; sheets are plain paper with one red margin line.
- **Type**: Be Vietnam Pro for every sentence; Fraunces for titles and card names; JetBrains Mono for digits only.
- **Magic Cards**: one ink family (blue, green, purple ink) plus the flagship full-test card in dark ink with red-pen foil;
  motion on hover and focus, still at rest.

Why this fits (JUDGMENT): it strengthens the existing metaphor instead of replacing it, gives red back its meaning (the teacher's
pen) so it can stay the brand colour without marking a correct selection as an error, and removes noise only where students read.

## Risks of the direction

- Blue selection could weaken the "red brand" impression inside the exam; red still leads the masthead, primary actions and grading.
  Owner decision 2 in the plan.
- Students may like the grid behind questions (ASSUMPTION either way); a five-student check is offered in Phase 8.

## Unresolved questions

1. Is the working-tree revert of `e241c13` intended, and should it be committed before any phase starts?
2. Student selection colour: blue ink or red?
3. Reuse `e241c13`'s behaviour fixes (per-type review, shared sheet, single clock, "Bỏ trống")?
4. Magic Card foil motion on hover only, or continuous?
5. Full-test card: red-pen foil with gold accent, or the current gold?
6. Complete Vietnamese strings in the admin's Vietnamese mode?
