# Handoff — Phase 3 fail-closed OpenRouter Free provider and live quality warning (`AI-106`)

- Date/time and agent identity/role: 2026-12-10 07:38 – 07:50 Asia/Bangkok (UTC+7). Antigravity, Gemini 4 Hydrogen (High), implementer.
- Task ID / status / accountable implementer: `AI-106` (Phase 3 of [post-pitch plan](../../plans/261209-1005-post-pitch-improvements/phase-03-openrouter-free-provider.md)), `DONE`, Antigravity / Gemini 4 Hydrogen.
- Scope and exclusions:
  - Implemented `src/local/admin/openrouter-free.mjs`: dedicated `OPENROUTER_FREE_API_KEY` resolution (with `OPENROUTER_FREE_ALLOW_SHARED_KEY` ignored when `isPublic` is true), strict `isZeroPrice` (`/^(?:0(?:\.0+)?)$/`) & `isZeroPricing` validation across all required pricing fields (`prompt`, `completion`, `request`, `image`, `web_search`, `internal_reasoning`) plus any extra own pricing fields, cached `fetchFreeModels` failing closed to `'openrouter/free'` on catalog failure, atomic `0600` `createFreeUsageLedger` (`openrouter-free-usage.json`) with synchronous `reserve(username)` and persisted `circuitTripped` on `usage.cost > 0`, and `askOpenRouterFree` with `HTTP-Referer` / `X-Title` headers, single `404`/`429`/`503` fallback to `'openrouter/free'`, and `error.retry = false`.
  - Registered `'openrouter-free'` (`costTier: 'free'`) in `src/local/admin/ai-agents.mjs`, tagged existing providers (`claude`/`codex`/`agy` as `'subscription'`, `openai`/`endpoint` as `'paid'`), and enforced `allowedCostTiers` before CLI spawns or `OPENAI_API_KEY` checks in `agentCatalog` and `runAgentTask`.
  - Updated `src/local/admin/ai-studio.mjs` to enforce `effectiveTiers` across `catalog`, `defaults`, `cleanSettings`, `callAgent`, `figureAgent`, `runReview`, `rateBatch`, and `writeTurn`; added `disableJev`, per-user active free-turn lock (`activeFreeUsers`), compact writer prompt (>=55% smaller for free-model context limits), `maxRounds = 2` cap, `OTHER_SECTION` second-write rerun skip, `generatedViaFreeApi: true` batch flag, and `openRouterFreeStatus()`.
  - Wired `openRouterFree` in `src/local/admin/admin-routes.mjs` (`overview` + role/live-mode guards on `ai/catalog`, `ai/session/*`, and `generate`) and wired live free AI Studio (`allowedCostTiers: ['free']`, `disableJev: true`, `isPublic: true`) in `src/local/uni-demo.mjs`; added `OpenRouterFreeStatus` and persistent `studio-free-api-warning` notice in `apps/candidate-web/src/api/admin.ts` and `AiStudio.tsx`.
  - Excluded: Phase 4 (`WEB-110` full live Bank `adminJobs`, rolling backups, inline/manual editors, VI Admin UI), Phase 5 (`WEB-111`), Phase 6 (`AI-101`, `TEST-101`, `OPS-103`, `CONTENT-104`), `packages/contracts`, `db/migrations`, `.local/track-b`, and `git push` / `npm run publish:live`.
- Starting repository state: branch `main` at `fccf0c6` (clean working tree).
- Current Git reference: branch `main`, implementation commit `3c91894`, followed by tracking/handoff commit on local `main`.
- Files changed:
  - Provider & Studio backend: `src/local/admin/openrouter-free.mjs`, `src/local/admin/ai-agents.mjs`, `src/local/admin/ai-studio.mjs`, `src/local/admin/admin-routes.mjs`, `src/local/uni-demo.mjs`.
  - Admin frontend: `apps/candidate-web/src/api/admin.ts`, `apps/candidate-web/src/screens/AiStudio.tsx`.
  - Tests: `tests/ai/openrouter-free.test.mjs`, `tests/ai/child-environment.test.mjs`, `tests/integration/local/ai-studio.test.mjs`, `tests/integration/local/uni-demo-public.test.mjs`.
  - Tracking: `docs/tasks/TASK_BACKLOG.md`, `plans/261209-1005-post-pitch-improvements/{plan.md,phase-03-openrouter-free-provider.md}`, `docs/agents/LAST_HANDOFF.md`, `tools/progress-board/index.html` (gitignored, rebuilt).
- Decisions: followed approved `ADR-011` (`Status: APPROVED`, 2026-12-10); kept `reviews.json` entries backwards-compatible with existing `ai-studio.test.mjs` deepEqual checks while stamping `generatedViaFreeApi: true` on free batches.
- Implementation or documentation outcome: `AI-106` / Phase 3 complete with fail-closed zero-cost OpenRouter `:free` provider, CLI/Jev isolation, quota ledger, persisted circuit breaker, and live-web warning contract verified locally using injected `fetchImpl` and fake CLIs (zero paid API calls).

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `node --test tests/ai/openrouter-free.test.mjs tests/ai/child-environment.test.mjs tests/integration/local/ai-studio.test.mjs` | Node.js 24.18.0, 2026-12-10 | PASS: 37/37 tests, 0 failures | Uses fake `fetchImpl` and fake CLI binaries |
| `npm run verify` | Node.js 24.18.0, 2026-12-10 | PASS: typecheck, build, test:built, test:consumers, npm test, test:b0, test:offline, test:docs, test:progress-board, contracts:check, contracts:consumer-check, docs:check (0 errors) | Offline CI gate |
| `npm run verify:student` | Node.js 24.18.0, 2026-12-10 | PASS: tsc, Vite build, 22/22 unit tests | Unit tests only |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | PostgreSQL 18.7, 2026-12-10 | PASS: 42/42 tests, 0 failures | Rehearsal archive + mock studio |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | PostgreSQL 18.7, 2026-12-10 | PASS: 16/16 tests, 0 failures | Loopback proxy simulation |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni` | PostgreSQL 18.7, 2026-12-10 | PASS: 21/21 tests, 0 failures | — |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:auth` | PostgreSQL 18.7, 2026-12-10 | PASS: 5/5 tests, 0 failures | — |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Chromium + PG 18.7, 2026-12-10 | PASS: 12 browser checks, 0 leftovers | Owner UI tested on rehearsal |
| `npm run progress:build` | Node.js 24.18.0, 2026-12-10 | PASS: rebuilt `tools/progress-board/index.html` | Local static artifact |

Tests not executed: full `npm run verify:db` (28 PG suites), `npm run test:student-web:browser`, `npm run test:student-web:public`, Firefox suites, `test:corpus:private`, and real OpenRouter `:free` network calls (zero live HTTP calls made in tests).
Independent review: NOT PERFORMED (recommended before pushing/deploying).

## Continuation

- Known issues / blockers: local `main` is ahead of `origin/main` and live `tsa.smartnovi.tech`; live VPS `/etc/tsa/demo.env` will need `OPENROUTER_FREE_API_KEY` (a `$0`-limit OpenRouter key) and an explicit strong `DEMO_ADMIN_PASSWORD` before enabling live admin/AI Studio.
- Remaining work: Phase 4 (`WEB-110` live Bank `adminJobs`, rolling backups, inline/manual editors, VI Admin UI), Phase 5 (`WEB-111`), Phase 6 (`AI-101`, `TEST-101`, `OPS-103`, `CONTENT-104`), and Phase 7 (`OPS-108`, `OPS-106`, `WEB-105`).
- Recommended next action: start Phase 4 (`WEB-110`, now unblocked after Phase 2 `AUTH-101` and Phase 3 `AI-106`) or Phase 6 (`AI-101`/`TEST-101`). Recommended agent: Antigravity PRO (Gemini 4 Hydrogen, High) or Codex Plus (GPT-5.3 Codex, High) for Phase 4 live-parity backend (`adminJobs`, rolling backups, `server.mjs` pre-auth body limits, `bank:pull-live`), with a separate read-only reviewer before merge.
- Ownership transfer: all files released.
- State updates: updated `docs/tasks/TASK_BACKLOG.md` (`AI-106` DONE), `plans/261209-1005-post-pitch-improvements/{plan.md,phase-03-openrouter-free-provider.md}`, `docs/agents/LAST_HANDOFF.md`, and rebuilt `tools/progress-board/index.html` via `npm run progress:build`.
- Recovery notes: all Phase 3 changes are committed locally on `main` (`3c91894` + tracking commit); `origin/main` remains untouched until the owner pushes.
