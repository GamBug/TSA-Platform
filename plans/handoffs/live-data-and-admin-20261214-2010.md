# Live data and admin task prompts

## Mission and current status

Copy one fenced block per session. Only the [plan](../261214-2004-live-data-and-admin/plan.md) exists. A is ready now. B through I require owner selection. J reviews the actual selected scope.

## Scope and guardrails

Use one writer at a time in this checkout. The designated integrator alone records approvals, owns shared contracts, migrations and coordination records, and supplies approved interfaces before dependent tasks. No agent has been dispatched.

## Current state

Clean main at 92c55c3520e38d8a8dc894c6f536b28881bb0a45 before this handoff. Recheck at assignment.

## Decisions and rationale

Keep the VPS authoritative for the shared Bank. Protect temporary guest attempts before building historical reports. Retention, permissions and shortcut choices remain proposals.

## Work performed

Inspected Git, the plan, handoff rules and source locations. Prepared assignment text only.

## Verification

The plan passed npm run verify. No implementation or live behavior has been tested for these assignments.

## Open risks and blockers

Missing decisions belong in A. Give I the public email and Zalo invite privately. Keep optional follow-ups separately scoped. A successful local review cannot confirm VPS settings.

## Exact next actions

1. **First safe step** Send A to a fresh session.
2. Review the choices and have the integrator record approved decisions. Run B through F in order. G then H can proceed independently of that sequence if file ownership is isolated. I can start separately.
3. Give J the integrated revision and approved scope. Return findings to the relevant implementer.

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

After C and the approved storage ADR, own src/local/uni-demo.mjs, src/local/uni-demo-seed.mjs, src/local/database-backup.mjs and affected student runtime modules and tests. Implement steps 4–5 using the selected approach. Rehearse migration and compatible rollback on copies. Restart after acknowledged save, change Bank content and resume with the original questions, deadline and answers. Prove expiry, session ownership, exactly-once grading, score survival and idempotent seeding. Restore matched backups into isolation and reconcile newer writes. Run tests/integration/student-runtime/backup-restore.test.mjs and applicable DB suites. Report measured recovery time and any data gap.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### E. Exam activity data

```text
E. Exam activity data — Implementer
Recommended Codex Plus with GPT-5.4, high reasoning for event consistency across restarts. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-02-traffic.md.

After D and approved reporting contracts and retention, own server-side activity recording and reporting in the student runtime, src/local/uni-demo.mjs, src/local/admin/admin-routes.mjs and their tests. Implement phase steps 1 and 4 and metrics for steps 2–3. Exclude rehearsals, deduplicate committed transitions, recover after outages and keep reporting failures off the save path. Test midnight, overlapping attempts, close/start ties, retries, retention, denied access, missing intervals and save latency against baseline. Supply an example aggregate response without personal data for F.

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

After A and approved audit policy, serialize with other admin edits. Own src/local/admin/{admin-auth,admin-audit,admin-routes}.mjs, the admin history view in apps/candidate-web/src and related tests. Inspect infra/server/nginx-tsa.conf. Implement phase step 1 and verify trusted client attribution. Cover success, failure, lockout, second-factor outcomes, rotation, write failure, masked IP and owner-only filters. Separate claimed and verified identities and local versus live records. Prove no secrets or raw addresses reach the view. Leave geographic enrichment and export for H.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### H. Geographic report and shortcut

```text
H. Geographic report and shortcut — Implementer
Recommended Codex Plus with GPT-5.4, high reasoning for sensitive exports and permission checks. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-03-access.md.

After G and explicit approval of geography, license, retention and export policy, own the same audit and UI surfaces plus local lookup and export tests. Implement phase steps 2–4. Use coarse admin-only offline lookup with unknown fallback. Test proxy handling, private IP, IPv6, absent database and purge. Offer Ctrl+Alt+Shift+L if compatible and an accessible equivalent for owners. Require fresh authentication, configured MFA, preview and confirmation. Enforce permissions server-side. Test denied direct requests, cancellation, CSV injection protection, cache controls, export auditing and independent disablement. No student location collection.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### I. Student contact options

```text
I. Student contact options — Implementer
Recommended Codex Plus with GPT-5.4, medium reasoning for mobile accessibility and privacy. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/phase-04-support.md.

Independent after contact scope approval. Own apps/candidate-web/src/App.tsx, relevant student components, styling and tests. Read the approved public contact inputs supplied separately by the owner. Implement phase steps 1–3 in Vietnamese with email, copy fallback and Zalo. Keep actual values outside Git. Test narrow screens, keyboard, zoom, missing handlers, disabled invite and returning to the page. Verify no pre-click requests, no referrer or exam details and no interruption during timed work. Do not join the group. Run npm run verify:student. Identify missing configuration explicitly.

Confirm recorded owner approval for your scope first. Proposals are not authorization. If blocked, return the exact missing decision. Leave shared records, migrations and contracts to the integrator. Require approved ADRs before route, schema or contract changes. Follow the full phase criteria for your portion. Use English for engineering and Vietnamese for student text. Run focused tests, applicable area checks and npm run verify before a focused local commit. No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```

### J. Independent acceptance review

```text
J. Independent acceptance review — Read-only reviewer
Recommended Antigravity PRO with Gemini 3 Pro, high reasoning for independent cross-module regression review. Availability unverified. Fall back to the strongest available subscription coding model.
Work in /home/wolfleo/Documents/Projects/TSA-Platform on main or the assigned worktree. Plan base 92c55c3. Check current HEAD, dependencies and Git status. Preserve others' edits. Read AGENTS.md, docs/agents/AGENT_ONBOARDING.md, docs/agents/HANDOFF_PROTOCOL.md and plans/261214-2004-live-data-and-admin/plan.md.

After the assigned changes are integrated locally, inspect the actual diff from 92c55c3 to current HEAD, all phases, owner decisions and verification evidence. Change no tracked files. Check each approved criterion against code and disposable tests. Trace release versus active exam, restart recovery, stale PC, duplicate events, role boundaries, export privacy and contact navigation. Check any approved follow-ups separately. Report severity, file and line, reproduction, impact and smallest fix. Distinguish untested, deferred and failed cases. Give a local readiness verdict without authorizing deployment.

No delegation, paid APIs, server operations, push, merge or publication. Never write to .local/track-b. Use disposable copies and back up before data changes. Stop your processes.
Return status, evidence, commands and results, skips, changed files and commit if applicable, then unresolved questions. Keep logs local. Reports path if assigned is plans/reports/.
```
