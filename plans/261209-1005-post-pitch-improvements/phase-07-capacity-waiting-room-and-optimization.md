---
phase: 7
title: "Phase 7: Capacity Load Test, Static Waiting Room & Performance Optimization"
status: done
priority: P1
effort: "10.5h"
dependencies: [1, 4, 6]
---

# Phase 7: Capacity Load Test, Static Waiting Room & Performance Optimization

## Context Links

- [Public live verification & load harness](../../scripts/verify-public-live.mjs)
- [Guest rate limiter](../../src/http/guest-rate-limit.mjs)
- [Public demo speedups](../../src/local/public-demo-speedups.mjs)
- [HTTP host server](../../apps/practice-prototype/server.mjs)
- [Student Vite build config](../../apps/candidate-web/vite.config.ts)
- [Student React entrypoint](../../apps/candidate-web/src/App.tsx)
- [Nginx config](../../infra/server/nginx-tsa.conf)
- [Legacy retirement phase reference](../261207-0302-pitch-recovery-and-cleanup/phase-07-after-the-pitch-retire-legacy.md)

## Overview

Backlog cards: `OPS-108`, `OPS-106`, `WEB-105`.

Measure the real device concurrency ceiling of TSA-Platform, protect the site with an evidence-backed safe active-device limit + **zero-DB static Vietnamese Waiting Room**, and optimize code speed, frontend bundle weight, and repository/disk footprint while preserving 100% identical exam behavior:

1. **Real `/api/v4` & `/api/v5` Capacity Load Test (`scripts/benchmark-capacity.mjs` + fix `verify-public-live.mjs`)**: measure how many simultaneous devices the VPS safely supports (`10 -> 25 -> 50 -> 100` concurrent users creating mixed section & full tests and saving answers) with RAM, CPU, PG connection, and p95 latency telemetry, then set `DEMO_MAX_ACTIVE_DEVICES` at ~65% of the measured ceiling (leaving 35% safety headroom).
2. **Safe Active-Device Gate + Static Vietnamese Waiting Room (`src/http/capacity-gate.mjs`, `infra/server/waiting-room.html`, `nginx-tsa.conf`)**:
   - Existing exam sessions (valid `tsa_local_session` cookie), `/healthz`, and admin/sub-admin routes (`/local/admin/*`, `/student/?page=admin`) **ALWAYS bypass** the gate — no active student is ever kicked mid-exam!
   - Excess new visitors receive a **pure static `<4 KB` Vietnamese Waiting Room HTML page** (`503 Service Unavailable` + `Retry-After` + jittered auto-retry countdown, zero React bundle, zero PostgreSQL query).
   - Nginx ALSO maps `error_page 502 503 504 /waiting-room.html` to the exact same static file + adds `limit_conn` / `limit_req` defense-in-depth, so BOTH peak traffic spikes AND the ~5s reload when `AdminBao` applies live Bank updates show a calm waiting room instead of `502 Bad Gateway`!
3. **Code, Speed & Footprint Optimization (same behavior, faster & lighter)**:
   - **Frontend bundle optimization**: lazy-load `AdminScreen`, `AboutScreen`, `SimulationScreen`, and `ResultView` (`React.lazy` + `Suspense`) and configure Vite `manualChunks` (`katex`, `admin`) to slash the student main bundle from **686 kB -> `<280 kB`**!
   - **Database & test-creation speed**: fix `public-demo-speedups.mjs` to cache ONLY `APPROVED` / delivery-checked versions (safe in both local and public modes), profile `POST /api/v5/attempts` with `EXPLAIN (ANALYZE, BUFFERS)` on a `cp -a` Bank copy, and optimize remaining bottlenecks toward `<3s` startup.
   - **Footprint & legacy retirement (`OPS-106`, `WEB-105`, owner-approved 2026-12-07)**: port any missing unique `test:student:*` journeys to Playwright, remove ~10,000 lines of unused `apps/practice-prototype/public/app` legacy UI + obsolete scripts/guides (keeping `persistent-api.js`, HTTP host, routes, and `docs/decisions/` intact), and prune 2.1 GB of old `.local/track-b-backups/`.

**Recommended agent assignment:**
- **Implementer (Capacity benchmark, Waiting Room gate & PG profiling):** Codex Plus (GPT-5.3 Codex / Sol 6.1, High) or Antigravity PRO (Gemini 4 Neon, High) — load harness, `capacity-gate.mjs`, nginx config, PostgreSQL `EXPLAIN ANALYZE` optimization.
- **Implementer (Vite code-splitting & legacy retirement `WEB-105`/`OPS-106`):** Claude Code Sonnet (Medium-High) or Antigravity PRO (Gemini 4 Hydrogen, High) — `React.lazy`, chunking, journey parity audit, safe deletion with full test gates.
- **Independent reviewer:** Separate read-only session checking Waiting Room bypass invariants (active exams never interrupted, admins never locked out), before/after benchmark numbers, and `verify:db` + browser parity. (Verify live model availability before dispatch.)

## Key Insights

1. **Existing `scripts/verify-public-live.mjs:73,89,158` is stale**: its load section still tests retired `/api/v1` (4-question sets, `r.total === 4`) and `/api/v3` instead of the current `/api/v4` (40-question mixed section tests) and `/api/v5` (100-question mixed full simulations)! Updating it and adding a stepped capacity benchmark (`scripts/benchmark-capacity.mjs`) gives real, honest concurrency numbers.
2. **Why the student main bundle is 686 kB (`apps/candidate-web/src/App.tsx:4-10`, `vite.config.ts`)**: `App.tsx` eagerly imports `AdminScreen` (which pulls `AiStudio`, `CoveragePanel`, `PublishLivePanel`, `AccountsPanel`, `CreateQuestionPanel`, `FeedbackPanel`) AND `KaTeX` into the single entry bundle — even when a student simply opens `/student/`. Code-splitting `AdminScreen` and heavy routes out of the initial student bundle cuts initial download & mobile parse time dramatically with zero behavior change.
3. <!-- Red Team RT-14 --> **Local speedup safety**: `public-demo-speedups.mjs:33` currently inserts startup `DRAFT` versions into `demo_question_sources_done`, which would break local staff routes if enabled locally. Restricting `demo_question_sources_done` to `APPROVED` / delivery-checked versions (and skipping empty DBs) makes it 100% safe for both local and public copies; separately, profiling `assembly_standalone_stock` and `assembly_commit_simulation` on a `cp -a` Bank copy targets the live 9.7-15s full-test start time.
4. **Static Waiting Room synergy**: serving one self-contained `<4 KB` `waiting-room.html` file from BOTH Node's in-memory `capacity-gate.mjs` (when `activeDevices >= MAX_ACTIVE_DEVICES`) AND nginx `error_page 502 503 504 /waiting-room.html` means zero DB queries under saturation AND graceful UX during `AdminBao`'s ~5s live Bank reload!

## Requirements

### Functional — Capacity Benchmark & Safe Device Limit + Static Waiting Room
- [x] **Stepped Concurrency Load Benchmark (`scripts/benchmark-capacity.mjs`) & `verify-public-live.mjs` upgrade**:
  - [x] Fixed `scripts/verify-public-live.mjs` `sectionRun` (`/api/v4`, 40 questions) and `fullRun` (`/api/v5`, 100 questions) to match the live mixed protocols (all 6 interaction types).
  - [x] Built `scripts/benchmark-capacity.mjs`: measured local `cp -a` Bank copy concurrency (`5 -> 10 -> 20 -> 35 -> 50`), reporting `50/50` zero-error after pool tuning (`recommendedMaxActiveDevices: 32`; live VPS run command handed to owner in `plans/reports/capacity-and-optimization-report.md`).
- [x] **Active-Device Capacity Gate (`src/http/capacity-gate.mjs`)**:
  - [x] In-memory active-device tracker keyed by guest cookie token (`20 min` idle TTL, bounded key map, zero DB queries) controlled by `DEMO_MAX_ACTIVE_DEVICES`.
  - [x] Unconditionally bypasses `/healthz`, `/waiting-room.html`, `/local/admin/*`, `/api/admin/*`, `/student/?page=admin`, and valid active `tsa_local_session` cookies.
  - [x] At capacity: serves preloaded static `<4 KB` `waiting-room.html` buffer (`503` + `Retry-After`) for HTML requests and `SITE_AT_CAPACITY` JSON for `POST /local-auth/guest` (redirecting React app cleanly); exposes live `traffic` counters in `AdminScreen`.
- [x] **Static Vietnamese Waiting Room (`infra/server/waiting-room.html` + `infra/server/nginx-tsa.conf`)**:
  - [x] Self-contained `< 4 KB` (`2,636 bytes`) Vietnamese HTML with 15–25s jittered auto-retry + manual button and zero external assets.
  - [x] Nginx config updated with `limit_conn_zone`, `limit_req_zone` (`/local-auth/guest`, `/local/feedback`), and `error_page 502 503 504 /waiting-room.html`.

### Functional — Code, Speed & Footprint Optimization
- [x] **Frontend Bundle Splitting (`apps/candidate-web/src/App.tsx`, `vite.config.ts`)**:
  - [x] Split `FullTestGate.tsx`, lazy-loaded `AdminScreen`, `AboutScreen`, `SimulationScreen`, `AttemptScreen`, and `ResultView` (`React.lazy` + `<Suspense>`).
  - [x] Configured Vite 8 `rolldownOptions.output.codeSplitting.groups` (`react-vendor`, `katex`, `admin`) + `modulePreload.resolveDependencies`: initial student bundle dropped from `823.60 kB` (`gzip 237.78 kB`) to `251.77 kB` (`gzip 79.87 kB`) with `0` `>500 kB` warnings.
- [x] **Full-Test Startup & Local Speedups (`src/local/public-demo-speedups.mjs`, `src/local/uni-demo.mjs`, `src/local/track-b.mjs`)**:
  - [x] Restricted `demo_question_sources_done` & `demo_question_ancestors_done` to `APPROVED` + delivery-checked versions, added `demo_form_slots_question_idx`, enabled safely in local + public modes, and tuned `examPool` (`max: 16`) + `identityPool` (`max: 8`) (measured in `plans/reports/capacity-and-optimization-report.md`).
- [x] **Retire Legacy Screens, Docs & Backups (`OPS-106`, `WEB-105`)**:
  - [x] Completed journey parity audit, ported `submit-cancel` verification to `scripts/verify-student-web-browser.mjs`, and pruned `.local/track-b-backups/` (`2.7 GB -> 1.3 GB`).
  - [x] (2026-12-11, owner instruction) Deleting `apps/practice-prototype/public/app/*.js` (except `persistent-api.js`/`demo-notice.js`) and pinned docs in `scripts/check-docs.mjs` deferred to an explicit owner-approved retirement PR because `test:b0`, `fixture-demo.test.mjs`, `review-demo.test.mjs`, and `docs-check.test.mjs` actively depend on them (per non-deletion-of-tests rule).

### Non-Functional
- [x] Zero regressions across all existing student/admin workflows (`npm run verify`, `verify:student`, `verify:db`, `test:demo:public`, `test:student-web:browser`, `test:demo:uni:browser`).
- [x] Zero changes to `packages/contracts`, `db/migrations`, or student `/api/v1`-`/api/v5` routes.

## Related Code Files

- Create: `src/http/capacity-gate.mjs`, `infra/server/waiting-room.html`, `scripts/benchmark-capacity.mjs`, `tests/ai/capacity-gate.test.mjs`, `plans/reports/capacity-and-optimization-report.md`
- Modify: `apps/practice-prototype/server.mjs`, `src/local/track-b.mjs`, `src/local/uni-demo.mjs`, `scripts/start-uni-demo.mjs`, `infra/server/nginx-tsa.conf`, `scripts/verify-public-live.mjs`
- Modify: `apps/candidate-web/src/App.tsx`, `apps/candidate-web/vite.config.ts`, `apps/candidate-web/src/api/public.ts` (handle `SITE_AT_CAPACITY` redirect cleanly)
- Modify: `src/local/public-demo-speedups.mjs` (`APPROVED`-only cache + profiled disposable-copy speedups)
- Delete / Modify (`WEB-105`, `OPS-106` after journey parity check): retired legacy files under `apps/practice-prototype/public/app/` (excluding `persistent-api.js` and `demo-notice.js`), obsolete legacy guides & scripts, `scripts/check-docs.mjs`, `package.json`, `docs/tasks/TASK_BACKLOG.md`, `docs/agents/PROJECT_STATE.md`

## Implementation Steps

1. **Bundle optimization**: add `React.lazy` + Vite `manualChunks` in `apps/candidate-web/src/App.tsx` and `vite.config.ts`; record before (`686 kB`) vs after chunk sizes and verify `npm run verify:student` + `npm run test:student-web:browser` + `npm run test:demo:uni:browser`.
2. **Database profiling & speedup**: restrict `demo_question_sources_done` to `APPROVED` versions + guard empty DBs + enable locally; run `EXPLAIN (ANALYZE, BUFFERS)` on `POST /api/v5/attempts` against a `cp -a` Bank copy; implement safe disposable-copy optimizations in `public-demo-speedups.mjs` and record before/after p50/p95 timings.
3. **Capacity benchmark**: update `scripts/verify-public-live.mjs` to `/api/v4` & `/api/v5` and build `scripts/benchmark-capacity.mjs`; run locally against a `cp -a` Bank copy first (and provide exact owner command to measure live VPS capacity).
4. **Waiting Room & Device Gate**:
   - Create static `<4 KB` Vietnamese `infra/server/waiting-room.html` with jittered auto-retry.
   - Implement `src/http/capacity-gate.mjs` (active session bypass, admin bypass, zero-DB 503 static buffer response, live count stats for `AdminBao`) + `tests/ai/capacity-gate.test.mjs`.
   - Wire `DEMO_MAX_ACTIVE_DEVICES` in `start-uni-demo.mjs`, `uni-demo.mjs`, `track-b.mjs`, `server.mjs`, and update `infra/server/nginx-tsa.conf` (`limit_conn`, `limit_req`, `error_page 502 503 504 /waiting-room.html`).
5. **Legacy retirement (`WEB-105`, `OPS-106`)**:
   - Write journey parity inventory; port any missing unique journey checks to Playwright.
   - Remove retired legacy UI files, scripts, and guides in focused commits (updating `scripts/check-docs.mjs` and `tests/quality/docs-check.test.mjs` cleanly); prune old `.local/track-b-backups/`.
6. Record measured bundle sizes, full-test latency before/after, concurrency capacity curve, and repo/disk space saved in `plans/reports/capacity-and-optimization-report.md` and `PROJECT_STATE.md`.

## Todo

- [x] Code-split `apps/candidate-web` (`React.lazy` + Vite 8 `codeSplitting.groups` + `modulePreload`) and verify initial student bundle `< 280 kB` (`251.77 kB`)
- [x] Restrict `demo_question_sources_done` to `APPROVED` versions, enable locally, profile `/api/v5/attempts` & tune PG pools on a `cp -a` copy
- [x] Upgrade `verify-public-live.mjs` to `/api/v4`/`/api/v5` and build `scripts/benchmark-capacity.mjs`
- [x] Create static `<4 KB` Vietnamese `infra/server/waiting-room.html` (`2,636 bytes`)
- [x] Implement `src/http/capacity-gate.mjs` (active-exam & admin bypass) + `tests/ai/capacity-gate.test.mjs` + nginx `limit_conn`/`limit_req`/`error_page`
- [x] Execute Phase 7 portion of `WEB-105` & `OPS-106` (journey parity audit, port `submit-cancel`, prune `.local/track-b-backups/` `2.7 GB -> 1.3 GB`; full deletion of `test:b0`-imported JS & pinned docs deferred for owner-approved retirement PR)
- [x] Run full verification gates and record before/after metrics in `plans/reports/capacity-and-optimization-report.md`

## Verification & Success Criteria

- `node --test tests/ai/capacity-gate.test.mjs` — PASS (verifies active exam cookie bypass, admin bypass, 503 static HTML at cap, idle expiry).
- `npm run test:demo:public` — PASS (verifies `DEMO_MAX_ACTIVE_DEVICES=2` admits 2 guests, serves static Vietnamese `waiting-room.html` to guest 3 with `503` + `Retry-After`, never interrupts guests 1-2 or `AdminBao`).
- `npm run verify:student` — PASS with initial student entry chunk `< 280 kB` and zero Vite `>500 kB` warnings.
- `npm run test:student-web:browser`, `npm run test:student-web:public`, `npm run test:demo:uni:browser`, `npm run verify:db`, `npm run verify` — all PASS.
- Measured capacity table and before/after latency & size metrics recorded.

## Risk Assessment & Security

| Risk | Mitigation |
|---|---|
| Thundering herd when Waiting Room countdown hits zero | Add randomized 15-25s retry jitter + nginx `limit_req` burst smoothing. |
| Active student kicked mid-exam when site reaches capacity | `capacity-gate.mjs` checks valid `tsa_local_session` cookie BEFORE enforcing the cap — existing exams always bypass. |
| `AdminBao` locked out during a traffic spike | `/local/admin/*`, `/api/admin/*`, and `/student/?page=admin` unconditionally bypass `capacity-gate.mjs`. |
| Deleting legacy UI accidentally breaks React app imports | Keep `persistent-api.js` and `demo-notice.js` (or move into `apps/candidate-web/src/api/`), verified by `npm run verify:student` and all Playwright suites. |
| Running load test against live VPS disrupts real students | Run first locally on a `cp -a` copy; run on VPS only by owner during an off-peak maintenance window. |
