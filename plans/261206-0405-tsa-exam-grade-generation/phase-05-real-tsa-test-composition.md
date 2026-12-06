---
phase: 5
title: "Phase 5: Real-TSA test composition"
status: done (part A); part B cut at CP-D
priority: P1
effort: "6h agent"
dependencies: [1, 2]
---

# Phase 5: Real-TSA test composition

When: Tuesday 07:30-12:30. Backlog cards CONTENT-102 (part A) and EXAM-102 (part B). Needs D1 and D4.
Agent recommendation: implementer Claude Code (Opus 5.5, high effort) because both parts touch the Bank and the
allocation path; no fallback agent for part A without the owner watching. Proposed reviewer (read-only): Codex on part B.

## Overview

Part A makes the real tests draw all six question types by putting typed and drag-and-drop questions, and every future
studio batch, into the one pool the tests use. Part B makes each test follow the 4:3:3 level shape by choosing which
candidates the allocator sees, without changing any blueprint, migration or SQL function.

## Key insights

- A form is bound to one taxonomy version. The full test uses "TSA simulation taxonomy v1" (Math 170, Reading 100,
  Science 195, choice types only). Typed Math questions sit in two other taxonomies: corpus (58 numeric, 12 matching,
  10 fill-in) and the practice pool (45 numeric, 10 matching, 6 fill-in, 57 choice), plus 3 pool Reading passages.
- Importing copies of served questions creates exact-twin relations that hide the originals (finding of 2026-11-18).
  Moving a question as a **new version of the same question** avoids copies; the section move of 2026-11-29 already
  works this way (`scripts/question-change.mjs`, action MOVE).
- The database requires `quotas = []` for section tests (`tsa.section_test_config`, migration 034), and public mode
  rewrites the assembly functions for speed (`src/local/public-demo-speedups.mjs`). Changing allocation SQL two days
  before the pitch is the wrong risk.
- `src/modules/assembly/allocation.mjs:129` (`restrictReadingExperimentUnits`) already narrows the captured candidates
  before planning. Per-test shaping can use the same seam.

## Part A: one test pool (Must)

Related files: modify `scripts/question-change.mjs` (MOVE accepts `--taxonomy-version <uuid>` and a batch form
`--from-taxonomy <uuid> --types NUMERIC_RESPONSE,CLOZE,MATCHING`, mapping domain and skill codes to the target
taxonomy; a passage moves with all its questions), `scripts/questions-inbox.mjs` and `src/local/practice-pool.mjs`
(the import target becomes the test pool when the owner setting says so), `src/local/admin/admin-jobs.mjs`,
`tests/integration/local/question-change.test.mjs`, `tests/integration/local/question-inbox.test.mjs`.

1. Extend the move with tests: a moved question is a new version in the target taxonomy, the old version stays as
   history, no duplicate relation is opened, a passage moves whole, a dry run writes nothing.
2. Rehearse on a `cp -a` copy: move the 80 typed corpus Math questions, the 118 pool Math questions and the 3 pool
   Reading passages. Start the launcher on the copy and record the plan summary: section tests offered from the test
   pool, full tests without repeats, and the slot types of one `/api/v5` attempt.
3. Switch the studio's import target to the test pool and prove it on the copy with one small batch (import, publish,
   then the batch's questions appear in a new section test).
4. With the owner's go-ahead, run the move on the retained Bank (the command backs up first), then repeat the count.

Fallback when the move misbehaves on the copy: do step 3 only. New batches then reach the tests, the existing typed
questions stay where they are, and the campaign of phase 7 writes typed Math first.

## Part B: per-test difficulty shaping (Should; decision at CP-D, Tuesday 12:00)

Related files: create `src/modules/assembly/difficulty-shape.mjs` (pure), modify `src/modules/assembly/allocation.mjs`
(apply it for `blueprint/4` section tests and `blueprint/5`, next to the Reading-experiment restriction),
`src/local/track-b.mjs` and `src/local/uni-demo.mjs` (build the level map once at start from the owner pool with the
phase 2 store, refresh it after a local publication, pass it to the allocation service), create
`tests/integration/assembly/difficulty-shape.test.mjs` (runs in `test:assembly`), extend
`tests/integration/student-runtime/cloze-matching-practice.test.mjs` (mixed section test) and
`tests/integration/student-runtime/full-simulation.test.mjs` (mixed full test).

- `shapeUnits({ units, levelOf, count, shares, seed })` picks, per section, exactly the target number of questions per
  level (16/12/12 of 40; passages count by the levels of their questions) with a seeded choice inside each level, and
  returns null when the stock cannot do it within one question.
- The allocator tries the shaped set, re-samples with a new seed up to 3 times, then falls back to today's unshaped
  draw. A test start never fails because of shaping. Unrated questions are used only as fillers.
- Blueprints keep `quotas: []`; contracts, migrations and SQL functions are untouched; in public mode ratings cannot
  change while the service runs, so the start-time map is exact.

Steps: tests first for the pure function (exact counts, passage sets, infeasible stock, determinism per seed); wire it;
integration test that a Math section test has 16/12/12 within one and that thin stock still yields a test; run
`npm run verify:db`; on the copy, create 5 full tests and record their level and type counts.

**Go to live on Wednesday only if all are true at 12:00:** `verify:db` has 0 failures, the 5 rehearsal tests are within
one question of the target in every section with enough rated stock, and `test:demo:public` passes. Otherwise the code
stays behind a launcher setting that is off (`DEMO_DIFFICULTY_SHAPE`), the pitch states that composition is steered at
pool level by the gap planner, and EXAM-102 stays READY.

## Todo

- [x] Taxonomy move with tests
- [x] Rehearsal on a copy with recorded counts
- [x] Studio import target switched and proven
- [x] Move applied to the retained Bank (standing authority of 2026-12-06, after the rehearsal), ratings carried over
- [ ] Shaping function with tests, wired with fallback: cut at CP-D (no-go; the commit functions reject a narrowed
  manifest without a migration, and the rated stock cannot hold 4:3:3; see issue 5 and EXAM-102)
- [x] `verify:db` green; go or no-go written into the backlog card and on issue 5 (the five shaped rehearsal tests do not
  apply to a cut part)

## Success criteria

- CONTENT-102 acceptance: a full test assembled from a copy of the retained Bank contains typed and drag-and-drop
  questions (counted from one `/api/v5` attempt).
- `npm run test:question-change`, `npm run test:question-inbox`, `npm run test:owner-twins`, `npm run test:assembly`,
  `npm run test:student`, `npm run test:simulation`, `npm run test:demo:uni`, `npm run test:demo:public`, then
  `npm run verify:db` and `npm run verify` pass.
- Served stock per section after the move equals the count before it (nothing lost, nothing duplicated).

## Risks

- The move opens twin relations after all: the rehearsal counts served stock before and after; any drop stops the
  operation on the copy and triggers the fallback.
- Skill codes of the source taxonomy have no counterpart in the test pool: the dry run lists unmapped codes; they map to
  the section's general skill and the author's topic stays in the provenance text, as the practice pool does today.
- Shaping narrows candidates so far that repeats appear sooner: shaping applies only while the shaped set exists for
  new-only allocation; otherwise the unshaped draw is used.

## Security

No student-visible field is added: levels never appear in `/api/v4` or `/api/v5` payloads (asserted by extending the
existing privacy test for delivered tests).
