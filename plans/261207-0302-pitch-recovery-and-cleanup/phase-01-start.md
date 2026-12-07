---
phase: 1
title: "Phase 1: Recover the stalled campaign and clean the workspace"
status: done
priority: P1
effort: "2h"
dependencies: []
---

# Phase 1: Recover the stalled campaign and clean the workspace

Done on 2026-12-07 between 09:45 and 11:00 by Claude Code (Claude Fable 5.2) in the main checkout, without
sub-agents. This file is the record of what was found, repaired, removed and kept.

## Overview

The owner asked for four things: where every piece of work stands, what is unfinished or broken, a new plan, and the
removal of everything that is no longer needed. The audit read the stopped Codex session's own log, the working tree,
the campaign folder and a copy of the retained Bank; it did not trust the documents, which described 2026-12-06.

## What happened before this phase

| Time (2026-12-07) | Event |
|---|---|
| 07:48 | The owner gave Codex (GPT-6.2 Astra) a six-part campaign with explicit authority: fill the pool, close the difficulty assessment, fix the student findings, release on Tuesday, prepare the pitch, check on Wednesday |
| 07:54 | 18 of 26 corpus Math questions moved into the test pool on the retained Bank; 8 held back |
| 07:55-09:05 | Three batches written, reviewed and rated on copies; blind adjudication of 16 questions on a copy; student fixes written in the working tree; follow-up fixes begun in a clone under `/tmp` |
| about 09:03 | The machine restarted; Codex resumed and started three workers |
| 09:07 | Codex reached 98% of its five-hour limit and stopped. Nothing was committed, no record was updated |

## Findings and repairs

| Finding | Evidence | Action |
|---|---|---|
| Ten uncommitted files on `feat/lecturer-pitch-campaign` | `git status` | Reviewed line by line, tested, committed in four commits |
| The full-test screen did not compile | `npm run verify:student` exit 2, TS2322 in `SimulationScreen.tsx` line 134 | Fixed; commit `fcd1585` |
| The new decision source `adjudicator` had no test | `tests/ai/difficulty-rating.test.mjs` | Test added; commit `04eba86` |
| The guest-start check did not look at the console, though the card's acceptance asks for zero console errors | `scripts/verify-uni-demo-browser.mjs` | Console, exception and log errors now fail the check |
| Codex's failed gate at 09:06 and failed browser journey at 09:05 | Its logs | Not reproducible: parallel builds and a second PostgreSQL. Both pass alone |
| The retained Bank: was it left open or half-written? | `pg_control` of 07:54:12, no `postmaster.pid` | Clean. Only the 18-question move is in it |
| Follow-up fixes existed only in `/tmp` | `/tmp/tsa-pitch-followups-dec7` | Saved as a patch in `.local/pitch-261207`; the clone removed |
| Project state, backlog, handoff, issue 9 described 2026-12-06 | The files | Rewritten from today's measurements |

## Measurements taken (on copies, never on the retained Bank)

- Served 985: Math 560, Reading 230, Science 195. Test pool 707: Math 382, Reading 130, Science 195.
- Rated 977 of 985, all by the ensemble; 985 of 985 on the adjudication copy.
- Capacity: `node scripts/verify-simulation-capacity.mjs` on a copy committed 4 full tests, 400 distinct questions,
  45 whole passages; the bound is Science (195 of 240).
- The follow-up patch applies cleanly on `f59b541` (`git apply --check`).
- Live site: `/healthz` 200, `/student/` 200 at 10:02.

## Removed

| What | How much | Why it was safe |
|---|---|---|
| Merged local branches | 15 | Each was an ancestor of `main` |
| Merged remote branches | 9 | Each was an ancestor of `origin/main`; pull requests 10 to 18 are merged |
| Worktrees `../TSA-Platform-publish` and `../TSA-Platform-qa` | 2 | The first was clean and merged; the second held the finished QA run of 2026-11-23, whose reports were on `main` |
| Codex leftovers in `/tmp` and the empty folders `.agents`, `.aws`, `.codex` | 7 paths, 3 folders | Temporary clones, sockets and logs of the stopped session |
| `.local`: 266 verification logs of October, ten `verification-*` folders, seven old rehearsal and review folders, superseded copies inside the campaign folder | 5.6 GB to 2.9 GB | Outputs of finished work; no document or script names them |
| `tmp/qa-261123`, `tmp/student-web-qa-fixes` | 2 folders | Screenshots of closed QA rounds |
| Tracked history: 109 review records, 15 prompt cards, the 2026-11-29 archive (3), four older plan folders (30), an orchestrator handoff of 2026-10-24, the recovery plan of 2026-11-02 | 159 files | No test reads them. 412 links to them now point at the tag `archive/pre-cleanup-261207`, which was pushed before the removal |

Tracked Markdown went from 256 files and 1,455 checked links to 98 files and 549 links before this plan was added.

## Kept, and why

| What | Why |
|---|---|
| `.local/track-b-backups` (2.1 GB) | Bank backups are the owner's to prune (decision 5) |
| `.local/pitch-261207` (0.6 GB) | The three batches, the promotion rehearsal, the adjudication, the scripts and the follow-up patch are the inputs of phases 2 to 4 |
| `.local/question-factory`, `reading-research`, `public-launch-qa`, `withhold-261206`, `difficulty-ratings`, `ai-studio`, `secrets` | Named by guides, by the withholding record or used by the studio and the raters |
| `docs/decisions` (26 files) | Approval records |
| `docs/archive/2026-11-08`, `docs/research`, two files in `docs/reviews`, the roadmap, the handoff protocol | Required or pinned by the documentation check |
| Legacy guides, the old student screens, about 50 legacy npm scripts | They describe or test code that still runs; phase 7 |
| `plans/reports` (4 reports of 2026-12-06) | Evidence the pitch uses |

## Gates

| Command | Result on 2026-12-07 |
|---|---|
| `npm run verify` | exit 0 at `f59b541`; exit 0 again on the cleaned tree |
| `npm run verify:student` | exit 0 |
| `npm run verify:db` | 28 suites, 829 tests, 0 failures, 614 s |
| `npm run test:admin` | exit 0 |
| `npm run test:demo:uni:browser` | PASS, with the reload, fresh-guest and console checks; no orphan process |
| `npm run test:student-web:browser` | exit 0 |

## Todo

- [x] Read the stopped session's log and reconstruct its state
- [x] Verify, repair and commit the uncommitted work
- [x] Measure the Bank and the capacity on copies
- [x] Save the follow-up work as a patch
- [x] Remove merged branches, finished worktrees, temporary and old local data
- [x] Tag the tree, remove tracked history, repoint links
- [x] Write this plan; update backlog, project state and handoff
- [x] Full gate; pull request; checkpoint on issue 9

## Success Criteria

Met: the working tree is clean on one branch; every gate passes; the records describe today's state; nothing that a
later phase needs was removed; everything removed is recoverable from the tag or was a derived copy.
