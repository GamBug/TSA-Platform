---
phase: 6
title: "Phase 6: Live health strip and change history with undo"
status: completed
priority: P2
effort: "7h"
dependencies: [2, 5]
---

# Phase 6: Live health strip and change history with undo

## Context Links

- [Owner decisions 2026-12-11](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11) (Q4)
- [Admin audit log](../../src/local/admin/admin-audit.mjs), [backup retention](../../src/local/database-backup.mjs), [question change](../../scripts/question-change.mjs)
- [OpenRouter Free ledger](../../src/local/admin/openrouter-free.mjs)

## Overview

Backlog cards: `OPS-110` (health strip) and `OPS-111` (change history with undo).

## Requirements

- `OPS-110` health strip, one line under the admin header on the live site (and the PC where it applies): changes
  waiting for **Cập nhật đề thi trực tuyến**, live publishes not yet rechecked on the PC (phase 5), free-AI requests left
  today, time of the last Bank backup, active student sessions. Read-only; refreshes with the overview.
- `OPS-111` change history, an OWNER-only **Lịch sử thay đổi** view from the audit log in plain Vietnamese ("AdminBao
  xuất bản câu Q-08EBF611 lúc 14:02"), filterable by user and action.
- Undo: for the **latest** change only, restore the Bank backup taken right before it (nothing later is lost); for older
  changes offer the reverse action where one exists (publish -> withhold, withhold -> restore, move -> move back),
  each with the important notice and one checkbox (phase 3 modal). Undo is itself logged.
- No undo across a **Update live exams** reload without saying that students will see the change only after the next
  reload.

## Implementation Steps

1. Overview fields for the strip; component under the header.
2. Audit log reader with plain-language rows; OWNER-only history view.
3. Latest-change undo via the pre-change backup (exists per write) and reverse actions for older rows; tests on copies.

## Todo

- [x] Health strip (`OPS-110`)
- [x] Change history view (`OPS-111`)
- [x] Undo of the latest change and reverse actions, logged
- [x] Tests on Bank copies; admin guide updated

## Verification & Success Criteria

- `npm run test:admin`, `npm run test:demo:public`, `npm run verify`, `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` pass;
  undo of a publish on a copy returns the version to its previous state and the stock counts match.

## Risk Assessment

| Risk | Mitigation |
|---|---|
| Restoring a backup drops later edits | Backup restore only for the latest change; older rows use reverse actions |
| Backup pruned before undo | Rolling retention keeps 20; the strip shows the last backup time; undo is disabled when the backup is gone |
