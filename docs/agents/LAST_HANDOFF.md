# Handoff — pitch-day schedule re-timed and owner board

- Date/time and agent identity/role: 2026-12-08, 11:28-12:30 Asia/Bangkok. Claude Code, model Opus 5.5, effort max;
  planner for the Tuesday of the lecturer-pitch plan. Main session only: no subagent and no workflow, because the
  owner's prompt did not start with `[SUBAI]`.
- Task ID / status / accountable implementer: owner request of 2026-12-08: where the plan stands, which tasks remain,
  a very clear process for the pitch on Wednesday morning, and a visual task board with clear, realistic deadlines and
  an AI suggestion (Claude Code or Antigravity) for every task. Backlog: `OPS-104` IN_PROGRESS (owner's dry run),
  `OPS-102` BLOCKED on the owner's publish, `CONTENT-103` IN_PROGRESS (freeze report). This session is accountable
  for the schedule and the board only.
- Scope and exclusions: read-only state check; the Tuesday schedule in
  [plan.md](../../plans/261207-0302-pitch-recovery-and-cleanup/plan.md); the failure wording of
  [phase 5](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-05-release-gate-and-live-release.md) section D;
  project-state and backlog facts. Excluded: the retained Bank, every server and SSH command, the dry run and the
  publish (both the owner's), merges, runtime code and GitHub issues other than issue 8.
- Starting repository state: `main` at `d67b63d` (pull request 20 merged), clean; no `.local/publish-log.jsonl`; no
  publish process.
- Current Git reference: branch `docs/pitch-day-schedule-261208` from `d67b63d`, two documentation commits, pushed,
  pull request open against `main` and not merged. It merges after the live release is verified or rolled back:
  task 4 of the schedule merges it first if it is green.
- Files changed:
  - Schedule: `plans/261207-0302-pitch-recovery-and-cleanup/plan.md` and its
    `phase-05-release-gate-and-live-release.md`
  - State: `docs/agents/PROJECT_STATE.md`, `docs/tasks/TASK_BACKLOG.md`, `docs/agents/LAST_HANDOFF.md`
  - Outside Git (ignored): `.local/pitch-261207/pitch-day-board.html`, the owner's board
- Decisions: none new. The schedule follows the owner's approvals of 2026-12-07 in
  [decisions](../decisions/OPEN_DECISIONS.md): the Tuesday 13:00-16:00 window and the live publish as the owner's own
  command. The owner's answers of 2026-12-08, 12:11 are recorded there: the pitch is on Wednesday at 09:00, the
  run of show's spoken sentences are in Vietnamese, issue 8 is updated, and this branch is pushed with a pull request.
- Implementation or documentation outcome:
  - Where the plan stands at 11:59: phases 1 to 3 are done (six full tests since 2026-12-07 15:59; the optional
    Reading and Math batches were not run). The phase 5 gate and copy rehearsal passed at `1719bb3`, whose code equals
    `main` `d67b63d`. The dry run, the publish and the live check are pending; phase 6 has not started; phases 4 and 7
    come after the pitch.
  - Tuesday schedule: 18 tasks with time, owner, AI to use and dependencies, plus rules for the day: a clean checkout
    during the dry run and the publish, Bank copies only while the admin page is closed, documentation merges only
    after the live release, and a dry-run fix by 15:00 or a laptop-only pitch.
  - Phase 5 correction: `npm run publish:live -- --rollback` is the publish itself, with an automatic rollback when
    the health or smoke check fails after the Bank upload. It is not a restore command. The three failure outputs are
    written out from `src/local/live-publish.mjs`, lines 139-214.
  - Board: an hour-by-hour chart in three lanes (owner, Claude Code, Antigravity) with wait arrows, the live window,
    the 18:00 freeze line and the pitch line. Each task card gives its steps, its "done when" line, the AI with model,
    effort, reason, fallback and reviewer, and a prompt to paste into a new session. Four contingency cards cover a
    failed dry run, a failed or rolled-back publish, a laptop-only pitch and spent Claude usage. Statuses stay in the
    browser (localStorage key `tsa-pitch-board-v2`; statuses saved under `v1` carry over).
  - GitHub issue 8 lists the owner's acts of Tuesday and Wednesday; its checklist of 2026-12-06 is kept in a
    collapsed block.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `curl` of `/healthz` and `/student/` on https://tsa.smartnovi.tech | 2026-12-08 11:59 | 200 `{"ok":true}`; 200 | public surface only; the release name is not read from the server |
| `ls .local/publish-log.jsonl`; `pgrep -af "publish-live\|live-publish"` | 2026-12-08 11:59 | file absent; no process | |
| `git diff --stat 1719bb3 d67b63d` | 2026-12-08 12:00 | four documentation files, no code | |
| Board served on loopback, `playwright-core` 1.65.1 with Chromium, 1280×800 light and 390×844 dark | 2026-12-08 11:52-11:53 | no console error; 0 px horizontal overflow at both widths after the layout fixes; screenshots read by this session | layout and script errors only |
| Board opened as `file://` in a fresh browser profile; task 1 set to Done; page reloaded | 2026-12-08 12:01 | note "Statuses are saved in this browser only."; task 1 still Done; "1 of 18"; no console error | the owner's browser profile was not touched |
| Board re-check as `file://` in a fresh profile, after saving `v1` data with pitch time 08:30 and task 1 in progress | 2026-12-08 12:16 | pitch 09:00; task 1 still in progress; morning check Wed 08:00-08:30; pitch Wed 09:00-09:20; no console error | |
| `npm run verify` in the worktree, first commit | Node.js 24.18.0, 2026-12-08 12:05 | exit 0, 18 s (`docs:check` 0 errors, 106 markdown, 594 links, 90 tasks) | offline, contract and documentation suites only |
| `npm run verify` in the worktree, second commit | Node.js 24.18.0, 2026-12-08 | exit 0 (`docs:check` 0 errors, 106 markdown, 596 links, 90 tasks) | offline, contract and documentation suites only |

Tests not executed: the release gate of phase 5 section B (no code changed). No repository test covers the board,
which lives outside Git.
Independent review: NOT PERFORMED.

## Continuation

- Known issues / blockers: the owner's dry run (task 1) has not run. The publish needs it, and the window closes at
  16:00.
- Remaining work: tasks 1 to 18 of the Tuesday schedule in the plan.
- Recommended next action: the owner runs task 1, `npm run publish:live -- --dry-run`, at 12:30 on a clean `main`,
  then task 2 between 13:30 and 14:15.
- Ownership transfer: no file reserved. The session of task 4 merges this pull request first if it is green.
- State updates: project state (live check at 11:59, content freeze), backlog (`OPS-104`, `CONTENT-103`), plan,
  phases 5 and 6, decisions (owner answers of 2026-12-08) and issue 8, by this session.
- Recovery notes: the board is outside Git, so clearing the browser's site data resets its statuses. A private
  claude.ai copy of the board exists, but the owner does not use claude.ai and it is not kept up to date. The laptop
  fallback server `.local/pitch-261207/lecturer-rehearsal/serve.mjs` is still in place; it runs on `cp -a` copies of
  `.local/track-b` and `.local/track-b-images`. If this branch conflicts with the freeze-record branch, rebase on
  `main` and keep both texts.
