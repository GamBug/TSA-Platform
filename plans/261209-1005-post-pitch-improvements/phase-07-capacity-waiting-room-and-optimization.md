---
phase: 7
title: "Phase 7: Capacity Load Test, Static Waiting Room & Performance Optimization"
status: todo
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
- [ ] **Stepped Concurrency Load Benchmark (`scripts/benchmark-capacity.mjs`) & `verify-public-live.mjs` upgrade**:
  - Fix `scripts/verify-public-live.mjs` `sectionRun` (`/api/v4`, 40 questions) and `fullRun` (`/api/v5`, 100 questions) to match the live mixed protocols.
  - Build `scripts/benchmark-capacity.mjs` (runs against a local `cp -a` Bank copy first, then owner-run against VPS during an approved test window): ramps concurrent virtual devices (`5 -> 10 -> 20 -> 35 -> 50 -> ...`), mixing section tests, full tests, and realistic answer-save traffic, reporting p50/p95/max latencies, error rate, RAM/RSS, and recommended `DEMO_MAX_ACTIVE_DEVICES` (65% of max zero-error `<3s` p95 concurrency).
- [ ] **Active-Device Capacity Gate (`src/http/capacity-gate.mjs`)**:
  - Lightweight in-memory active-device tracker keyed by guest session cookie token (with sliding idle TTL, default 20 min, bounded `maxKeys`, zero DB queries).
  - Controlled by `DEMO_MAX_ACTIVE_DEVICES` (integer; disabled when unset locally, configured from benchmark result on VPS).
  - **Strict bypass rules**:
    - `/healthz`, `/waiting-room.html`, `/local/admin/*`, `/api/admin/*`, and `/student/?page=admin` ALWAYS bypass.
    - Any request carrying an already-active valid `tsa_local_session` cookie ALWAYS bypasses (students already inside an exam are NEVER kicked to the waiting room!).
  - **At capacity (`active >= DEMO_MAX_ACTIVE_DEVICES`)**:
    - HTML document requests (`GET /`, `/student/`, `Accept: text/html`) return `503 Service Unavailable`, `Cache-Control: no-store`, `Retry-After: <seconds>`, serving the preloaded static `waiting-room.html` buffer straight from memory (0 disk I/O, 0 DB query!).
    - `POST /local-auth/guest` returns `503` JSON `{ error: 'SITE_AT_CAPACITY', retryAfterSeconds, waitingRoomPath: '/waiting-room.html' }` so the React app redirects cleanly to `/waiting-room.html` if a visitor had the landing page open before saturation.
  - Expose live `activeDevices` / `maxActiveDevices` / `waitingRoomHits` counters inside `AdminBao`'s `overview` dashboard (non-technical "Current traffic" strip!).
- [ ] **Static Vietnamese Waiting Room (`infra/server/waiting-room.html` + `infra/server/nginx-tsa.conf`)**:
  - Self-contained single HTML file `< 4 KB` (inline CSS, ~15 lines vanilla JS, zero external fonts/CDNs/frameworks), matching TSA Practice's editorial paper aesthetic.
  - Clear Vietnamese message: *"Hệ thống đang có nhiều thí sinh truy cập cùng lúc (hoặc đang cập nhật đề thi mới). Trang sẽ tự động kết nối lại sau ít giây — bạn không cần tải lại thủ công."*
  - Automatic countdown timer with randomized jitter (`15-25s`) + manual **"Thử vào lại ngay"** button so returning users do not create a thundering herd.
  - Nginx config adds `limit_conn_zone` (per-IP max concurrent connections), `limit_req_zone` (burst protection on `/local-auth/guest` & `/local/feedback`), and `error_page 502 503 504 /waiting-room.html` mapped directly to disk (`internal` / static location) so even during a 5s systemd reload, visitors see the Waiting Room.

### Functional — Code, Speed & Footprint Optimization
- [ ] **Frontend Bundle Splitting (`apps/candidate-web/src/App.tsx`, `vite.config.ts`)**:
  - Convert `AdminScreen`, `AboutScreen`, `SimulationScreen`, and `ResultView` to `React.lazy()` + clean Vietnamese `<Suspense>` fallback.
  - Configure Vite `rollupOptions.output.manualChunks` separating `react-vendor`, `katex`, and `admin` chunks; verify Vite build warning (`>500 kB`) disappears and initial student landing chunk drops from **686 kB -> `<280 kB`**!
- [ ] **Full-Test Startup & Local Speedups (`src/local/public-demo-speedups.mjs`, `src/local/uni-demo.mjs`)**:
  - Restrict `demo_question_sources_done` to `APPROVED` / delivery-checked versions and guard empty DBs; enable safely in local mode too.
  - Profile `POST /api/v5/attempts` (`EXPLAIN (ANALYZE, BUFFERS)`) on a `cp -a` Bank copy to identify why live full-test creation takes 9.7-15s even with `applyPublicDemoSpeedups`; apply safe disposable-copy SQL/index/planner speedups (zero migrations; document before/after timings in `plans/reports/`).
- [ ] **Retire Legacy Screens, Docs & 2.1 GB Backups (`OPS-106`, `WEB-105`, owner-approved 2026-12-07)**:
  - Build journey parity inventory comparing `test:student:*` against React Playwright suites; port any missing unique checks to `scripts/verify-student-web-browser.mjs`.
  - Delete retired `apps/practice-prototype/public/app` legacy HTML/JS screens (~10,000 lines, keeping `persistent-api.js`, `demo-notice.js`, `server.mjs`, and all HTTP routes intact!), clean obsolete `package.json` scripts and retired guides (`OPS-106`), update `scripts/check-docs.mjs` required/pinned lists in a reviewed diff (keeping `docs/decisions/` untouched), and prune old `.local/track-b-backups/` (keeping newest physical backup before 2026-12-06 + rolling recent backups).

### Non-Functional
- [ ] Zero regressions across all existing student/admin workflows (`npm run verify`, `verify:student`, `verify:db`, `test:demo:public`, `test:student-web:browser`, `test:demo:uni:browser`).
- [ ] Zero changes to `packages/contracts`, `db/migrations`, or student `/api/v1`-`/api/v5` routes.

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

- [ ] Code-split `apps/candidate-web` (`React.lazy` + `manualChunks`) and verify initial student bundle `< 280 kB`
- [ ] Restrict `demo_question_sources_done` to `APPROVED` versions, enable locally, profile & optimize `/api/v5/attempts` startup on a `cp -a` copy
- [ ] Upgrade `verify-public-live.mjs` to `/api/v4`/`/api/v5` and build `scripts/benchmark-capacity.mjs`
- [ ] Create static `<4 KB` Vietnamese `infra/server/waiting-room.html`
- [ ] Implement `src/http/capacity-gate.mjs` (active-exam & admin bypass) + `tests/ai/capacity-gate.test.mjs` + nginx `limit_conn`/`limit_req`/`error_page`
- [ ] Execute `WEB-105` & `OPS-106` (journey parity audit, port missing tests, delete retired legacy UI/scripts/guides, prune 2.1 GB old backups)
- [ ] Run full verification gates and record before/after metrics in `plans/reports/capacity-and-optimization-report.md`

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
