# Difficulty rating agreement with the gold labels (labels by Claude Fable 5.2)

**Who labelled.** The 45 gold questions were labelled by Claude Fable 5.2 (`claude-fable-5-2`, effort high, through the
owner's Claude Code subscription), not by the owner, on the
[owner's decision of 2026-12-06](../../docs/decisions/OPEN_DECISIONS.md#owner-decision-claude-fable-labels-the-gold-set--2026-12-06).
Fable read only `gold-candidates.md` (question, key, explanation and the M1-M3 table), never a rating. It ran one call per
section (15 questions each) from an empty folder, was told to solve each question first and apply
`difficulty-rubric/1`, and could use web search; it used none. Its labels are M1 17, M2 21, M3 7 (Math 2/7/6,
Reading 10/5/0, Science 5/9/1). The labels and Fable's one-sentence reason per question stay in the private folder
(`.local/difficulty-ratings/gold-labels.csv`, `gold-labels-fable-reasons.md`) because they describe question content.

**What this measures.** Agreement of the raters with a stronger model, not with a human expert. Fable belongs to the
same model family as rater A (Claude Sonnet) and the third rater (Claude Opus), which can inflate their agreement;
rater B (Codex) is from another provider.


Generated 2026-12-06T15:12:44.429Z by npm run bank:rate-difficulty -- agreement. Numbers only.

Gold questions labelled: 45 of 45 (MATH 15, READING 15, SCIENCE 15).

Raters: A claude:sonnet:medium, B codex::medium, third claude:opus:medium. Rubric difficulty-rubric/1.

| Compared with gold | Questions | Quadratic-weighted kappa | Exact agreement | EASY-HARD confusions |
|---|---|---|---|---|
| Rater A | 44 | 0.77 | 80% | 0 (0.0%) |
| Rater B | 43 | 0.62 | 65% | 0 (0.0%) |
| Third rater (disagreements only) | 16 | 0.57 | 69% | 0 (0.0%) |
| Ensemble (decided only) | 43 | 0.73 | 79% | 0 (0.0%) |

Ensemble outcome on the gold set: decided 43, needs owner 0, not yet decided 2.

Ensemble confusion matrix (rows gold, columns ensemble):

| | M1 | M2 | M3 |
|---|---|---|---|
| gold M1 | 13 | 4 | 0 |
| gold M2 | 3 | 18 | 0 |
| gold M3 | 0 | 2 | 3 |

Target (kappa at least 0.60 and under 5% EASY-HARD confusions for the ensemble): NO VERDICT YET (0 unlabelled, 2 not yet decided).

## Additions computed outside the command

- **Jev** (the OpenRouter decision model of the [Jev benchmark](jev-difficulty-rater-261206-2155.md)) against the same
  labels: 45 questions, quadratic-weighted kappa 0.70, exact agreement 33 of 45 (73%), 0 EASY-HARD confusions.
- **The 2 undecided gold questions** are G05 and G08 (Math; G05 has only rater A's M3, G08 has no rating; both are among
  the 7 the backfill left undecided when Codex reached its usage limit). Bounds for the ensemble kappa once they are
  decided: 0.78 if both match the labels (M3), 0.56 in the impossible-looking worst case (both decided EASY). The
  formal verdict waits for them; Codex is no longer used, so deciding them needs either the owner's `set` or a run
  with another rater B.
