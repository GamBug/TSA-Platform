---
title: "Protect live work and make exam traffic and admin access visible"
status: pending
priority: P1
branch: main
created: 2026-12-14
---

# Live data and admin visibility

Planning only. Baseline e043172. No approval for implementation, data collection, contract changes or operations is implied.

**Can a PC update erase live work?** In the [last verified deployment](../../docs/agents/PROJECT_STATE.md#deployed), the VPS owns the shared Bank. The PC reads it and submits changes. Normal shared releases skip Bank replacement. A restart still clears guest attempts. Separate local files do not automatically converge. Current server settings have not been rechecked.

| Order | Deliverable | Exit test |
| --- | --- | --- |
| 1 · P0 | [Protect live data](phase-01-live-data.md) | A stale PC cannot replace a live draft. A release cannot silently interrupt an exam. |
| 2 · P1 | [Traffic calendar](phase-02-traffic.md) after storage decision | Replayed events, restarts and midnight boundaries produce known counts. |
| 3 · P1 | [Admin login history and geographic export](phase-03-access.md) after privacy decision | Owner can export a filtered report. Other roles receive no sensitive data. |
| 4 · P1 | [Contact and usability](phase-04-support.md) can ship independently | Both channels work on mobile and desktop without losing an attempt. |

Before implementation, record owner decisions in [open decisions](../../docs/decisions/OPEN_DECISIONS.md), including impact, migration and rollback for any route, schema or contract change. Use disposable copies, back up before data changes, run focused checks then applicable PostgreSQL suites, student verification when touched and npm run verify. Update the owning guides with approved behavior. Every server operation remains owner-run.

## Decisions for review

1. Require restart recovery for guests, or accept scheduled maintenance with a drain first? Recommend both, starting with the drain.
2. Should the PC see live feedback and analytics? Recommend authenticated read-only summaries and separate private stores.
3. Who can see reports and how long should data last? Start owner-only, with proposed windows in phases 2 and 3.
4. Is country/region enough for admin login exports? Recommend this limit, with no student locations.
