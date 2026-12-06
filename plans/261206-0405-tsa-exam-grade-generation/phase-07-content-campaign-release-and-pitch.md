---
phase: 7
title: "Phase 7: Content campaign, live release and pitch"
status: todo
priority: P1
effort: "4h agent, 3h owner, campaign runs overnight"
dependencies: [2, 3, 4, 5, 6]
---

# Phase 7: Content campaign, live release and pitch

When: Monday 20:00 to Tuesday 21:00; health check on Wednesday 07:30. Backlog cards OPS-102 and the campaign note on AI-103.
Agent recommendation: the campaign runs inside the product (writer: the strongest Claude Code model at high effort;
reviewer and second rater: Codex; Antigravity only as a third rater when its quota allows). Documentation by Claude Code
(Opus 5.5). The live operation is
the owner's.

## Overview

The new machinery is used for real: it fills the measured gaps overnight, the owner approves in one sitting, the Bank
and a release go to the live site with the publish action, and the pitch is rehearsed with numbers that were measured,
not claimed.

## Part 1: content campaign (Monday 20:00 to Tuesday 10:00)

1. Monday 20:00: on the real local demo (`npm start`), start **Fill N batches** per section with auto-publish off.
   Nothing reaches the Bank until the owner presses Publish; batches wait in their chats. Planned volume, adjusted by
   the planner to the deficits and by the subscription limits: Reading 4 passages (40 questions), Science 8 scenarios
   (40 questions), Math 6 batches (60 questions, typed and HARD first), about 16 writing runs of 15-25 minutes.
2. If the fill queue was cut in phase 3, the owner presses **Fill the biggest gap** per batch instead; fewer batches,
   same mechanism.
3. Tuesday 08:00-10:00, owner sitting: for each batch read the card (reviewer verdicts, rated level against slot, lint
   results), open the Reading passages, then Publish or Save as drafts. Publication of questions stays the owner's act.
4. Tuesday 10:00: record the after-state of the coverage panel next to the before-state of this plan.

## Part 2: live release (Tuesday 13:00-16:00, owner operation, D6)

1. Release gate at the release commit: `npm run verify`, `npm run verify:student`, `npm run verify:db`,
   `npm run test:demo:uni:browser`, `npm run test:student-web:browser`. All must pass; a failure is fixed or the change
   that caused it is left out of the release.
2. Rehearsal on a `cp -a` copy of the retained Bank in published mode: section tests and the full test are offered; one
   full test holds all six types; five tests are created without an error.
3. Owner: `ssh-add` with the deploy key, then `npm run publish:live -- --dry-run`, then the real run (button or
   command). The server's `DEMO_UNI_SOURCE_CREDIT` changes to the Vietnamese line in the same window (OPS-102).
4. After the run: `verify-public-live` passed (part of the action); the owner takes one guest full test on a phone and
   on a laptop and checks a typed answer, a drag-and-drop answer and the result page.
5. Record the release name, the commit and the result in the project state and the backlog.

## Part 3: pitch pack (Tuesday 16:00-21:00)

- Create `docs/guides/LECTURER_PITCH_RUN_OF_SHOW.md`, a ten-minute script:
  1. The problem in one minute: practice sites are static question dumps; the real test mixes six answer types and
     three thinking levels.
  2. Student view on the live URL: start as a guest, show a typed, a fill-in and a drag-and-drop question, the
     per-section clocks, the result page.
  3. Owner view on localhost: the coverage panel (what the Bank lacks), **Fill the biggest gap**, a batch card with plan
     against result, reviewer verdicts and rated levels with reasons.
  4. The difficulty decision: the rubric, two raters, the decision table, agreement with human labels (kappa and the
     confusion matrix); offer the lecturer ten questions to label as a live check.
  5. **Publish to live**, then the new question appears in a test.
  6. Honest limits and the road ahead (below).
- Create `plans/reports/` evidence page (numbers only): before and after by section, type and level; test-shaped
  passage sets; tests of stock; rater agreement; per batch the fix rounds, drops and minutes; what was cut.
- Statements the pitch must keep: unofficial and non-profit, no HUST affiliation; levels are AI-estimated against this
  project's rubric, not measured difficulty and not official scoring; type shares are a practice choice because HUST
  publishes none.
- Road ahead for the questions a lecturer will ask: measured difficulty from guest answers (the share of correct answers
  per question, exported before each restart, filling the empty `empiricalStudyId` slot), student accounts and
  progress, PostgreSQL suites in CI (TEST-101), a second human reviewer.
- Fallbacks: a screen recording of the full flow made on Tuesday evening; the local demo on the laptop if the venue
  network fails; a phone hotspot; the previous release and Bank one command away (runbook).
- Rehearse twice with a timer on Tuesday 19:00-21:00. Nothing is deployed after 18:00.

## Part 4: close the work

- Backlog cards set to DONE with commits and commands, or to READY with what remains; project state updated (served
  stock, live release, verified gates); `docs/agents/LAST_HANDOFF.md` replaced from the template.
- If Monday left time: WEB-101 (a reload during the full test returns to question 1), because it is visible in a live demo.

## Todo

- [ ] Campaign started Monday evening; batches waiting on Tuesday morning
- [ ] Owner sitting done; after-state recorded
- [ ] Release gate green at the release commit
- [ ] Copy rehearsal: six types in a full test, five tests created
- [ ] Owner's publish run passed; phone and laptop check done
- [ ] Run of show, evidence page, screen recording
- [ ] Two timed rehearsals
- [ ] Backlog, project state and handoff updated
- [ ] Wednesday 07:30: `/healthz` and one guest test

## Success criteria

- The live site serves a release with the mixed tests, and a guest full test contains all six question types.
- The evidence page shows Reading with drag-and-drop, fill-in and HARD questions where the before-state had none.
- The owner has run the whole script twice inside ten minutes.

## Risks

- The campaign yields fewer batches than planned (limits, failed reviews): the pitch shows the mechanism and the
  honest counts; the deficit view itself is the evidence that the system knows what is still missing.
- The owner's review time is the bottleneck: batches are ready before 08:00; the sitting is two hours, and unreviewed
  batches simply stay unpublished.
- A problem appears on live after 16:00: roll back code or Bank with the runbook commands and present from localhost.
