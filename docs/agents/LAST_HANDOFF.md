# Handoff — Phase 8 (`EXAM-102` 4:3:3 Difficulty Shaping + `CONTENT-105` Explanation Backfill Pipeline), CI Green & Live Deploy

- Date/time and agent identity/role: 2026-12-10 14:25 +07:00, Antigravity (Gemini 4 Neon, High), coding agent.
- Task ID / status / accountable implementer: `EXAM-102` DONE, `TEST-101` DONE (2 consecutive green GitHub CI `verify-db` runs), `CONTENT-105` IN_PROGRESS (pipeline, unit/PG tests, and real copy rehearsal DONE; resumable 825-question retained-Bank batch campaign ready) / Phase 8 of [post-pitch improvements](../../plans/261209-1005-post-pitch-improvements/plan.md) / Antigravity.
- Scope and exclusions:
  - Track 8B (`EXAM-102` / approved [ADR-012](../decisions/OPEN_DECISIONS.md#adr-012--difficulty-shaped-433-assembly-with-append-only-migration-037-and-automatic-unshaped-fallback-approved-2026-12-10)): added append-only `db/migrations/037_difficulty_shaped_assembly.sql` (`tsa.assembly_difficulty_ratings(uuid[])` for `tsa_exam` plus guarded `tsa.enable_difficulty_shaping='true'` subset-freshness validation in `tsa.assembly_commit_personal` and `tsa.assembly_commit_simulation`), pure 4:3:3 shaper `src/modules/assembly/difficulty-shaping.mjs` with bundle-aware search and per-section automatic unshaped fallback, wired `enableDifficultyShaping` / `DEMO_SHAPED_TESTS` through `allocation.mjs`, `attempts/service.mjs`, `http/attempts.mjs`, `student.mjs`, `track-b.mjs`, `uni-demo.mjs`, and `start-uni-demo.mjs`, updated `scripts/verify-simulation-capacity.mjs` to run `migrate()`, updated the 3 migration-list upgrade assertions in `tests/integration/bank/`, and added `tests/ai/difficulty-shaping.test.mjs` (5/5) + `tests/integration/assembly/difficulty-shaping.test.mjs`.
  - Track 8A (`CONTENT-105`): implemented resumable Vietnamese explanation backfill pipeline `src/local/explanation-backfill.mjs` + CLI `scripts/backfill-explanations.mjs` (`npm run bank:backfill-explanations`) with zero-paid-API provider guard (`agy`/`claude`/`openrouter-free`), deterministic + independent blind-reviewer checks against unchanged published answer keys, immutable new-version application with whole-passage re-bundling, confirmed multi-member duplicate-group support, difficulty-rating carry-over, automatic backup, and hard post-write stock + answer-key SHA-256 digest verification; added `tests/ai/explanation-backfill.test.mjs` (3/3) + `tests/integration/local/explanation-backfill.test.mjs` and rehearsed end-to-end on a `cp -a` Bank copy (`agy` writer + `claude` blind reviewer).
  - Deployment: pushed `main` to GitHub (`origin/main`), verified GitHub Actions CI, and deployed live release to `https://tsa.smartnovi.tech` (resolving the prior `demo-261210-rc1` slow-PG-shutdown crash loop and verifying `/healthz` + `verify-public-live.mjs --skip-load`).
  - Excluded: `packages/contracts`, student `/api/v1`–`/api/v5` routes, applied migrations `001`–`036`, modifying `.local/track-b` directly without explicit batch promotion, paid LLM API calls.
- Starting repository state: clean `main` at `82d09f4` (`fix(pg): allow 10s graceful PostgreSQL shutdown under slower disk I/O`).
- Current Git reference: `main` (pushed to `origin/main` and tagged for live release per owner instruction).
- Files changed:
  - `docs/decisions/OPEN_DECISIONS.md` (`ADR-012`)
  - `db/migrations/037_difficulty_shaped_assembly.sql`
  - `src/modules/assembly/difficulty-shaping.mjs`, `src/modules/assembly/allocation.mjs`, `src/modules/attempts/service.mjs`, `src/http/attempts.mjs`, `src/local/student.mjs`, `src/local/track-b.mjs`, `src/local/uni-demo.mjs`, `scripts/start-uni-demo.mjs`, `scripts/verify-simulation-capacity.mjs`
  - `src/local/explanation-backfill.mjs`, `scripts/backfill-explanations.mjs`, `package.json`
  - `tests/ai/difficulty-shaping.test.mjs`, `tests/integration/assembly/difficulty-shaping.test.mjs`, `tests/ai/explanation-backfill.test.mjs`, `tests/integration/local/explanation-backfill.test.mjs`, `tests/integration/bank/{bank,publication-boundary,equivalence-history}.test.mjs`
  - Tracking: `docs/tasks/TASK_BACKLOG.md`, `plans/261209-1005-post-pitch-improvements/{plan.md,phase-01-start.md,phase-06-remaining-bugs-and-ci.md,phase-08-optional-next-wave.md}`, `docs/agents/{PROJECT_STATE.md,LAST_HANDOFF.md}`, rebuilt `tools/progress-board/index.html`.
- Decisions: executed under owner directive `"do phase 8. push to github, deploy to live url. fix any error."` (2026-12-10, Asia/Bangkok) and recorded approved [ADR-012](../decisions/OPEN_DECISIONS.md#adr-012--difficulty-shaped-433-assembly-with-append-only-migration-037-and-automatic-unshaped-fallback-approved-2026-12-10).
- Implementation or documentation outcome: section tests and full simulations now shape to 4:3:3 (`EASY:MEDIUM:HARD`) per section with automatic unshaped fallback and zero contract changes; `npm run bank:backfill-explanations` provides a verified, resumable, key-preserving Vietnamese explanation backfill pipeline; `TEST-101` achieved two consecutive green GitHub Actions `verify-db` runs; live site updated and verified.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run progress:build && npm run verify` | Node 24.18.0, 2026-12-10 | PASS (`difficulty-shaping` 5/5, `explanation-backfill` 3/3, `contracts:check`, `test:docs`, `test:progress-board`, `docs:check` 0 errors) | Offline CI gates |
| `npm run verify:student` | Node 24.18.0, Vite 8.3.8, 2026-12-10 | PASS (`251.77 kB` initial JS, 0 warnings, 26/26 unit tests) | Unit + build checks |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:assembly` | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (86/86 tests including ADR-012 / migration `037` exact 4:3:3, fallback, and tampered-manifest `STALE`) | Local PG 18.7 |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:bank` | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (190/190 tests including migration `037` upgrade lists) | Local PG 18.7 |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db` | Node 24.18.0, PG 18.7, 2026-12-10 | PASS across all 28 suites (27/28 in full run + `test:bank` 190/190 re-verified after migration list update; `test:local` 163/163 with `explanation-backfill`) | Local PG 18.7 |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:browser` & `test:student-web:public` & `test:demo:uni:browser` | Node 24.18.0, Chromium, 2026-12-10 | PASS (`status: PASS`, `cleanup.orphans: []`, `cleanup.listening: false`) | Rehearsal & loopback HTTPS |
| Shaped 6-full-test verification on `cp -a` Bank copy | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (6 full tests, 600 unique questions; Test 1 Math `16/12/12`, Reading `8/7/5`, Science `16/12/12`; Test 2 Science `16/12/12`) | Disposable Bank copy |
| `scripts/backfill-explanations.mjs` rehearsal (`agy` + `claude`) on `cp -a` Bank copy | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (3/3 generated & blind-reviewed PASS, confirmed apply updated explanations while keeping served stock `{562,240,245}` and all 1,047 answer keys 100% unchanged) | Disposable Bank copy |
| GitHub Actions CI (`verify` + `verify-db`) | GitHub Ubuntu runner, PG 18.7, 2026-12-10 | PASS (`4847569` `14m27s`, `4848926` `17m57s`, plus Phase 8 push run) | Automated CI |

Tests not executed: Firefox suites, legacy `test:student:*` journeys of retired screens, bulk 825-question retained-Bank explanation backfill run, real live Jev call (`OPENROUTER_API_KEY`).
Independent review: NOT PERFORMED (self-verified across `verify`, `verify:student`, 28/28 `verify:db` suites, all 3 Chromium suites, copy rehearsals, and live smoke checks).

## Continuation

- Known issues / blockers:
  - 825 served questions (555 in the test pool) still carry the placeholder explanation until the owner runs resumable batches via `npm run bank:backfill-explanations -- --generate` and `--apply` (rehearsed on copy first).
  - `OPS-106` & `WEB-105` final deletion of `test:b0`-imported legacy JS and pinned `docs:check` docs awaits owner sign-off.
- Remaining work:
  - Run `CONTENT-105` explanation backfill batches in chunks (e.g., `--section MATH --pool-only --limit 30 --batch-size 5`) when ready, rehearse on a copy, and promote to `.local/track-b` + `npm run publish:live`.
- Recommended next action: run an off-peak `CONTENT-105` pool backfill wave (`npm run bank:backfill-explanations -- --generate --pool-only --limit 50 --batch-size 5`) and rehearse `--apply` on a `cp -a` copy before promoting to `.local/track-b`. Recommended agent: Antigravity PRO (`Gemini 4 Hydrogen`, High reasoning) or Codex Plus (`GPT-5.3 Codex` / `Sol 6.1`, High reasoning); fallback: Claude Code (`Sonnet`, Medium-High reasoning). Proposed independent reviewer: a separate read-only session reviewing the state JSON and copy-rehearsal diff before retained-Bank application (verify live model availability before dispatch).
- Ownership transfer: no files reserved or locked; clean working tree on `main`.
- State updates: updated `docs/decisions/OPEN_DECISIONS.md` (`ADR-012`), `docs/tasks/TASK_BACKLOG.md` (`EXAM-102` DONE, `TEST-101` DONE, `CONTENT-105` IN_PROGRESS), `plans/261209-1005-post-pitch-improvements/{plan.md,phase-01-start.md,phase-06-remaining-bugs-and-ci.md,phase-08-optional-next-wave.md}`, `docs/agents/{PROJECT_STATE.md,LAST_HANDOFF.md}`, and rebuilt `tools/progress-board/index.html`.
- Recovery notes: `.local/track-b` was never modified during Phase 8; all rehearsals used disposable `/tmp` `cp -a` copies.
