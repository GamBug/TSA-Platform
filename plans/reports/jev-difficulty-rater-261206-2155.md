# Jev decision model as a difficulty rater — 2026-12-06

Numbers only (no question text). Agent: Claude Code (Opus 5.5). Paid with the owner's OpenRouter key (limit $1, owner
decision of 2026-12-06); zero-data-retention routing was requested on every call.

## Method

- Model: Jev 1.14 (TypeSafe), a "System One" decision model that returns probabilities over given options in one pass,
  called through OpenRouter's Decisions API (`POST /api/alpha/decisions`, model `typesafe/jev-1.14`).
- Input per question: section, type, passage when there is one, and the rater view of `npm run bank:rate-difficulty --
  export` (prompt, options or statements, key, explanation). One `score` question with three ordered criteria written
  from [the difficulty rubric](../../docs/question-bank/DIFFICULTY_RUBRIC.md) (M1 EASY, M2 MEDIUM, M3 HARD); Jev's level
  is the most probable criterion.
- Compared with the backfill of the same day: rater A Claude Sonnet, rater B Codex, and their decision
  (`difficulty-ensemble/1`, third rater Claude Opus on splits). No gold labels exist yet, so this measures agreement
  with the AI raters, not correctness.
- Scripts and raw output are private: `.local/difficulty-ratings/jev/`.

## Run

| Served questions | Rated | Failed | Wall time | Cost |
|---|---|---|---|---|
| 989 | 989 (983 in the full run plus a 6-question pilot) | 0 | 2.3 minutes (6 requests in parallel) | $0.050 |

## Agreement (quadratic-weighted kappa; exact agreement)

| Pair | Questions | Exact | EASY against HARD | Kappa |
|---|---|---|---|---|
| Rater A against rater B (baseline) | 983 | 73% | 4 | 0.69 |
| Jev against rater A (Claude Sonnet) | 987 | 77% | 0 | 0.76 |
| Jev against rater B (Codex) | 983 | 75% | 5 | 0.72 |
| Jev against the decision | 978 | 80% | 0 | 0.78 |
| Jev against HIGH-confidence decisions | 538 | 87% | 0 | 0.86 |

| Section | A against B: exact, kappa | Jev against decision: exact, kappa | Decision M1/M2/M3 | Jev M1/M2/M3 |
|---|---|---|---|---|
| Math | 76%, 0.62 | 79%, 0.69 | 43 / 313 / 198 | 28 / 306 / 228 |
| Reading | 68%, 0.58 | 82%, 0.71 | 107 / 112 / 10 | 125 / 99 / 6 |
| Science | 69%, 0.63 | 81%, 0.78 | 63 / 106 / 26 | 62 / 102 / 31 |

## Does Jev know when it is unsure?

| Jev confidence | Questions | Agrees with the decision |
|---|---|---|
| below 0.4 | 394 | 65% |
| 0.4 to 0.6 | 320 | 85% |
| 0.6 to 0.8 | 183 | 93% |
| 0.8 and above | 81 | 99% |

## Reading of the numbers

- Jev agrees with each subscription rater more than the two agree with each other, at about a thousandth of a cent per
  question and in seconds instead of hours.
- Its confidence is informative: low-confidence questions are where it disagrees, so they can go to the LLM raters or
  the owner.
- Limits: the reference is AI raters, not the owner; agreement with the owner's 45 gold labels is still to be measured.
  Jev rates Math a little harder and Reading a little easier than the decision.
