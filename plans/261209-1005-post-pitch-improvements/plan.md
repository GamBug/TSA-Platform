---
title: "Post-Pitch Improvements: Live Admin Parity, Sub-Admin (OpenRouter Free), Non-Tech UX, Feedback, Waiting Room & Optimization"
description: "Deliver full live-web AdminBao parity and role-restricted sub-admin authoring on OpenRouter free models, non-technical admin UX, choice-first in-exam student feedback, load-tested device caps with a static waiting room, speed/footprint optimizations, and verified bug fixes."
status: completed
priority: P1
effort: "63h (Phases 1-7 core) + modular Phase 8 next-wave"
branch: "main"
tags: [feature, bugfix, auth, api, frontend, backend, infra, performance]
blockedBy: []
blocks: []
created: 2026-12-09
---

# Post-Pitch Improvements Plan

## Overview

Following the lecturer pitch and owner feedback on 2026-12-09, this plan delivers seven P1 workstreams while keeping frozen student contracts (`packages/contracts`) and database migrations (`db/migrations`) untouched across all core phases:

1. **Full live-web parity for `AdminBao` + create-only `SUB_ADMIN` on OpenRouter Free**: everything `AdminBao` does locally (manage bank, publish/withhold/move, coverage, AI studio on OpenRouter Free, inline/manual editor, accounts, feedback inbox, one-click apply-to-live-students) also works on `tsa.smartnovi.tech`, with a prominent persistent warning banner telling both `AdminBao` and `SUB_ADMIN` that live web uses the free API so question quality MUST be verified carefully.
2. **Non-programmer-friendly, ultra-accessible Admin UX**: plain human labels, guided 1-click confirmation modals, AI quick presets, hidden technical logs/UUIDs behind an optional expander, and zero terminal/SSH dependency for day-to-day content work.
3. **Stronger live security + audit trail**: mandatory strong `AdminBao` password in live writable mode, per-IP/per-user rate limits, active-session management ("Sign out all devices"), append-only admin audit log, strict fail-closed OpenRouter `:free` & CLI isolation, and `SUB_ADMIN` Bank answer-key redaction by default.
4. **Choice-first student feedback (including per-question DURING exams)**: 2-tap choice-chip feedback button right inside active tests (without pausing timers or losing answers), on post-submission reviews, and site-wide, routed into a non-technical Admin Feedback Inbox.
5. **Load-tested device capacity cap + static Vietnamese Waiting Room**: benchmark real concurrent `/api/v4` & `/api/v5` device capacity, enforce a safe active-device cap (never kicking active exams or admins), and serve an ultra-light static `waiting-room.html` at 0 DB cost during peak load or brief reloads.
6. **Code, speed & footprint optimization + remaining bug fixes**: lazy-split the 686 kB student bundle (`<280 kB` initial), speed up full-test startup, add rolling backup retention, retire legacy screens/docs/2.1 GB backups (`OPS-106`, `WEB-105`), and close `AI-101`, `TEST-101`, `CONTENT-104`, `OPS-103`, and audited UI/CLI bugs.
7. **Optional next-wave proposals (Phase 8)**: modular owner-selectable enhancements (833-question explanation backfill, `EXAM-102` 4:3:3 shaping, local progress + PDF export, live Jev verification, optional TOTP 2FA).

## Locked Owner Decisions (2026-12-09)

Confirmed across two intake rounds on 2026-12-09:

| # | Topic | Approved Direction |
|---|---|---|
| A1 | Live-web `AdminBao` & `SUB_ADMIN` parity | **Full live-web parity**: all `AdminBao` capabilities run on both localhost and `tsa.smartnovi.tech` (live AI Studio uses OpenRouter Free API; Bank mutations write safely to unlocked `/var/lib/tsa/track-b` with rolling backups + one-click "Apply updates to live students" + live-vs-local sync guard). Persistent warning banner reminds `AdminBao` and `SUB_ADMIN` that live URL uses free API and quality MUST be checked carefully. |
| A2 | Account management | **Multi-account roster managed by `AdminBao`**: file-backed scrypt hashes (`.local/admin-accounts.json` locally; `/var/lib/tsa/admin-accounts.json` on VPS), no DB migration, tracks author username on every draft. |
| A3 | Sub-admin permissions | **Configurable authoring powers controlled by `AdminBao`**: hard `OWNER`-only ceiling (sub-admins can NEVER publish, withhold, move, apply live updates, manage accounts, or invoke CLIs/paid APIs), while `AdminBao` toggles per-account permissions (`canUseAiStudio`, `canCreateManual`, `canViewBank`, `canViewAnswerKeys` default `false`, `canViewHiddenQuestions` default `false`, `canViewFeedback` default `false`, per-user `dailyAiLimit`) live in `AccountsPanel`. |
| A4 | OpenRouter Free API key | **Dedicated `OPENROUTER_FREE_API_KEY` ($0-limit key) + strict `:free` / `$0`-pricing allowlist**: fail-closed `openrouter/free` auto-router + live-verified `$0` models across all pricing fields, synchronous pre-request daily/per-user quota enforcement, persisted circuit breaker. |
| A5 | Security, capacity & waiting room | **Load-tested safe device limit + static waiting room**: benchmark real concurrent devices, cap active devices safely without interrupting ongoing exams or admins, and serve a lightweight static Vietnamese Waiting Room page (`waiting-room.html`) at 0 DB cost when full or reloading. |
| A6 | Non-technical Admin UX & Feedback | **Vietnamese-first non-technical Admin UI (VI default + EN toggle) + choice-first student feedback**: eliminate dev jargon/UUIDs/typed CLI phrases in Admin UI; add 1-tap choice feedback per question DURING active tests, on review screens, and site-wide, plus browser-local practice history & printable PDF red-pen review sheet. |
| A7 | Code, speed & storage optimization | **Faster & lighter, identical behavior**: Vite lazy code-splitting, full-test startup speedup, rolling backup retention, and legacy screen/doc/backup retirement (`OPS-106`, `WEB-105`). |

## Goals

| # | Goal | Priority |
|---|---|---|
| 1 | Stabilize `main` (PG 18.x fix, progress board, fixture tests, PR `#26`, ADR-011) | P1 |
| 2 | Harden `OWNER` / `SUB_ADMIN` RBAC, session controls, secret scrubbing, and audit trail | P1 |
| 3 | Ship fail-closed OpenRouter `:free` provider with prominent live quality warning | P1 |
| 4 | Ship live-parity, non-programmer-friendly Admin & Sub-Admin workbench (inline/manual editor, bulk actions, live Bank apply + sync guard) | P1 |
| 5 | Upgrade student exam UX (full-test review, flags, shortcuts) and choice-first in-exam/general feedback + Admin Feedback Inbox | P1 |
| 6 | Close remaining backlog bugs (`AI-101`, `TEST-101`, `CONTENT-104`, `OPS-103`) and audited UI/CLI defects | P1 |
| 7 | Benchmark capacity, add safe device limiter + static Waiting Room, and optimize bundle size, startup speed, and disk footprint (`OPS-106`, `WEB-105`) | P1 |
| 8 | Present modular optional next-wave proposals for owner selection | P2 |

## Phases

| # | Phase | Priority | Effort | Dependencies | Status |
|---|---|---|---|---|---|
| 1 | [Baseline Stabilization, Branch Merges & Release Parity](./phase-01-start.md) | P1 | 2.5h | None | Done (2026-12-10) |
| 2 | [Multi-Account RBAC, Security Hardening, TOTP 2FA & Audit Trail](./phase-02-subadmin-auth-and-roster.md) | P1 | 10.5h | Phase 1 | Done (2026-12-10) |
| 3 | [OpenRouter Free API Provider (`:free`-Only Guard & Live Warning)](./phase-03-openrouter-free-provider.md) | P1 | 6.5h | Phase 1 | Done (2026-12-10) |
| 4 | [Live-Parity Non-Technical Admin & Sub-Admin Workbench](./phase-04-subadmin-workbench-and-staging.md) | P1 | 12h | Phases 2, 3 | Done (2026-12-10) |
| 5 | [Student Exam UX, Choice-First In-Exam Feedback & Print/History](./phase-05-ux-convenience-and-review.md) | P1 | 13.5h | Phases 1, 2 | Done (2026-12-10) |
| 6 | [Remaining Backlog Bug Fixes, Jev Verification & CI Hardening](./phase-06-remaining-bugs-and-ci.md) | P1 | 7.5h | Phase 1 | Bug fixes and CI checks complete. The owner-run Jev batch moved on 2026-12-18 to the [owner gates](../reports/review-261218-1346-adr015-and-owner-gates.md#owner-gates) (Jev 1.16) and ran on 2026-12-18 (5/5 answered). |
| 7 | [Capacity Load Test, Static Waiting Room & Performance Optimization](./phase-07-capacity-waiting-room-and-optimization.md) | P1 | 10.5h | Phases 1, 4, 6 | Done (2026-12-10; `OPS-106`/`WEB-105` deletion done 2026-12-11) |
| 8 | [Next-Wave Proposals (Content Campaign & Migration Tracks)](./phase-08-optional-next-wave.md) | P2 | Modular | Phases 1-7 | Done (`EXAM-102` DONE; `CONTENT-105` DONE 2026-12-11, the owner closed follow-up `CONTENT-106` on 2026-12-11) |

## Execution Order & Parallel Tracks

- **Gate 0 (before Phase 2 implementation)**: Record approved `ADR-011` in [OPEN_DECISIONS.md](../../docs/decisions/OPEN_DECISIONS.md) covering live writable `AdminBao`, `SUB_ADMIN` RBAC & answer-key redaction, file-backed account roster, OpenRouter `:free` provider boundary, in-exam student feedback store, and active-device Waiting Room gate. Record as `Status: APPROVED` once signed off (keeping `docs:check`'s pinned `PROPOSED` count `8` intact) and register new backlog card IDs in [TASK_BACKLOG.md](../../docs/tasks/TASK_BACKLOG.md).
- **Parallelizable after Phase 1**: Phase 2 (RBAC & Security), Phase 3 (OpenRouter Free Provider), and Phase 6 (Remaining Bugs & CI) touch disjoint files.
- **Phase 4** combines Phases 2 + 3 into the full live-parity non-technical Admin & Sub-Admin workbench.
- **Phase 5** runs its student exam review + in-exam feedback slice in parallel with Phase 4, then connects its Feedback Inbox tab into `AdminScreen.tsx`.
- **Phase 7** runs capacity load testing, adds the static Waiting Room, applies Vite code-splitting & PG/backup optimizations, and retires legacy code/docs (`OPS-106`, `WEB-105`, requiring `OPS-103` from Phase 6).

## Planned PR Blueprint (Phases 1–8)

Small, single-concern PRs with explicit branch names, file boundaries, dependencies, and merge gates (mirrored in `tools/progress-board/board.config.json` and auto-matched against live GitHub PRs in `tools/progress-board/index.html`):

| PR ID | Phase | Est. Window | Branch (`base: main`) | Cards | Depends On | Merge Gate |
|---|---|---|---|---|---|---|
| `PR-P1-1` | 1 | 2026-12-09 – 12-10 | `feat/progress-board` | `OPS-107` | None | `npm run verify && npm run verify:student && npm run test:db:foundation` |
| `PR-P1-2` | 1 | 2026-12-09 – 12-10 | `docs/pitch-pack-261208` (PR `#26`) | `OPS-105` | `PR-P1-1` | `npm run verify` |
| `PR-P2-1` | 2 | 2026-12-10 | `feat/multi-account-rbac-2fa` | `AUTH-101` | `PR-P1-1` | `npm run verify && npm run test:admin && npm run test:demo:public` |
| `PR-P3-1` | 3 | 2026-12-11 – 12-13 | `feat/openrouter-free-provider` | `AI-106` | `PR-P1-1` | `npm run verify && node --test tests/ai/openrouter-free.test.mjs && npm run test:admin` |
| `PR-P6-1` | 6 | 2026-12-11 – 12-12 | `fix/intake-topics-and-ci-pg` | `AI-101`, `TEST-101` | `PR-P1-1` | `npm run verify && npm run test:question-bank && npm run verify:db` |
| `PR-P6-2` | 6 | 2026-12-12 – 12-13 | `chore/extract-docs-check-and-fixes` | `OPS-103`, `CONTENT-104` | `PR-P1-1` | `npm run verify && npm run test:docs && npm run test:admin` |
| `PR-P4-1` | 4 | 2026-12-14 – 12-16 | `feat/live-admin-parity-backend` | `WEB-110` | `PR-P2-1`, `PR-P3-1` | `npm run verify && npm run test:admin && npm run test:demo:public` |
| `PR-P4-2` | 4 | 2026-12-15 – 12-17 | `feat/admin-vi-non-tech-workbench` | `WEB-110` | `PR-P4-1` | `npm run verify && npm run verify:student && npm run test:demo:uni:browser` |
| `PR-P5-1` | 5 | 2026-12-14 – 12-16 | `feat/full-sim-review-and-exam-ux` | `WEB-111` | `PR-P1-1` | `npm run verify && npm run verify:student && npm run test:student-web:browser` |
| `PR-P5-2` | 5 | 2026-12-15 – 12-17 | `feat/in-exam-choice-feedback` | `WEB-111` | `PR-P2-1`, `PR-P5-1` | `npm run verify && npm run verify:student && npm run test:demo:uni:browser` |
| `PR-P7-1` | 7 | 2026-12-18 – 12-19 | `feat/capacity-gate-waiting-room` | `OPS-108` | `PR-P4-1` | `npm run verify && npm run test:demo:public && npm run test:student-web:public` |
| `PR-P7-2` | 7 | 2026-12-19 – 12-20 | `perf/bundle-split-and-legacy-retire` | `OPS-108`, `OPS-106`, `WEB-105` | `PR-P4-2`, `PR-P6-2`, `PR-P7-1` | `npm run verify && npm run verify:student && npm run test:student-web:browser` |
| `PR-P8-1` | 8 | 2026-12-21 – 12-23 | `feat/backfill-833-explanations` | `CONTENT-105` | `PR-P4-2`, `PR-P5-1` | `npm run verify && npm run test:question-change && npm run test:bank` |
| `PR-P8-2` | 8 | 2026-12-22 – 12-24 | `feat/shaped-tests-433-adr` | `EXAM-102` | `PR-P7-2` | `npm run verify && npm run verify:db` |

## Cross-Cutting Invariants

- **Frozen contracts & schema**: Phases 1-7 make **zero** changes to `packages/contracts`, `db/migrations`, or student `/api/v1`-`/api/v5` routes.
- **Zero paid-call & CLI-escalation risk**: `allowedCostTiers: ['free']` is enforced fail-closed inside `callAgent()`, `defaults()`, `cleanSettings()`, `figureAgent()`, `runReview()`, and `rateBatch()`; `SUB_ADMIN` and public-mode studios can NEVER spawn `claude`/`codex`/`agy`, call OpenAI, or invoke paid Jev (`disableJev: true` on public VPS).
- **No direct publication by sub-admins**: `SUB_ADMIN` is blocked (`403 ROLE_FORBIDDEN`) from `publish`, `withhold`, `restore`, `move`, `bulk-change`, `live-apply`, `/api/admin/live/*`, `ai/session/publish`, and `/local/admin/accounts/*`; sub-admin drafts save ONLY via `POST /local/admin/drafts/submit` with server-assigned `GPT-` IDs (`SRC-` rejected).
- **Live-web safety & zero data clobber**: Writable live admin (`DEMO_LIVE_ADMIN_ENABLED=true`) refuses startup if `AdminBao` still uses committed `DEFAULT_PASSWORD_HASH`, requires pre-body cookie+CSRF validation before reading >1 MiB POST bodies, enforces rolling backup retention in `/var/lib/tsa/track-b-backups/`, and adds a live-vs-local Bank fingerprint guard in `live-publish.mjs` so laptop uploads never silently overwrite newer live web edits.
- **Language contract**: Agent docs, code, comments, and commits stay English; every student-facing UI string (including feedback & waiting room) MUST be Vietnamese; Admin UI uses plain, non-technical language (with clean VI/EN toggle for Vietnamese lecturers/admins).
- **Live server rule**: Agents prepare code, dry runs, and runbooks only; the owner runs `npm run publish:live`, SSH commands, pushes, and merges unless explicitly authorized.

## Red Team Review

### Session — 2026-12-09
**Reviewers:** 3 independent read-only adversarial reviewers (Security Adversary / Fact Checker, Failure Mode Analyst / Flow Tracer, Assumption Destroyer / Contract & Scope Verifier).
**Findings:** 14 deduplicated (24 raw, 100% codebase-evidenced: 14 accepted, 0 rejected), all preserved through the 2026-12-09 live-parity expansion.
**Severity breakdown:** 6 Critical, 6 High, 2 Medium.

| # | Finding | Severity | Disposition | Applied To |
|---|---|---|---|---|
| 1 | `ai-studio.mjs` `figureAgent()`, `runReview()` fallback & `defaults()` bypass `cleanSettings()` and spawn host CLIs (`claude`/`codex`/`agy`) | Critical | Accept | Phases 3, 4 |
| 2 | `admin-routes.mjs` sets `/api/admin/live/` cookie & skips role check on early-return live routes; `ai/session/publish` ignores `draftsOnly` on `draftReview` & mutates Bank via `ensurePool()` | Critical | Accept | Phases 2, 4 |
| 3 | `server.mjs:315` ignores `localPostBodyLimits` in public mode; pre-auth buffering OOM risk; `drafts/submit` missing from `BODY_LIMITS`; unbounded `ai-studio` disk usage | Critical | Accept | Phase 4 |
| 4 | `/api/v5/attempts/{id}` returns empty `slots: []` and `answers: []` when `GRADED`; `ResultView.tsx` expects flattened `ReviewSlot` DTO, not nested `ReleasedReviewItemV4Schema` | Critical | Accept | Phase 5 |
| 5 | Writable public `OWNER` uses git-committed `DEFAULT_PASSWORD_HASH`; global `'*'` lockout DoS; unbounded auth maps; username casing mismatch | Critical | Accept | Phase 2 |
| 6 | Public `readOnly` coupling crashes/lockouts (`admin-routes.mjs:71,173`), `inboxDirectory=undefined` sync crash in `assignIds`, `AdminScreen.tsx:28` treats `403` as logout, and `progress-board.test.mjs` breaks when `OPS-105`/`AI-101` close | Critical | Accept | Phases 1, 2, 4 |
| 7 | VPS `/var/lib/tsa` `0700 tsa:tsa` vs `deploy` SSH user, `rsync -a` symlink escape, read-only `WorkingDirectory` `EROFS` for `accountsFile`, `start-uni-demo.mjs` omits `adminEnv`, and `SRC-` batch-ID rights spoofing | High | Accept | Phases 2, 4 |
| 8 | Secret env scrubbing gaps in `uni-demo.mjs:147,259`, `admin-generate.mjs:171`, `live-publish.mjs`, and `admin-jobs.mjs` | High | Accept | Phases 2, 3 |
| 9 | OpenRouter Free fail-open catalog, `Number(null)===0` coercion, unchecked `pricing.image`/`request`, concurrent quota race, stacked retries, in-memory circuit breaker | High | Accept | Phase 3 |
| 10 | `jobs.publishVersions` has no dry-run; `owner-publish.mjs --versions` mishandles partial passages & restored `IN_REVIEW` versions; `question-change.mjs` single-protocol boot breaks mixed bulk withhold | High | Accept | Phase 4 |
| 11 | `ai-studio.mjs:1004` drops `author` on unreviewed free batches; `createdBy` is synthetic UUID; inline `editQuestion` must sync both `batch.json` & `session.json` and clear stale `PASS`/rating | High | Accept | Phase 4 |
| 12 | `AI-101` error-vs-warning conflict (`exchange-import.test.mjs:186`); existing test assertions (`ai-studio.test.mjs:928`, `admin-page.test.mjs:190`); `Numeric practice` still actively seeded | High | Accept | Phases 2, 3, 6 |
| 13 | `SUB_ADMIN` read-only Bank view leaks `answerKey`/`sources`/`QUARANTINED` versions; `ai/catalog?fresh=1` spawns host CLIs | Medium | Accept | Phases 2, 3, 4 |
| 14 | `applyPublicDemoSpeedups` caches mutable `DRAFT` versions in local mode; Phase 1 merge-conflict order & PR `#26` divergence; `OPS-103` `links` count `+1` after adding link | Medium | Accept | Phases 1, 6, 7 |

### Whole-Plan Consistency Sweep

- Reconciled all 8 phases with the owner's 2026-12-09 expansion (full live-web `AdminBao` parity, live Free-API quality warning, non-programmer Admin UX, choice-first in-exam student feedback, capacity load testing + static Waiting Room, and bundle/speed/storage optimization).
- Verified zero contradictions across `plan.md` and `phase-01` through `phase-08`; `ak plan validate` (`valid: true`) and `npm run docs:check` (`errors: []`) both pass.

## Success Criteria

- [x] Phase 1 merges clean `main` with PG 18.6+ support, progress board, fixture-based `progress-board.test.mjs`, and approved `ADR-011`.
- [x] `AdminBao` has full parity on both local and live web (plain non-technical UI, rolling backups, one-click apply-to-live-students, live-vs-local sync guard, persistent Free-API quality warning), protected by mandatory strong password, active-session revocation, and audit log.
- [x] `SUB_ADMIN` creates `DRAFT` questions strictly via OpenRouter `:free` / manual composer / inline editor with zero CLI/Jev/publish/live-apply access.
- [x] Students can review all 100 full-simulation answers & explanations, see flag dots & shortcuts, and submit 2-tap choice-first feedback per question DURING active tests or site-wide into the Admin Feedback Inbox.
- [x] Capacity benchmark establishes a safe concurrent device ceiling on a `cp -a` Bank copy (`50` devices zero-error), excess visitors see static Vietnamese `waiting-room.html` without kicking active exams, student JS initial bundle drops below `280 kB` (`251.77 kB`), local backups pruned (`2.7 GB -> 1.3 GB`), journey parity audit (`WEB-105`) and `OPS-103`/`CONTENT-104`/`AI-101` complete (retiring `test:b0`-imported legacy JS & pinned docs split into a dedicated owner-approved cleanup PR; `TEST-101` remote CI awaits push). The split cleanup was done on 2026-12-11 on `chore/retire-legacy-screens-docs`.

## Validation Log

### Session 1 — 2026-12-09 (Owner Decisions Confirmed)
- **Q1 (`SUB_ADMIN` Bank-search permissions)**: Owner decided `AdminBao` (root admin) controls per-sub-admin powers. Applied to Phases 2 and 4: added server-enforced per-account permission flags (`canUseAiStudio`, `canCreateManual`, `canViewBank`, `canViewAnswerKeys` default `false`, `canViewHiddenQuestions` default `false`, `canViewFeedback` default `false`, `dailyAiLimit`) editable live in `AccountsPanel`, while keeping a hard non-delegatable `OWNER` ceiling on Bank publication, mutations, live reloads, account management, and CLI/paid keys.
- **Q2 (Admin UI default language)**: Owner confirmed Vietnamese default with an English toggle (`vi` default, `en` toggle in header). Applied to Phase 4 (`admin-i18n.ts`).
- **Q3 (Phase 8 selection)**: Owner delegated prioritization. Promoted high-ROI zero-migration items into core phases: `8B` (Optional TOTP 2FA for live `AdminBao`) -> Phase 2; `8D` (Browser-local practice history + printable PDF red-pen review sheet) -> Phase 5; `8E` (Live Jev verification batch) -> Phase 6. Kept `8A` (833-question AI explanation backfill campaign) and `8C` (`EXAM-102` 4:3:3 shaping, the only DB migration + ADR item) in Phase 8 so Phases 1-7 remain 100% migration-free.

### Whole-Plan Consistency Sweep
- Propagated Q1-Q3 across `plan.md`, `phase-02`, `phase-04`, `phase-05`, `phase-06`, and `phase-08`.
- Confirmed `ak plan validate` (`valid: true`) and `npm run docs:check` (`errors: []`).

<!-- slug: post-pitch-improvements -->
