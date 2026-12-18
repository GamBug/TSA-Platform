---
phase: 6
title: "Phase 6: Remaining Backlog Bug Fixes, Jev Verification & CI Hardening"
status: in-progress
priority: P1
effort: "7.5h"
dependencies: [1]
---

# Phase 6: Remaining Backlog Bug Fixes, Jev Verification & CI Hardening

## Context Links

- [Task backlog](../../docs/tasks/TASK_BACKLOG.md)
- [Previous follow-up phase notes](../261207-0302-pitch-recovery-and-cleanup/phase-04-follow-up-fixes-off-the-critical-path.md)
- [Question exchange validator](../../tools/question-bank/validate.mjs)
- [Practice pool rights rule](../../src/local/practice-pool.mjs)
- [GitHub Actions workflow](../../.github/workflows/contracts.yml)
- [AI Studio UI](../../apps/candidate-web/src/screens/AiStudio.tsx)
- [Demo CLI launcher](../../scripts/start-uni-demo.mjs)

## Overview

Backlog cards: `AI-101`, `TEST-101`, `CONTENT-104`, `OPS-103`.

Close out all verified remaining backlog bugs (`AI-101`, `TEST-101`, `CONTENT-104`, `OPS-103`) and clean up confirmed UI/CLI defects surfaced during our 2026-12-09 codebase audit, in small focused branches/PRs with complete regression coverage.

**Recommended agent assignment:**
- **Implementer:** Codex Plus (GPT-5.3 Codex / Sol 6.1, Medium-High) or Claude Code Sonnet (Medium) — targeted, well-bounded bug fixes with existing acceptance tests and partial patch reference in `.local/pitch-261207/followups-wip-fix-intake-previews-postgres-ci.patch`. Fallback: Antigravity PRO Gemini 4 Hydrogen (Medium).
- **Independent reviewer:** Separate read-only Antigravity PRO (Gemini 4 Neon) or Claude Code Opus session reviewing each card's diff and CI output. (Verify live model availability before dispatch.)

## Key Insights

1. <!-- Red Team RT-12 --> **`AI-101` error-vs-warning contract boundary**:
   - `tools/question-bank/validate.mjs:11-13` wraps `validateQuestionSet` (`packages/contracts/src/question-exchange.ts:95`, frozen across Phases 1-6).
   - `tests/integration/local/exchange-import.test.mjs:186` specifically requires `question.topic = 'NO_SUCH_TOPIC'` to pass `validateExchange` (`ok: true`) so `src/local/exchange-import.mjs:84-96` can return `['TOPIC_UNMAPPED']` for custom `--topic-map` imports!
   - Therefore `validateExchange` MUST emit `UNKNOWN_SUBJECT_TOPIC` as a **`report.warnings`** entry (naming the invalid code and the allowed list for that subject — matching the WIP patch at line 380), keeping `packages/contracts` and `test:exchange-import` intact — while `ai-studio.mjs:localProblems` and `staging-queue.mjs` explicitly surface `UNKNOWN_SUBJECT_TOPIC` warnings as fixable problems so new AI/sub-admin questions can NEVER silently save unknown topics like `GEOMETRY`!
   - `WEB-104` from `.local/pitch-261207/followups-wip-fix-intake-previews-postgres-ci.patch` is already `DONE`; do NOT apply `AdminScreen.tsx` / `admin-bank.mjs` hunks from that patch.
2. **`TEST-101`**: `.github/workflows/contracts.yml` runs only offline suites; with `fix/accept-postgres-18-minor` merged in Phase 1, PostgreSQL 18.7 on Ubuntu GitHub runners is now accepted for `npm run verify:db`.
3. **`CONTENT-104`**: 8 corpus Math questions held out of the pool (formatting twin, internal duplicate, ambiguous wording/key) were approved by the owner on 2026-12-07 to be withheld after the pitch via a rehearsed command with backup (leaving the 170 corpus copies untouched per owner decision of 2026-12-07).
4. <!-- Red Team RT-14 --> **`OPS-103` `links` count subtlety**: `docs:check` (`docs/quality/TEST_STRATEGY.md:226-228,252`) counts every relative Markdown link and emits `"links"` in its JSON output. Adding the link to `scripts/check-docs.mjs` inside `TEST_STRATEGY.md` increments `"links"` by `+1`. Verify byte-for-byte identical JSON output **before** editing `TEST_STRATEGY.md`, then edit `TEST_STRATEGY.md` and assert `links === baseline.links + 1` with identical `errors`, `warnings`, `tasks`, and `hash`.
5. <!-- Red Team RT-12 --> **Audited UI & CLI bugs**:
   - **Stale question-type warning (`apps/candidate-web/src/screens/AiStudio.tsx:228-239,422`)**: displays `"(N question(s) are typed or drag-and-drop outside the choice-only pool)"` — factually obsolete since ADR-009 (`EXAM-101`) and `CONTENT-102`.
   - **Stale `Cloze/matching` CLI banner (`scripts/start-uni-demo.mjs:76,91`)**: `OPEN_DECISIONS.md:346-347` stopped seeding standalone `Cloze/matching` (`uni-demo-seed.mjs`), whereas `NUMERIC_PRACTICE` on `/api/v2/catalog` is **still actively seeded** (`uni-demo-seed.mjs:22-25,108-113`, tested by `tests/integration/local/uni-demo.test.mjs:195-198`). Remove ONLY the retired `Cloze/matching` lines unless the owner separately approves stopping `NUMERIC_PRACTICE` seeding.
   - `MATH-S261124A-000014` (`TASK_BACKLOG.md:415`, ambiguous figure wording "tứ diện đều S.ABCD") remains an owner wording decision — never alter keys unilaterally.

## Requirements

- [x] **`AI-101` (Topic-code validation & `F-05-05` verification)**:
  - Validate `question.topic` in `tools/question-bank/validate.mjs` against the subject topic lists and push `UNKNOWN_SUBJECT_TOPIC` (naming the bad code and allowed list) into `report.warnings` (keeping `packages/contracts` frozen and `test:exchange-import` green).
  - Treat `UNKNOWN_SUBJECT_TOPIC` warnings as fixable problems inside `src/local/admin/ai-studio.mjs` (`localProblems`) and `src/local/admin/staging-queue.mjs` (Phase 4) so new studio/manual questions cannot slip through with invalid topics (`CreateQuestionPanel.tsx` / `BatchQuestionEditor.tsx` also updated with per-section topic selects).
  - Update invalid example files under `docs/question-bank/examples/valid/` (e.g. `GEOMETRY` in `image-needed.json`) so every tracked example validates with 0 errors and 0 `UNKNOWN_SUBJECT_TOPIC` warnings.
  - Add a unit test confirming or disproving `F-05-05` (`isTranscription` relying on `SRC-` prefix alone in `src/local/practice-pool.mjs`); if confirmed, record an owner decision request on `AI-101` without unilaterally changing content-rights policy.
- [x] **`TEST-101` (PostgreSQL CI job)**:
  - [x] Add a `verify-db` job to `.github/workflows/contracts.yml` provisioning PostgreSQL 18.x (`PG_BIN=/usr/lib/postgresql/18/bin`) and running `npm run verify:db` (verified locally: 28/28 suites, 864 tests, `11m 38s`).
  - [x] Keep the job non-blocking until it passes twice consecutively on GitHub pushes; record CI run duration in `TASK_BACKLOG.md` (passed runs `4847569` `14m27s` and `4848926` `17m57s`).
- [x] **`CONTENT-104` (Withhold 8 held corpus Math questions)**:
  - Rehearse `npm run bank:correct` (`WITHHOLD`, zero key edits) on a `cp -a` copy of `.local/track-b`, confirm Math served drops by 8 while test pool stays 392 and `verify-simulation-capacity.mjs` still commits 6 full tests, back up `.local/track-b`, and apply under the owner's 2026-12-07 approval.
- [x] **`OPS-103` (Extract `docs:check` to `scripts/check-docs.mjs`)**:
  - Move the embedded checker from `docs/quality/TEST_STRATEGY.md` to `scripts/check-docs.mjs` without altering rules.
  - Step A: verify byte-for-byte identical JSON output comparing `node scripts/check-docs.mjs` against the old `sed | node` pipeline on the unchanged tree.
  - Step B: update `package.json` `docs:check`, `tests/quality/docs-check.test.mjs`, and add the link in `docs/quality/TEST_STRATEGY.md`, verifying `links === baseline.links + 1` and identical `errors`/`warnings`/`tasks`/`hash`.
- [x] **Live Jev studio verification batch (owner-run locally, ~$0.0002)**: done 2026-12-18 with Jev 1.16 (5/5 answered, $0.000151).
  - <!-- Updated: Validation Session 1 (promoted 8E) --> Close the single `REQUIRES_VERIFICATION` item in `PROJECT_STATE.md:112` by running one 5-question studio batch locally with `OPENROUTER_API_KEY` set (under the owner's approved `$1` Jev budget), confirming real Jev rating + ledger deduction (`jev-usage.json`), and updating `PROJECT_STATE.md` to `VERIFIED`.
- [x] **Audited UI & CLI bug cleanup**:
  - Remove `outsideTests` and the obsolete `"outside the choice-only pool"` warning from `apps/candidate-web/src/screens/AiStudio.tsx:228-239,422`.
  - Remove the unseeded `Cloze/matching` banner lines from `formatDemoSummary` in `scripts/start-uni-demo.mjs:76,91` (preserving active `Numeric practice` reporting per `uni-demo.test.mjs:197`).

## Related Code Files

- Create: `scripts/check-docs.mjs` (`OPS-103`)
- Modify: `tools/question-bank/validate.mjs`, `src/local/admin/ai-studio.mjs` (`localProblems`), `docs/question-bank/examples/valid/*.json`, `tests/ai/question-bank-tools.test.mjs`, `tests/ai/question-inbox.test.mjs` (`AI-101`)
- Modify: `.github/workflows/contracts.yml` (`TEST-101`)
- Modify: `package.json`, `docs/quality/TEST_STRATEGY.md`, `tests/quality/docs-check.test.mjs` (`OPS-103`)
- Modify: `apps/candidate-web/src/screens/AiStudio.tsx` (remove stale choice-only pool warning)
- Modify: `scripts/start-uni-demo.mjs`, `tests/integration/local/uni-demo.test.mjs` (remove retired `Cloze/matching` banner line)
- Modify: `docs/tasks/TASK_BACKLOG.md`, `docs/agents/PROJECT_STATE.md` (mark `AI-101`, `TEST-101`, `CONTENT-104`, `OPS-103` `DONE` with evidence)

## Implementation Steps

1. **`AI-101`** (focused branch `fix/intake-topic-codes`):
   - Inspect only the `validate.mjs`, `docs/question-bank/examples/valid/`, and `tests/ai/question-*.test.mjs` hunks of `.local/pitch-261207/followups-wip-fix-intake-previews-postgres-ci.patch` (skip `AdminScreen.tsx` / `admin-bank.mjs`).
   - Reproduce and fix the 1 failing test in `tests/ai/question-bank-tools.test.mjs`.
   - Keep `UNKNOWN_SUBJECT_TOPIC` in `report.warnings` (so `test:exchange-import` stays green) and surface it in `ai-studio.mjs:localProblems` so studio batches fix bad topics automatically.
   - Write the `F-05-05` test in `tests/ai/question-inbox.test.mjs` and document the rights question on `AI-101` if confirmed.
   - Verify with `npm run test:question-bank`, `npm run test:exchange-import`, `npm run test:question-inbox`, `npm run test:admin`, `npm run verify`.
2. **UI & CLI stale-copy fixes** (focused branch `fix/stale-mixed-pool-notices`):
   - Remove `outsideTests` / `"outside the choice-only pool"` from `apps/candidate-web/src/screens/AiStudio.tsx`.
   - Remove retired `Cloze/matching` lines from `formatDemoSummary` in `scripts/start-uni-demo.mjs` (keep `Numeric practice` which `uni-demo-seed.mjs` still seeds).
   - Verify with `npm run verify:student`, `npm run test:demo:uni`, `npm run verify`.
3. **`OPS-103`** (focused branch `chore/extract-check-docs`):
   - Capture current `npm run docs:check` JSON output as golden reference.
   - Create `scripts/check-docs.mjs` verbatim and confirm byte-for-byte identical JSON output BEFORE editing `docs/quality/TEST_STRATEGY.md`.
   - Update `package.json`, `tests/quality/docs-check.test.mjs`, and replace the embedded block in `docs/quality/TEST_STRATEGY.md` with a link to `scripts/check-docs.mjs`; confirm `links === baseline.links + 1`, `errors: []`, and `npm run test:docs` + `npm run verify` pass.
4. **`TEST-101`** (focused branch `ci/postgres-suites`):
   - Add PostgreSQL 18.x setup and `npm run verify:db` job to `.github/workflows/contracts.yml` (leveraging Phase 1's merged PG 18.6+ minor-version fix).
   - Run `npm run verify:db` locally first, then have owner push branch and verify two consecutive green GitHub Actions runs before merging.
5. **`CONTENT-104`** (rehearsed Bank operation, owner-approved 2026-12-07):
   - Identify the 8 held corpus Math versions from `.local/pitch-261207/math-audit.json`.
   - Rehearse `npm run bank:correct` (`WITHHOLD`) on a `cp -a` copy (`chmod 700` parent), verify `verify-simulation-capacity.mjs` still commits 6 full tests and pool Math count stays `392`.
   - Take a physical backup in `.local/track-b-backups/pre-content-104-<stamp>`, apply to `.local/track-b`, re-verify counts on a fresh copy, and record in `PROJECT_STATE.md` and `TASK_BACKLOG.md`.
6. Once `AI-101` and `TEST-101` are merged, delete the obsolete `.local/pitch-261207/followups-wip-fix-intake-previews-postgres-ci.patch` file.

## Todo

- [x] Complete `AI-101` (topic warnings in `validate.mjs`, fixable check in `ai-studio.mjs`, example fixes, `F-05-05` test & owner note)
- [x] Fix stale `outsideTests` message in `AiStudio.tsx` and retired `Cloze/matching` output in `start-uni-demo.mjs`
- [x] Complete `OPS-103` (`scripts/check-docs.mjs` two-step golden verification)
- [x] Complete `TEST-101` (CI workflow passed two consecutive GitHub Actions runs `4847569` `14m27s` and `4848926` `17m57s`)
- [x] Complete `CONTENT-104` (rehearse on copy, back up `.local/track-b`, withhold 8 held Math questions)
- [x] Run owner-approved 5-question live Jev studio verification batch locally and update `PROJECT_STATE.md`
- [x] Update `TASK_BACKLOG.md` and `PROJECT_STATE.md` with exact verification evidence

## Verification & Success Criteria

- `npm run test:question-bank`, `npm run test:exchange-import`, `npm run test:question-inbox` — PASS (`AI-101`).
- `npm run test:docs` & `npm run docs:check` — byte-identical JSON before `TEST_STRATEGY.md` edit; `links === baseline.links + 1` and `errors: []` after (`OPS-103`).
- `npm run verify:db` — 28 PG suites PASS locally and on GitHub Actions (`TEST-101`, 2 consecutive green runs).
- `node scripts/verify-simulation-capacity.mjs` on a `cp -a` copy — 6 repeat-free full tests and Math pool `392` preserved after `CONTENT-104`.
- `npm run verify` & `npm run verify:student` & `npm run test:demo:uni` — PASS.

## Risk Assessment & Security

| Risk | Mitigation |
|---|---|
| `AI-101` emitting `report.errors` breaks `test:exchange-import` (`NO_SUCH_TOPIC`) | Keep `UNKNOWN_SUBJECT_TOPIC` in `report.warnings` (preserving `packages/contracts` & `--topic-map`) and enforce it inside `ai-studio.mjs` & `staging-queue.mjs`. |
| `CONTENT-104` accidentally withholds a pool question | Rehearse on a `cp -a` copy first, assert pool Math count stays `392` and `upperBound === 6` before touching `.local/track-b`, and keep a physical backup. |
| `TEST-101` CI job slow or flaky on GitHub Actions | Run `verify:db` as an informative job first; require 2 consecutive green GitHub runs and record duration before adding to required checks. |
| `OPS-103` accidentally weakens a doc rule | Two-step golden JSON diff (`scripts/check-docs.mjs` vs old `sed | node` before editing `TEST_STRATEGY.md`). |
