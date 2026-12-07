---
phase: 2
title: "Phase 2: Land the campaign results in the retained Bank"
status: todo
priority: P1
effort: "1.5h agent, 5 min owner"
dependencies: [1]
---

# Phase 2: Land the campaign results in the retained Bank

Backlog cards: CONTENT-103 (first three batches) and AI-102 (closing the ratings). GitHub issues 7 and 2.

## Overview

Three reviewed batches (30 questions) and 16 blind difficulty adjudications exist only on copies. This phase writes
them to the retained Bank (`.local/track-b`), exactly as rehearsed, and measures the result. It is the first phase
that changes the retained Bank, so it starts with the owner's answer to decision 1 of the [plan](./plan.md).

**Executor:** Claude Code, Opus 5.5, high effort, one session. Reason: the step is short, irreversible without a
restore, and needs careful reading of two ad-hoc scripts. Not Codex: its limit resets at 14:00 and the owner's
decision of 2026-12-06 gave the campaign to Claude Code. No reviewer agent; the checks below are mechanical.

## Requirements

- [ ] The owner answered decision 1 with yes, and the answer is recorded in `docs/decisions/OPEN_DECISIONS.md`.
- [ ] The pull request of phase 1 is merged; the main checkout is on a fresh branch from `main` with a clean status.
- [ ] No launcher, studio or project PostgreSQL is running; `.local/track-b/postmaster.pid` does not exist.
- [ ] No paid API: the campaign scripts delete every API-key variable from the environment before they call a model.

## Inputs (all under `.local/pitch-261207`, never committed)

| Input | What it is |
|---|---|
| `math/`, `reading/`, the folder itself (Science) | One campaign copy of the Bank per section with its studio session, inbox and `provider-journal.jsonl` |
| `promotion/` | The rehearsal copy: the three batches published and rated there on 2026-12-07 at 09:05 |
| `promote.mjs` | Publishes every fully reviewed batch through the studio and appends its ratings. Argument `rehearse` targets `promotion/`; no argument targets the retained Bank and refuses a batch that the rehearsal did not publish with the identical document |
| `assessment/` | The 16 questions, the answers of raters A, B and C, `rehearsed-decisions.json`, `copy-report.json` |
| `apply-assessment.mjs` | `copy` or `retained`; the retained run refuses unless its decisions equal the rehearsed ones |

## Implementation Steps

1. **Preflight.** From the repository root:
   `pgrep -af 'postgres.*TSA-Platform|start-uni-demo|track-b.mjs' ; ls .local/track-b/postmaster.pid`. Expected: no
   process, no file. `git status --short` is empty.
2. **Read the two scripts in full** (52 and 34 lines). Confirm for yourself: the batch gate (every question PASS by
   the Gemini reviewer, a decided rating from two raters, no lint finding, no twin), the rehearsal equality check, the
   backup before each rating write, and that a rerun skips what is already published or rated.
3. **Check the rehearsal is still valid.** The retained Bank must not have changed since the rehearsal copy was made:
   `stat -c %y .local/track-b/global/pg_control` shows 2026-12-07 07:54. If it is newer, repeat the rehearsal on a
   fresh copy first: `rm -rf .local/pitch-261207/promotion/bank && cp -a .local/track-b .local/pitch-261207/promotion/bank`,
   then `node .local/pitch-261207/promote.mjs rehearse`.
4. **Physical backup** (cluster stopped): `cp -a .local/track-b .local/track-b-backups/pre-promotion-261207` and
   `cp -a .local/track-b-images .local/track-b-backups/pre-promotion-261207-images`.
5. **Promote the batches:** `PG_BIN=/usr/lib/postgresql/18/bin node .local/pitch-261207/promote.mjs`. Expected output,
   one line per batch: `RETAINED GPT-MATH-261207-A 10 rating records added 10`, the same for
   `GPT-READING-261207-A` and `GPT-SCIENCE-261207-A`. A line `HELD <batch>` means the gate refused the batch: stop
   and report, do not edit the gate.
6. **If the command stops between publishing and rating** (the one unsafe point): run the same command again. It
   finds the batch published, adds only the missing ratings and prints the same line.
7. **Apply the adjudications:** `PG_BIN=/usr/lib/postgresql/18/bin node .local/pitch-261207/apply-assessment.mjs retained`.
   Expected summary: `added: 16`, `rated` equal to `served`, `exact: 34`, `easyHard: 0`, `kappa` 0.704. The
   file `assessment/retained-report.json` is written.
8. **Measure on a copy.** `node scripts/verify-simulation-capacity.mjs .local/track-b .local/pitch-261207/capacity-after-promotion`.
   Expected: deliverable Math 392, Reading 140, Science 205; the number of full tests is whatever the run commits
   (expected 5, limited by Science).
9. **Count directly** on a `cp -a` copy (never open the retained Bank for a look): served per section, served per
   type in the test pool, ratings per level and per decision source. Expected: served 1015 (Math 570, Reading 240,
   Science 205); every served question rated; sources `ensemble` and `adjudicator` only.
10. **Write the numbers** into `plans/reports/content-campaign-261207-<hhmm>-first-batches.md` (numbers and batch
    names only, no question text), update AI-102 and CONTENT-103 in the backlog and the Content section of the
    project state, close GitHub issue 2 with the kappa result, and post the checkpoint on issue 9.
11. **Commit, push, pull request, merge** (documents only, so `npm run verify` is the gate).

## Rollback

Stop every process, then `rm -rf .local/track-b .local/track-b-images` and copy both back from
`.local/track-b-backups/pre-promotion-261207` and `pre-promotion-261207-images`. The studio sessions under
`.local/ai-studio/sessions/` that `promote.mjs` created are removed by hand (three folders, named by the session
ids in the three `*-session.json` ledgers). The rating writes also have their own logical backup, printed as
`Backup <directory>`.

## Todo

- [ ] Owner's answer to decision 1 recorded
- [ ] Preflight clean, scripts read, rehearsal still valid
- [ ] Physical backup made
- [ ] Three batches promoted, 30 ratings stored
- [ ] 16 adjudications applied, kappa recomputed
- [ ] Capacity and direct counts measured on a copy
- [ ] Report, backlog, project state, issues 2 and 9 updated; pull request merged

## Success Criteria

- Served stock is 1015 and every served question has a stored rating (`rated` equals `served`).
- The retained run printed the same three batch lines as the rehearsal, and `retained-report.json` equals
  `copy-report.json` except for `mode`.
- A full test started from a copy still passes `npm run test:demo:uni:browser` (run once, alone).
- No process is left running; the retained Bank has no `postmaster.pid`.

## Risks

| Risk | Answer |
|---|---|
| The owner's answer is late | Phase 3 can already write new batches on the campaign copies; nothing reaches the retained Bank |
| A batch id or exchange id already exists in the retained Bank | `promote.mjs` stops with "Exchange ID already used"; inspect, do not force |
| The adjudication panel differs from the rehearsal | The script refuses; rerun `apply-assessment.mjs copy` on a fresh copy only if the panel files changed, and say why |
