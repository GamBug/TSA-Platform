---
phase: 4
title: "Phase 4: Follow-up fixes off the critical path"
status: todo
priority: P3
effort: "3h"
dependencies: [1]
---

# Phase 4: Follow-up fixes off the critical path

Backlog cards: WEB-104, AI-101, TEST-101. No GitHub issue yet; open one per pull request.

## Overview

The stopped session had begun three small fixes in one working copy. Its diff is saved as
`.local/pitch-261207/followups-wip-fix-intake-previews-postgres-ci.patch` (12 files; it applies cleanly on
`f59b541`). One test in it fails. None of this is needed for the pitch, so it runs beside the main line and may be
cut entirely.

**Executor:** Codex (GPT-6.2 Astra, high reasoning) after its limit resets on 2026-12-07 at 14:00, in its own
worktree `../TSA-Platform-followups`; fallback: Claude Code, Sonnet 5.5, medium effort, after the pitch. Reason: the
work is bounded, already half-written by Codex, and must not share a checkout or a subscription with the campaign.
**Reviewer:** Claude Code, Opus 5.5, reads each pull request before the merge.

## What the patch contains

| Card | Files | State |
|---|---|---|
| WEB-104, readable maths in the admin list | `apps/candidate-web/src/screens/AdminScreen.tsx`, `src/local/admin/admin-bank.mjs`, `tests/integration/local/admin-page.test.mjs` | Written, not verified |
| AI-101, topic codes checked at intake | `tools/question-bank/validate.mjs`, five examples under `docs/question-bank/examples/valid/`, `tests/ai/question-bank-tools.test.mjs`, `tests/ai/question-inbox.test.mjs` | `npm run test:question-bank` had 1 failing test |
| TEST-101, PostgreSQL suites in CI | `.github/workflows/contracts.yml` (+43 lines) | Never run on GitHub |

## Requirements

- [ ] One branch and one pull request per card; the patch is split, not applied whole.
- [ ] The intake change (AI-101) is not merged before the content freeze of Tuesday 10:00: the studio imports
      through the same validator.
- [ ] The rights rule for transcribed batches is a content-rights decision. It is written up for the owner, not
      changed.
- [ ] The new CI job does not gate merges until it has passed twice on GitHub.

## Implementation Steps

1. `git worktree add ../TSA-Platform-followups -b fix/admin-math-previews main`, then inside it
   `git apply --include='apps/candidate-web/*' --include='src/local/admin/*' --include='tests/integration/local/admin-page.test.mjs' <patch>`.
2. WEB-104: run `npm run verify:student`, `npm run test:admin`, `npm run test:demo:uni:browser`, `npm run verify`.
   Acceptance as on the card: no `$` or backslash command in a list preview, the list stays fast with the full Bank.
   Pull request, review, merge. This one may merge before the release if it is green before Tuesday 10:00.
3. AI-101 on branch `fix/intake-topic-codes`: apply the validator, example and test files. Find the failing test
   first (`node --experimental-strip-types --test tests/ai/question-bank-tools.test.mjs`), decide whether the test or
   the validator is wrong from the card's acceptance, fix the cause. Confirm or disprove the rights finding with a
   test; if confirmed, write it as an owner question on the backlog card (a new PROPOSED record in
   `docs/decisions/OPEN_DECISIONS.md` would change the count of proposed ADRs that the documentation check pins).
   Gate: `npm run test:question-bank`, `npm run test:question-inbox`, `npm run test:admin`, `npm run verify`.
4. TEST-101 on branch `ci/postgres-suites`: apply the workflow change. First answer the card's question: does the
   PostgreSQL 18.6 pin apply to the suites or only to the launcher? Push, read the run, record its duration. Keep the
   job out of the required checks until two runs passed.
5. Remove the worktree and the branch after each merge; delete the patch file when all three cards are DONE.

## Todo

- [ ] WEB-104 pull request merged
- [ ] AI-101 failing test explained and fixed; rights finding answered
- [ ] AI-101 pull request merged (after the freeze)
- [ ] TEST-101 job green twice on GitHub, then merged
- [ ] Worktree, branches and patch removed

## Success Criteria

- Each card's acceptance and verify lines in the backlog are met and the card says DONE with its commit.
- The release gate of phase 5 never waits for this phase.

## Risks

| Risk | Answer |
|---|---|
| A follow-up merge lands between the gate and the release | Nothing merges to `main` between Tuesday 10:00 and the end of the release window |
| Two agents in one checkout | Codex works only in its worktree; it starts no launcher on the ports the campaign uses |
