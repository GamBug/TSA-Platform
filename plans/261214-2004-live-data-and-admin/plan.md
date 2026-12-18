---
title: "Protect live work and make exam traffic and admin access visible"
status: completed
priority: P1
branch: main
created: 2026-12-14
---

# Live data and admin visibility

Tasks B–I are implemented on `main`. Task J and the owner-run gates moved on 2026-12-18 to Phase 9 of
[knowledge, topics and exam UI](../261218-1111-knowledge-topics-and-exam-ui/plan.md).

Architecture and storage ADR approved on 2026-12-14 ([ADR-015](../../docs/decisions/OPEN_DECISIONS.md#adr-015--persistent-serving-storage-low-cost-runtime-optimizations-and-reporting-guardrails-approved-2026-12-14), [report](../reports/live-data-and-admin-architecture-261214-2112.md)). Baseline `e043172` (plan base `92c55c3`, prompts base `d35f5a4`). No live server operation, push, merge, deployment, or publication is authorized.

**Can a PC update erase live work?** In the [last verified deployment](../../docs/agents/PROJECT_STATE.md#deployed), the VPS owns the shared Bank. The PC reads it and submits changes. Normal shared releases skip Bank replacement. A restart still clears guest attempts until Task D ships. Separate local files do not automatically converge. Current server specs and settings remain pending owner-run VPS verification (`REQUIRES_VERIFICATION`); design and local disposable benchmarks start from the conservative `1 vCPU / 1 GB RAM` shared-VPS assumption without hardcoding concurrency caps.

| Order | Deliverable | Exit test |
| --- | --- | --- |
| 1 · P0 | [Protect live data](phase-01-live-data.md) (Tasks B, C, D) | Stale PC cannot replace live drafts; planned restarts drain safely; persistent serving DB (Option A) + reversible low-cost optimizations meet ADR-015 budget and preserve acknowledged saves without violating immutability triggers or recycling guests. |
| 2 · P1 | [Traffic calendar](phase-02-traffic.md) (Tasks E, F) | Replayed events, restarts, and midnight boundaries produce exact counts off the answer-save path within the ADR-015 latency/RAM budget. |
| 3 · P1 | [Admin login history and geographic export](phase-03-access.md) (Tasks G, H) | Task G hardens login audit + masked IP; Task H (after offline DB license & VPS check) exports Country+Region (Country-only fallback) for OWNER only with 30d purge and independent kill-switches. |
| 4 · P1 | [Contact and usability](phase-04-support.md) (Task I + optional follow-ups) | Env-configured email + Zalo channels work on mobile and desktop without losing an attempt; optional save-timestamp follow-up unifies `AttemptScreen` and `SimulationScreen` without duplication. |

Follow [ADR-015](../../docs/decisions/OPEN_DECISIONS.md#adr-015--persistent-serving-storage-low-cost-runtime-optimizations-and-reporting-guardrails-approved-2026-12-14) before implementation. Use disposable copies, back up before data changes, run focused checks then applicable PostgreSQL suites, student verification when touched, cgroup resource benchmarks, and `npm run verify`. Update the owning guides with approved behavior. Every server operation remains owner-run.

## Decisions recorded in ADR-015 & remaining gates

1. **Approved (ADR-015)**: Both planned maintenance drain (Task C) and single persistent serving PG18 cluster (Task D, Option A) with all 6 corrective-review resolutions, 7 independently reversible runtime optimizations, and `$0`-cost / `<= 50 MB` idle RAM / `<= 1 pp` idle CPU / save `p95 <= 5%` or `+5 ms` / exam-gen `p95 <= 10%` / `>= 25%` free disk gates.
2. **Approved (ADR-015)**: Authenticated read-only live summaries on PC over existing SSH (`Live` vs `Local` labels); credentials, raw unmasked IPs, and studio secrets stay off the sync channel.
3. **Approved (ADR-015)**: `OWNER`-only reporting; `30d` pseudonymous traffic events + `12mo` hourly totals; `30d` admin geo retention; mask raw IPs after permitted processing.
4. **Approved (ADR-015)**: Country + Region preferred for admin logins (Country-only low-resource fallback), zero student locations, lazy file-backed offline DB, independent kill-switches.
5. **Pending gates**: Owner-run live VPS baseline measurements before live tuning/cutover; offline GeoIP DB vendor/license/dependency approval before Task H; owner-supplied private contact email & Zalo invite URL before Task I.
