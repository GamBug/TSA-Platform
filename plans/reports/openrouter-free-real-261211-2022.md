# OpenRouter Free in the live AI studio: real run

Date: 2026-12-11 (+07:00). Card `AI-107`, [phase 4](../261211-1233-roomy-admin-and-live-admin/phase-04-openrouter-free-real-check.md).
Run on `cp -a` copies of the retained Bank with the demo in live-writable mode (public origin, free tier only) and the
owner's free key (capped spending limit). Nothing was published or saved to a Bank.

## Result

OpenRouter Free works for the live studio. All 27 real chat requests reported `cost: 0` or were refused before running
(26 answered, 1 refused with 429), and the key's own usage read $0 before and after every run. Quality is usable
as a draft source that the owner checks question by question, not as an unreviewed source.

## Batches (5 questions asked each)

| Run | Section | Model used | Calls | Repair rounds | Kept | Free reviewer | Lint | Time | Ledger cost |
|---|---|---|---|---|---|---|---|---|---|
| A (old short prompt) | MATH | meta/muse-ember-1.1 | 4 | 2 | 5 of 5 | 5 PASS | 0 | 201 s | 0 |
| A (old short prompt) | READING | meta/muse-ember-1.1 | 4 | 2 | 5 of 5 | 5 PASS | 0 | 330 s | 0 |
| A (old short prompt) | SCIENCE | meta/muse-ember-1.1 | 4 | 2 | 5 of 5 | 5 PASS | 0 | 198 s | 0 |
| B (corrected shapes) | MATH | meta/muse-ember-1.1 | 4 | 2 | 4 of 5 | 4 PASS, 1 dropped | 0 | 189 s | 0 |
| B (corrected shapes) | READING | meta/muse-ember-1.1 | 2 | 0 | 5 of 5 | 5 PASS | 0 | 171 s | 0 |
| B (corrected shapes) | SCIENCE | meta/muse-ember-1.1 | 4 | 2 | 5 of 5 | 5 PASS | 0 | 159 s | 0 |
| C (pinned models) | SCIENCE | meta/muse-ember-1.1 | 5 | 2 | 5 of 5 | 5 PASS | 0 | 201 s | 0 |

Run A and B used the default settings (writer and reviewer `openrouter/free`). Run C pinned
`meta/muse-ember-1.1:free` as writer and `google/gemma-4-31b-it:free` as reviewer. "Lint" is the thinking-demand lint,
run on the saved batch by the test script: the live studio does not run it, nor any difficulty rater.

## What the real API showed, and what changed

| Failure | Cause | Fix |
|---|---|---|
| No pinned `:free` model could pass the price check (0 of 12) | The catalog lists only `prompt` and `completion` prices; the check required six fields | Those two are required and every listed price must be zero (recorded-shape test) |
| Every run A batch used both repair rounds on the format before review | The short prompt described field names that do not exist and showed no True/False or fill-in example | Correct shapes and all six examples (test compares the note with the example files) |
| Two Science batches lost a round on `"11.0"` and `"160.0"` | The note did not say that trailing zeros are rejected | One line added. Not re-run live |
| The ledger recorded no cost | Cost only tripped the breaker | `costToday` in the usage file |

Free calls left today now show in the studio header ("Còn N lượt AI miễn phí hôm nay").

## Quality, checked by hand

- Run A: all 15 keys are right (Math and Science recomputed, Reading checked against the passage). The Reading passage
  is coherent Vietnamese of about 700 words.
- Run B: the Math numeric and fill-in keys and the Science arithmetic that can be checked from the shown data are right;
  the rest was not rechecked.
- Difficulty labels run high. Several `HARD` questions are one-step textbook work or direct lookup, and the free
  reviewer said the same in run B. No rater runs in this mode.
- Run B Math lost one question: the reviewer insisted on TeX in matching labels, which the format forbids, and the
  writer rightly refused. This is a disagreement between the writing guides, not an API failure; it was not changed.
- Writer and reviewer were the same model in runs A and B, so the review is a self-check.

## Limits

- The site's own limits are 45 calls a day for everyone and 15 per account. A batch of 5 took 2 to 5 calls, so about
  3 to 7 batches a day.
- OpenRouter also limits free-model requests per **account** and day, and the account was already over that count during
  the test. Muse Ember still answered; Gemma answered `429 free-models-per-day` and the studio fell back to
  `openrouter/free`. The header's number does not know the account's count. How OpenRouter applies the limit per model is
  unverified.
- OpenRouter's message says that buying credits raises that daily limit (not done; the owner's money and decision).

## Defaults

Keep `openrouter/free` for writer and reviewer (no code change). It sent every request to Muse Ember today; it can
route to a weaker model on another day, and the batch records which model wrote it. A pinned second reviewer is worth
choosing when the account has quota. The owner may change this.

## Unresolved questions

- Will the account's daily free limit be enough for the live site?
