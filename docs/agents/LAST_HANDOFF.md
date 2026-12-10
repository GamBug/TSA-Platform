# Handoff — Phase 6 (`AI-101`, `OPS-103`, `CONTENT-104`, `TEST-101` CI config): Remaining Bug Fixes, Content Hold & CI Hardening

- Date/time and agent identity/role: 2026-12-10 09:40 +07:00, Antigravity (Gemini 4 Hydrogen, High), coding agent.
- Task ID / status / accountable implementer: `AI-101` DONE, `OPS-103` DONE, `CONTENT-104` DONE, `TEST-101` IN_PROGRESS (CI workflow committed; awaiting owner `git push` + 2 consecutive green GitHub runs) / Phase 6 of [post-pitch improvements](../../plans/261209-1005-post-pitch-improvements/plan.md) / Antigravity.
- Scope and exclusions:
  - `AI-101`: added `SUBJECT_TOPICS` + `UNKNOWN_SUBJECT_TOPIC` warning in `tools/question-bank/validate.mjs` (keeping `packages/contracts` frozen and `test:exchange-import` green), enforced `UNKNOWN_SUBJECT_TOPIC` in `src/local/admin/ai-studio.mjs` (`localProblems`), replaced `'GENERAL'` defaults with per-section valid topic `<select>` options in `CreateQuestionPanel.tsx` / `BatchQuestionEditor.tsx`, updated 5 example files in `docs/question-bank/examples/valid/`, and added regression tests in `tests/ai/question-bank-tools.test.mjs`, `tests/ai/question-inbox.test.mjs` (`F-05-05` confirmed), and `tests/integration/local/ai-studio.test.mjs`.
  - Audited UI/CLI cleanup: removed obsolete `outsideTests` choice-only pool warning from `apps/candidate-web/src/screens/AiStudio.tsx` and retired `Cloze/matching` banner lines from `scripts/start-uni-demo.mjs` (keeping active `Numeric practice` reporting per `tests/integration/local/uni-demo.test.mjs`).
  - `OPS-103`: extracted `runDocsCheck` into `scripts/check-docs.mjs` (byte-for-byte identical JSON against baseline before editing `TEST_STRATEGY.md`), updated `package.json` (`docs:check`) and `tests/quality/docs-check.test.mjs`, and replaced the embedded block in `docs/quality/TEST_STRATEGY.md` with a link (`links: 735 -> 736`, `errors: []`).
  - `TEST-101`: added `verify-db` job (Ubuntu 24.04 + PostgreSQL 18.x via PGDG, running `npm run verify:db`) to `.github/workflows/contracts.yml` (`src/local/postgres.mjs` accepts `18.6` or any later `18.x` for both suites and launcher).
  - `CONTENT-104`: rehearsed `npm run bank:correct` (`WITHHOLD`) on a `cp -a` copy, took physical backup `.local/track-b-backups/pre-content-104-261210` (plus command's logical backup `before-start-W0fRkK`), applied to `.local/track-b` under the owner's 2026-12-07 approval, and verified on a fresh `cp -a` copy (`served: MATH 562, READING 240, SCIENCE 245, total 1047`; pool Math 392; 6 repeat-free full tests).
  - Excluded: `packages/contracts`, `db/migrations`, `/api/v1`–`/api/v5`, `git push` (owner-only), paid Jev live verification batch (`(owner-run locally, ~$0.0002)`, `AGENTS.md` forbids unapproved paid LLM calls), and Phase 7/8 work.
- Starting repository state: clean `main` at `585179e` (after Phase 5).
- Current Git reference: local `main` ahead of `origin/main` with Phase 6 commits `49bd6b5` (`AI-101`), `bb7d91d` (UI/CLI stale-copy cleanup), `6bb0e72` (`OPS-103`), `ec11a61` (`TEST-101` workflow), plus this tracking commit.
- Files changed: see commits `49bd6b5`, `bb7d91d`, `6bb0e72`, `ec11a61`, and updated tracking (`docs/tasks/TASK_BACKLOG.md`, `docs/agents/PROJECT_STATE.md`, `plans/261209-1005-post-pitch-improvements/{plan.md,phase-06-remaining-bugs-and-ci.md}`, `docs/agents/LAST_HANDOFF.md`, `tools/progress-board/index.html` rebuilt).
- Decisions: executed under owner decisions of 2026-12-07 (`CONTENT-104`, `AI-101`, `TEST-101`) and approved [ADR-011](../decisions/OPEN_DECISIONS.md#adr-011--live-web-adminbao-parity-configurable-sub_admin-rbac-openrouter-free-provider-in-exam-feedback-and-waiting-room-approved-2026-12-10); recorded `F-05-05` rights question on `AI-101` without unilaterally changing content-rights policy.
- Implementation or documentation outcome: topic validation blocks unknown authoring topics in AI Studio and manual draft creation while preserving `--topic-map` exchange imports; `docs:check` runs cleanly from `scripts/check-docs.mjs`; 8 held Math questions are withheld with backups intact; CI PostgreSQL 18 job is ready for owner push.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run test:question-bank && node --test tests/ai/question-inbox.test.mjs tests/integration/local/ai-studio.test.mjs` | Node 24.18.0, 2026-12-10 | PASS (55/55 + 4/4 + 31/31) | Fake agent/OpenRouter stubs in `ai-studio` |
| `node scripts/check-docs.mjs` vs baseline `sed \| node` (before `TEST_STRATEGY.md` edit) | Node 24.18.0, 2026-12-10 | PASS (`BYTE_IDENTICAL=true`, 735 links) | None |
| `npm run docs:check && npm run test:docs` (after `TEST_STRATEGY.md` edit) | Node 24.18.0, 2026-12-10 | PASS (`links: 736`, `+1`, `errors: []`, 13/13 tests) | None |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run bank:correct` rehearsal + `verify-simulation-capacity.mjs` (on `cp -a` copies before & after `.local/track-b` apply) | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (`served: MATH 562, READING 240, SCIENCE 245`, `quarantined: 8`, `pool: MATH 392`, `upperBound: 6`, `committedForms: 6`) | Local retained Bank only; live VPS Bank unchanged until `publish:live` |
| `npm run verify` | Node 24.18.0, 2026-12-10 | PASS (contracts, offline, docs 13/13, progress-board, 0 errors) | CI `verify-db` job not yet run on GitHub |
| `npm run verify:student` | Node 24.18.0, Vite 8.3.8, 2026-12-10 | PASS (typecheck + build + 26/26) | Unit tests + build inspection |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db` | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (28/28 suites, 864 tests, 0 failures, `11m 38s`) | Local PG 18.7 only; awaits GitHub Actions runs |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Node 24.18.0, PG 18.7, Chromium, 2026-12-10 | PASS (`status: PASS`, `1m 23s`, clean cleanup) | Rehearsal mode |

Tests not executed: GitHub Actions `verify-db` remote run (push is owner-only), live Jev 5-question studio batch (`OPENROUTER_API_KEY` paid call is owner-run locally), `test:student-web:browser` / `test:student-web:public` (last run 2026-12-10 in Phase 5; student test UI unchanged in Phase 6), Firefox suites, legacy `test:student:*` UI journeys.
Independent review: NOT PERFORMED (self-verified via unit, all 28 PG suites, and Chromium rehearsal suite).

## Continuation

- Known issues / blockers:
  - `TEST-101`: `.github/workflows/contracts.yml` `verify-db` job is committed locally (`ec11a61`) and needs the owner to `git push` and observe two consecutive green runs on GitHub Actions, then delete `.local/pitch-261207/followups-wip-fix-intake-previews-postgres-ci.patch`.
  - Live Jev verification batch (`~$0.0002`): remains `REQUIRES_VERIFICATION` for the owner to run locally with `OPENROUTER_API_KEY` (or authorize an agent explicitly).
  - `F-05-05` (`AI-101`): confirmed by test that `isTranscription` checks only the `SRC-` prefix; owner decision needed if stricter provenance/content checks are desired.
- Remaining work:
  - Owner push + 2 consecutive green `verify-db` runs (`TEST-101`) and owner-run live Jev check.
  - Phase 7 (`OPS-108`, `OPS-106`, `WEB-105`): capacity benchmark (`scripts/benchmark-capacity.mjs`), active-device limiter (`src/http/capacity-gate.mjs`), static `<4 KB` Vietnamese `infra/server/waiting-room.html`, Vite `React.lazy` bundle split (`<280 kB` initial), APPROVED-only PG startup speedup, rolling backup pruning, and legacy screen/doc retirement ([phase 7](../../plans/261209-1005-post-pitch-improvements/phase-07-capacity-waiting-room-and-optimization.md)).
  - Optional Phase 8 (`CONTENT-105`, `EXAM-102`).
- Recommended next action: start Phase 7 (`OPS-108`, `OPS-106`, `WEB-105`) using Antigravity (`Gemini 4 Hydrogen`, High reasoning) or Codex Plus (`GPT-5.3 Codex` / `Sol 6.1`, High reasoning) — well suited for HTTP concurrency benchmarking, Vite bundle splitting, and careful legacy journey inventory/retirement; fallback: Claude Code (`Opus`, High). Separate read-only independent reviewer recommended before pushing `main`.
- Ownership transfer: no files reserved or locked; all Phase 6 work committed cleanly on `main`.
- State updates: moved `AI-101`, `OPS-103`, `CONTENT-104` to `Done` and `TEST-101` to `IN_PROGRESS` in `docs/tasks/TASK_BACKLOG.md`, updated `docs/agents/PROJECT_STATE.md`, updated `plans/261209-1005-post-pitch-improvements/{plan.md,phase-06-remaining-bugs-and-ci.md}`, replaced `docs/agents/LAST_HANDOFF.md`, and rebuilt `tools/progress-board/index.html` via `npm run progress:build`.
- Recovery notes: local `main` is cleanly ahead of `origin/main`; `.local/track-b-backups/pre-content-104-261210` holds the pre-`CONTENT-104` physical backup of `.local/track-b`. `git push` and `npm run publish:live` remain owner-only operations.
