---
title: "Refine the notebook-and-red-pen identity for calm exams and an efficient admin"
status: superseded
priority: P1
branch: main
created: 2026-12-16
---

# UI/UX identity refinement: Student Portal and Admin Panel

Merged on 2026-12-18 into [knowledge, topics and exam UI](../261218-1111-knowledge-topics-and-exam-ui/plan.md) (Phases 6 and 8).

Research and planning only. Nothing here is implemented, committed, pushed or deployed. Each phase needs the owner's
explicit go-ahead; an approved phase does not authorize the next one.

- Audit, measurements and design references: [audit and research report](../reports/ui-ux-audit-261216-2152-student-and-admin.md)
- Visual direction board (open in a browser): [visual-direction.html](visual-direction.html)
- Evidence screenshots (ignored folder, not committed): `tmp/ui-plan-2026-12-16/` (admin and live home) and
  `tmp/ui-redesign-2026-12-16/before/` (37 student states of the current design)

## Outcome

Students can read and answer for 150 minutes without visual noise competing with the question, and the owner can scan and
act on Bank, coverage, traffic and feedback data quickly. Both interfaces read as one mature product: a Vietnamese school
notebook, written in student ink and marked with the teacher's red pen.

## Constraints and non-goals

- Keep: the notebook identity (paper, ô ly grid, red margin line), red as the primary brand colour and the four Magic Cards
  (Toán học, Đọc hiểu, Khoa học, Thi thử đầy đủ) with their art, foil and tilt. Refine them; do not remove or replace them.
- Keep behaviour, timing, saving, grading, authorization, routes, `packages/contracts`, `db/migrations` and every
  `data-testid` used by the browser suites. No new runtime dependencies without the owner's approval.
- Student-facing text stays Vietnamese. No new exam features (clock hiding, answer eliminator) unless the owner adds them.
- No live publication or deployment; `npm run publish:live` stays the owner's action.

## Starting state (VERIFIED 2026-12-16)

The working tree is an uncommitted, exact revert of `e241c13` ("quiet exam sheet" redesign): `git diff e241c13^ -- apps docs scripts`
is empty, and the commit's report file is deleted. The live site and the current tree show the notebook design. The
reverted commit removed the grid, the margins, the Magic Card styling and red as the accent, so this plan assumes the
revert is intentional (ASSUMPTION, confirmed in Phase 0). Some of its behaviour fixes (complete per-type review, one
shared question sheet, a single clock) are worth reusing under the brand; Phase 0 decides that.

## Phases

| # | Phase | Priority | Size | Depends on | Exit test |
|---|---|---|---|---|---|
| 0 | [Decisions and baseline](phase-00-decisions-and-baseline.md) | P0 | S | none | Owner answers recorded; clean tree; baseline screenshots and audit numbers saved |
| 1 | [Design tokens and type scale](phase-01-design-tokens.md) | P0 | M | 0 | Role-based tokens; control edges at least 3:1; 8 student and 6 admin text sizes; static checks pass |
| 2 | [Shared UI primitives](phase-02-shared-primitives.md) | P1 | M | 1 | One button, notice, badge, field, tabs and card system used by both apps; screens pixel-equivalent except intended changes |
| 3 | [Exam workspace](phase-03-exam-workspace.md) | P0 | L | 2 | One question number, one clock, sheet on the notebook, selection in student ink; all browser journeys pass |
| 4 | [Results and review](phase-04-results-and-review.md) | P1 | M | 3 | Red-pen grading sheet with every question type reviewable; neutral score; disclaimers after the review |
| 5 | [Magic Cards and entry pages](phase-05-magic-cards-and-entry.md) | P1 | M | 2 | One harmonised card family, no endless animation, red-led flagship card; home, catalog, gate, about, sign-in aligned |
| 6 | [Admin shell and navigation](phase-06-admin-shell.md) | P1 | M | 2 | Admin has its own compact header and one navigation row; phone admin reaches content in one screen |
| 7 | [Admin data views](phase-07-admin-data-views.md) | P2 | L | 6 | Bank, coverage, traffic, feedback, history, AI studio and accounts follow the density and badge rules |
| 8 | [Documentation and acceptance](phase-08-docs-and-acceptance.md) | P1 | S | 3–7 | Guides updated; full verification; owner visual acceptance |

Default order: 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8, one implementer. Phases 3, 5 and 6 touch different files and could run
in parallel only with the owner's approval and a clear file split (`index.css` changes stay in Phase 1 or are merged by one person).
Phases 1 and 3 answer the students' complaint most directly; if the owner wants the smallest useful slice, approve 0, 1 and 3 first.

## Acceptance criteria (whole plan)

1. The question area shows no grid behind text; the notebook appears as the page around the sheet and as the red margin line.
2. Red has one documented job set (brand, the one primary action per screen, the teacher's marks: wrong answers, deadlines,
   destructive actions); a student's selection is never red. Checked by a static test with an allowlist.
3. Each question shows its number once and each test shows one clock.
4. Text and control contrast meet WCAG 2.2 AA (1.4.3 text 4.5:1, 1.4.11 controls 3:1); focus visible (2.4.7); targets at least
   24 px (2.5.8) and 44 px for exam controls, as today.
5. No looping animation outside loading states; `prefers-reduced-motion` stops all card motion.
6. Student text is never below 13 px (meta) and stems are 18 px regular at a measure of at most 70 characters; admin text is never below 12 px.
7. `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:student-web:public` and `npm run verify` pass
   at the end of every phase, with commands and output recorded.
8. The owner accepts before/after screenshots for each phase.

## Open decisions (Phase 0)

1. Is the uncommitted revert of `e241c13` intended, and who commits it?
2. Student selection colour: student-ink blue (recommended) or red?
3. Reuse the behaviour fixes from `e241c13` (per-type review, shared sheet, single clock, "Bỏ trống")?
4. Magic Card motion: foil turns only on hover or focus (recommended), or keeps spinning?
5. Flagship full-test card: red-pen foil with a gold accent (recommended), or the current gold foil?
6. Admin language: complete the Vietnamese strings in Vietnamese mode (recommended)?
