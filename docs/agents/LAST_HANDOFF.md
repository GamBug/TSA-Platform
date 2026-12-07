# Handoff — pitch recovery: audit, cleanup and new plan

- Date/time and agent identity/role: 2026-12-07, 09:45-11:00 Asia/Bangkok. Claude Code (model Claude Fable 5.2), lead
  and implementer in the main checkout. No sub-agent was used.
- Task ID / status / accountable implementer: the owner's request of 2026-12-07 (where the work stands, what is
  unfinished or broken, a new plan, removal of what is no longer needed). WEB-101 DONE, WEB-102 DONE, AI-102 and
  CONTENT-103 IN_PROGRESS, CONTENT-104 and OPS-106 BLOCKED on the owner. Implementer: this session.
- Scope and exclusions: audit, repair of the stopped Codex session's uncommitted work, cleanup, the new plan and the
  records. Excluded and not done: any write to the retained Bank, any server operation, any model call for content.
- Starting repository state: branch `feat/lecturer-pitch-campaign` at `4d135b3` (equal to `main`) with ten modified
  files and one untracked script left by a Codex session that stopped at 09:07 on its usage limit; 15 other local
  branches, two extra worktrees.
- Current Git reference: commits `fcd1585`, `04eba86`, `ccb5c45`, `f59b541` and the commits after them on
  `feat/lecturer-pitch-campaign`, in one pull request to `main`. Tag `archive/pre-cleanup-261207` (pushed) marks the
  tree before the documentation cleanup.
- Files changed:
  - Student fix: `apps/candidate-web/src/App.tsx`, `src/api/types.ts`, `src/screens/SimulationScreen.tsx`,
    `apps/practice-prototype/public/app/persistent-api.js`, `scripts/verify-uni-demo-browser.mjs`.
  - Difficulty: `src/local/difficulty-store.mjs`, `apps/candidate-web/src/api/admin.ts`,
    `tests/ai/difficulty-rating.test.mjs`.
  - New script: `scripts/verify-simulation-capacity.mjs`.
  - Records: `docs/decisions/OPEN_DECISIONS.md` (campaign authority), `docs/tasks/TASK_BACKLOG.md`,
    `docs/agents/PROJECT_STATE.md`, `docs/agents/AGENT_ONBOARDING.md`, this file, the plan folder
    `plans/261207-0302-pitch-recovery-and-cleanup`.
  - Removed: 159 tracked history files; 27 other documents had links repointed to the tag.
- Decisions: none taken by the agent. The owner's campaign authority of 2026-12-07 is recorded as given. At 10:25 the
  owner answered the plan's questions ([record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-pitch-recovery-plan--2026-12-07)): merge pull request 19; Claude Code may write reviewed
  campaign results to the retained Bank (rehearsal and backup first) and merge verified pull requests; the live
  publish stays the owner's command; Claude Code only, no Codex before the pitch; legacy retirement, backup pruning and
  withholding the 8 held Math questions are approved for after the pitch.
- Implementation or documentation outcome: the full test keeps the student's question after a reload and asks for
  the guest session before any exam request; an AI adjudication is stored with its own decision source; the capacity
  of a Bank copy can be measured by one script; the workspace holds one branch, one worktree and no stale copies; a
  seven-phase [plan](../../plans/261207-0302-pitch-recovery-and-cleanup/plan.md) carries the work to the pitch of 2026-12-09 and the cleanup after it.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run verify` | Node.js 24.18.0, 2026-12-07, at `f59b541` and on the final tree | exit 0 both times; documentation check 0 errors | none |
| `npm run verify:student` | same | exit 0 (it had failed with TS2322 before the repair) | none |
| `npm run verify:db` | PostgreSQL 18.6, 2026-12-07, at `f59b541` | 28 suites, 829 tests, 0 failures, 614 s | run before the documentation-only commits |
| `npm run test:admin` | same | exit 0 | none |
| `npm run test:demo:uni:browser` | Chromium, 2026-12-07, twice | PASS; reload returns to Reading question 7; fresh guest at 1280 and 360 px: no exam request, no console error; no orphan process | seeded demo Bank, not the retained Bank |
| `npm run test:student-web:browser` | Chromium, 2026-12-07 | exit 0 | none |
| `node --test tests/ai/difficulty-rating.test.mjs` | 2026-12-07 | 9 pass, 0 fail | none |
| `node scripts/verify-simulation-capacity.mjs` on a `cp -a` copy of the retained Bank | 2026-12-07 | 4 full tests, 400 distinct questions, bound: Science 195 | one guest, one run |
| Direct counts on a copy of the retained Bank | 2026-12-07, about 09:58 | served 985, pool 707, rated 977 | read-only audit script, not committed |
| `curl https://tsa.smartnovi.tech/healthz` | 2026-12-07, 10:02 | 200 `{"ok":true}` | release name not re-read from the server |

Tests not executed: Firefox suites, the `test:student:*` journeys of the old screens, `test:real-pool:browser`,
`test:corpus:private`, every server-side check.
Independent review: NOT PERFORMED. The Codex session's code was reviewed by this session, which then repaired it;
nobody reviewed this session's work besides the gates and CI.

## Continuation

- Known issues / blockers: the reviewed batches and the adjudications are only on copies; the pool supports 4 full
  tests, not 6 (Science); the owner's dry run has never been run; the follow-up patch has one failing test; the live
  site is one release behind. No blocker for phase 2.
- Remaining work: phases 2 to 6 before Wednesday 2026-12-09, phase 7 after it, as written in the plan.
- Recommended next action: [phase 2](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-02-land-the-campaign-results.md) in a new session. Recommended
  agent: Claude Code, Opus 5.5, high effort (the owner's choice of 2026-12-06 for the campaign; the step needs careful
  reading of two ad-hoc scripts before a Bank write). Fallback: Claude Fable 5.2 in Claude Code. Not Codex: the owner
  decided on 2026-12-07 that it is not used before the pitch. Prompt: "Execute phase 2 of
  plans/261207-0302-pitch-recovery-and-cleanup, then start phase 3 with the first Science batch." No reviewer agent is
  proposed; the phase's checks are mechanical.
- Ownership transfer: nothing is reserved. `.local/pitch-261207` holds the campaign inputs; do not delete it before
  phase 4 is done.
- State updates: backlog, project state, decisions and this handoff were updated by this session; issue 9 has the
  checkpoint and the owner's answers.
- Recovery notes: the retained Bank is closed and untouched since 07:54; `.local/track-b-backups/pre-pitch-261207`
  is the physical copy before the campaign and `before-start-sLZc86` the backup before the move. If a session dies
  in phase 2, rerun the same command: both scripts skip what is already written. Run one gate at a time; parallel
  builds caused two false failures this morning. Everything removed today is at the tag
  `archive/pre-cleanup-261207`.
