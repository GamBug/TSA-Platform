# Handoff: pitch plan approved and set up for takeover (2026-12-06)

- Agent: Claude Code (Fable 5.2), single agent, planning and project set-up only, on the owner's request of 2026-12-06
  (gap-compensating generation, an AI difficulty decision, harder thinking, a TSA-like test, one-action publish to
  live; pitch on Wednesday 2026-12-09). Branch `feat/track-b-data-auth`, starting commit `8a87b5b`, clean tree.
- Outcome: [plan](../../plans/261206-0405-tsa-exam-grade-generation/plan.md) with seven phase files and an
  [execution guide](../../plans/261206-0405-tsa-exam-grade-generation/execution-guide.md) (roles, GitHub flow, stop
  rules, one prompt per day). The owner approved decisions D1-D7 as recommended; the record and ADR-010 are in
  [decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06). Phase 1 is done.
  No code, contract, migration, Bank content or server change.
- GitHub (owner instruction: push, open issues and pull requests): milestone "Lecturer pitch 2026-12-09", labels
  `pitch-plan`, `must`, `should`, `owner-action`, tracking issue 9 (pinned), work issues 2 to 7, owner checklist issue 8,
  and pull request 10 from this branch into `main`, merged at the owner's request on 2026-12-06.
- Files changed: the plan folder, the decisions record, the backlog (cards AI-102, AI-103, AI-104, OPS-104, EXAM-102
  added; CONTENT-102 now READY; OPS-102 scheduled), the project state, this handoff.

## Verification evidence (2026-12-06, PostgreSQL 18.6)

| Check | Result |
|---|---|
| Counts on a `cp -a` copy of the retained Bank (private PostgreSQL on a Unix socket, stopped and deleted afterwards) | Served Math 564, Reading 230, Science 195; type, level and pool numbers as recorded in the plan and the project state |
| `.local/ai-studio` session records | 5 batches; the two Reading batches hold 0 HARD of 17 |
| `ak plan validate plans/261206-0405-tsa-exam-grade-generation` | valid plan directory |
| `npm run verify` (includes `docs:check`) | PASS, exit 0 |

Not run: `verify:student`, `verify:db` and every browser suite (no code changed). Independent review:
NOT PERFORMED. Web facts (GitHub Models retired, Copilot Student sign-ups paused, no GPU in the student cloud offers)
come from web searches on 2026-12-06 and should be re-checked on the owner's own account.

## Continuation

- Next: the owner starts a Claude Code session (Opus 5.5) with prompt 1 of the execution guide: backlog card AI-102,
  GitHub issue 2. The 45 gold candidates are its first deliverable.
- Authority (owner, 2026-12-06, decisions record): inside the plan an agent proceeds without asking, merges its pull
  requests when the merge conditions hold, and applies the planned Bank writes after a rehearsal on a copy. It still
  stops for the serious acts listed there: the live server, publication of AI-written questions, answer keys, deleting
  questions, contract or migration changes, anything paid, cutting a Must item.
- Open with the owner: a cloud GPU machine for the optional self-hosted rater benchmark (none exists; the laptop does
  not run models).
- Processes: the scratch PostgreSQL and the Bank copy of this session were stopped and removed; port 5435 was already
  in use by a process this session did not start and was left alone.

# Previous handoff: mixed question types in the section tests and the full test (2026-11-29)

- Implementer: Claude Code (Opus 5.5), single agent, on the owner's approval of ADR-009 ("approve ADR-009, draw freely,
  all-or-nothing, mixed only"). Branch `feat/track-b-data-auth`, starting commit `419d4b8`. Plan:
  [mixed question tests](../../plans/261129-1643-mixed-question-tests/plan.md) (DONE).
- Outcome: students answer single choice, multiple choice, true/false, numeric, fill-in and drag-and-drop matching
  questions in the three section tests (`/api/v4`, `blueprint/4`) and the full test (`/api/v5`, `blueprint/5`), each
  question 1 point, all-or-nothing. The demo offers only these mixed tests. Design and its refinement:
  [ADR-009](../decisions/OPEN_DECISIONS.md#adr-009--mixed-question-types-in-the-section-tests-and-the-full-test-approved-2026-11-29).

| Commit | Change |
|---|---|
| `d1adfa6` | Migration 035: blueprint/4 selects question/1–3; one `form_grading_policy` helper for grading jobs |
| `058d914` | Contracts blueprint/5, assembly-manifest/5, student-v5, released-review-v5, routes-v5; migration 036; `enableMixedSimulation` flag through the server; mixed simulation scoring |
| `2f7e56c` | Planner and seeding (mixed only, separate cloze/matching practice retired), React on v4/v5, rehearsal cloze and matching stock, browser checks answer typed and dragged questions; grading fix for a v3 form whose slots share one label |

Migration 035 was corrected in `2f7e56c` before it was ever applied to a persistent database (the retained Bank last
ran migrations before 035 existed; every test cluster is disposable). The retained Bank gets 035 and 036 at the next
`npm start`, after the launcher's automatic backup.

## Verification evidence (2026-11-29, Node.js 24.18.0, PostgreSQL 18.6, Chromium)

| Command | Result |
|---|---|
| `npm run verify`, `npm run verify:student` | PASS |
| `npm run verify:db` | PASS, 28 suites, 813 tests, 0 failures |
| New integration tests | mixed section test (6 types, half-right matching scores 0), mixed full simulation (14/100 as designed; /api/v3 cannot see it) |
| `npm run test:demo:uni:browser` | PASS: mixed Math test 40/40 with 10 typed or drag-and-drop answers; full test 6/100 on v5 |
| `npm run test:student-web:browser` | PASS 3 of 3 runs, each with numeric, cloze and dragged matching answers (e.g. 4/8/13) |
| Copy rehearsal of the retained Bank (`cp -a`, launcher in published mode) | Migrations applied; section tests and the full test offered (≥4 full tests without repeats); real Math test drew 23 single, 6 numeric, 5 true/false, 4 cloze, 1 matching, 1 multiple; full test drew only choice types; launcher exit 0, no process left |

Not run: Firefox suites, `test:student:*` legacy journeys, `test:real-pool:browser`, server checks. Independent review:
NOT PERFORMED. Observed once and not reproduced in seven later runs: a cloze or matching save timeout in
`test:student-web:browser` before the diagnostic message was added; the script now reports the page state if it recurs.

## Continuation

- Next: CONTENT-102 (owner decision: file typed and drag-and-drop questions into the combined simulation taxonomy so the
  real full test draws them), then OPS-102 (release and Bank upload; the live site still serves choice-only tests).
- The AI studio's **Test-ready** setting now only means "choice types only"; its label may deserve renaming.
- Nothing pushed since `419d4b8`; no process left running.

# Previous handoff: owner decisions applied after the rebaseline (2026-11-29)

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
