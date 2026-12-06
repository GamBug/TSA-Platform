# Task backlog

The single status authority for work. Rebaselined 2026-11-29; earlier records are in the
[2026-11-29 archive](../archive/2026-11-29/TASK_BACKLOG.md) and the [2026-11-08 archive](../archive/2026-11-08/TASK_BACKLOG.md).

**How to use.** Take the highest READY card (or the one the owner names), follow the
[onboarding workflow](../agents/AGENT_ONBOARDING.md#workflow-for-one-card), and keep its status line current. Statuses:
READY, IN_PROGRESS (with implementer and starting commit), BLOCKED (with the exact decision or operation it waits for),
DONE (with commits and commands run). A BLOCKED card is never implemented on an assumption. New cards use the
[card template](#card-template) and a new ID; IDs are never reused.

## Roadmap

- **Now:** the three-day plan for the lecturer pitch of 2026-12-09,
  [exam-grade generation](../../plans/261206-0405-tsa-exam-grade-generation/plan.md) (owner request 2026-12-06; waits for
  the owner's decisions D1-D7 in its phase 1, which also adds the plan's backlog cards and updates CONTENT-102 and
  OPS-102).
- **Next:** student-facing QA leftovers (WEB-101, WEB-102, WEB-104), question tooling checks (AI-101).
- **Later:** the live Bank upload (OPS-102, when the owner is ready), PostgreSQL suites in CI (TEST-101), move the documentation checker out of Markdown (OPS-103), retire the
  legacy student screens once their suites are ported (WEB-105).

## Ready

## WEB-101 Keep the student's question after a reload in the full test

- Status: READY · Priority: P1 · Source: QA finding F-02-11 (2026-11-23, reproduced on desktop and phone)
- Problem: reloading the full simulation shows question 1 again; answers are kept but the student loses their place.
  `apps/candidate-web/src/screens/SimulationScreen.tsx` keeps the index in component state only.
- Scope: `apps/candidate-web` only, no server or contract change (for example the URL or `sessionStorage`, keyed by
  attempt). Section practice may get the same behaviour if it shares the code.
- Acceptance: after answering question 7 and reloading, the same question is shown in the same section; a different
  attempt starts at question 1; nothing is stored server-side.
- Verify: `npm run verify:student`, `npm run verify`, `npm run test:demo:uni:browser` (extend its full-simulation step
  with a reload check), `npm run test:student-web:browser`.

## WEB-102 No 401 console errors when the full-test page opens before a guest starts

- Status: READY · Priority: P2 · Source: QA finding F-02-09 (2026-11-23)
- Problem: pressing "Thi thử đầy đủ" before the guest start sends `GET /api/v3/catalog` and `GET /api/v3/attempts`
  without a session and logs two 401s. The student is not blocked.
- Scope: `apps/candidate-web` request order only; keep the server's 401 behaviour.
- Acceptance: the simulation entry shows the guest start (or starts the guest) before any authenticated call; zero
  console errors on that path in Chromium at 1280 and 360 px.
- Verify: `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:demo:uni:browser`.

## WEB-104 Readable maths in the admin question list

- Status: READY · Priority: P3 · Source: QA finding F-02-04 (2026-11-23), admin-only
- Problem: list previews show raw TeX such as `$\vec u=(2;-2;1)$`; the open question renders correctly.
- Scope: `apps/candidate-web/src/screens/AdminScreen.tsx`, reusing the existing content renderer.
- Acceptance: previews render formulas or show readable text without `$` and backslash commands; the list stays fast with
  the full Bank loaded.
- Verify: `npm run verify:student`, `npm run test:admin` (PG), `npm run test:demo:uni:browser`.

## AI-101 Check topic codes and the transcription rights rule in question intake

- Status: READY · Priority: P2 · Source: QA findings F-05-03 (reproduced) and F-05-05 (suspected)
- Problem: `tools/question-bank/validate.mjs` accepts any topic code (the valid example `image-needed.json` uses
  `GEOMETRY`, which the Math subject list does not have); the practice pool records rights from the batch-id prefix
  alone (`src/local/practice-pool.mjs`).
- Scope: first confirm F-05-05 with a test; then validate topics against the registered taxonomy. Changing which rights
  a batch gets is a content-rights rule: propose it to the owner before changing behaviour.
- Acceptance: an unknown topic is refused or warned with its code and the allowed list; the example files validate;
  the rights finding is either disproved by a test or written up as a decision request.
- Verify: `npm run test:question-bank`, `npm run test:question-inbox` (PG), `npm run verify`.

## TEST-101 Run the PostgreSQL suites in CI

- Status: READY · Priority: P2
- Problem: CI runs only offline suites; 27 database suites run only on the owner's machine, which is how CI stayed red
  for two weeks unnoticed while local work continued.
- Scope: `.github/workflows/contracts.yml` and, if needed, how tests find PostgreSQL binaries. First find out whether
  the exact 18.6 pin applies to the suites or only to the launcher.
- Acceptance: a CI job runs `npm run verify:db` (or a stated subset with the reason for each exclusion) and passes on a
  push; run time is recorded.
- Verify: a pushed branch run (pushing needs the owner's request), `npm run verify:db` locally.

## OPS-103 Move the documentation checker out of Markdown

- Status: READY · Priority: P3
- Problem: `docs:check` executes a 110-line script embedded in `docs/quality/TEST_STRATEGY.md`; it is hard to edit or
  review, and its approved-artifact lists are inside a document.
- Scope: move it to `scripts/check-docs.mjs` without changing its rules; update `tests/quality/docs-check.test.mjs` and the
  `docs:check` script; leave a link in the test strategy.
- Acceptance: identical JSON output on the current tree; `npm run test:docs` passes.
- Verify: `npm run verify`.

## Blocked on the owner

## OPS-102 Put the re-filed Bank on the live site

- Status: BLOCKED (owner operation on the server; deferred by the owner on 2026-11-29 until the local site is improved) · Priority: P2
- Context: the 2026-11-29 re-filing of 20 Reading questions and the 51 withheld copies are only in the local Bank; the
  server's `DEMO_UNI_SOURCE_CREDIT` should change to the Vietnamese line at the same time. Upload steps are in the
  [runbook](../guides/PUBLIC_DEMO_RUNBOOK.md).
- Acceptance: the live Reading test can include the re-filed questions; `scripts/verify-public-live.mjs --skip-load` passes.

## CONTENT-102 Typed and drag-and-drop questions in the full test's taxonomy

- Status: BLOCKED (owner decision: which typed and drag-and-drop questions to file into the combined simulation taxonomy) · Priority: P1
- Context: the full test draws its 100 questions from one taxonomy (owner rule, 2026-11-18), the combined simulation
  taxonomy, which holds only choice questions. On a copy of the retained Bank the real Math section test drew 6 numeric,
  4 cloze and 1 matching question, but the full test drew none ([ADR-009 note](../decisions/OPEN_DECISIONS.md#adr-009--mixed-question-types-in-the-section-tests-and-the-full-test-approved-2026-11-29)).
- After the decision: import or move the chosen questions into that taxonomy (inbox import or `npm run bank:question
  -- --section` style tooling, on the retained Bank with its backup), then rerun the copy rehearsal below.
- Acceptance: a full test assembled from a copy of the retained Bank contains typed and drag-and-drop questions.
- Verify: start the launcher on a `cp -a` copy (`TRACK_B_DATA_DIRECTORY`) and count slot types of one `/api/v5` attempt.

## WEB-105 Retire the legacy student screens

- Status: BLOCKED (owner go-ahead; ask before deleting) · Priority: P3
- Context: `apps/practice-prototype/public/app` (about 10,000 lines) remains only as the harness for the
  `test:student:*` browser journeys; the React app replaced it on 2026-11-17.
- Next step: list which journeys still need it and which have React equivalents, then propose the removal.

## Card template

```md
## AREA-NNN Short imperative title

- Status: READY · Priority: P0–P3 · Source: finding, decision or request
- Problem: observed behaviour with file references
- Scope: allowed surfaces; what must not change
- Acceptance: observable, testable outcomes
- Verify: exact commands
```

## Done

## OPS-101 Push the repaired branch and confirm GitHub CI

- Status: DONE 2026-11-29 · Pushed at the owner's request. The first run exposed PostgreSQL-dependent tests in the
  offline set (runner has 18.7); they moved to `test:corpus:import`. Run 46245771563 on `6a81091` passed both jobs.

## CONTENT-101 Second copies in batch MATH-S261122A

- Status: DONE 2026-11-29 · All 51 copies withheld on the retained Bank after a rehearsal on a copy
  ([decision](../decisions/OPEN_DECISIONS.md#owner-decisions-after-the-engineering-rebaseline--2026-11-29)).
  Question `MATH-S261124A-000014` has an ambiguous figure name (tetrahedron or square pyramid); the owner may reword it.

## WEB-103 Vietnamese source-credit line for students

- Status: DONE 2026-11-29 · Default credit is Vietnamese; the live server changes with OPS-102.

## EXAM-101 Typed and drag-and-drop answers in the tests

- Status: DONE 2026-11-29 · Commits `d1adfa6`, `058d914`, `2f7e56c` · [ADR-009](../decisions/OPEN_DECISIONS.md#adr-009--mixed-question-types-in-the-section-tests-and-the-full-test-approved-2026-11-29)
- Section tests (`/api/v4`) and the full test (`/api/v5`) deliver all six types; the demo offers only these. Verified by
  integration tests, both browser checks (typed and dragged answers) and a copy rehearsal of the retained Bank.
  Follow-up: CONTENT-102.
