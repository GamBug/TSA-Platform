# Capacity, Waiting Room & Optimization Report (Phase 7)

Date: 2026-12-10
Scope: `OPS-108`, `OPS-106` (backup pruning & inventory), `WEB-105` (journey parity audit)

## 1. Student Frontend Bundle Splitting (`apps/candidate-web`)

- **Changes**:
  - Split `FullTestGate` out of `SimulationScreen.tsx` into `apps/candidate-web/src/screens/FullTestGate.tsx`.
  - Lazy-loaded `AdminScreen`, `AboutScreen`, `SimulationScreen`, `AttemptScreen` (in `App.tsx`) and `ResultView` (in `AttemptScreen.tsx`) with Vietnamese `<Suspense>` fallbacks.
  - Configured Vite 8 `build.rolldownOptions.output.codeSplitting.groups` (`react-vendor`, `katex`, `admin`) and `build.modulePreload.resolveDependencies` so `/student/` preloads only `rolldown-runtime` and `react-vendor`.
  - Added `SITE_AT_CAPACITY` (503) redirect to `/waiting-room.html` in `apps/candidate-web/src/api/public.ts`.

| Metric | Before | After | Target |
|---|---:|---:|---|
| Initial JS on `/student/` (`index` + `react-vendor` + runtime) | `823.60 kB` (`gzip 237.78 kB`) | `251.77 kB` (`gzip 79.87 kB`) | `< 280 kB` |
| `katex` JS chunk (lazy-loaded on test/admin only) | bundled in entry | `258.90 kB` (`gzip 77.67 kB`) | split |
| `admin` JS chunk (lazy-loaded on `?page=admin` only) | bundled in entry | `248.21 kB` (`gzip 67.96 kB`) | split |
| `SimulationScreen` / `AttemptScreen` / `ResultView` / `AboutScreen` | bundled in entry | `24.46 kB` / `16.49 kB` / `3.79 kB` / `2.30 kB` | split |
| Vite `>500 kB` chunk warnings | 1 warning | 0 warnings | 0 |

## 2. Database Speedups & Pool Tuning (Measured on `cp -a` Bank Copy)

- **Changes**:
  - `src/local/public-demo-speedups.mjs`: restricted `demo_question_sources_done` to `APPROVED` + delivery-checked versions (safe in both local and public modes), added matching `demo_question_ancestors_done` / `demo_question_ancestors` cache with `_uncached` fallback and ACL/equality proof, and added `demo_form_slots_question_idx` on `tsa.form_slots(question_id)`.
  - `src/local/uni-demo.mjs`: enabled `applyPublicDemoSpeedups(ownerPool)` safely in both local and public modes.
  - `src/local/track-b.mjs`: increased `examPool` (`max: 4 -> 16`, `connectionTimeoutMillis: 5000 -> 15000`) and `identityPool` (`max: 4 -> 8`, `connectionTimeoutMillis: 2000 -> 10000`).
  - Note: an `EXPLAIN (ANALYZE, BUFFERS)` experiment adding `ANALYZE` after `pg_restore` regressed `serviceV5.create` (`2437–2643 ms` -> `2782–2850 ms`), so `ANALYZE` was **not** added. `captureStandaloneManifest` (SQL stock + JS solver) improved from `694 ms` to `593 ms`.

## 3. Concurrency Benchmark (`scripts/benchmark-capacity.mjs`)

Measured locally on a `cp -a` copy of `.local/track-b` (`PG 18.7`, `30%` `/api/v5` full 100-question tests + `70%` `/api/v4` 40-question section tests, 5 answer saves per virtual device):

### Before pool tuning (`examPool max: 4`, `identityPool max: 4`)

| Concurrency | Succeeded / Total | Error rate | `create` p50 / p95 (ms) | Overall p50 (ms) | RSS (MB) |
|---:|---:|---:|---:|---:|---:|
| 5 | 5 / 5 | 0% | 2,902 / 3,244 | 72 | 894 |
| 10 | 10 / 10 | 0% | 5,318 / 6,536 | 199 | 882 |
| 20 | 20 / 20 | 0% | 11,475 / 13,588 | 341 | 948 |
| 35 | 28 / 35 | 20% (`503`) | 15,781 / 18,656 | 502 | 970 |
| 50 | 16 / 50 | 68% (`503`) | 16,916 / 18,564 | 223 | 1,126 |

### After pool tuning (`examPool max: 16`, `identityPool max: 8`)

| Concurrency | Succeeded / Total | Error rate | `create` p50 / p95 (ms) | Overall p50 (ms) | RSS (MB) |
|---:|---:|---:|---:|---:|---:|
| 5 | 5 / 5 | 0% | 2,136 / 3,294 | 32 | 975 |
| 10 | 10 / 10 | 0% | 3,630 / 5,028 | 60 | 1,295 |
| 20 | 20 / 20 | 0% | 7,746 / 9,518 | 155 | 1,964 |
| 35 | 35 / 35 | 0% | 12,757 / 15,553 | 265 | 2,250 |
| 50 | 50 / 50 | 0% | 18,753 / 22,912 | 350 | 2,642 |

- Local zero-error ceiling: `50` devices (`65%` = `32` devices). Because the shared VPS has lower CPU/RAM than this laptop, the owner should run the VPS benchmark during an off-peak window and set `DEMO_MAX_ACTIVE_DEVICES` in `/etc/tsa/demo.env` accordingly:
  ```sh
  node scripts/benchmark-capacity.mjs --origin https://tsa.smartnovi.tech --levels 5,10,15,20,25
  ```

## 4. Static Waiting Room & Active-Device Gate

- `infra/server/waiting-room.html`: `2,636 bytes` (`< 4 KB`), zero external assets, Vietnamese explanation, 15–25s jittered auto-retry + manual button.
- `src/http/capacity-gate.mjs`: in-memory active-session gate (`DEMO_MAX_ACTIVE_DEVICES`, 20-minute sliding idle TTL, bounded key map, zero DB queries). Unconditionally bypasses `/healthz`, `/waiting-room.html`, `/local/admin/*`, `/api/admin/*`, `/student/?page=admin`, and any request carrying a registered active `tsa_local_session` cookie.
- `infra/server/nginx-tsa.conf`: adds `limit_conn_zone` (`tsa_conn`, 30 concurrent per IP), `limit_req_zone` burst smoothing on `/local-auth/guest` and `/local/feedback`, and `error_page 502 503 504 /waiting-room.html` served statically from `/opt/tsa-platform/current/infra/server`.
- `AdminScreen.tsx` & `/local/admin/overview`: exposes live `traffic` counters (`activeDevices / maxActiveDevices · waitingRoomHits`) to `AdminBao`.

## 5. Disk Cleanup & Legacy Parity Audit (`OPS-106`, `WEB-105`)

- **Backups pruned (`OPS-106`)**: `.local/track-b-backups/` reduced from `2.7 GB` to `1.3 GB` (`1.4 GB` freed), retaining `pre-section-refile-261129` (newest pre-2026-12-06 physical backup), all 8 post-2026-12-06 milestone backups, `publish-tyulmq` (live rc2) + `publish-l07Lag`, and the 5 newest `before-start-*` directories.
- **Journey parity (`WEB-105`)**:
  - Covered by React Playwright + PG suites: section tests (`verify-student-web-browser.mjs`, `verify-student-web-public.mjs`), full simulation 6/100 + 100-item review (`verify-student-web-browser.mjs`), 6 interaction types (`numeric`, `cloze`, `matching` drag & tap), reload persistence (`AttemptScreen` & `SimulationScreen`), keyboard navigation + 44px tap targets + 360/390/768/1280/1440px reflow, `submit-cancel` dialog cancellation (ported in Phase 7 to `verify-student-web-browser.mjs`), guest isolation & rate limiting (`uni-demo-public.test.mjs`, `test:student`), allocation races & expiry (`test:attempts`, `test:student`), and private image delivery (`verify-uni-demo-browser.mjs`, `test:media`).
  - Retired product modes (`short`, `fixed`, `topic` in `verify-student-browser.mjs`): out of student scope (`MVP_SCOPE` / `PROJECT_STATE`).
  - Remaining legacy code/docs awaiting explicit owner authorization to retire `test:b0` / `review-demo` / `fixture-demo` / pinned `docs:check` entries: `apps/practice-prototype/public/app/{main,staff,simulation,topic-practice,math,question-media,exam-shortcuts,api}.js` (still imported by `npm run test:b0` inside `verify`, `fixture-demo.test.mjs` in `test:student`, and `review-demo.test.mjs` in `test:bank`) and pinned docs in `scripts/check-docs.mjs` (`docs/tasks/IMPLEMENTATION_ROADMAP.md`, `docs/research/TSA_DEEP_RESEARCH.md`, `docs/reviews/ARCHITECTURE_REVIEW_001.md`, `docs/research/VN_EXAMS_UI_GAP_ANALYSIS.md`, `docs/archive/2026-11-08/*`). `persistent-api.js` and `demo-notice.js` stay active for `apps/candidate-web` and runtime tests.

## 6. Verification Summary (2026-12-10, Latest Runs on Final Code)

- `node --test tests/ai/capacity-gate.test.mjs`: PASS (2/2 tests, `0` failures).
- `npm run verify:student`: PASS (`tsc --noEmit`, `vite build` with `0` `>500 kB` warnings and `251.77 kB` initial JS, `test:student-web` 26/26 tests).
- `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db`: PASS (`11m 4s`, 28/28 PostgreSQL suites, 0 failures — including `test:demo:uni` 21/21 and `test:demo:public` 18/18).
- `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:browser`: PASS (desktop + mobile + mixed, 40/40 practice + 6/100 simulation, `submit-cancel` check).
- `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:public`: PASS (`desktop-1280`, `tablet-768`, `phone-360`, view-only `AdminBao`, `/waiting-room.html` static check).
- `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser`: PASS (cards, mixed section v4 40/40, full simulation 6/100, admin tabs, feedback inbox, AI studio, live site tab; `cleanup.listening: false`).
