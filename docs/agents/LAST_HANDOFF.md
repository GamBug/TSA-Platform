# Handoff: owner decisions applied after the rebaseline (2026-11-29)

- Implementer: Claude Code (Opus 5.5), single agent, applying the owner's answers of 2026-11-29
  ([decision](../decisions/OPEN_DECISIONS.md#owner-decisions-after-the-engineering-rebaseline--2026-11-29)).
- Pushed `feat/track-b-data-auth`. The first CI run on it failed because GitHub's runner now has PostgreSQL 18.7 and
  two `tests/ai` import tests start a database (the suites accept only 18.6). They moved from the offline set to
  `test:corpus:import` in `verify:db`; `npm run verify` passes with PostgreSQL unreachable.
- Retained Bank (changed): 51 copies in `MATH-S261122A` withheld after a rehearsal on a copy; served stock is Math 564,
  Reading 230, Science 195. The live server was not changed.
- Students see Vietnamese only: new default source credit, AGENTS.md rule, server template comment.
- Typed and drag-and-drop answers in the tests: [ADR-009](../decisions/OPEN_DECISIONS.md#adr-009--mixed-question-types-in-the-section-tests-and-the-full-test-proposed-2026-11-29)
  proposed, waiting for the owner (EXAM-101).
- Verification: `test:demo:uni` 21 pass after the credit change; `test:offline` 137 pass without PostgreSQL;
  `test:corpus:import` 2 pass; GitHub CI run 46245771563 on `6a81091` passed both jobs (`verify`, `student-web`), the first green run since 2026-11-15.

# Previous handoff: engineering rebaseline and harness (2026-11-29)

- Implementer: Claude Code (Opus 5.5), single agent, on the owner's request to audit, stabilise and rebaseline the
  project so cheaper agents can continue without supervision. Branch `feat/track-b-data-auth`, starting commit
  `b4ac514`, clean tree. Earlier handoffs: [2026-11-29 archive](../archive/2026-11-29/LAST_HANDOFF.md).
- Scope: engineering gates, tests, agent documentation. No product behaviour, contract, migration, Bank content or
  server change.

## What changed

| Commit | Change |
|---|---|
| `2c4a6f7` | CI repair: the contract typecheck (three errors in `question-exchange.test.ts`) and the docs checker (the tracked ChatGPT Project `INSTRUCTIONS_*.txt` files) failed every CI run since 2026-11-15. |
| `9138f42` | Real bug: once the AI studio had run an agent, Ctrl+C or SIGTERM killed the demo worker in the middle of shutdown and left its PostgreSQL process and demo folder behind (`src/local/admin/ai-agents.mjs` re-raised the signal). This was the "browser check fails at shutdown" problem of the last three handoffs, and the cause of QA finding F-06-02. A regression test is in `ai-studio.test.mjs`. |
| `ae62205` | Test fixes: the public guest test used 6 Math questions, which have offered no Math test since the real-length section tests; the SIGTERM test counted other files' demo clusters. |
| docs/harness commit | `npm run verify` (the CI gate, one command), `verify:student`, `verify:db` (`scripts/verify-db.mjs`); CI runs `verify` plus a new `student-web` job; new [codebase map](../architecture/CODEBASE_MAP.md); rewritten AGENTS.md, onboarding, [project state](PROJECT_STATE.md) and [backlog](../tasks/TASK_BACKLOG.md); the old state, backlog and handoff moved to `docs/archive/2026-11-29/`. |

AGENTS.md no longer says "Phase 02.75 is documentation only; do not create application code". Owner approvals since
2026-10-19 (G1, Track B and every later checkpoint) superseded it. The owner should confirm this reading.

## Verification evidence

| Command | Environment | Result |
|---|---|---|
| `npm run verify` | Node.js 24.18.0, workspace and a clean clone | PASS |
| `npm run verify:student` | same | PASS (typecheck, build, 8 tests) |
| `npm run verify:db` | PostgreSQL 18.6 (`PG_BIN=/usr/lib/postgresql/18/bin`) | see the table below |
| `npm run test:demo:uni:browser` | Chromium | PASS, launcher exit 0, no orphan, no port left (failed with exit 1 and an orphan before `9138f42`) |
| `curl https://tsa.smartnovi.tech/healthz` | read-only | 200 `{"ok":true}` |

`npm run verify:db`, 2026-11-29, 27 suites, all PASS, 808 tests, 0 failures (about 9.5 minutes). Per suite: db:foundation 37,
auth 5, bank 190, assembly 85, attempts 28, scoring 11, grading 24, critical:student 9, critical:privacy 2, recovery 16,
results 7, directory 9, student 85, local 132, media 56, numeric 19, simulation 11, demo:uni 21, demo:public 15,
admin 18, question-inbox 5, question-change 2, verification 6, exchange-import 8, owner-twins 1, image-library 6.
`test:db:preflight` exits 0 but reports no node:test counts (it prints its own summary). Before this session,
`test:local` and `test:demo:public` failed (2 and 3 subtests).

Not run: `test:student-web:browser`, `test:real-pool:browser`, the Firefox and `test:student:*` journeys,
`test:corpus:private`, server checks. GitHub CI was not re-run because nothing was pushed.
Independent review: NOT PERFORMED.

## Continuation

- Next action for a fresh agent: the top READY card in the [backlog](../tasks/TASK_BACKLOG.md), currently WEB-101.
- Owner actions: approve or change ADR-009 (EXAM-101); upload the Bank later (OPS-102).
- Processes: every demo, cluster and browser started in this session was stopped; two orphan clusters from the failing
  browser runs before the fix were stopped with `pg_ctl stop` and their `/tmp/tsa-uni-demo-*` folders removed.
- Recovery: all work is in local commits on `feat/track-b-data-auth`; nothing was pushed or deployed.
