# Mixed question types in the section tests and the full test

Status: DONE (2026-11-29) · Owner approval: [ADR-009](../../docs/decisions/OPEN_DECISIONS.md#adr-009--mixed-question-types-in-the-section-tests-and-the-full-test-approved-2026-11-29)
(2026-11-29: draw freely, all-or-nothing, mixed only) · Backlog: EXAM-101 · Implementer: Claude Code (Opus 5.5), single agent.

## Outcome

Students answer single choice, multiple choice, true/false groups, numeric, cloze and matching questions inside the
three section tests and the 100-question full test. Each question is worth 1 point, all-or-nothing. The demo offers only
these mixed tests.

## Design (refines the ADR; recorded there as an implementation note)

- **Section tests reuse the existing `blueprint/4` protocol** (`/api/v4`, `practice-binary-v3`, `assembly-manifest/4`).
  Its contracts already allow all six types and the v3 scorer already marks them all-or-nothing; only the database
  admits nothing but `question/3` for it. Migration 035 lets `blueprint/4` also select `question/1` and `question/2`
  versions, each keeping its own question scoring label (the sealing check compares slot and question labels, not form
  and slot). Existing `blueprint/4` offerings are unchanged in effect because `allowedTypes` still filters stock.
- **The full test needs `blueprint/5`** (FULL_SIMULATION, all six types, `practice-binary-v3`) on new `/api/v5` routes,
  because `blueprint/3` and the `/api/v3` view are choice-only by contract. The chess-clock machinery is reused.
- No new scoring policy: `practice-binary-v3` already is the ADR's "each question 1 point by its own rule".

## Phases

| Phase | Scope | Acceptance | Status |
|---|---|---|---|
| 1 | Migration 035 (blueprint/4 admits question/1–3); demo seeds section tests as blueprint/4 with all six types; React section tests use the v4 client | An integration test assembles, answers and grades a section test holding choice, numeric, cloze and matching questions; `test:demo:uni` and `test:bank` pass | DONE |
| 2 | `blueprint/5` contract, `assembly-manifest/5`, `/api/v5` simulation routes and OpenAPI; migration for simulation forms of blueprint/5; v3 simulation scoring | An integration test takes a 100-question mixed full test with section clocks and grades it per section | DONE |
| 3 | Demo offers only the mixed full test; React full test on `/api/v5` with typed controls | `test:demo:uni:browser` answers a typed and a drag-and-drop question in both test kinds | DONE |
| 4 | Rehearsal on a copy of the retained Bank; docs (guides, project state, backlog, handoff) | Real stock offers all three section tests and the full test; `verify`, `verify:student`, `verify:db` pass | DONE |

## Risks

- Database functions are patched by text seams (`pg_get_functiondef` + `replace`); every seam must raise when missing.
- The retained Bank gets migration 035 at the next `npm start`; the launcher backs it up first.
- The public server is unchanged until the owner releases.
