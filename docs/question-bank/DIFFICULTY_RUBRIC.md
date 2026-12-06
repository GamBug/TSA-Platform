# Difficulty rubric `difficulty-rubric/1`

Status: approved with decisions D2 and D3 of 2026-12-06 ([record and ADR-010](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06)).
Used by `npm run bank:rate-difficulty` ([how to run it](../guides/DIFFICULTY_RATINGS.md)) and the AI difficulty raters ([rater instructions](../guides/ai-studio/RATER.md)).

Difficulty here is an **AI estimate from observable features**, not a measured item statistic. It is shown to the owner
as "AI-estimated, not measured". Measured difficulty needs student attempts and is future work.

## Where the levels come from

- The level names M1, M2, M3 and the 4:3:3 ratio of a test come from the project's research on HUST's published scheme
  (SUPPORTED_BY_RESEARCH).
- The feature rule below is this project's own operational definition (ASSUMPTION, checked against the gold labels, which
  Claude Fable 5.2 wrote on the owner's decision of 2026-12-06; see the
  [agreement report](../../plans/reports/difficulty-agreement-261206-2203-fable-gold.md)).
- Knowledge beyond upper-secondary school never makes a question HARD: it makes it out of scope.

## Features each rater returns

| Feature | Meaning |
|---|---|
| `steps` | Reasoning steps of the shortest correct solution (a lookup or a single recall is 1) |
| `sources` | Separate places in the passage, data or givens that must be combined |
| `transformation` | NONE (stated), PARAPHRASE (reworded), INFERENCE (implied), SYNTHESIS (combined), EVALUATION (judged against a criterion) |
| `familiarity` | ROUTINE (a textbook drill), VARIATION (a known method in a new setting), NON_ROUTINE (the method must be found) |
| `lures` | Wrong options or statements that survive a quick reading |
| `seconds` | Time a strong grade-12 student needs |
| `reason` | One sentence: what makes it easy or hard |
| `level` | The rater's own level, M1, M2 or M3 |

## The feature rule

| Level | Stored as | Rule on the features |
|---|---|---|
| M1 | EASY | steps <= 1, sources <= 1, transformation NONE or PARAPHRASE, familiarity ROUTINE |
| M3 | HARD | steps >= 4; or SYNTHESIS or EVALUATION with sources >= 2; or NON_ROUTINE with steps >= 3 |
| M2 | MEDIUM | everything else |

## The decision rule (`difficulty-ensemble/1`)

Two raters of different model families rate every question (by default Claude Sonnet and Codex at medium effort).

| Rater A and rater B | Decision |
|---|---|
| Same level | That level. Confidence HIGH, or MEDIUM when a rater's own level differs from the feature rule |
| Adjacent levels | A third rating (by default Claude Opus, shown both reasons; an independent provider rates blind); the majority wins, confidence MEDIUM |
| EASY against HARD, or no majority | NEEDS_OWNER: nothing is written; the owner decides with `set` and the row records `decidedBy: owner` |

A question that shows a figure is rated from its text only, so its confidence is capped at MEDIUM.

**Effective difficulty** of a question = the level of its latest rating, else the author's target, else unrated.

## Storage

A rating is an append-only row in `tsa.validation_runs`: kind `DIFFICULTY_RATING`, validator `difficulty-ensemble/1`,
outcome always `PASS` (any other outcome would block publication), bound to the version's content hash. The evidence
holds the level, the confidence, the rubric version, each rater with its features and reason, and `decidedBy`. The
latest row of a version wins; a corrected question is a new version and starts unrated.
(`src/local/difficulty-store.mjs`).
