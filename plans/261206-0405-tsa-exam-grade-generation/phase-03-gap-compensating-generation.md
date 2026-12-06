---
phase: 3
title: "Phase 3: Gap-compensating generation"
status: todo
priority: P1
effort: "6h agent"
dependencies: [2]
---

# Phase 3: Gap-compensating generation

When: Monday 08:00-14:00. Backlog card AI-103. Needs D5.
Agent recommendation: implementer Claude Code (Opus 5.5, medium to high effort); the planner is pure logic with exact tests, so
Codex at high effort is a sound fallback. Proposed reviewer: none required beyond the tests; the owner checks the panel.

## Overview

The studio stops using a fixed mix. Before each batch it reads the Bank, compares it with a stated target, and plans the
batch from what is missing: question types, rated levels and, for Reading and Science, whole test-shaped passages. The
platform checks the plan the same way it checks the type mix today. The admin page shows the same numbers.

## Key insights

- `typeTargets()` in `src/local/admin/question-mix.mjs` already apportions a batch by shares with the largest-remainder
  rule. Replacing the fixed shares by deficit weights reuses it.
- Only the type mix is enforced today (`mixProblem`). The level mix must be enforced with the same mechanism or it stays
  a wish: the two AI Reading batches contain no HARD question although the prompt asks for 4:3:3.
- Reading and Science are delivered as whole passages. A new passage cannot repair old passages, so the unit that counts
  for these sections is the **test-shaped passage set**: at least 3 question types including a drag-and-drop or fill-in
  one, and rated levels within one question of 4:3:3. None of the 23 Reading passages qualifies today.
- Batches that are written but not yet published must count as pending stock, or an overnight run fills one gap N times.

## Targets (new file `src/local/admin/coverage-targets.mjs`)

| Value | Default (D5) |
|---|---|
| Tests of stock without repeats, per section | 6 |
| Questions per test | Math 40, Reading 20 (2 passages of 10), Science 40 (8 scenarios of 5) |
| Type shares | `TYPE_SHARES.MIX` of `question-mix.mjs` (one source; the constant moves here and is re-exported) |
| Level shares | EASY 4, MEDIUM 3, HARD 3 |
| Batch limits | Math: at most 5 HARD in a batch of 10. Passage sections: each new passage is test-shaped on its own; deficits may shift one question toward HARD and swap types inside that shape |

Cell target = questions per test x tests of stock x type share x level share (largest remainder). Deficit = target -
served - pending, never below zero. Which stock counts as "served" follows D1: the test pool when the pools are unified.

## Related code files

- Create `src/local/admin/coverage-targets.mjs` and `src/local/admin/bank-coverage.mjs` (pure): `inventory(snapshot,
  { pool, pending })`, `targets(section)`, `deficits(section)`, `passageSets(section)` (how many are test-shaped),
  `planBatch({ section, size })` returning slots `[{ type, level }]`, and `planRequestText(plan)` for the fill button.
- Modify `src/local/admin/question-mix.mjs`: `mixInstructions` and `mixProblem` take a plan with per-type and per-level
  counts; the FIX message names both. An owner message that names types, levels or counts still wins, asked once.
- Modify `src/local/admin/ai-studio.mjs`: compute the plan at the start of `writeTurn` from `getSnapshot()` and the
  chat's unpublished batches; write it into "This batch" as a numbered slot table; keep it on the batch record
  (`plan`, `planActual`); new chat setting `gapFill` (default on); a `fill({ section, batches })` action that runs
  batches one after another in one chat, re-planning before each and stopping at the first agent limit or Stop.
- Modify `src/local/admin/admin-routes.mjs`: `GET /api/admin/coverage` and `POST /api/admin/studio/fill` (loopback and
  full admin only, like the other studio routes; absent in public mode).
- Modify `apps/candidate-web/src/api/admin.ts`; create `apps/candidate-web/src/screens/CoveragePanel.tsx`; mount it in
  `AdminScreen.tsx` and link it from `AiStudio.tsx` (batch card shows plan against result).
- Create `tests/ai/bank-coverage.test.mjs` (picked up by `test:offline`); extend `tests/integration/local/ai-studio.test.mjs`
  and `tests/integration/local/admin-page.test.mjs`.

## The coverage panel

Per section: a table with one row per question type and the columns EASY, MEDIUM, HARD and unrated; each cell shows
"served / target" and is marked when the deficit is above zero. Under it: test-shaped passage sets "have / target",
tests of stock without repeats, and pending questions. Two actions: **Fill the biggest gap** opens a studio chat for the
section with the planned request already written (the owner can edit it before sending); **Fill N batches** starts the
queue. Auto-publish keeps its per-chat switch and stays off by default.

## Implementation steps

1. Tests first for `bank-coverage.mjs` on a hand-made snapshot: counts by effective level; unrated counted apart;
   deficits; `planBatch` sums to the batch size, respects the limits, follows the largest deficits, and equals today's
   `typeTargets` when there is no deficit; pending batches reduce the deficit.
2. Implement the module; move the shares; keep `typeTargets` exported for the existing tests.
3. Generalise the mix check to a plan check; extend the studio test with a fake writer that returns the wrong levels and
   assert one FIX round carrying the PLAN message, then acceptance of an unchanged second reply.
4. Wire the plan into `writeTurn`, the batch record and the batch card.
5. Add the coverage route and the panel; then the fill queue and its route.
6. Run one real gap-planned Math batch on a `cp -a` copy of the Bank (launcher with `TRACK_B_DATA_DIRECTORY`) and keep
   its plan and result for the pitch evidence.

## Todo

- [ ] Targets and coverage module with offline tests
- [ ] Plan check replaces the type-only check
- [ ] Studio plans each batch from the Bank and shows plan against result
- [ ] Coverage route and panel
- [ ] Fill queue (Should: cut first if Monday runs late; the owner can press the fill button per batch instead)
- [ ] One real planned batch on a copy

## Success criteria

- `node --test tests/ai/bank-coverage.test.mjs`, `npm run test:admin`, `npm run verify`, `npm run verify:student` pass.
- On the copy, the panel's totals equal a direct count query for each section.
- The real batch's plan lists the largest deficits, and the accepted batch differs from the plan by at most one question
  per type and per level, or the card states which owner instruction overrode it.

## Risks

- Ratings are missing for part of the Bank on Monday morning: unrated stock is shown in its own column and does not
  count toward level targets, so the plan asks for more than strictly needed, never less.
- A plan that asks only for hard typed questions lowers the pass rate of a batch: the per-batch limits above keep every
  batch mixed; dropped questions simply stay in the deficit for the next batch.

## Security

The new routes are loopback-only and require the full admin session; the public site keeps returning 404 for them
(asserted in `admin-page.test.mjs` next to the existing studio routes).
