---
phase: 3
title: "Phase 3: Fill the pool to six full tests"
status: done
priority: P1
effort: "6-8h of unattended model time, 2h agent attention"
dependencies: [2]
---

# Phase 3: Fill the pool to six full tests

Backlog card: CONTENT-103. GitHub issue 7.

## Overview

The full test draws 40 Math, 20 Reading and 40 Science questions from one pool. Six different full tests need 240
Science questions; after phase 2 the pool holds 205. This phase writes, reviews, rates and promotes more batches,
Science first, until the content freeze on Tuesday 2026-12-08 at 10:00, and then measures how many full tests the
Bank really supports.

**Executor:** Claude Code, Opus 5.5, high effort, as the operator of the studio. Writer: Claude Opus (high).
Reviewer: Gemini 4 Hydrogen (high) in Antigravity. Raters: Claude Sonnet and Gemini 4 Hydrogen (medium). Reason: the
real batches of 2026-12-06 and 2026-12-07 passed review 30 of 30 with this pairing. Fallback when the Claude limit is
near: stop writing, keep the session for promotion and the release; do not move the writer to Gemini (its passages
were weaker in the batch of 2026-12-06) and never to a paid API.

## Targets (pool after phase 2, target stock for six tests)

| Section | Pool now | Needed for 6 tests | Gap that matters | Batches planned |
|---|---|---|---|---|
| Science | 205 | 240 | 35 questions; no typed, fill-in or drag-and-drop stock before the first batch; HARD short by about 20 | 4 (Must) |
| Reading | 140 | 120 | HARD (6 before the campaign), fill-in and drag-and-drop almost absent | 1 (Should), 1 more if budget allows |
| Math | 392 | 240 | EASY: 27 in the pool against a 4:3:3 target of 96 | 1 (Should) |

The planner (`src/local/admin/bank-coverage.mjs` with `coverage-targets.mjs`) picks the slots of each batch from the
largest deficits; the operator does not hand-pick types.

## Requirements

- [ ] Phase 2 is done.
- [ ] One batch runs at a time: the lead session and the studio's writer and first rater share one Claude
      subscription, and three batches side by side on 2026-12-07 ended with the orchestrating session out of budget.
- [ ] Every batch is published to the retained Bank only after: review PASS for all its questions by the Gemini
      reviewer, lint 0, twins 0, two decided ratings, and a rehearsal with the identical document.
- [ ] Questions are original and self-contained, in Vietnamese, with no image, no external source and no
      transcription (the campaign prompt already says so). Knowledge stays inside the upper-secondary programme.
- [ ] No batch is hand-edited to pass. A refused batch is revised by the studio's own loop or dropped.

## Implementation Steps

1. **Refresh the campaign copies** so the planner sees today's stock: for `math`, `reading` and the base folder,
   stop everything, then replace `<folder>/bank` by `cp -a .local/track-b <folder>/bank`. The studio sessions,
   inboxes and journals stay.
2. **Science, batch by batch** (4 times):
   `PG_BIN=/usr/lib/postgresql/18/bin node .local/pitch-261207/campaign.mjs SCIENCE 1`. The line printed at the end
   names the batch and its status. `PUBLISHED 10` means written, reviewed, rated and published on the copy. Any
   other status: read the last message of the session (`studio/sessions/<id>/session.json`), let the studio revise
   once by running the command again, then drop the batch.
3. **After each batch:** `node .local/pitch-261207/promote.mjs rehearse`, then `node .local/pitch-261207/promote.mjs`
   (the first prints `REHEARSED <batch> 10 …`, the second `RETAINED <batch> 10 …`). Batches already promoted are
   skipped. Then check the usage: `tail -3 .local/pitch-261207/provider-journal.jsonl` shows the models that really
   answered; an error line with a limit message ends the campaign for that provider.
4. **Reading** (after two Science batches are in):
   `CAMPAIGN_DIRECTORY=.local/pitch-261207/reading PG_BIN=/usr/lib/postgresql/18/bin node .local/pitch-261207/campaign.mjs READING 1`,
   then step 3.
5. **Math, EASY** (after the third Science batch):
   `CAMPAIGN_DIRECTORY=.local/pitch-261207/math PG_BIN=/usr/lib/postgresql/18/bin node .local/pitch-261207/campaign.mjs MATH 1`.
   The first Math batch was planned EASY-first and rated EASY 1, MEDIUM 7, HARD 2. Before this run, add one sentence
   to the Math guidance in `campaign.mjs`: one step, one idea, numbers that need no calculator, grade 10 content. If
   fewer than 5 of the 10 are rated EASY again, stop Math and record the finding: the writer cannot yet hit EASY on
   request, and the stored level stays the raters' level, never the planned one.
6. **Monday 18:00 checkpoint** on issue 9: batches done, questions added per section, limits seen, next batch.
7. **Tuesday 10:00, content freeze.** Nothing is promoted after this time. Run the capacity measurement:
   `node scripts/verify-simulation-capacity.mjs .local/track-b .local/pitch-261207/capacity-at-freeze` and the direct
   counts of phase 2, step 9.
8. **Report** in `plans/reports/content-campaign-261208-<hhmm>-at-freeze.md`: per batch its plan, review result,
   rated levels and types; stock before and after per section, type and level; capacity; what stayed short and why.
   Update CONTENT-103 and the project state; checkpoint on issue 9.

## Stop rules

- A provider limit: stop that provider's work, promote what is complete, report.
- Two refused batches in a row in one section: stop that section.
- 10:00 on Tuesday: stop everything, whatever is unfinished stays on the copies for after the pitch.

## Todo

- [ ] Campaign copies refreshed
- [x] Science batch 2 promoted
- [x] Science batch 3 promoted
- [x] Science batch 4 promoted
- [x] Science batch 5 promoted
- [ ] Reading batch 2 promoted (not run before the freeze)
- [ ] Math EASY batch promoted or finding recorded (second batch not run before the freeze)
- [x] Monday 18:00 checkpoint posted (issue 9, 16:04)
- [x] Capacity measured at the freeze and report written ([report](../reports/content-campaign-261208-1318-at-freeze.md))

## Success Criteria

- Must: Science stock in the pool is at least 240 and the capacity run commits 6 full tests; or the measured number
  and the limiting section are written in the report and used in the pitch.
- Should: a full test drawn from a copy shows all six question types in Reading and Science, not only in Math.
- Every promoted question has review PASS, two ratings and a recorded writer and reviewer model.
- The retained Bank is closed and no campaign process is running at the freeze.

## Risks

| Risk | Answer |
|---|---|
| The lead session and the writer share one Claude subscription | One batch at a time; the lead only runs commands while a batch is written; the release needs no model at all |
| The reviewer passes weak questions | The lint and the two raters are independent of it; the pitch says that levels are AI estimates and that the owner has not read every new question |
| New Science questions cluster on one topic | The campaign prompt names four topic areas; the report lists the topics per batch |
