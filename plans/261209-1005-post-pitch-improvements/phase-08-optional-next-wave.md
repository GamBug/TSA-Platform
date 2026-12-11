---
phase: 8
title: "Phase 8: Next-Wave Proposals (Content Campaign & Migration Tracks)"
status: done
priority: P2
effort: "Modular (4h-8h per track)"
dependencies: [1, 2, 3, 4, 5, 6, 7]
---

# Phase 8: Next-Wave Proposals (Content Campaign & Migration Tracks)

## Context Links

- [Project state](../../docs/agents/PROJECT_STATE.md)
- [Task backlog](../../docs/tasks/TASK_BACKLOG.md)
- [Open architectural decisions](../../docs/decisions/OPEN_DECISIONS.md)

## Overview

Backlog cards: `CONTENT-105`, `EXAM-102`.

<!-- Updated: Validation Session 1 — promoted TOTP 2FA (Phase 2), Practice History + PDF Print (Phase 5), and Live Jev Verification (Phase 6) into core P1 phases. -->

All zero-migration product, security, UX, feedback, waiting-room, and optimization work now lives in Phases 1-7. This final next-wave phase holds only the **two larger content/migration tracks** best executed after Phases 1-7 ship so the core 7 phases stay 100% database-migration-free and fast to deliver:

### Track 8A — AI Explanation Backfill Campaign for 833 Served Questions (~4-6h · Content Campaign, No Migration)
- **Evidence**: `docs/agents/PROJECT_STATE.md:85` confirms **833 of 1,055 served questions have no explanation**. Once Phase 5 unlocks full-simulation 100-question review alongside section-test review, backfilling step-by-step Vietnamese explanations makes the review sheet dramatically more educational.
- **Approach**: Resumable batch script (`scripts/backfill-explanations.mjs`) generating Vietnamese explanations (using subscriptions or OpenRouter `:free`), blind reviewer verifying consistency with the **unchanged** published answer key, rehearsed on a `cp -a` Bank copy, approved in batches through the upgraded Phase 4 bulk-review workflow.

### Track 8B — Difficulty-Shaped Tests 4:3:3 (`EXAM-102`) & Pool Balance (~6-8h · Requires ADR + DB Migration)
- **Evidence**: `PROJECT_STATE.md:45,116-120` shows tests are random draws (`quotas: []`) and minor pool skews remain (Math 28 EASY in 392; Reading 11 HARD & 4 non-choice in 140).
- **Approach**: Fill the small Math EASY / Reading HARD gaps via the new AI Studio, write and approve the `EXAM-102` ADR + append-only migration allowing the allocator to accept a difficulty-narrowed manifest without returning `STALE`, and enable 4:3:3 shaped test assembly with automatic unshaped fallback.

## Requirements

- [x] Build, test, and rehearse Track 8A resumable explanation backfill (`scripts/backfill-explanations.mjs`, `src/local/explanation-backfill.mjs`) on a `cp -a` Bank copy (never altering any published answer key or served stock; bulk 825-question retained-Bank batches ready for resumable execution).
- [x] Author and execute owner-approved `ADR-012` (`EXAM-102`) + append-only migration `037_difficulty_shaped_assembly.sql` + 4:3:3 difficulty-shaped assembly with per-section automatic unshaped fallback (`DEMO_SHAPED_TESTS`).

## Todo

- [x] Build & rehearse Track 8A explanation backfill pipeline (`npm run bank:backfill-explanations`, unit + PG tests + real `agy`/`claude` copy rehearsal)
- [x] Run bulk Track 8A explanation backfill batches across remaining 825 served placeholder questions in `.local/track-b` (2026-12-11: 725 applied to the retained Bank and published in `demo-261210-rc3`; 100 factory-imported Reading passage questions outside the pool recorded NEEDS_OWNER under `CONTENT-106`)
- [x] Record approved `ADR-012`, add migration `037_difficulty_shaped_assembly.sql`, and enable 4:3:3 shaped tests with automatic unshaped fallback (`EXAM-102`)

## Verification & Success Criteria

- Track 8A: served question count & answer keys 100% unchanged; explanation coverage reaches 100% on served pool; `npm run verify:db` & `verify-simulation-capacity.mjs` PASS.
- Track 8B: `EXAM-102` ADR approved, migration passes `npm run test:assembly`, `npm run test:simulation`, `npm run verify:db`, and `npm run verify`.
