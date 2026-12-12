---
phase: 4
title: "Phase 4: Follow-up fixes off the critical path"
status: done
priority: P3
effort: "3h"
dependencies: [6]
---

# Phase 4: Follow-up fixes off the critical path

Backlog cards: WEB-104, AI-101, TEST-101. No GitHub issue yet; open one per pull request.

## Overview

The stopped session had begun three small fixes in one working copy. Its diff is saved as
`.local/pitch-261207/followups-wip-fix-intake-previews-postgres-ci.patch` (12 files; it applies cleanly on
`f59b541`). One test in it fails. None of this is needed for the pitch. On 2026-12-07 the owner decided that Codex
is not used before the pitch and that these fixes wait until after Wednesday 2026-12-09.

**Executor:** Claude Code, Sonnet 5.5, medium effort, from Thursday 2026-12-10, in a worktree
`../TSA-Platform-followups`. Reason: the work is bounded and half-written, and three small pull requests do not need
the strongest model. Fallback: Codex, if the owner allows it again after the pitch. **Reviewer:** a separate Claude
Code session on Opus 5.5 reads each pull request before the merge.

## What the patch contains

| Card | Files | State |
|---|---|---|
| WEB-104, readable maths in the admin list | `apps/candidate-web/src/screens/AdminScreen.tsx`, `src/local/admin/admin-bank.mjs`, `tests/integration/local/admin-page.test.mjs` | Written, not verified |
| AI-101, topic codes checked at intake | `tools/question-bank/validate.mjs`, five examples under `docs/question-bank/examples/valid/`, `tests/ai/question-bank-tools.test.mjs`, `tests/ai/question-inbox.test.mjs` | `npm run test:question-bank` had 1 failing test |
| TEST-101, PostgreSQL suites in CI | `.github/workflows/contracts.yml` (+43 lines) | Never run on GitHub |

## Requirements

- [ ] One branch and one pull request per card; the patch is split, not applied whole.
- [ ] Nothing of this phase is merged before the pitch: the studio imports through the validator that AI-101
      changes, and the release gate must not move.
- [ ] The rights rule for transcribed batches is a content-rights decision. It is written up for the owner, not
      changed.
- [ ] The new CI job does not gate merges until it has passed twice on GitHub.

## Implementation Steps

1. `git worktree add ../TSA-Platform-followups -b fix/admin-math-previews main`, then inside it
   `git apply --include='apps/candidate-web/*' --include='src/local/admin/*' --include='tests/integration/local/admin-page.test.mjs' <patch>`.
2. WEB-104: run `npm run verify:student`, `npm run test:admin`, `npm run test:demo:uni:browser`, `npm run verify`.
   Acceptance as on the card: no `$` or backslash command in a list preview, the list stays fast with the full Bank.
   Pull request, review, merge.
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

- [x] WEB-104 pull request merged
- [x] AI-101 intake fix merged. The rights finding remains documented under AI-101 for a separate owner decision if policy changes.
- [x] AI-101 pull request merged
- [x] TEST-101 job green twice on GitHub, then merged
- [ ] Worktree, branches and patch removed

## Success Criteria

- Each card's acceptance and verify lines in the backlog are met and the card says DONE with its commit.
- The release gate of phase 5 never waits for this phase.

## Risks

| Risk | Answer |
|---|---|
| The patch no longer applies after the release work | `git apply --3way`; the patch is small and each card is redone from its acceptance if needed |
| A follow-up change alters what the campaign produced | The intake change is tested against the batches already in the Bank (`npm run test:question-inbox`) before the merge |
