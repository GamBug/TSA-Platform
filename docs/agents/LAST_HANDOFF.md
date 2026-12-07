# Handoff — phase 5 release gate and public-Bank copy rehearsal

- Date/time and agent identity/role: 2026-12-07, 17:07-17:47 Asia/Bangkok. Antigravity (model Gemini 4 Hydrogen,
  XHigh reasoning), executor for phase 5 sections B and C on `docs/science-campaign-261207`. No subagent used.
- Task ID / status / accountable implementer: owner request ("Do task 6,7", corresponding to
  [phase 5](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-05-release-gate-and-live-release.md) sections B and
  C; `OPS-104` IN_PROGRESS pending owner dry run, `OPS-102` BLOCKED on owner live publish). Accountable session: this
  session.
- Scope and exclusions: sequential execution of the 7 release gate commands (section B) and copy rehearsal via
  `.local/pitch-261207/lecturer-rehearsal/serve.mjs` at 1280 px and 360 px (section C), followed by cleanup and doc
  updates (`PROJECT_STATE.md`, `TASK_BACKLOG.md`, `phase-05-release-gate-and-live-release.md`, `LAST_HANDOFF.md`).
  Excluded: writes to `.local/track-b`, modifying runtime/UI/rehearsal scripts, pushing, merging PR #20, or running
  server/SSH commands (`publish:live` remains the owner's own command).
- Starting repository state: branch `docs/science-campaign-261207` at `1719bb3` (clean working tree; PR #20 open
  against `main` `1df415e`, differing only in 5 documentation files; GitHub CI green on both `1df415e` and `1719bb3`).
- Current Git reference: branch `docs/science-campaign-261207`, local documentation update commit created after final
  `npm run verify` (not pushed or merged).
- Files changed:
  - Baseline and status records: `docs/agents/PROJECT_STATE.md`, `docs/tasks/TASK_BACKLOG.md`,
    `docs/agents/LAST_HANDOFF.md`
  - Phase checklist: `plans/261207-0302-pitch-recovery-and-cleanup/phase-05-release-gate-and-live-release.md`
- Decisions: none taken; followed existing 2026-12-07 owner approvals in
  [OPEN_DECISIONS.md](../decisions/OPEN_DECISIONS.md).
- Implementation or documentation outcome:
  - All 7 release gate commands of phase 5 section B passed sequentially at `1719bb3` (code identical to `main`
    `1df415e`).
  - Rehearsal on a `cp -a` copy of `.local/track-b` and `.local/track-b-images` via
    `.local/pitch-261207/lecturer-rehearsal/serve.mjs` (`mode: "PUBLISHED"`, port `4467`) printed
    `{"mode":"PUBLISHED","stock":{"MATH":570,"READING":240,"SCIENCE":245},"capacity":6}` and passed guest browser
    journeys at `1280×900` and `360×800`.
  - All 84 rows in `tsa.asset_versions` on the Bank copy verified readable from the `.local/track-b-images` copy via
    `createLocalImageStore`.
  - Rehearsal server stopped cleanly via `SIGINT` (`temporary-password` removed), port `4467` verified free, copies
    deleted (`serve.mjs` retained), `.local/track-b/postmaster.pid` absent.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run verify` | Node.js 24.18.0, 2026-12-07, at `1719bb3` | exit 0, `18.9s` (`docs:check` 0 errors, 106 markdown, 591 links, 90 tasks) | offline + contract + doc suites only |
| `npm run verify:student` | Node.js 24.18.0, 2026-12-07, at `1719bb3` | exit 0, `5.4s` (typecheck, build, 8/8 tests) | student unit/build checks only |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db` | Node.js 24.18.0, PostgreSQL 18.6, 2026-12-07, at `1719bb3` | exit 0, `9m 31s` (`570.8s`; 28/28 suites PASS, 829 passed, 0 failed) | disposable PG clusters only |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | Node.js 24.18.0, PostgreSQL 18.6, 2026-12-07, at `1719bb3` | exit 0, `18.3s` (24/24 passed) | disposable PG cluster |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | Node.js 24.18.0, PostgreSQL 18.6, 2026-12-07, at `1719bb3` | exit 0, `29.9s` (15/15 passed) | simulated loopback proxy (`publicOrigin`) |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Node.js 24.18.0, PostgreSQL 18.6, Chromium, 2026-12-07, at `1719bb3` | exit 0, `67.3s` (`status: "PASS"`, `orphans: []`, `leftovers: []`, `listening: false`) | synthetic `REHEARSAL` stock |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:browser` | Node.js 24.18.0, PostgreSQL 18.6, Playwright Chromium, 2026-12-07, at `1719bb3` | exit 0, `78.4s` (`status: "PASS"`) | synthetic `REHEARSAL` stock |
| Browser rehearsal on `node .local/pitch-261207/lecturer-rehearsal/serve.mjs` (`1280×900` & `360×800`) | Node.js 24.18.0, PostgreSQL 18.6, Playwright Chromium, 2026-12-07, on `cp -a` copies of `.local/track-b` and `.local/track-b-images` | exit 0: `/local/demo-notice` `contentMode: "PUBLISHED"`, Vietnamese credit line; 3 section tests (`MATH` 40, `READING` 20 with passage, `SCIENCE` 40) at both 1280 px and 360 px; 5 consecutive full-test starts delivered 500 unique slots & 500 unique question fingerprints; run 1 exercised `NUMERIC_RESPONSE`, `CLOZE`, `MATCHING` (drag-and-drop), `CHOICE`, `TRUE_FALSE_GROUP`, Reading Q7 reload (question & `Đã lưu` restored), Science Q1, Math return, result `2/100`; 360 px full test reloaded Math Q1 and submitted `0/100`; 0 pre-submission leaks, 0 console/HTTP errors, 0 horizontal overflow | `serve.mjs` omits `publicOrigin` (runs `mode: "PUBLISHED"` on loopback `http://127.0.0.1:4467`, where `/healthz` is 404 and the local `Quản trị (Admin)` link shows; public-origin HTTPS & staff-404 rules are covered by `test:demo:public`). Earlier intermediate script runs hit one 404 and one drag miss before tightening the script; the full final run passed with 0 errors |
| Direct Bank image check on the copy (`tsa.asset_versions` + `createLocalImageStore`) | Node.js 24.18.0, PostgreSQL 18.6, 2026-12-07 | `{"totalAssets":84,"readable":84,"missing":[]}` | run on the `cp -a` Bank copy before cleanup |
| Post-rehearsal cleanup check (`ls`, `ss -ltnp`, `pgrep`, `.local/track-b/postmaster.pid`) | 2026-12-07 | `serve.mjs` exited 0 on `SIGINT`; `temporary-password` & copied dirs deleted; port `4467` free; `.local/track-b/postmaster.pid` absent; 0 orphan processes | local host check |
| `npm run verify` (after doc updates) | Node.js 24.18.0, 2026-12-07 | exit 0, `19.2s` (`docs:check` 0 errors, 106 markdown, 593 links, 90 tasks) | offline + contract + doc suites only |

Tests not executed: Firefox suites, `test:student:*` legacy suites, `test:real-pool:browser`, `test:corpus:private`, and server-side live checks (`verify-public-live.mjs` against `https://tsa.smartnovi.tech`) — out of scope for phase 5 sections B/C and server access belongs to the owner.
Independent review: NOT PERFORMED (verification and documentation updates only; no runtime, schema or UI code modified).

## Continuation

- Known issues / blockers:
  - `OPS-104` / Task 5 (owner's `ssh-add` and `npm run publish:live -- --dry-run`) has not yet run (`.local/publish-log.jsonl` absent).
  - `PR #20` (`docs/science-campaign-261207` -> `main`) is open and has new local doc commits not yet pushed/merged (awaiting owner approval to push/merge).
  - Phase 3 freeze report (`plans/reports/content-campaign-261208-<hhmm>-at-freeze.md`) and optional Reading/Math `Should` batches before Tuesday 10:00 (if desired) remain pending, as does `OPS-105` (evidence page and run of show, phase 6).
- Remaining work:
  1. Push local doc updates / merge PR #20 when the owner asks.
  2. Owner runs `ssh-add && npm run publish:live -- --dry-run` (Task 5) and, on Tuesday 13:00-16:00, updates `DEMO_UNI_SOURCE_CREDIT` and runs `npm run publish:live` (Task 8).
  3. If any code or Bank changes occur before/at the Tuesday 10:00 freeze, re-run phase 5 sections B & C at the new release commit/frozen Bank; otherwise proceed with phase 5 section E (live verification, Task 9) and phase 6 (evidence page and run of show, Tasks 10-11).
- Recommended next action: ask the owner whether they want to push/merge PR #20 and run `npm run publish:live -- --dry-run` now, and whether optional Reading/Math batches or the freeze report (`CONTENT-103`) + phase 6 pitch pack (`OPS-105`) come next. Recommended agent for phase 5E / phase 6 (Tasks 9-11): Claude Code, Sonnet 5.5 (`high` effort for phase 6 evidence/run-of-show, `medium` for phase 5E live checks; fallback: Claude Fable 5.2 in Claude Code, or Antigravity Gemini 4 Hydrogen for doc drafting; Codex excluded before the pitch per 2026-12-07 owner decision). Reason: phase 5E/6 synthesize measured Bank/release evidence and run `verify-public-live.mjs` against the live host without modifying code. Propose an independent read-only Claude Opus or Gemini 4 Hydrogen check on the final evidence page (`plans/reports/`) against actual command outputs before the pitch.
  Prompt (when ready for phase 6 step 1 / Task 10): "In `/home/wolfleo/Documents/Projects/TSA-Platform`, read `docs/agents/PROJECT_STATE.md`, `docs/agents/LAST_HANDOFF.md`, and `plans/261207-0302-pitch-recovery-and-cleanup/phase-06-pitch-pack-rehearsal-and-close.md`. Write the phase 6 step 1 evidence sheet in `plans/reports/` citing only directly verified numbers and commands (no question text, gold labels, or host details), run `npm run verify`, and update `LAST_HANDOFF.md`."
- Ownership transfer: nothing reserved; all temporary rehearsal copies and processes removed.
- State updates: `docs/agents/PROJECT_STATE.md`, `docs/tasks/TASK_BACKLOG.md`, `plans/261207-0302-pitch-recovery-and-cleanup/phase-05-release-gate-and-live-release.md`, and `docs/agents/LAST_HANDOFF.md` updated locally on `docs/science-campaign-261207`.
- Recovery notes: `.local/track-b` is closed (`postmaster.pid` absent) and untouched. `.local/pitch-261207/lecturer-rehearsal/serve.mjs` remains ready for any Tuesday fallback or re-rehearsal by copying `.local/track-b` and `.local/track-b-images` into `bank` and `images`.
