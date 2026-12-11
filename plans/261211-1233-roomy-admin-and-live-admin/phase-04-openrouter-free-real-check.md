---
phase: 4
title: "Phase 4: OpenRouter Free in the live AI studio, checked for real"
status: completed
priority: P1
effort: "3h"
dependencies: [2]
---

# Phase 4: OpenRouter Free in the live AI studio, checked for real

## Context Links

- [OpenRouter Free provider](../../src/local/admin/openrouter-free.mjs), [agents](../../src/local/admin/ai-agents.mjs), [studio](../../src/local/admin/ai-studio.mjs)
- [AI-106 card](../../docs/tasks/TASK_BACKLOG.md), [ADR-011 part C](../../docs/decisions/OPEN_DECISIONS.md#adr-011--live-web-adminbao-parity-configurable-sub_admin-rbac-openrouter-free-provider-in-exam-feedback-and-waiting-room-approved-2026-12-10)

## Overview

Backlog card: `AI-107`. The free provider was only tested with a fake `fetch`. Before the live switch-on, run real
free requests from the PC with the owner's free key (`$0` models only; no paid call), on a Bank copy, and pick the
default writer and reviewer models from what works.

## Requirements

- The owner supplies `OPENROUTER_FREE_API_KEY` in the PC shell (never committed, never logged).
- On a `cp -a` Bank copy in live-writable mode: one Math, one Reading and one Science batch of 5 questions through
  the free studio; record per batch the model used, lint result, reviewer verdict, repairs, time and the ledger's
  cost (must stay `0`).
- The quota and circuit-breaker numbers show in the studio (requests left today) and in the health strip (phase 6).
- Pick and record defaults (auto-router `openrouter/free` or a pinned `:free` model) from the measurements.

## Implementation Steps

1. Run the three batches and write `plans/reports/openrouter-free-real-261213-<time>.md`.
2. Fix any failure the real API shows (response shape, rate limit text, long-latency timeouts) with a test using a
   recorded fake response.
3. Show "còn N lượt AI miễn phí hôm nay" in the studio header.

## Todo

- [x] Three real free batches on a Bank copy, [report](../reports/openrouter-free-real-261211-2022.md) written
- [x] Fixes for real-API failures with tests
- [x] Remaining free quota shown in the studio
- [x] Default models recorded in the report and the admin guide

## Verification & Success Criteria

- `node --test tests/ai/openrouter-free.test.mjs tests/ai/child-environment.test.mjs`, `npm run test:admin`,
  `npm run verify` pass; the ledger records `cost: 0` for every real request.

## Risk Assessment

| Risk | Mitigation |
|---|---|
| A non-free model is billed | Existing fail-closed pricing check and circuit breaker; the owner's key should have a `$0` credit limit |
| Free model quality is poor | Report the batch results honestly; the owner decides the default; the important notice (phase 3) stays |
