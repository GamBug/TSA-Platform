---
phase: 7
title: "Phase 7: After the pitch: retire legacy"
status: done
priority: P2
effort: "3-4 days, in separate pull requests"
dependencies: [6]
---

# Phase 7: After the pitch: retire legacy

Backlog cards: WEB-105, OPS-103, OPS-106, CONTENT-104, EXAM-102, AI-101, TEST-101.

## Overview

Phase 1 removed what was safe to remove in a morning: history documents, merged branches, worktrees and old copies.
What is left of the old system is code and documents that tests, the documentation check or approval records still
depend on. Removing them is real work with its own decisions, so it waits until after the pitch. The owner approved
it on 2026-12-07 (decisions 3, 4 and 5 of the [plan](./plan.md#owner-decisions-this-plan-needs)); a route or contract
removal still needs its own ADR.

**Executor:** Claude Code, Sonnet 5.5, medium effort, for the mechanical removals with a full test gate; Claude Code,
Opus 5.5, high effort, for the two design items (per-test shaping, held questions). **Reviewer:** a separate Opus
session for each pull request. Codex only if the owner allows it again after the pitch.

## What is still legacy (measured 2026-12-07)

| Item | Size | Why it is still there |
|---|---|---|
| Old student screens, `apps/practice-prototype/public/app` | about 10,000 lines | Harness of the `test:student:*` browser journeys; the host also serves `persistent-api.js` to the React app |
| `test:student:*`, `demo:student:*`, `demo:staff:*` and factory scripts in `package.json` | about 50 of the scripts | Each needs a decision: port to the React app, keep, or delete with its suite |
| Legacy guides in `docs/guides` (`TRACK_B_*`, `READING_FACTORY_EXPERIMENT`, `READING_CAPTURE_RESEARCH`, `MANUAL_DRAFT_TRANSPORT`, `GENERIC_FIXTURE_FACTORY`, `LEGACY_LAUNCHERS`, `PUBLIC_LAUNCH_RUN_OF_SHOW`) | 12 files, about 150 KB | Describe launchers and tools that still exist |
| `docs/tasks/IMPLEMENTATION_ROADMAP.md`, `docs/agents/HANDOFF_PROTOCOL.md`, `docs/archive/2026-11-08`, two files in `docs/reviews`, `docs/research` | 10 files, more than 500 KB | Required or pinned by the documentation check embedded in `docs/quality/TEST_STRATEGY.md` |
| Decision records in `docs/decisions` | 26 files | Approval records; they stay |
| `.local/track-b-backups` | 2.1 GB, about 110 backups | Pruning approved for after the pitch |
| `.local/question-factory`, `.local/reading-research`, `.local/public-launch-qa`, `.local/withhold-261206` | small | Named by guides or by the withholding record |

## Implementation Steps

1. **OPS-103 first:** move the documentation check to `scripts/check-docs.mjs` with identical output. Only then can
   its required and pinned lists be changed in a reviewed diff.
2. **OPS-106, documents:** propose to the owner which of the required, pinned and legacy documents go. Then remove
   them in one pull request: update the check's lists and its test, repoint links to the tag
   `archive/pre-cleanup-261207`, shorten the README and the codebase map, and bring
   `docs/agents/ORCHESTRATION_PROTOCOL.md` in line with how work is run now. The approval records in `docs/decisions`
   are not touched.
3. **WEB-105, code:** list every `test:student:*` journey with its React equivalent (present, missing, not needed).
   Port what is missing to `scripts/verify-student-web-browser.mjs` or `verify-uni-demo-browser.mjs`. Then delete
   the old screens, their fixtures, their npm scripts and their guides. The host process, `persistent-api.js` and
   the HTTP routes stay: routes are approved contracts.
4. **Legacy API versions and factory tools:** which of `/api/v1` to `/api/v3` the React app still calls is measured
   first (on 2026-12-07 its source names v1, v3 and v5). Removing a route needs an ADR; this plan does not assume one.
5. **OPS-106, local data:** prune `.local/track-b-backups` to the backups since
   2026-12-06 plus the newest physical copy before them; delete `.local/pitch-261207` except the reports' sources
   the owner wants kept; delete the remaining small folders when the guide that names them is gone.
6. **CONTENT-104:** withhold the 8 corpus Math questions held out of the pool (approved 2026-12-07): rehearse the
   command on a copy, back up, apply, count. No key is changed. The 170 corpus copies of pool questions, also served
   but drawn by no test, stay as they are (owner, 2026-12-07).
7. **EXAM-102:** write the ADR for the migration that lets the allocator narrow candidates by level, with impact and
   migration analysis; build only after approval. The stock for it exists only where the campaign closed the level
   gaps.
8. **AI-101 and TEST-101** if phase 4 did not finish them.
9. **Explanations:** 833 served questions have none. Size the work (AI-written, independently reviewed, owner
   approval per batch) and open a card if the lecturers ask for it.

## Todo

- [x] Owner's go-ahead for this phase recorded (2026-12-07)
- [x] OPS-103 merged
- [x] Document retirement approved and merged on 2026-12-11 in pull request 31 (`7fbad30`)
- [x] Journey inventory written; missing journeys ported
- [x] Old screens, scripts and guides deleted
- [x] Backups pruned
- [x] The 8 held Math questions withheld
- [x] EXAM-102 ADR-012 approved and implemented on 2026-12-10. See the [backlog evidence](../../docs/tasks/TASK_BACKLOG.md#exam-102-difficulty-shaped-tests).

## Success Criteria

- `npm run verify`, `verify:student`, `verify:db` and both browser journeys pass after each removal.
- No student-facing behaviour changes; no approved route or contract is removed without its ADR.
- A new agent can read AGENTS.md, the project state, the backlog and the codebase map in one sitting and finds
  nothing in them about a system that no longer exists.

## Risks

| Risk | Answer |
|---|---|
| A deleted suite was the only proof of a behaviour | The journey inventory comes first and is reviewed; a missing test is not a passing test |
| The documentation check is weakened to make a deletion pass | OPS-103 keeps the rules identical; list changes are reviewed on their own |
| Pruned backups are needed | The newest physical copy and everything since 2026-12-06 stay; the owner decides the rest |
