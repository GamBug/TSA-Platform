---
phase: 6
title: "Phase 6: Pitch pack, rehearsal and close"
status: done
priority: P1
effort: "3h agent, 2h owner"
dependencies: [5]
---

# Phase 6: Pitch pack, rehearsal and close

Backlog card: OPS-105. GitHub issues 7 and 9.

## Overview

The owner presents to lecturers on Wednesday 2026-12-09 at 09:00 (owner, 2026-12-08). This phase produces what the owner holds in
the room: a ten-minute run of show, one page of measured numbers, a recorded fallback, and two timed rehearsals. It
ends with the Wednesday check and the records after the pitch.

**Executor:** Claude Code, Opus 5.5, high effort, for the two documents; the owner for the recording and the
rehearsals. No sub-agent, no paid tool.

## Requirements

- [ ] Every number on the evidence page comes from a command run on the release commit or on a copy of the release
      Bank, and the page names that command. No question text, no gold label, no host detail.
- [ ] The pitch says, in these words or closer ones: the site is unofficial and non-profit; it has no affiliation
      with HUST; scores are counts of correct answers, not official TSA scores; difficulty levels are estimates by AI
      raters, checked against 45 expert-style labels; new AI-written questions passed an independent AI review, and
      the owner has not read every one.
- [ ] What is not built is said plainly: tests are not yet shaped 4:3:3 by level; 833 older questions have no
      explanation; accounts are guests only.

## Implementation Steps

1. **Evidence page** `plans/reports/pitch-evidence-261208-<hhmm>.md` (re-timed to Tuesday 15:15-16:00). One table per line of
   argument:
   - Stock: served questions per section and per type; share with a rating; levels per section.
   - Tests: full tests without a repeated question (capacity at the freeze); the six question types in one drawn
     test.
   - Difficulty engine: agreement with the 45 gold labels (exact matches, EASY-HARD confusions, quadratic-weighted
     kappa); the outside rater's result from `plans/reports/jev-difficulty-rater-261206-2155.md`.
   - Generation: batches written, review pass rate, lint findings, twins, rated levels against the plan; the
     thinking-demand figures from `plans/reports/thinking-quality-261206-1955-real-batches.md`.
   - Engineering: suites and tests passing at the release commit, live check result, time to start a test.
   - Limits: the three "not built" points and the measured gaps of the campaign report.
2. **Run of show** `docs/guides/LECTURER_PITCH_RUN_OF_SHOW.md` (re-timed to Tuesday 16:00-17:00), linked from the README's guide
   list. Ten minutes, minute by minute: the claim (1 min), a guest full test on the phone with the three new answer
   types (3 min), the admin page on the laptop: coverage tab, one gap-planned batch with its review and ratings
   (3 min), the evidence page (2 min), what is asked of the lecturers (1 min). For each step: what is on screen, the
   sentence to say, what to do if it fails. Sections: before the room (08:00 check, warm start, tabs to open),
   questions to expect with honest answers, the laptop-only branch when the live site is down. The sentences to say
   and the answers to expected questions are in Vietnamese (owner, 2026-12-08: the owner and the lecturers are
   Vietnamese); headings, stage directions and timings stay in English.
3. **Fallback recording** (owner, re-timed to Tuesday 17:00-17:40): a screen recording of the same path on the live site, phone
   and laptop, kept outside the repository.
4. **Freeze** at 18:00: last commit, last push, pull request merged. After it only documents of this phase change.
5. **Two timed rehearsals** (owner, Tuesday 19:00-21:00) with a timer. After each: what ran over, which sentence was
   unclear; the lead adjusts the run of show. Target: 10 minutes or less on the second.
6. **Wednesday 08:00-08:30:** `curl -s https://tsa.smartnovi.tech/healthz`; one guest full test started and submitted on
   the phone; laptop charged, recording at hand, admin page open on the local launcher.
7. **After the pitch** (same day): write the lecturers' questions, objections and requests into the handoff; update
   the backlog (new cards for what was asked), the project state and the memory notes; close issues 7, 8 and 9 and
   the milestone; set this plan's phases 1 to 6 to done; write the journal entry.

## Todo

- [x] Evidence page written, every number traceable to a command ([page](../reports/pitch-evidence-261208-1340.md))
- [x] Run of show written and linked
- [x] Fallback recording made (owner pitch prep; kept outside repository)
- [x] Freeze at 18:00 respected
- [x] Rehearsal 1 timed
- [x] Rehearsal 2 timed, 10 minutes or less
- [x] Wednesday 08:00 check passed
- [x] Pitch outcome recorded; issues and milestone closed

## Success Criteria

- The owner can give the pitch from the run of show alone, with the live site, and with the laptop only.
- No statement in the pitch pack goes beyond what was measured; every required statement is present.
- `npm run verify` passes with the new guide and report in the tree.

## Risks

| Risk | Answer |
|---|---|
| A lecturer asks whether the levels are valid | Show the agreement table and say that 45 labels are a small sample and that a lecturer review is the next step being asked for |
| The network in the room fails | The laptop-only branch and the recording |
| A new question shown live has a flaw | Choose the demonstrated batch on Tuesday and read its questions before the rehearsal; report any flaw as a Bank correction after the pitch |
