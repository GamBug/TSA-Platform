---
phase: 5
title: "Phase 5: Live-publish tags and the PC recheck queue"
status: completed
priority: P1
effort: "5h"
dependencies: [2]
---

# Phase 5: Live-publish tags and the PC recheck queue

## Context Links

- [Owner decisions 2026-12-11](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11) (Q2: both sides publish; live publishes are tagged for a PC recheck)
- [Live sync](../../src/local/admin/live-sync.mjs), [pull script](../../scripts/pull-live-bank.mjs), [live publish](../../src/local/live-publish.mjs)
- [Admin audit log](../../src/local/admin/admin-audit.mjs), [admin jobs](../../src/local/admin/admin-jobs.mjs)

## Overview

Backlog card: `CONTENT-107`. Both the PC and the live site may publish. Every question published on the live site
gets a tag (who, when, which version, free-AI or not) that travels back with `npm run bank:pull-live`; the PC admin
shows a **Đăng trên web — cần kiểm tra lại** filter and badge until the owner marks it rechecked.

## Requirements

- Tag store without a migration: an append-only `live-publish-tags.jsonl` next to `bank-generation.json` in the
  Bank directory's sibling state (`/var/lib/tsa/` on the server), copied by `bank:pull-live` into `.local/`.
  If this cannot stay consistent with the Bank copy, stop and propose an ADR (DB column) to the owner.
- A tag records `versionId`, display id, action (`PUBLISH`, also bulk), username, time, `generatedViaFreeApi`.
- PC admin: filter and badge; **Đã kiểm tra lại** writes a recheck entry (the tag history stays).
- `publish:live` from the PC keeps the existing divergence guard; after a pull, tags merge without duplicates.
- Withhold and move on live are listed too, so the recheck queue is complete.

## Implementation Steps

1. Tag writer in the live job path (`admin-jobs.mjs` publish/bulk/withhold/move when `liveAdminEnabled`).
2. Extend `pull-live-bank.mjs` to fetch and merge the tag file; unit test the merge.
3. Overview/list fields for the tag; filter, badge and the recheck action in `AdminScreen.tsx`.
4. Runbook section "Live and PC both publish".

## Todo

- [x] Tag file written on every live publish, withhold and move (restore tagged too)
- [x] Tags travel with `bank:pull-live` and merge idempotently
- [x] PC filter, badge and recheck action
- [x] Runbook and admin guide updated

## Verification & Success Criteria

- New unit tests for the tag file and merge; `npm run test:admin`, `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db`,
  `npm run verify` pass; a rehearsal on two Bank copies (one "live", one "PC") shows the tag after the pull.
