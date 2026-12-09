---
phase: 1
title: "Phase 1: Baseline Stabilization, Branch Merges & Release Parity"
status: in-progress
priority: P1
effort: "2.5h"
dependencies: []
---

# Phase 1: Baseline Stabilization, Branch Merges & Release Parity

## Context Links

- [Project state](../../docs/agents/PROJECT_STATE.md)
- [Task backlog](../../docs/tasks/TASK_BACKLOG.md)
- [Last handoff](../../docs/agents/LAST_HANDOFF.md)
- [Public demo runbook](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md)
- [Progress board tests](../../tests/quality/progress-board.test.mjs)

## Overview

Backlog cards: `OPS-105`, `OPS-107`.

Clean up branch divergence and post-pitch loose ends before layering sub-admin and UX features onto `main`. Currently the active working branch is `feat/progress-board` (`3a60389`+), while `main` (`5605170`, tag `demo-261208-rc4`) sits ahead of `origin/main` (`4bcc049`, `rc3`) and the live VPS (`demo-261208-rc2`, `6068b19`). Both `fix/accept-postgres-18-minor` (`b7ee92c`) and `feat/progress-board` branch directly from `5605170`, and PR `#26` (`docs/pitch-pack-261208`, `02dc557`) is 22 commits behind `main`.

**Recommended agent assignment:**
- **Implementer:** Antigravity PRO, Gemini 4 Hydrogen (Medium reasoning) or Codex Plus, GPT-5.3 Codex / Sol 6.1 (Medium) — mechanical git integration, test hardening, docs reconciliation, and verification. Fallback: Claude Code Sonnet (Medium).
- **Independent reviewer:** Separate read-only Codex Plus or Antigravity session inspecting the final merge diff and CI runs. (Verify live model availability before dispatch; recommendation is not delegation.)

## Key Insights

1. `fix/accept-postgres-18-minor` (`b7ee92c`, committed 2026-12-09 10:44) branches directly from `main` (`5605170`), so merging it into `main` fast-forwards cleanly with zero conflicts and unblocks `TEST-101` (GitHub Actions runner uses PG 18.7).
2. `feat/progress-board` (`OPS-107`, upgraded with Plans & PRs support) also branches from `5605170` and touches `docs/agents/LAST_HANDOFF.md`, so merging it after `b7ee92c` produces one expected conflict in `docs/agents/LAST_HANDOFF.md` (resolved by keeping the latest merged handoff).
3. <!-- Red Team RT-06 --> **Brittle live-backlog assertions in `tests/quality/progress-board.test.mjs`**: `package.json:49` wires `npm run test:progress-board` into `npm run verify`, and `tests/quality/progress-board.test.mjs:26,33,135` hardcodes exact live statuses on `docs/tasks/TASK_BACKLOG.md` (`ops105.backlogStatus === 'READY'`, `ai101.afterPitch === true`, and `summary.actionText.includes('Sẵn sàng làm ngay')`). Closing `OPS-105` in Phase 1 or `AI-101` in Phase 6 will break `npm run verify` unless these assertions are refactored to run against a frozen inline Markdown fixture while testing structural invariants on live `TASK_BACKLOG.md`.
4. PR `#26` (`docs/pitch-pack-261208`, `02dc557`) diverged at `ad1141f` (22 commits behind `main`) and overlaps `docs/agents/LAST_HANDOFF.md` and `docs/tasks/TASK_BACKLOG.md`.
5. Live site `https://tsa.smartnovi.tech/student/` still serves `demo-261208-rc2` (`6068b19`), missing `WEB-106`, `WEB-107`, `WEB-108`, and `WEB-109`.

## Requirements

- [x] Merge `fix/accept-postgres-18-minor` (`b7ee92c`) into `main` cleanly with zero regressions in `npm run verify` and `npm run test:db:foundation`.
- [x] Merge `feat/progress-board` (`OPS-107`) into `main`, resolving the `docs/agents/LAST_HANDOFF.md` merge conflict cleanly, and confirm `npm run progress:build` succeeds.
- [x] Refactor `tests/quality/progress-board.test.mjs` so card-status/filter/`afterPitch` assertions run on a frozen Markdown fixture while live `docs/tasks/TASK_BACKLOG.md` tests check structural invariants only (non-empty parse, unique IDs, valid HTML/SVG output).
- [x] Reconcile PR `#26` (`docs/pitch-pack-261208`) and update `OPS-105` status in `docs/tasks/TASK_BACKLOG.md` (with owner go-ahead before closing GitHub issues `#7`, `#8`, `#9` or merging/closing remote PRs).
- [x] Update `docs/agents/PROJECT_STATE.md` verified baseline and record approved ADR-011 in `docs/decisions/OPEN_DECISIONS.md` (as `Status: APPROVED`, never adding a `PROPOSED` status line that breaks `docs:check`).
- [x] Prepare an optional owner-run `npm run publish:live -- --dry-run` check so the owner can push `main` to `tsa.smartnovi.tech` right away if desired.

## Related Code Files

- Modify (via merge): `src/local/postgres.mjs`, `src/local/live-publish-snapshot.mjs`, `tests/integration/database/approved-invariants/run.mjs`, `tests/integration/database/foundation/postgres.mjs`, `tests/integration/student-runtime/restore-fixture.mjs`
- Modify (via merge): `tools/progress-board/*`, `.github/workflows/progress-board*.yml`, `tests/quality/progress-board.test.mjs`, `package.json`, `.gitignore`
- Modify: `tests/quality/progress-board.test.mjs` (decouple status/filter assertions from live `TASK_BACKLOG.md` card transitions)
- Modify: `docs/decisions/OPEN_DECISIONS.md` (record approved post-pitch decisions A1-A4 + ADR-011), `docs/tasks/TASK_BACKLOG.md` (close `OPS-105`, register new cards for Phases 2-6), `docs/agents/PROJECT_STATE.md`, `docs/agents/LAST_HANDOFF.md`

## Implementation Steps

1. Inspect `git status --short` (note untracked `plans/261209-1005-post-pitch-improvements/`), commit or preserve the plan directory, and switch from `feat/progress-board` (`af54286`) to `main` (`5605170`).
2. Merge `fix/accept-postgres-18-minor` (`b7ee92c`) into `main` (fast-forwards cleanly) and run `npm run verify` + `npm run test:db:foundation`.
3. Merge `feat/progress-board` (`af54286`) into `main`, resolve the expected conflict in `docs/agents/LAST_HANDOFF.md`, and run `npm run test:progress-board` + `npm run progress:build`.
4. Refactor `tests/quality/progress-board.test.mjs`:
   - Move `OPS-105` (`READY`, `afterPitch: false`), `AI-101` (`afterPitch: true`), and `Sẵn sàng làm ngay` assertions onto a deterministic inline Markdown fixture.
   - Keep live `docs/tasks/TASK_BACKLOG.md` assertions focused on structural invariants (valid parse, unique card IDs, valid SVG/HTML build).
   - Verify `npm run test:progress-board` passes before and after changing `OPS-105`.
5. Review PR `#26` (`docs/pitch-pack-261208`, 22 commits behind `main` on `TASK_BACKLOG.md` and `LAST_HANDOFF.md`): with owner confirmation, either cherry-pick/reconcile desired pitch artifacts or close PR `#26` and mark `OPS-105` `DONE` / superseded in `docs/tasks/TASK_BACKLOG.md`.
6. Record owner decisions A1-A7 and ADR-011 (Live-Web `AdminBao` Parity + Live Reload, `SUB_ADMIN` RBAC & default Bank answer-key redaction, File-Backed Account Roster & Audit Log, OpenRouter `:free` Guard + Live Quality Warning, Choice-First In-Exam Feedback, and Safe Active-Device Waiting Room) in `docs/decisions/OPEN_DECISIONS.md` (`Status: APPROVED`), and register new backlog card IDs in `docs/tasks/TASK_BACKLOG.md`.
7. Run `npm run verify` and `npm run verify:student` to lock a green post-pitch baseline on `main`.
8. Hand the owner exact commands to push `main`, enable GitHub Pages (`Settings -> Pages -> Source: GitHub Actions`) for `OPS-107`, and optionally run `npm run publish:live`.

## Todo

- [x] Switch to `main` and merge `fix/accept-postgres-18-minor` (`b7ee92c`)
- [x] Merge `feat/progress-board` (`OPS-107`), resolving `docs/agents/LAST_HANDOFF.md`
- [x] Refactor `tests/quality/progress-board.test.mjs` to decouple status assertions from live backlog transitions
- [x] Reconcile PR `#26` and close out `OPS-105` / pitch milestone items with owner confirmation
- [x] Record approved ADR-011 in `OPEN_DECISIONS.md` (new backlog cards `AUTH-101`, `AI-106`, `WEB-110`, `WEB-111`, `OPS-108`, `CONTENT-105` already registered in `TASK_BACKLOG.md`)
- [x] Verify `npm run verify`, `npm run verify:student`, and `npm run test:db:foundation` pass cleanly on `main`
- [ ] Owner pushes `main` (and optionally runs `npm run publish:live`)

## Verification & Success Criteria

- `npm run verify` — 0 failures, `docs:check` 0 errors (including pinned `PROPOSED` ADR count `8` and zero unknown task IDs), `test:progress-board` PASS even after `OPS-105` is closed.
- `npm run verify:student` — typecheck, build, and unit tests pass.
- `npm run test:db:foundation` — passes against installed PostgreSQL 18.6+ binaries.
- `git diff --check` — 0 whitespace errors.
- No stale demo servers or PostgreSQL clusters running (`ss -ltnp` / `ps`).

## Risk Assessment & Security

| Risk | Mitigation |
|---|---|
| `tests/quality/progress-board.test.mjs` fails as soon as `OPS-105` or `AI-101` moves to `DONE` | Refactor status assertions to a frozen inline fixture in Step 4 before editing `TASK_BACKLOG.md`. |
| `docs:check` fails if ADR-011 uses the `PROPOSED` status line format | Record ADR-011 only after owner approval with `Status: APPROVED` (matching ADR-009 / ADR-010); verify with `npm run docs:check`. |
| Pushing or deploying without owner approval | Agents only prepare local merges/commits and dry runs; owner executes `git push` and `npm run publish:live`. |
