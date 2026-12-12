---
title: "Lecturer pitch recovery: land the campaign, release, pitch, then retire legacy"
description: "Finish the lecturer pitch of 2026-12-09 after the Codex campaign stopped on its usage limit, from a cleaned workspace."
status: done
priority: P1
effort: "about 14h agent work and 3h owner time before the pitch; phase 7 afterwards"
issue: 9
branch: feat/lecturer-pitch-campaign
tags: [feature, infra, docs, critical]
blockedBy: []
blocks: []
created: 2026-12-07
---

# Lecturer pitch recovery: land the campaign, release, pitch, then retire legacy

## Overview

The plan of 2026-12-06 finished its build phases (difficulty engine, gap-planned generation, thinking-demand quality,
one test pool, one-action publish). Its last phase, the content campaign, the live release and the pitch pack, was
handed to a Codex session on 2026-12-07 at 07:48. That session reached 98% of its five-hour limit at 09:07 and stopped
in the middle of the work, with nothing committed and nothing recorded. This plan replaces the plan of 2026-12-06. It
starts from the state verified on 2026-12-07 at 10:00, lands what the stopped session produced, and carries the work to
the pitch on Wednesday 2026-12-09 (morning). All times are Asia/Bangkok.

The removed plan, the review records and the other history deleted on 2026-12-07 stay readable at the Git tag
`archive/pre-cleanup-261207`. Owner decisions D1-D7 and ADR-010 remain in
[decisions](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06).

## Where the work stands (verified 2026-12-07, 10:00)

| Work item | State | Evidence |
|---|---|---|
| Difficulty engine (AI-102) | Built and merged; 977 of 985 served questions rated on the retained Bank. 16 blind adjudications exist only on a copy (985 of 985 there) | Bank copy audit of 2026-12-07; `.local/pitch-261207/assessment/copy-report.json` |
| Gap-planned generation (AI-103), thinking-demand quality (AI-104) | Done and merged on 2026-12-06 | Pull requests 13 and 14 |
| One test pool (CONTENT-102) | Done. 18 more corpus Math questions moved into the pool on 2026-12-07 at 07:54; 8 were held back | Pool Math 382, Reading 130, Science 195; backup `before-start-sLZc86` |
| Per-test 4:3:3 shaping (EXAM-102) | Not built; recorded no-go for the live site. It needs a migration and its own ADR | Issue 5 |
| One-action publish (OPS-104) | Built and merged; the owner's dry run has never been run | Pull request 15 |
| Student fixes (WEB-101, WEB-102) | Written by the Codex session, left uncommitted with a type error; repaired, tested and committed on 2026-12-07; both cards are DONE | Commit `fcd1585`; both browser journeys pass |
| Content campaign | 3 batches (30 questions: Math, Reading, Science) written by Claude Opus, reviewed by Gemini 4 Hydrogen and rated; published only on copies | `.local/pitch-261207/promotion-rehearsal.log` |
| Stock for different full tests | 4 full tests without a repeated question; Science (195 questions) is the limit; the target is 6 | `scripts/verify-simulation-capacity.mjs` on a copy: 4 forms, 400 distinct questions |
| Follow-up fixes (WEB-104, AI-101, TEST-101) | Half-written in a throwaway clone under `/tmp`; one test failed; saved as a patch | `.local/pitch-261207/followups-wip-fix-intake-previews-postgres-ci.patch` |
| Live site | Healthy, still on release `demo-261125-rc1` (choice-only tests, English credit line) | `/healthz` 200 on 2026-12-07 at 10:02 |
| Pitch pack | Not started | no run of show, no evidence sheet |

## What needed repair

| Finding | Status |
|---|---|
| `SimulationScreen.tsx` did not compile (`load` returned a value where `Promise<void>` was required), so `npm run verify:student` failed | Fixed in `fcd1585` |
| The new decision source for AI adjudications had no test | Test added in `04eba86` |
| The Codex session's failed `npm run verify` (09:06) and failed browser journey (09:05) | Not defects: two builds and a second PostgreSQL ran at the same time. Both pass when run alone |
| Follow-up patch: `tests/ai/question-bank-tools.test.mjs` fails | Open, phase 4 |
| The campaign's Math batch was planned EASY-first and rated EASY 1, MEDIUM 7, HARD 2 | Open, phase 3 |
| Project state, backlog, handoff and issue 9 described the state of 2026-12-06 | Rewritten in phase 1 |
| 15 local and 9 remote merged branches, 2 finished worktrees, 2.7 GB of old local copies, 159 tracked history files | Removed in phase 1 |
| The guest-start check did not assert zero console errors, which the card requires | Assertion added in phase 1 |

## Phases

| # | Phase | When | Status |
|---|-------|------|--------|
| 1 | [Recover the stalled campaign and clean the workspace](./phase-01-start.md) | Mon 12-07, 09:45-11:30 | Done |
| 2 | [Land the campaign results in the retained Bank](./phase-02-land-the-campaign-results.md) | Mon 12-07, 10:49 | Done. The Bank changes are recorded and GitHub issue 2 is closed. |
| 3 | [Fill the pool to six full tests](./phase-03-fill-the-pool-to-six-full-tests.md) | Mon 11:16 to Tue 10:00 | Must done: 6 full tests on Mon 15:59; the optional Reading and Math batches were not run; [freeze report](../reports/content-campaign-261208-1318-at-freeze.md) written |
| 4 | [Follow-up fixes off the critical path](./phase-04-follow-up-fixes-off-the-critical-path.md) | After the pitch (owner, 2026-12-07) | Done. See WEB-104, AI-101 and TEST-101 in the backlog. |
| 5 | [Release gate and live release](./phase-05-release-gate-and-live-release.md) | Gate and rehearsal Mon 17:07-17:47; Tue 12:30-15:15 | Done: published, checked from outside and by the owner on Tue; the layout and formula fix is live as `demo-261208-rc2` (14:29) |
| 6 | [Pitch pack, rehearsal and close](./phase-06-pitch-pack-rehearsal-and-close.md) | Tue 14:45-21:00; Wed 08:00-09:20 | Closed on 2026-12-10 under OPS-105. |
| 7 | [After the pitch: retire legacy](./phase-07-after-the-pitch-retire-legacy.md) | From Thu 12-10 | Done. Legacy retirement merged on 2026-12-11. |

## Tuesday schedule, re-timed on 2026-12-08 at 11:55

Re-timed from the state verified at 11:59. The retained Bank is frozen as it was on Monday at 15:55 (six full tests).
The release gate and the copy rehearsal of phase 5 passed on Monday at `1719bb3`, which has the same code as `main`
`d67b63d`. The live site still serves `demo-261125-rc1`, and the owner's dry run has not run (no
`.local/publish-log.jsonl`). The owner follows the day on a local board, `.local/pitch-261207/pitch-day-board.html`
(not in Git; its statuses stay in the browser), which gives every task its steps, its "done when" line and a prompt
for a new session. This table supersedes the times written in phases 5 and 6.

Owner answers of 2026-12-08, 12:11 ([decisions](../../docs/decisions/OPEN_DECISIONS.md)): the pitch is on Wednesday at
09:00; the sentences of the run of show are spoken in Vietnamese; GitHub issue 8 is brought up to date; this schedule
is pushed with a pull request that merges after the live release.

| # | When | Who | Task | AI to use | Waits for |
|---|---|---|---|---|---|
| 1 | 12:30-13:00 | Owner | Dry run: `npm run publish:live -- --dry-run` | None; on failure Claude Code, Opus 5.5, high | |
| 2 | 13:30-14:15 | Owner | Live publish: credit line in `/etc/tsa/demo.env`, then `npm run publish:live -- --rollback` | None | 1 |
| 3 | 14:15-14:45 | Owner | Live check on a phone and a laptop | None | 2 |
| 4 | 14:15-15:15 | Claude Code | Live checks and freeze record: capacity at the freeze, report, backlog, issue 2 closed | Sonnet 5.5, medium | 2 |
| 5 | 14:45-15:30 | Antigravity | Lecturer questions with honest answers, read-only | Gemini 4 Hydrogen, High | |
| 6 | 15:15-16:00 | Owner | Pick and read the batch shown on the admin page | None | 4 |
| 7 | 15:15-16:00 | Claude Code | Evidence page | Opus 5.5, high | 4 |
| 8 | 16:00-17:00 | Claude Code | Run of show, in the session of task 7 | Opus 5.5, high | 5, 6, 7 |
| 9 | 17:00-17:40 | Owner | Fallback recording | None | 3, 8 |
| 10 | 17:00-17:30 | Antigravity | Independent review of the pitch pack, read-only | Gemini 4 Hydrogen, High | 8 |
| 11 | 17:30-18:00 | Claude Code | Apply the review and merge | Opus 5.5, medium | 10 |
| 12 | 19:00-19:30 | Owner | Rehearsal 1, timed | None | 11 |
| 13 | 19:30-20:00 | Claude Code | Tune the run of show | Opus 5.5, medium | 12 |
| 14 | 20:00-20:30 | Owner | Rehearsal 2, ten minutes at most | None | 13 |
| 15 | 20:30-21:00 | Owner | Charge and pack the devices, test the hotspot | None | 14 |
| 16 | Wed 08:00-08:30 | Owner | Morning check: `/healthz`, one guest full test, admin page open | None | 15 |
| 17 | Wed 09:00 | Owner | Pitch, spoken in Vietnamese from the run of show | None | 16 |
| 18 | Wed 10:30-11:30 | Claude Code | Record the outcome (phase 6, step 7) | Sonnet 5.5, medium | 17 |

Rules for the day:

- While the dry run and the publish run, the main checkout stays clean on `main` (the command refuses any untracked
  file) and no build, test or Bank copy runs beside them.
- An agent copies the retained Bank only while the admin page is closed; the owner opens it after task 4 says the
  copies are deleted.
- Documentation pull requests merge only after the live release is verified or rolled back.
- `npm run publish:live -- --rollback` is the publish itself, with an automatic rollback when its health or smoke check
  fails after the Bank upload (`src/local/live-publish.mjs`). It is not a restore command: run afterwards, it starts a
  new publish.
- A failed dry run goes to Claude Code (Opus 5.5, high) and must be fixed by 15:00, or the pitch runs on the laptop
  (phase 5, section F). If the Claude usage runs out, Antigravity (Gemini 4 Hydrogen, XHigh) takes the same prompts and
  the owner merges.

## Checkpoints

| When | Go or no-go |
|---|---|
| Mon 14:00 | Pull request of phase 1 merged; the 30 questions and the 16 adjudications are in the retained Bank |
| Mon 18:00 | At least 2 more Science batches reviewed; usage of the Claude and Antigravity subscriptions checked |
| Mon evening | Owner: `ssh-add`, then `npm run publish:live -- --dry-run` passes |
| Tue 10:00 | Content freeze: only batches already in the retained Bank go into the release; capacity measured |
| Tue 12:30 | Release gate green at the release commit; rehearsal on a copy in public mode passed |
| Tue 16:00 | Release and Bank on the live site and verified, or rolled back |
| Tue 18:00 | Freeze: no code or Bank change afterwards; rehearsals 19:00-21:00 |
| Wed 07:30 | `/healthz` and one guest test |

## Cut lines

- **Must:** phase 2, the Science batches of phase 3, phase 5, the run of show and the evidence sheet of phase 6.
- **Should:** the Reading and Math batches of phase 3, the fallback recording.
- **After the pitch:** phase 4, phase 7, per-test shaping (EXAM-102).

The pitch states the capacity that was measured, whatever it is. Reaching fewer than six full tests is reported, not
hidden.

## Owner decisions this plan needs

All five were answered by the owner on 2026-12-07 at 10:25 ([record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-for-the-pitch-recovery-plan--2026-12-07)).

| # | Decision | Owner's answer |
|---|---|---|
| 1 | Does the campaign authority of 2026-12-07, which names GPT-6.2 Astra in Codex, also cover Claude Code sessions that execute this plan? | Yes, for publishing reviewed batches to the retained Bank, applying the AI adjudications (each after a matching rehearsal on a copy and a backup) and merging verified pull requests. The live publish stays the owner's own command |
| 2 | Does the Codex session resume after its limit resets at 14:00? | No. Claude Code only; Codex is not used before the pitch, and the follow-up fixes of phase 4 wait until after Wednesday |
| 3 | The 8 corpus Math questions held back from the pool | Withhold them after the pitch, by a rehearsed command with a backup, without changing a key (CONTENT-104) |
| 4 | Go-ahead for phase 7: deleting the legacy student screens, their suites, the legacy guides and the remaining history documents | Approved for after the pitch; a route or contract removal still needs its own ADR |
| 5 | Pruning `.local/track-b-backups` (2.1 GB, about 110 backups since 2026-11-15) | Approved for after the pitch: keep the backups since 2026-12-06 and the newest physical copy before them |

A decision that comes up later is asked, not assumed.

## Roles and AI budget

| Role | Tool and model | Note |
|---|---|---|
| Lead, implementer of phases 2, 3, 5 and 6 | Claude Code, Opus 5.5 at high effort (owner decision of 2026-12-06), one session per checkpoint | Shares the Claude subscription with the studio's writer and rater A |
| Writer in the studio | Claude Opus, high effort | Batch B of 2026-12-06 showed Gemini writes weaker passages |
| Reviewer and rater B | Gemini 4 Hydrogen in Antigravity | Independent of the writer |
| Rater A, adjudicator | Claude Sonnet; Claude Opus | The model behind every verdict is recorded |
| Phase 4, after the pitch | Claude Code, Sonnet 5.5, medium effort; reviewed by an Opus session | Codex is not used before the pitch (owner, 2026-12-07) |

Rules carried over from the plan of 2026-12-06: one branch and one pull request per block; `npm run verify` before every
commit; a pull request is merged with a merge commit when both CI jobs are green and the database and browser suites it
names passed locally; every write to the retained Bank follows a rehearsal on a `cp -a` copy with the same result, and
the command's backup; a checkpoint comment goes on issue 9 at every stop; no paid API; nothing in `.local`, no question
text and no gold label is committed.

## Success criteria

- [ ] The retained Bank holds the reviewed campaign batches and every served question has a stored rating.
- [ ] Capacity is measured on a copy of the release Bank and stated in the evidence sheet (target: 6 full tests).
- [ ] `npm run verify`, `verify:student`, `verify:db`, `test:demo:uni:browser` and `test:student-web:browser` pass at the release commit.
- [ ] The live site serves the new release; a guest full test shows typed, fill-in and drag-and-drop questions; the credit line is Vietnamese.
- [ ] The run of show and the evidence sheet exist; two timed rehearsals are done.
- [ ] Backlog, project state, handoff and issue 9 describe the final state; no process, worktree or branch is left over.

## Top risks

| Risk | Mitigation |
|---|---|
| A subscription limit stops the campaign again | Science first (it sets the capacity); the session ledger makes every batch resumable; the content freeze fixes what ships |
| The promotion scripts are ad-hoc and write to the retained Bank | Read them before use; fresh rehearsal on a copy; one batch at a time; they skip what is already published or rated; backups before each write |
| The first real publish happens inside the Tuesday window | The dry run on Monday proves everything except the switch; rollback commands are printed and documented |
| A late merge breaks the release gate | Phase 4 merges only what is green before Tue 10:00; the gate runs at the exact release commit |
| The owner is the only human | Decisions are collected in one table; the owner's acts are three short ones: answer, dry run, publish |

## Red Team Review

Done inline by the planning session on 2026-12-07 (sub-agents are off without the `[SUBAI]` tag), against the code and
the files the plan names.

| # | Lens | Finding | Evidence | Disposition |
|---|---|---|---|---|
| 1 | Assumption | The authority of 2026-12-07 was given to Codex by name; this plan cannot assume it | `docs/decisions/OPEN_DECISIONS.md` | Accepted and resolved: the owner extended it to Claude Code on 2026-12-07 (decision 1) |
| 2 | Failure | `promote.mjs` publishes a batch and then appends its ratings; a stop in between leaves a published batch without ratings | `.local/pitch-261207/promote.mjs` (publish, then `appendDifficultyRating`) | Accepted: a rerun skips published batches and adds only missing ratings; phase 2 verifies the rating count after each batch |
| 3 | Failure | Six full tests need 240 Science questions; the Bank has 195 and one reviewed batch of 10 | Capacity run: `upperBound` 4, Science 195 | Accepted: phase 3 writes Science first and reports the measured capacity |
| 4 | Scope | The follow-up patch changes the question validator, which the studio's import uses | Patch touches `tools/question-bank/validate.mjs` | Accepted: all of phase 4 runs after the pitch |
| 5 | Security | A real publish needs a terminal and a typed phrase, so an agent cannot run it unattended | `scripts/publish-live.mjs:11` | Accepted: phase 5 keeps the publish as the owner's command |
| 6 | Failure | A Bank uploaded under older code can need migrations the code lacks | Plan of 2026-12-06, phase 6 | Rejected as a new risk: `publish:live` releases the code before the Bank |
| 7 | Scope | Deleting history breaks links in closed GitHub issues | Issues 2 to 6 link the removed plan | Accepted: tag `archive/pre-cleanup-261207`; open issues 7, 8 and 9 get the new links |

### Whole-Plan Consistency Sweep

Numbers used in every phase: served 985 (Math 560, Reading 230, Science 195); pool Math 382, Reading 130, Science 195;
rated 977; campaign batches 3 x 10; adjudications 16, of which 8 are for served versions; capacity 4. After phase 2 the
expected values are served 1015 (570, 240, 205), pool 392, 140, 205, rated 1015 and capacity 5. No phase contradicts
these.

## Validation Log

### Session 1 — 2026-12-07

**Trigger:** plan creation after the audit. **Questions asked:** 4, covering the merge of pull request 19 and the five
owner decisions above.

1. **Merge pull request 19 now?** Options: merge now (recommended), the owner merges, not yet. **Answer:** merge now.
2. **Does the campaign authority cover Claude Code?** Options: Bank writes and merges (recommended), the same full
   authority including the live steps, ask before each write. **Answer:** Bank writes and merges; the live publish
   stays the owner's command. **Impact:** phase 2 is unblocked.
3. **Who runs the work until the pitch?** Options: Claude leads with Codex on side work (recommended), Claude Code
   only, Codex resumes. **Answer:** Claude Code only. **Impact:** phase 4 moved after the pitch; its executor changed.
4. **Which after-pitch items are approved now?** Options (several allowed): retire legacy code and documents, prune
   old Bank backups, withhold the 8 held Math questions. **Answer:** all three. **Impact:** WEB-105, OPS-106 and
   CONTENT-104 are no longer blocked on the owner; they wait only for the pitch.

#### Verification Results

- Tier: Full (7 phases). Claims checked against the tree and a Bank copy: 31. Verified: 31. Failed: 0. Unverified: 0.
- Checked by command: the six gates of phase 1, the Bank counts and coverage cells, the capacity run, the clean
  application of the follow-up patch, the live health check, the merged state of every deleted branch.

<!-- slug: pitch-recovery-and-cleanup -->
