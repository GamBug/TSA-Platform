# Handoff — CONTENT-102 one test pool and EXAM-102 shaping decision (issue 5), plus the OPS-104 review (issue 6)

- Date/time and agent identity/role: 2026-12-06, 22:19-23:00 Asia/Bangkok, Claude Code (Opus 5.5), single agent, implementer of
  issue 5 and reviewer and merger of pull request 15 (issue 6, implemented by Codex).
- Task ID / status / accountable implementer: CONTENT-102 DONE; EXAM-102 READY (CP-D no-go, not built); OPS-104 IN_PROGRESS
  (merged; only the owner's dry run is open).
- Scope and exclusions: phase 5 of the [plan](../../plans/261206-0405-tsa-exam-grade-generation/phase-05-real-tsa-test-composition.md).
  No contract, migration or student route change. Nothing on the live server.
- Starting repository state: `main` at `36a531e`, clean; draft pull request 15 conflicting with `main`.
- Current Git reference: branch `feat/test-composition`, pull request 18.
- Files changed: `scripts/question-change.mjs` (taxonomy move, rating carry), `src/local/bank-correction.mjs`
  (passage-keeping, taxonomy-retargeting revision draft), `src/local/practice-pool.mjs` (`findImportTarget`),
  `scripts/questions-inbox.mjs`, `src/local/admin/admin-bank.mjs`, `admin-routes.mjs`, `ai-studio.mjs` and the admin screen
  (`importTaxonomyId`), tests in `tests/integration/local/question-change.test.mjs`, `question-inbox.test.mjs`,
  `ai-studio.test.mjs`, the admin guide, backlog, project state and phase file. In pull request 15: `src/local/live-publish.mjs`
  now reports the failing command's output (commit `cbaf591`, with a test).
- Decisions: D1 and the standing authority of 2026-12-06 covered the Bank writes; CP-D no-go written on issue 5.
- Outcome: the retained Bank now has one test pool, "TSA simulation taxonomy v1" (Math 364, Reading 130, Science 195 served
  in it), and a full test from it contains all six types. Retained Bank writes, each with the command's own backup in
  `.local/track-b-backups`: move of 80 typed corpus Math questions (`MOVE 80 TO d1cecc40`), move of the 144 practice-pool
  questions (`MOVE 144 TO d1cecc40`), and `CARRY 219 RATINGS`. Served stock stayed 560 / 230 / 195.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `bank:question --taxonomy-version …` dry runs, then confirmed, on a `cp -a` copy | Node.js 24.18.0, PostgreSQL 18.6, 2026-12-06 | 80 and 144 moved, nothing skipped, stock 560/230/195 before and after | |
| Launcher on the copy, one `/api/v5` full test | same | 40/20/40 slots; Math 12 numeric, 2 matching, 1 fill-in, 18 single, 1 multiple, 6 true/false; 4 full tests without repeats; a Math section test also held all six types | one sample test |
| Studio import target on the copy: 3-question batch imported, published | same | imported into the test pool, served, Math section stock 364 to 367 | rehearsal questions exist only on the copy |
| Same moves and `--carry-ratings` on the retained Bank | same | dry runs matched the copy; rated served questions 758 to 977 of 985 | |
| `npm run verify:db` | same | 28 suites passed, 829 tests, 0 failed | |
| `npm run verify`, `npm run verify:student` | same | see pull request 18 | |
| Pull request 15 checks after merging `main`: `live-publish.test.mjs` 10, `test:admin` 24, `test:demo:public` 15, `verify`, `verify:student` | same | all passed; CI green; merged as `1fc8849` | no VPS call |

Tests not executed: browser suites (no student screen changed).
Independent review: NOT PERFORMED for pull request 18 (proposed reviewer was Codex on part B, which was cut).

## Continuation

- Known issues / blockers: 26 corpus Math choice questions without a twin in the test pool are served but drawn by no test
  (owner decision, listed in [project state](PROJECT_STATE.md)). Per-test shaping needs a migration (ADR) and more EASY Math
  and HARD Reading and Science.
- Remaining work: OPS-104 owner dry run (`npm run publish:live -- --dry-run` after `ssh-add`); prompt 5 (issue 7).
- Recommended next action: the content campaign writes EASY Math and HARD Reading and Science first, then prompt 5.
- Ownership transfer: the Codex worktree `../TSA-Platform-publish` is still open with a Codex session in it; remove it after
  that session ends (`git worktree remove ../TSA-Platform-publish`).
- State updates: backlog, project state and phase file updated by this session.
- Recovery notes: to undo the Bank moves restore the backups `before-start-123PvQ` and `before-start-3XjgTC` (moves) and
  `before-start-pvCsim` (before the rating carry) with the documented restore; the moved questions' old versions stay as history.
