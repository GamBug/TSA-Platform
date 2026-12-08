# Handoff — live checks and content freeze record

- Date/time and agent identity/role: 2026-12-08, 13:15-13:30 Asia/Bangkok. Claude Code, model Sonnet 5.5, medium
  effort; task 4 of the plan's Tuesday schedule. Main session only, no subagent.
- Task ID / status / accountable implementer: `OPS-102`, `OPS-104` and `CONTENT-103` DONE; `OPS-105` READY.
- Scope and exclusions: live checks from outside, capacity and counts at the freeze, freeze report, records, GitHub
  issues 2 and 9, pull requests. Excluded: writes to `.local/track-b`, every server and SSH command, runtime code.
- Starting repository state: `main` at `d67b63d`, clean; pull request 21 open and green.
- Current Git reference: pull request 21 merged as `81a814e`; this record is on branch
  `docs/pitch-day-freeze-record-261208`, merged by pull request when both CI jobs are green.
- Files changed: `plans/reports/content-campaign-261208-1318-at-freeze.md` (new), `docs/agents/PROJECT_STATE.md`,
  `docs/tasks/TASK_BACKLOG.md`, the plan's `plan.md`, phase 3 and phase 5 files, this handoff.
- Decisions: none new.
- Implementation or documentation outcome:
  - The owner ran the publish with `--rollback`. That flag publishes and rolls back only when the final checks fail.
    The log says `published`, so `demo-261208-rc1` is live and nothing was rolled back. To restore the previous release
    use the manual commands of the [runbook](../guides/PUBLIC_DEMO_RUNBOOK.md#rollback), not this flag.
  - Six full tests on the frozen Bank; numbers in the freeze report.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `curl -s https://tsa.smartnovi.tech/healthz` | 2026-12-08 13:16 | 200 `{"ok":true}` | |
| `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` | 2026-12-08 13:16 | exit 0, 17 checks PASS, p95 8203 ms | no load test; no submission of a full test |
| Last line of `.local/publish-log.jsonl` | 2026-12-08 | `demo-261208-rc1`, commit `d67b63d`, counts 570/240/245, `published` | release not re-read from the server |
| `curl` of `/local/demo-notice` | 2026-12-08 | `contentMode` `PUBLISHED`, Vietnamese credit | |
| `node scripts/verify-simulation-capacity.mjs .local/track-b .local/pitch-261207/capacity-at-freeze` | Node.js 24.18.0, PostgreSQL 18, 2026-12-08, Bank closed | exit 0: upper bound 6, 6 forms, 600 unique questions and versions, 68 bundles, 68 passages | run on the script's own copy |
| Counts on one `cp -a` copy (snapshot reader and latest ratings) | 2026-12-08 | numbers in the freeze report; copy deleted; `.local/track-b/postmaster.pid` absent | the counting script was temporary |
| `npm run verify` | Node.js 24.18.0, 2026-12-08, on this branch | exit 0 before the commit | offline, contract and documentation suites only |

Tests not executed: database and browser suites (documentation only; the release gate passed at `1719bb3`).
Independent review: NOT PERFORMED.

## Continuation

- Known issues / blockers: the owner's check (task 3) passed, so no rollback condition applies. It reported a start of
  about 15 seconds and a cramped layout; this session also found TeX source in 15 Science questions. Pull request 23
  fixes layout and formulas; the owner approved merging and publishing it (13:59). All seven gate commands passed at `3abd936`. To release it, the owner runs the publish before 16:00 (it clears guest attempts); the full copy rehearsal was not repeated.
- Remaining work: the second publish and its live check, then schedule tasks 5 to 18 in the
  [plan](../../plans/261207-0302-pitch-recovery-and-cleanup/plan.md). No code or Bank change after Tuesday 18:00.
- Recommended next action: the owner publishes and the live checks are rerun, then task 7 (evidence page) in a new session. Recommended agent:
  Claude Code, Opus 5.5, high effort, because every number on the page must trace to a command. Fallback: Antigravity,
  Gemini 4 Hydrogen, XHigh. Reviewer (proposed, task 10): Antigravity, Gemini 4 Hydrogen, High, read-only.
- Ownership transfer: nothing reserved. The admin page may be opened.
- State updates: project state, backlog, plan phases 3 and 5, issues 2 (closed) and 9 (checkpoint), by this session.
- Recovery notes: `.local/pitch-261207/capacity-at-freeze` keeps the capacity witness and its private Bank copy. The
  laptop fallback `.local/pitch-261207/lecturer-rehearsal/serve.mjs` is unchanged.
