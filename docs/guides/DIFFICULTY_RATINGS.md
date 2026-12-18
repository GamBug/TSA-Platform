# Difficulty ratings

`npm run bank:rate-difficulty` gives every served question an AI difficulty level with stored evidence
(rubric `difficulty-rubric/1`, [rubric and decision rule](../question-bank/DIFFICULTY_RUBRIC.md),
[rater instructions](ai-studio/RATER.md), ADR-010 in [decisions](../decisions/OPEN_DECISIONS.md)). The level is an
**AI estimate, not a measured statistic**; the admin page says so.

All files live in the private folder `.local/difficulty-ratings/` (question text, keys, labels; never commit it), or in
`TSA_DIFFICULTY_DIRECTORY` when set; `npm start` reads the same setting to hide the gold ratings.
The Bank is `TRACK_B_DATA_DIRECTORY` or `.local/track-b`; only `export`, `apply` and `set` open it, and close it at once.
Stop the demo first: the Bank can be opened by one process only.

| Step | Command | What it does |
|---|---|---|
| 1 | `npm run bank:rate-difficulty -- export --gold` | Writes `questions.jsonl` (every served question with key and explanation). `--gold` also writes the 45 gold candidates once (`gold-candidates.md` to read, `gold-labels.csv` to fill with M1, M2 or M3); an existing gold set is never replaced. |
| 2 | `npm run bank:rate-difficulty -- rate --gold` | Rates the gold set. No Bank needed. Raters: `--raters claude:sonnet:medium,codex::medium` (default; two different providers), third rater `--third claude:opus:medium` (default) only for adjacent disagreements. A ratings file belongs to one rater configuration: other raters need a fresh `--out-dir`. The paid OpenAI API is never a rater. |
| 3 | `npm run bank:rate-difficulty -- agreement --report plans/reports/<name>.md` | Gold labels against each rater and the ensemble: quadratic-weighted kappa, confusion matrix, EASY-HARD confusions. Numbers only. The verdict waits until every gold question is labelled and decided. |
| 4 | `npm run bank:rate-difficulty -- rate` | The backfill: the full-test pool first, then the rest, two runs at a time, `--section` and `--limit` to cut it. Resumable: run it again after a stop or a usage limit and it continues where it stopped. |
| 5 | `npm run bank:rate-difficulty -- apply` | Dry run: counts by decision and level, the questions that need the owner, and the confirmation phrase. With `--confirm "APPLY N RATINGS"` it backs up the Bank (`.local/track-b-backups/`) and writes the decided ratings. Re-running writes only what changed. Questions not yet decided are listed in `unresolved.txt`. |
| 6 | `npm run bank:rate-difficulty -- set --version <uuid> --level M2` | The owner's decision for a NEEDS_OWNER question (EASY against HARD, or no majority). Dry run first, then `--confirm "SET M2 <first 8 characters>"`; backs up first. |

The admin page hides the ratings of the gold questions until every row of `gold-labels.csv` has a label, so the owner
labels blind. A rating row never blocks publication (it is always written with outcome PASS). A corrected question is
a new version and starts unrated until the next `export`, `rate` and `apply`.

**A self-hosted model** plugs in as the rater `endpoint`: set `AI_ENDPOINT_URL` (an OpenAI-compatible URL such as
`http://127.0.0.1:11434/v1`), `AI_ENDPOINT_MODEL` and, if the server needs one, `AI_ENDPOINT_KEY`, then rate the gold set
into a separate folder (`--out-dir`) with `--raters endpoint,codex::medium` and compare its agreement before trusting it.

## Jev in the AI studio

Owner decision of 2026-12-08 ("rates all, breaks ties",
[record](../decisions/OPEN_DECISIONS.md#owner-decisions-student-and-admin-ui-upgrade-and-jev-in-the-ai-studio--2026-12-08)),
which amends ADR-010 part A for the studio's new questions only:

- When the demo is started with `OPENROUTER_API_KEY` set in the shell, Jev 1.16 (TypeSafe, `typesafe/jev-1.16` through
  OpenRouter's Decisions API with zero data retention) rates every new question of a chat whose **Rate the difficulty**
  is on, beside Claude Sonnet and Gemini 4 Hydrogen. Its three criteria are the rubric's levels
  (`src/local/admin/jev-rater.mjs`).
- The two raters still decide when they agree. On a one-level split Jev's vote decides and Claude Opus is not called;
  when fewer than two raters answer, Jev's level stands alone. EASY against HARD stays with the owner. Without Jev the
  studio works as before (Claude Opus is the third rater).
- Measured on 2026-12-06 ([benchmark](../../plans/reports/jev-difficulty-rater-261206-2155.md)): quadratic-weighted
  kappa 0.78 against the two-rater decisions and 0.70 against the 45 gold labels, about $0.00004 per question.
- Checked on 2026-12-18 with Jev 1.16: one real request for five Science questions of a studio batch, through the
  studio's rater and ledger. All five were answered (the API names the snapshot `typesafe/jev-1.16-20261216`), four at
  the studio's decided level and one a level higher at confidence 0.35, for $0.000151 in total.
- Spending is counted across restarts in `.local/ai-studio/jev-usage.json`. Jev stops at `JEV_BUDGET_USD` (default
  0.90: the key's total limit is $1 and the benchmark spent $0.05), a plain amount with a dot such as `0.25`; any other
  value sets the budget to $0. Only a missing ledger starts from $0: a ledger that cannot be read stops Jev and is never
  overwritten. A refused key or a reached limit (HTTP 401, 402 or 403) stops Jev for that turn; the batch card and the
  chat settings say why Jev did not rate.
- Only questions whose content changed are rated again after a writer round, so Jev is not paid twice for one question.
- The batch card shows each rater's level in colour and Jev's confidence; the chat settings show whether Jev is on and
  what it has spent; once a batch is published, the question's detail in **All questions** shows the studio rating.
- The owner keeps the key in the shell or in the git-ignored `.env` that `npm start` reads; the program never writes
  it to a file or a log, never sends it to the pages, and removes it from the environment of the agent
  CLIs, the owner commands and the live publish. `npm run bank:rate-difficulty` does not use Jev.
- The decided level is saved with the question as its level when the studio saves the batch, as before; the raters'
  evidence, Jev's included, stays with the chat in `.local/ai-studio/` and is not a `DIFFICULTY_RATING` record.
