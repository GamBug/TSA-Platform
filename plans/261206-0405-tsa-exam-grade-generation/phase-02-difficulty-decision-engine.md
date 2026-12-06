---
phase: 2
title: "Phase 2: Difficulty decision engine"
status: todo
priority: P1
effort: "7h agent, backfill runs overnight"
dependencies: [1]
---

# Phase 2: Difficulty decision engine

When: Sunday 15:00-23:00; backfill overnight; closed Monday 10:00. Backlog card AI-102. Needs D2 and D3.
Agent recommendation: implementer Claude Code (Fable 5.2, high effort) because the rubric, the decision rule and the
Bank storage must agree; fallback Codex at high effort. Proposed reviewer (read-only): Codex on the decision rule and
the publication-gate test.

## Overview

Difficulty becomes a decision with evidence instead of an author's claim. Two independent AI raters score each question
on observable features, a fixed rule turns the two ratings into a level or sends the question to the owner, the result
is stored with the question, and its agreement with human labels is measured.

## Key insights

- Question versions are immutable (`immutable_record` trigger), so `difficulty.predicted` cannot be filled afterwards.
  `tsa.validation_runs` is append-only, bound to the version's content hash, and already travels with the Bank.
- `src/modules/bank/publication-gates.mjs:74` blocks publication when a version has any validation run whose outcome is
  not `PASS`. A rating row is therefore always written with outcome `PASS`; an undecided rating is never written.
- The retained Bank can be opened by one process only. Rating runs for hours, so it must not hold the Bank open.

## The rubric (new file `docs/question-bank/DIFFICULTY_RUBRIC.md`, version `difficulty-rubric/1`)

Each rater returns, per question: `steps` (reasoning steps of the shortest correct solution), `sources` (separate
places in the passage, data or givens that must be combined), `transformation` (NONE, PARAPHRASE, INFERENCE, SYNTHESIS,
EVALUATION), `familiarity` (ROUTINE, VARIATION, NON_ROUTINE), `lures` (wrong options that survive a quick reading),
`seconds` (time for a strong grade-12 student), a one-sentence `reason` and its own `level`.

| Level | Stored as | Rule on the features |
|---|---|---|
| M1 | EASY | steps <= 1, sources <= 1, transformation NONE or PARAPHRASE, familiarity ROUTINE |
| M3 | HARD | steps >= 4; or SYNTHESIS or EVALUATION with sources >= 2; or NON_ROUTINE with steps >= 3 |
| M2 | MEDIUM | everything else |

The level names M1-M3 and the 4:3:3 ratio come from the project's research on HUST's published scheme; the feature rule
is this project's own operational definition and is labelled so. Knowledge beyond upper-secondary school never makes a
question HARD: it makes it out of scope.

## The decision rule

| Rater A and rater B | Decision |
|---|---|
| Same level | That level. Confidence HIGH, or MEDIUM when a rater's own level differs from the feature rule |
| Adjacent levels | A third rating (another provider when available, else the stronger rater shown both reasons); the majority wins, confidence MEDIUM |
| EASY against HARD, or no majority | NEEDS_OWNER: nothing is written; the owner chooses and the row records `decidedBy: owner` |

Effective difficulty of a question = the level of its latest rating, else the author's target, else unrated.

## Related code files

- Create `docs/question-bank/DIFFICULTY_RUBRIC.md`, `docs/guides/ai-studio/RATER.md` (rater instructions and reply JSON).
- Create `src/local/admin/difficulty-rating.mjs`: pure functions `raterPrompt`, `parseRatings`, `levelFromFeatures`,
  `decide`, `weightedKappa`, `confusion`.
- Create `src/local/difficulty-store.mjs`: read the latest rating per version; append a rating row
  (`kind='DIFFICULTY_RATING'`, `validator_version='difficulty-ensemble/1'`, `outcome='PASS'`, evidence = level,
  confidence, rubric version, raters with their features, decidedBy).
- Create `scripts/difficulty-rate.mjs` and the npm script `bank:rate-difficulty` with subcommands:
  `export` (served questions as text with key and explanation into `.local/difficulty-ratings/questions.jsonl`; the Bank
  is closed again at once), `rate` (runs the raters outside the Bank, appends to `ratings.jsonl`, resumable by version id
  and content hash, `--section`, `--limit`, `--raters claude:sonnet:medium,codex::medium`, two runs at a time),
  `agreement` (gold labels against each rater and the ensemble), `apply` (dry run by default; with the confirmation
  phrase: backup, then insert), `set --version <uuid> --level M1|M2|M3` (owner decision).
- Modify `src/local/admin/ai-agents.mjs`: a provider `endpoint` for any OpenAI-compatible chat URL
  (`AI_ENDPOINT_URL`, `AI_ENDPOINT_MODEL`, optional `AI_ENDPOINT_KEY`, added to `SECRET_ENV`), reusing `askOpenAi`.
- Modify `src/local/admin/admin-bank.mjs` (snapshot detail gains `rating` and `effectiveDifficulty`),
  `apps/candidate-web/src/api/admin.ts`, `apps/candidate-web/src/screens/AdminScreen.tsx` (question detail shows
  "Target MEDIUM · AI-rated HARD, high confidence" with the raters' reasons and the text "AI-estimated, not measured").
- Create `tests/ai/difficulty-rating.test.mjs` (picked up by `test:offline`) and
  `tests/integration/local/difficulty-store.test.mjs` (add to `test:admin` and `scripts/verify-db.mjs`).

## Implementation steps

1. Write the rubric and the rater instructions. The rater sees the key and the explanation (it rates the reasoning, it
   does not re-check the key; the reviewer already does that). Passage sets are rated one passage per run, standalone
   questions 15 per run.
2. Write the pure module with tests first: parser tolerance (a missing entry is "no rating", never a guess), the
   feature rule table, every row of the decision table, kappa on a known matrix.
3. Add the `endpoint` provider with a test that injects `fetchImpl` and checks the URL, model and missing-key behaviour.
   Extension check: `runAgentTask` keeps its contract (prompt in, text out); only the provider table changes.
4. Write the store and its PostgreSQL test: a rating row does not block publication; the latest row wins; a rating of an
   older content hash is ignored after a correction; the row survives backup and restore.
5. Write the command. Rehearse on a `cp -a` copy: `export`, `rate --limit 30`, `apply` dry run, `apply` with the phrase.
6. Rate the 45 gold questions first and run `agreement`. Target: quadratic-weighted kappa >= 0.60 for the ensemble and
   under 5% EASY-HARD confusions. Below target: one rubric and instruction iteration (1h budget), then record the result
   as it is and show ratings as advisory.
7. If D2 includes the self-hosted model: set the three `AI_ENDPOINT_*` variables for Ollama, run `rate` and `agreement`
   on the gold set only, and add its row to the agreement report.
8. With the owner's go-ahead, run the real backfill overnight in this order: the full-test pool (465 questions), then
   the rest. `rate` needs no Bank; `apply` is a short owner write with a backup on Monday morning.
9. Show ratings on the admin page; hide them for the gold questions until the labels file exists.

## Todo

- [ ] Rubric and rater instructions
- [ ] Pure module and offline tests
- [ ] Endpoint provider and test
- [ ] Store and PostgreSQL test
- [ ] `bank:rate-difficulty` rehearsed on a copy
- [ ] Gold agreement report written to `plans/reports/` (numbers only, no question text)
- [ ] Backfill applied to the retained Bank with the owner's go-ahead
- [ ] Ratings visible on the admin page

## Success criteria

- `node --test tests/ai/difficulty-rating.test.mjs`, `npm run test:admin`, `npm run test:bank`, `npm run verify` and
  `npm run verify:student` pass.
- After `apply`, a count query on a copy shows a rating for every served question except those listed NEEDS_OWNER.
- The agreement report states kappa, the confusion matrix and the number of gold questions per section.

## Risks

- Subscription limits during the backfill: resumable runs; the full-test pool goes first; a cheaper model tier is a
  command option and its agreement is measured before it is trusted.
- Questions that depend on a figure are rated from text only in the backfill: their confidence is capped at MEDIUM.
- Rating rows written with the wrong outcome would block publication: one function writes them and one test proves it.

## Security

No student-facing change. Ratings and reasons are staff data: they are served only by the admin routes, never by
`/api/v4` or `/api/v5`. The endpoint key is removed from the environment of agent CLIs like the other secrets.
