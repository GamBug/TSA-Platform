---
phase: 2
title: "Phase 2: Live admin parity audit and gap fixes"
status: completed
priority: P1
effort: "5h"
dependencies: []
---

# Phase 2: Live admin parity audit and gap fixes

## Context Links

- [ADR-011](../../docs/decisions/OPEN_DECISIONS.md#adr-011--live-web-adminbao-parity-configurable-sub_admin-rbac-openrouter-free-provider-in-exam-feedback-and-waiting-room-approved-2026-12-10)
- [Owner decisions 2026-12-11](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11)
- [Admin screen tab gating](../../apps/candidate-web/src/screens/AdminScreen.tsx) (lines 248-262)
- [Admin routes](../../src/local/admin/admin-routes.mjs), [uni demo runtime](../../src/local/uni-demo.mjs), [launcher](../../scripts/start-uni-demo.mjs)
- [Public demo test](../../tests/integration/local/uni-demo-public.test.mjs), [admin browser check](../../scripts/verify-uni-demo-browser.mjs)
- [Admin guide](../../docs/guides/ADMIN_PAGE.md), [public demo runbook](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md)

## Overview

Backlog card: `OPS-109`. The owner wants the live admin "totally the same" as the PC one, the only difference being
the AI provider. The code exists but was never run end to end in the live-writable mode with a browser. Build a
feature matrix (PC demo vs `DEMO_PUBLIC=true DEMO_LIVE_ADMIN_ENABLED=true` with a fake free AI), close every gap that
is not a deliberate difference, and extend the existing browser check with a live-writable pass.

## Requirements

- Matrix rows: every tab (Kho câu hỏi, Tạo câu hỏi, Bản nháp, Độ phủ, AI studio, Góp ý, Tài khoản), every question
  action (publish, withhold, restore, move, bulk publish/withhold, inline edit), the **Update live exams** button, the
  section strip, refresh, language toggle and sign-out.
- Deliberate differences, shown plainly in the UI: the **Live site** tab is PC-only (publishing PC -> live); the live
  AI studio lists only `OpenRouter Free`; no Jev rating on live (questions show "chưa chấm độ khó bằng Jev").
- Any other difference is a gap: fix it or, if it needs a server change, list it for phase 7.
- `AdminBao` with the default password must not get the writable mode (already enforced; prove it in the matrix).

## Implementation Steps

1. Start a disposable live-writable demo on a `cp -a` Bank copy with a fake `OPENROUTER_FREE_API_KEY` provider and
   record the matrix in `plans/reports/live-admin-parity-261212-<time>.md`.
2. Fix gaps in `AdminScreen.tsx`/`admin-routes.mjs`/`uni-demo.mjs` without changing routes or contracts.
3. Add a live-writable pass to `verify-uni-demo-browser.mjs` (tabs present, one publish and one withhold on the copy,
   AI studio shows only the free provider).
4. Update `ADMIN_PAGE.md` with the PC vs live table.

## Todo

- [x] Parity matrix report on a Bank copy
- [x] Gaps fixed or listed for the owner's server step
- [x] Live-writable pass in the admin browser check
- [x] Admin guide PC vs live table

## Verification & Success Criteria

- `npm run verify`, `npm run test:admin`, `npm run test:demo:public`, `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` pass.
- The matrix has no unexplained difference.

## Risk Assessment

| Risk | Mitigation |
|---|---|
| A test writes to the retained Bank | Only `cp -a` copies and disposable clusters; never `.local/track-b` |
| Live writes widen the attack surface | ADR-011 controls stay (pre-body auth, CSRF, RBAC, lockouts); the matrix includes a `SUB_ADMIN` row proving `403` on publish |
