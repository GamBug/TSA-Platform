# Live data and admin task prompts

## Mission and current status

Copy one fenced block per session. Tasks A and A2 are complete ([report](../reports/live-data-and-admin-architecture-261214-2112.md)) and architectural/storage/budget decisions are recorded in [ADR-015](../../docs/decisions/OPEN_DECISIONS.md#adr-015--persistent-serving-storage-low-cost-runtime-optimizations-and-reporting-guardrails-approved-2026-12-14). Tasks B through G are ready to execute in dependency order under ADR-015. Task H additionally requires approved offline GeoIP DB vendor/license/dependency and VPS capacity verification. Task I requires owner-supplied private contact email and Zalo invite URL. Task J reviews the integrated revision against ADR-015 and the resource budget.

## Scope and guardrails

Use one writer at a time in this checkout. The designated integrator alone records approvals, owns shared contracts, migrations and coordination records, and supplies approved interfaces before dependent tasks. No agent has been dispatched.

## Current state

`ADR-015` and the consolidated A/A2 report are recorded on `main` (plan base `92c55c3`, initial prompts `d35f5a4`). Recheck `git status` and `HEAD` at assignment.

## Decisions and rationale

Keep the VPS authoritative for the shared Bank (ADR-013). Follow [ADR-015](../../docs/decisions/OPEN_DECISIONS.md#adr-015--persistent-serving-storage-low-cost-runtime-optimizations-and-reporting-guardrails-approved-2026-12-14): zero extra monthly cost, zero extra always-running services, conservative `1 vCPU / 1 GB RAM` starting assumption (not verified VPS spec; no hardcoded concurrency limits), persistent single serving PG18 cluster (Option A) resolving all 6 corrective-review findings, 7 independently reversible Task D runtime optimizations, lightweight event/hourly reporting off the answer-save path, OWNER-only access, raw IP masking after permitted processing, and Country+Region (with Country-only fallback) for Task H.

## Work performed

Completed Tasks A and A2, verified all 6 external corrective-review findings in source, recorded `ADR-015`, wrote `plans/reports/live-data-and-admin-architecture-261214-2112.md`, and updated Task B–J prompts.

## Verification

Documentation and contract checks pass via `npm run verify`. No implementation, disposable cgroup benchmark, or live VPS measurement has been executed yet.

## Open risks and blockers

Actual VPS specifications remain pending owner-run read-only measurements (see Section 7 of the A/A2 report). Task H awaits explicit offline GeoIP database vendor/license/dependency approval. Task I awaits owner-supplied public email and Zalo invite privately (kept out of Git). Keep optional Phase 4 follow-ups separately scoped (note `AttemptScreen` already shows a saved timestamp; unify across exam modes instead of duplicating).

## Exact next actions

1. Run B -> C -> D -> E -> F in order under [ADR-015](../../docs/decisions/OPEN_DECISIONS.md#adr-015--persistent-serving-storage-low-cost-runtime-optimizations-and-reporting-guardrails-approved-2026-12-14), measuring each independently reversible Task D optimization against the conservative `1 vCPU / 1 GB RAM` disposable cgroup baseline.
2. Run G independently (serialized with admin-route edits); run H after offline GeoIP DB license/dependency approval and VPS capacity confirmation.
3. Run I independently once the owner provides the public contact email and Zalo invite privately.
4. Give J the integrated revision, benchmark evidence, and ADR-015 acceptance gates. Return findings to the relevant implementer.

## Source pointers

Read the [handoff protocol](../../docs/agents/HANDOFF_PROTOCOL.md) and [decision log](../../docs/decisions/OPEN_DECISIONS.md). Each block below includes its own starting point.

### A. Decision brief

```text
A. Decision brief — Read-only analyst
Recommended Codex Plus with GPT-5.4, high reasoning for storage and privacy trade-offs. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/plan.md.

Start now. Read all four phases, docs/guides/PUBLIC_DEMO_RUNBOOK.md, src/local/uni-demo.mjs, src/local/live-publish.mjs and src/local/admin/admin-routes.mjs. Return a decision table in chat with file and line evidence. Map each store, lifetime, authority and rollback. Compare durable serving DB versus journal. Cover maintenance, live summaries on PC, access roles, retention, location precision, public contact configuration and optional improvements. List proposed routes, schema changes, migration, compatibility, costs, risks and tests by task. Separate verified facts from unknown VPS settings. Draft approval wording per independent choice. Change no files.

No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### B. Shared Bank release safeguards

```text
B. Shared Bank release safeguards — Implementer
Recommended Codex Plus with GPT-5.4, high reasoning for offline conflict handling. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-01-live-data.md.

After A and scope approval, own src/local/live-publish.mjs, infra/server/upload-bank.sh, the release preview in apps/candidate-web/src, tests/ai/live-publish.test.mjs and relevant Bank tests. Inspect src/local/admin/{shared-bank,bank-replica}.mjs. Implement phase steps 1–2 using existing synchronization. Coordinate activity data with C. Block unsafe releases until that signal is reliable. Test a stale PC, missing or conflicting markers, timeout, wrong target, forced overwrite, offline conflict, lost acknowledgement and retry. Prove live-only drafts, images and receipts survive code rollback on copies. Run node --test tests/ai/live-publish.test.mjs plus Bank integration and preview checks.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### C. Safe maintenance window

```text
C. Safe maintenance window — Implementer
Recommended Codex Plus with GPT-5.4, high reasoning for concurrent admission and restart races. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-01-live-data.md.

After B and approved maintenance policy, own planned restart paths in src/local/uni-demo.mjs, src/local/live-publish.mjs, infra/server/deploy.sh and related local tests. Trace live apply and reservations. Implement phase step 3 and connect B's activity signal. Block new starts atomically, preserve saves and submissions, drain existing work, recheck before restart and safely reopen on cancellation. Test simultaneous start, timeout, missing activity data and failed restart in isolation. Include the Vietnamese waiting-room notice only if approved. Document crash limitations.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### D. Durable attempts and recovery

```text
D. Durable attempts and recovery — Implementer
Recommended Codex Plus with GPT-5.4, high reasoning for snapshot integrity and database recovery. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-01-live-data.md.

After C, follow ADR-015 (Option A: convert the existing single serving PG18 runtime to persistent storage; zero extra always-on services). Own src/local/uni-demo.mjs, src/local/uni-demo-seed.mjs, src/local/demo-preparation.mjs, src/local/public-demo-speedups.mjs, src/local/postgres.mjs, src/local/database-backup.mjs, src/modules/identity/local-synthetic.mjs, affected student runtime modules, additive migration 038_* (via integrator) and tests. Resolve all mandatory ADR-015 storage findings: opt-in persistent validation in bootstrapLocalSyntheticIdentity(), preserveActiveSessions in preparePublicGuestIdentity(), keep attempts_no_delete and all append-only triggers intact (bound disk via planned drained epoch rotation, never in-place DELETE), never recycle guest user_ids (on-demand single-use synthetic guest minting), idempotent demo-preparation/seeding/speedups, and rollback that preserves acknowledged student writes. Implement the 7 low-cost runtime optimizations (adaptive idle worker polling, immediate grading wake-up, configurable pool limits, configurable PG memory settings, benchmarkable JIT on/off toggle, releasing unused bankPool in public mode, lower-memory transient admin Bank spawns) as independently reversible changes without hardcoding concurrency caps. Benchmark each optimization on disposable copies starting from the conservative 1 vCPU / 1 GB RAM cgroup profile against ADR-015 gates (idle RAM <= 50 MB, idle CPU <= 1 pp, save p95 <= 5% or +5 ms, exam-gen p95 <= 10%, 0 failed saves, >= 25% free disk). Restart after acknowledged save, change Bank content and resume with original questions, deadline and answers. Prove expiry, session ownership, exactly-once grading, score survival, idempotent seeding and matched backup restore/reconciliation. Run tests/integration/student-runtime/backup-restore.test.mjs and applicable DB suites. Report measured recovery time, per-optimization benchmark deltas and any data gap.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### E. Exam activity data

```text
E. Exam activity data — Implementer
Recommended Codex Plus with GPT-5.4, high reasoning for event consistency across restarts. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-02-traffic.md.

After D and ADR-015 reporting rules, own lightweight server-side activity recording and reporting in the student runtime, src/local/uni-demo.mjs, src/local/admin/admin-routes.mjs, read-only SSH summary ops in bank-channel.mjs/shared-bank.mjs and their tests. Record committed attempt lifecycle transitions only (never per-answer saves), exclude rehearsals/smoke runs, deduplicate transitions, update incremental hourly rollups, enforce 30-day event and 12-month hourly retention, keep reporting failures and backpressure shedding strictly off the save path, and enforce OWNER-only server access. Test midnight boundaries, overlapping attempts, close/start ties, retries, retention, denied access, missing/shed intervals and save latency against the ADR-015 budget (<= 5% or +5 ms, 0 failed saves, idle RAM <= 50 MB). Supply an example aggregate response without personal data for F.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### F. Traffic calendar and CSV

```text
F. Traffic calendar and CSV — Implementer
Recommended Codex Plus with GPT-5.4, medium reasoning for accessible data visualization. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-02-traffic.md.

After E, own the admin traffic view in apps/candidate-web/src and its UI tests. Use the approved aggregates. Implement phase steps 2–3 with Vietnam time, day and hour drill-down, filters, comparisons, cohort completion, data gaps and accessible table. Distinguish open attempts from online people. Verify two starts across midnight, peak two, one submission and one expiry against E. Check filtered aggregate CSV parity, keyboard navigation, phone layout, unauthorized roles and no student data leakage. Connect quiet periods to the release preview without triggering releases.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### G. Admin login history

```text
G. Admin login history — Implementer
Recommended Codex Plus with GPT-5.4, high reasoning for authentication audit accuracy. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-03-access.md.

After ADR-015 approval, serialize with other admin edits. Own src/local/admin/{admin-auth,admin-audit,admin-routes}.mjs, the admin history view in apps/candidate-web/src and related tests. Inspect infra/server/nginx-tsa.conf. Implement phase step 1 and verify trusted client attribution. Cover success, failure, lockout, second-factor outcomes, ORIGIN_REJECTED, .1 rotation, write failure surfacing, masking raw IP addresses after permitted processing and OWNER-only filters. Separate claimed and verified identities and local versus live records. Prove no secrets or raw addresses reach the view or sync channel. Leave geographic enrichment and export for H.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### H. Geographic report and shortcut

```text
H. Geographic report and shortcut — Implementer
Recommended Codex Plus with GPT-5.4, high reasoning for sensitive exports and permission checks. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-03-access.md.

After G, owner VPS capacity confirmation, and explicit approval of the offline GeoIP database vendor/license and any MMDB reader dependency, own the same audit and UI surfaces plus local lookup and export tests. Implement phase steps 2–4 under ADR-015: prefer Country + Region when measured VPS capacity and approved offline DB license support it, with Country-only as the low-resource fallback; lazy file-backed lookup with bounded memory (never preload full DB into RAM); admin login events only; zero student geolocation, GPS, precise address or external IP lookup API; mask raw IP addresses after permitted processing; 30-day geographic retention with automatic purge; independent disablement of location enrichment and export while preserving core login auditing. Offer Ctrl+Alt+Shift+L if compatible and an accessible equivalent for owners. Require fresh authentication, configured MFA, preview and confirmation. Enforce OWNER-only permissions server-side. Test denied direct requests, forged XFF, private IP, IPv6, absent DB fallback, cancellation, CSV formula injection protection, cache controls, export auditing and memory/latency budget compliance.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### I. Student contact options

```text
I. Student contact options — Implementer
Recommended Codex Plus with GPT-5.4, medium reasoning for mobile accessibility and privacy. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-04-support.md.

Independent after contact scope confirmation and receipt of the owner's private public-contact inputs. Own apps/candidate-web/src/App.tsx, relevant student components, optional support fields in /local/demo-notice (src/local/uni-demo.mjs, demo-notice.js), styling and tests. Implement phase steps 1–3 in Vietnamese with email, copy fallback and Zalo supplied only via deployment env config (DEMO_SUPPORT_EMAIL, optional DEMO_SUPPORT_ZALO_URL) so an expired Zalo invite can be removed without rebuilding. Keep actual values outside Git. Note AttemptScreen already displays a saved timestamp; if optional follow-up 9a is separately assigned, unify save-status consistency across AttemptScreen and SimulationScreen instead of duplicating it. Test narrow screens, keyboard, zoom, missing handlers, disabled invite and returning to the page. Verify no pre-click requests, no referrer or exam details and no interruption during timed work. Do not join the group. Run npm run verify:student. Identify missing configuration explicitly.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### J. Independent acceptance review

```text
J. Independent acceptance review — Read-only reviewer
Recommended Antigravity PRO with Gemini 3 Pro, high reasoning for independent cross-module regression review. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/plan.md.

After the assigned changes are integrated locally, inspect the actual diff from 92c55c3 to current HEAD, all phases, ADR-015, owner decisions, cgroup resource benchmark evidence and verification results. Change no tracked files. Check each approved criterion against code and disposable tests: release safeguards vs active exam, drained maintenance, persistent serving DB (bootstrapLocalSyntheticIdentity, preparePublicGuestIdentity, attempts_no_delete immutability, non-recycling guest minting, rollback preserving acknowledged writes), each independently reversible Task D optimization, ADR-015 resource budget ($0 cost, 0 extra always-on services, idle RAM <= 50 MB, idle CPU <= 1 pp, save p95 <= 5% or +5 ms, exam-gen p95 <= 10%, 0 failed saves, >= 25% free disk), duplicate events, role boundaries, masked IPs, Country+Region / Country-only fallback, export privacy and contact navigation. Check any approved follow-ups separately. Report severity, file and line, reproduction, impact and smallest fix. Distinguish untested, deferred and failed cases. Give a local readiness verdict without authorizing deployment.

No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```
