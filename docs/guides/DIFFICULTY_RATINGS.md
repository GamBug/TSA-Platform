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
