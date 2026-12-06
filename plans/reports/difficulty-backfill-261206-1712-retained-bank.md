# Difficulty rating backfill — 2026-12-06

Numbers only (no question text). Command: `npm run bank:rate-difficulty` (rubric `difficulty-rubric/1`, decision
`difficulty-ensemble/1`). Raters: A Claude Sonnet (medium effort), B Codex (medium reasoning), third rater Claude Opus
(medium) for adjacent disagreements only. Agent: Claude Code (Opus 5.5).

## Rehearsal on a `cp -a` copy

`export` 989 served questions (full-test pool 465); `rate --limit 30`: 5 runs, 0 failed, 30 decided (8 by the third
rater, 0 for the owner); `apply --confirm "APPLY 30 RATINGS"`: backup, 30 PASS rows, served stock unchanged; a second
`apply` wrote 0.

## Backfill on the retained Bank

| Step | Result |
|---|---|
| `rate` (full-test pool first) | 232 runs plus 3 resume runs, 0 failed runs, no usage limit reached |
| Rater A against rater B | 983 questions: 713 exact (73%), 266 adjacent, 4 EASY-HARD; quadratic-weighted kappa 0.69 |
| Decisions | 978 decided (538 HIGH, 440 MEDIUM confidence), 4 NEEDS_OWNER (EASY against HARD), 7 not decided (raters left them out) |
| `apply --confirm "APPLY 978 RATINGS"` | backup `.local/track-b-backups/before-start-MslKDW`, 978 rows, all outcome PASS |
| Count after apply | served Math 564 (554 rated), Reading 230 (229 rated), Science 195 (195 rated) |

Levels written: EASY 213, MEDIUM 531, HARD 234.

| Pool | M1 | M2 | M3 | Not decided |
|---|---|---|---|---|
| Full-test pool, Math (170) | 15 | 102 | 53 | 0 |
| Full-test pool, Reading (100) | 48 | 48 | 3 | 1 |
| Full-test pool, Science (195) | 63 | 106 | 26 | 0 |
| Rest, Math (394) | 28 | 211 | 145 | 10 |
| Rest, Reading (130) | 59 | 64 | 7 | 0 |

The 7 undecided questions are listed in `.local/difficulty-ratings/unresolved.txt`; several carry stored explanations
that say their key is doubtful, so the raters declined them. The 4 NEEDS_OWNER versions are printed by
`npm run bank:rate-difficulty -- apply`; the owner decides each with `set`.

## Gold agreement

Not yet measured: 0 of 45 gold labels were filled in when this report was written. Run
`npm run bank:rate-difficulty -- agreement --report plans/reports/difficulty-agreement-<date>-gold.md` after labelling.
Target: ensemble quadratic-weighted kappa at least 0.60 and under 5% EASY-HARD confusions.
