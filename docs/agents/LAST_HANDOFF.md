# Handoff — Shared admin Bank

Codex, 2026-12-13 +07:00. Owner request on main at `7c20ac5`. See the
[plan](../../plans/261213-1532-shared-bank/plan.md) and [rollout procedure](../guides/PUBLIC_DEMO_RUNBOOK.md#shared-admin-bank).
The owner authorized read-only comparison and conditional backup and activation. Batch SSH to `vps` failed
with `Permission denied (publickey)`. No rollout, configuration change, production backup or push.
The PC copy contained 2,261 versions and 84 verified image references. The owner's screenshot showed 2,269
versions. Treat server contents as unknown until verified. Do not replace either Bank.

Verification used disposable Banks and the private socket. See the commit for final commands and results.
The first half-closed socket test failed before the response was written. The regression test now passes.
The first PC media check used a disabled adapter. The corrected run validated every reference.
No production SSH relay or real Decider call has been verified.

## Previous admin workspace changes

Codex, 2026-12-13 +07:00. Direct owner request on clean main at `3c523fc`.
See the [plan](../../plans/261213-1507-admin-workspace/plan.md) and
[owner approval](../decisions/OPEN_DECISIONS.md#owner-decision-on-adminbao-free-ai-usage--2026-12-13).

The candidate web admin now has a System disclosure and coverage charts. The free usage ledger exempts AdminBao
from site daily caps. Live AI Studio requests a provisional difficulty from Decider with the existing Jev rubric
and a free-only key. Saved live AI versions enter the recheck log at draft creation. Local Jev is unchanged.

## Verification evidence

Node 24.18.0, PostgreSQL and Chromium on disposable local data. The commit records final gate results.
The first browser launch had no usable sandbox. The browser reruns exposed a race with the post-publish refresh
and a viewport reset after the coverage screenshots. The script waits for the approved state and restores 1280px.
The browser cleanup check saw concurrent demo database suites, so its final run is isolated.
No independent reviewer. Focused admin and demo database suites cover the change. No full unrelated database sweep.

## Continuation

No deploy, push, retained Bank change or paid call. The live server still runs the prior release. A real authenticated
Decider score remains unverified. The PC should use the updated tag parser before a live draft recheck.
