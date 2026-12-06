---
title: "Exam-grade question generation, difficulty engine and one-action live publish"
description: "Three days to turn the demo into a self-correcting TSA practice product before the lecturer pitch on Wednesday 2026-12-09."
status: in-progress
priority: P1
effort: "34h agent work + about 3h owner time"
branch: feat/track-b-data-auth
tags: [feature, backend, frontend, ai, infra, critical]
blockedBy: []
blocks: []
created: 2026-12-06
---

# Exam-grade question generation, difficulty engine and one-action live publish

## Overview

By Wednesday morning a student takes a test on the live URL that looks like the real TSA (six question types, a
4:3:3 difficulty shape), and the owner shows on localhost a Bank that knows what it is missing, writes it, rates its
difficulty with an evidence-backed AI decision, and reaches the live site in one action. Owner request of 2026-12-06.
Times are Asia/Bangkok. Pitch: Wednesday 2026-12-09, morning.

## Why the current system produces easy, same-shaped questions (measured 2026-12-06)

Measured on a `cp -a` copy of the retained Bank (deleted afterwards) and on `.local/ai-studio` session records.

| Finding | Evidence |
|---|---|
| The generator never looks at the Bank | `src/local/admin/question-mix.mjs` uses fixed shares; the same mix whatever is missing |
| Reading has no drag-and-drop, fill-in or HARD question | 230 served: 220 single choice, 5 multiple, 5 true/false; HARD 0 |
| Science has no typed or drag-and-drop question and no real level | 195 served: every one labelled MEDIUM |
| Math HARD is rare | 15 of 564; 276 have no level at all |
| Difficulty is an unchecked author label | `difficulty.predicted` is empty for all 989 served questions; the reviewer only checks "label is plausible" |
| The full test cannot show the six types | its pool (465 questions) holds choice types only, all labelled MEDIUM (CONTENT-102) |
| Tests are a random draw | every offering has `quotas: []` (`src/local/uni-demo-seed.mjs:256`) |
| Only the type mix is enforced | `mixProblem` checks types; the 4:3:3 level rule, passage structure and stem style are prompt text |
| AI Reading batches confirm the owner's observation | 2 batches: 0 HARD of 17; most paragraphs open with their main idea or a signpost; 8 of 10 stems in one batch name the paragraph ("Theo đoạn 4…"); 6 of 10 are DETAIL; writers were Haiku and a medium Gemini model |
| Publishing to live is manual | two shell scripts, the local Bank must be closed, live still runs choice-only release `demo-261125-rc1` |

## Target design

```
Bank snapshot -> coverage (section x type x rated level, passages) -> deficits -> batch plan
                                                                                     |
owner request ---------------------------------------------------------------------->|
                                                                                     v
 strong writer -> schema + Bank dry run -> thinking lint -> blind reviewer -> two difficulty raters
      ^                  | FIX                | FIX             | FIX             | decide, or FIX "harder"
      +------------------+--------------------+-----------------+-----------------+
                                                                                     v
            owner Publish -> Bank (ratings stored with the question) -> Publish to live (one action)
```

## Schedule and checkpoints

| When | Work | Checkpoint (go / no-go) |
|---|---|---|
| Sun 12-06, 13:00-15:00 | Phase 1 | Decisions D1-D7 answered, ADR-010 recorded |
| Sun 15:00-23:00, backfill overnight | Phase 2 | CP-A 22:00: two raters agree on a 20-question sample; backfill rehearsed on a copy |
| Mon 12-07, 08:00-14:00 | Phase 3 | CP-B 13:00: coverage matrix on the admin page; a batch plan follows the deficits |
| Mon 14:00-20:00 | Phase 4 | CP-C 20:00: a gap-planned Reading batch has at least 3 questions rated HARD and at most 2 paragraph-citing stems; campaign starts overnight |
| Mon, parallel track | Phase 6 | `npm run publish:live -- --dry-run` passes on the owner's PC |
| Tue 12-08, 07:30-12:30 | Phase 5 | CP-D 12:00: a full test on a copy draws all six types; go or no-go for per-test difficulty shaping on live |
| Tue 13:00-17:00 | Phase 7 | CP-E 16:00: release and Bank on live, live checks pass |
| Tue 18:00 | Freeze | No code or Bank change after this; rehearsal 19:00-21:00 |
| Wed 12-09, 07:30 | Health check only | `curl https://tsa.smartnovi.tech/healthz` and one guest test |

## Execution

Decisions D1-D7 were approved by the owner on 2026-12-06
([record and ADR-010](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06)).
Who runs what, the GitHub flow, the stop rules and the prompts are in the [execution guide](./execution-guide.md).
GitHub: tracking issue 9, milestone "Lecturer pitch 2026-12-09"; phases 2 to 7 are issues 2, 3, 4, 5, 6 and 7, the
owner checklist is issue 8.

## Phases

| # | Phase | Priority | Depends on | Status |
|---|-------|----------|------------|--------|
| 1 | [Start: owner decisions and decision record](./phase-01-start.md) | P1 | none | Done |
| 2 | [Difficulty decision engine](./phase-02-difficulty-decision-engine.md) | P1 | 1 | Pending |
| 3 | [Gap-compensating generation](./phase-03-gap-compensating-generation.md) | P1 | 2 | Pending |
| 4 | [Thinking-demand quality](./phase-04-thinking-demand-quality.md) | P1 | 2, 3 | Pending |
| 5 | [Real-TSA test composition](./phase-05-real-tsa-test-composition.md) | P1 (part B: P2) | 1, 2 | Pending |
| 6 | [One-action publish to live](./phase-06-one-action-publish-to-live.md) | P1 | 1 | Pending |
| 7 | [Content campaign, live release and pitch](./phase-07-content-campaign-release-and-pitch.md) | P1 | 2-6 | Pending |

## Owner decisions (all approved as recommended on 2026-12-06; details and options in phase 1)

| # | Decision | Recommendation |
|---|---|---|
| D1 | May published AI-studio questions be drawn by the real section tests and the full test (one test pool)? This reverses the 2026-11-20 separation. | Yes: without it the full test stays choice-only |
| D2 | Which model is the difficulty rater of record on Wednesday: a self-hosted open model, or the Claude Code and Codex subscriptions? | Subscriptions as raters of record; the self-hosted model plugged in and benchmarked on the same gold set |
| D3 | Store AI difficulty ratings in the Bank as validation records of a new kind (no migration)? | Approve |
| D4 | Per-test 4:3:3 shaping on live for Wednesday, or after the pitch? | Build and rehearse it; put it on live only if CP-D is green |
| D5 | Stock target: how many different tests per section without repeats, and which type shares? | 6 tests; keep today's type shares; 4:3:3 levels |
| D6 | Authorise the Tuesday release and Bank publish to the live site (restart clears guest attempts). | Approve for Tuesday 13:00-16:00 |
| D7 | Label 45 questions M1/M2/M3 by hand (about 30 minutes) as the human reference. | Do it; asking the lecturer to label 10 more is a strong pitch move |

## Cut lines

- **Must (pitch fails without it):** phases 1-4, phase 5 part A, the publish command of phase 6, phase 7.
- **Should:** per-test difficulty shaping (5B), the publish button on the admin page, the autopilot queue, WEB-101.
- **Stretch:** the self-hosted model benchmark, measured item statistics from guest attempts (roadmap slide otherwise).

## Success criteria

- [ ] Every served question has an AI difficulty rating with stored evidence; agreement with the owner's gold labels is reported (target: quadratic-weighted kappa at least 0.60).
- [ ] The admin page shows the Bank's coverage and deficits; a studio batch is planned from them and the platform enforces the plan.
- [ ] New Reading passages vary their structure; HARD questions need at least two places in the text; no HARD stem names its paragraph.
- [ ] A full test on the live site contains all six question types.
- [ ] One owner action publishes the local Bank (and a release when needed) to the live site and verifies it.
- [ ] `npm run verify`, `npm run verify:student` and `npm run verify:db` pass at the release commit.

## Top risks

| Risk | Mitigation |
|---|---|
| Agent subscription limits stop the backfill or the campaign | Rate the full-test pool first; resumable commands; the limit error is already detected (`explainFailure`) |
| Rater agreement with the gold set is low | One rubric iteration is budgeted; below target the ratings are shown as advisory and the owner queue grows |
| A late change breaks test creation on live | Per-test shaping never fails closed (falls back to the unshaped draw); freeze at 18:00; code and Bank rollback in the runbook |
| Re-filing questions damages the retained Bank | Every write is rehearsed on a `cp -a` copy first; owner commands back up before writing |
| The owner is the only approver and runs out of time | Auto-publish stays off; the campaign prepares batches overnight so approval is one sitting on Tuesday morning |

<!-- slug: tsa-exam-grade-generation -->
