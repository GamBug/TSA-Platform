# Phase 3 — Studio backend: Jev rater, section auto-correct, summaries, public admin path

Node.js ESM under `src/local/`. Local admin-only behaviour; no contract, migration or student-route change.

## Files this phase owns

New `src/local/admin/jev-rater.mjs`; `src/local/admin/ai-studio.mjs`, `admin-routes.mjs`, `admin-bank.mjs`,
`ai-agents.mjs`, `admin-jobs.mjs` (environment stripping only), `src/local/uni-demo.mjs` (demo notice only),
`docs/guides/ai-studio/RATER.md` only if needed; tests: new `tests/ai/jev-rater.test.mjs`, new
`tests/ai/studio-section.test.mjs` (or inside an existing `tests/ai` file),
`tests/integration/local/ai-studio.test.mjs`, `admin-page.test.mjs`, `uni-demo-public.test.mjs`, `uni-demo.test.mjs`.

Not yours: anything in `apps/candidate-web` (two other agents edit it now), browser suites in `scripts/verify-*`.

## B1 — Jev rater module (`src/local/admin/jev-rater.mjs`)

Jev 1.14 (TypeSafe) through OpenRouter's Decisions API, benchmarked on 2026-12-06
([report](../reports/jev-difficulty-rater-261206-2155.md)): `POST https://openrouter.ai/api/alpha/decisions`, model
`typesafe/jev-1.14`, body `{ model, provider: { zdr: true }, state, questions: { level: <score question> } }`, header
`Authorization: Bearer <OPENROUTER_API_KEY>`. Answer: `body.answers.level` with `type: 'score'`, `score` (0-2),
`confidence` (0-1), `probabilities` keyed `"0"`, `"1"`, `"2"` (M1, M2, M3), or `type: 'refusal'`; `body.usage.cost` in
USD; `body.model`. Cost measured: about $0.00004 per question.

The score question (use these texts exactly; they encode `docs/question-bank/DIFFICULTY_RUBRIC.md`):

```js
{
  type: 'score',
  instructions: 'How hard is this exam question for a strong Vietnamese grade-12 student taking the HUST TSA test (Math, Reading or Science)? ' +
    'Judge the reasoning it demands, not the topic: count the steps of the shortest correct solution, the separate places in the passage, data or givens that must be combined, ' +
    'whether the answer is stated, reworded, implied, combined or judged, and whether the method is a textbook drill, a known method in a new setting, or must be found. ' +
    'Knowledge beyond upper-secondary school never makes a question hard. The key and the explanation show the intended solution.',
  criteria: [
    'EASY (M1): one step or a single lookup or recall; one place of the text or data; the answer is stated or only reworded; a routine textbook drill.',
    'MEDIUM (M2): two or three steps, or an inference, or a known method in a new setting; not easy and not hard.',
    'HARD (M3): four or more steps; or combining or evaluating at least two separate places; or a non-routine method that must be found with three or more steps.',
  ],
}
```

State per question: `{ section, question_type, passage? (plain text of the passage), question: <rater view without
section/type>, note? }`, where the view is `exchangeRaterView(question, section, blocksToText)` from
`difficulty-rating.mjs` and the note is "The question shows a figure that is not included; judge from the text." when
the question or its passage requests a figure.

Exports (pure parts testable offline):

- `JEV_MODEL`, `JEV_ENDPOINT`, `jevQuestion` (the object above).
- `jevRequest({ section, type, view, passage, figure })` → request body.
- `parseJevAnswer(body)` → `{ level: 'M1'|'M2'|'M3', confidence, probabilities: { M1, M2, M3 }, score, model, cost }` or
  `null` (refusal, missing or malformed). Level is the most probable criterion; with no probabilities, the rounded
  score clamped to 0-2.
- `createJevRater({ env, fetchImpl, ledgerFile, budgetUsd })` → `{ configured, status(), rate(items, { signal,
  concurrency = 4 }) }`:
  - `configured` is true when `env.OPENROUTER_API_KEY` is a non-empty string. The key is never logged, written, put in
    an error message or returned by `status()`.
  - `status()` → `{ configured, spentUsd, budgetUsd, model }`. Budget: `budgetUsd` argument, else
    `env.JEV_BUDGET_USD`, else 0.90 (the owner's key has a $1 total limit and $0.05 went to the benchmark).
  - Ledger: JSON `{ spentUsd, calls, lastAt }` in `ledgerFile` (the studio passes `<studio root>/jev-usage.json`),
    written after each `rate` call; `rate` refuses (returns a note, no request) when `spentUsd >= budgetUsd`.
  - `rate(items)` takes `[{ id, request }]` and resolves `{ results: Map(id → parsed), failed: [ids], note, cost }`.
    Retries 429 and 5xx with exponential backoff (at most 4 tries); 401, 402 and 403 stop the run with the note "Jev's
    OpenRouter key was refused or has reached its limit."; a 30 s timeout per request combined with the turn's
    `signal`; an abort ends the run as stopped.

## B2 — Studio rating rule (owner decision 2026-12-08, "Rates all, breaks ties")

In `rateBatch` of `ai-studio.mjs` (the studio's `createAiStudio` already accepts `env` and `fetchImpl`; build one Jev
rater per studio with `ledgerFile` in `rootDirectory`):

1. When the chat's "Rate the difficulty" setting is on and Jev is configured, Jev rates every question that needs
   rating (same cache and hash rule as the raters), in parallel with the two raters of record.
2. Per question:
   - Both raters answered: `decide([A, B])`. On `NEEDS_THIRD` with a Jev answer: `decide([A, B, J])`, Jev is the third
     vote and Claude Opus is not called. Without a Jev answer: today's Opus third rater.
   - Fewer than two raters answered (one failed, or the raters are not available on this computer) and Jev answered:
     Jev's level decides alone: `{ status: 'DECIDED', level, confidence: 'MEDIUM', decidedBy: 'jev' }`.
   - `NEEDS_OWNER` (EASY against HARD, or no majority) stays; Jev does not override it.
   - Otherwise today's behaviour (the writer's label stays).
   - Every decision carries `decidedBy: 'ensemble' | 'jev'`.
3. Jev's answer always joins `raters` as `{ role: 'J', rater: 'Jev · typesafe/jev-1.14', level: EASY|MEDIUM|HARD,
   reason: 'confidence 0.81 · EASY 0.01 · MEDIUM 0.18 · HARD 0.81', confidence: 0.81 }` and the entry gets
   `jev: { level, confidence, probabilities }` (levels as EASY/MEDIUM/HARD). Raters A, B and C get `role` too.
4. The batch gets `jevNote`: why Jev did not rate (not configured: "Jev is off: start the demo with OPENROUTER_API_KEY
   set."; budget reached; key refused; failures) or null.
5. The "make it harder" round, the plan check and saving rated levels into the batch work as today on the decided level.
6. Keys never reach child processes: remove `OPENROUTER_API_KEY` (and `JEV_BUDGET_USD`) from the environment given to
   agent CLIs (`ai-agents.mjs`) and to node scripts (`runNodeScript` in `admin-jobs.mjs`, which already removes
   `OPENAI_API_KEY` and `DEMO_ADMIN_PASSWORD`).
7. Studio API: `studio.jevStatus()`; `admin-routes.mjs` adds `jev: studio.jevStatus()` to the local overview (never on
   the public site).

## B3 — Section auto-correct

1. Pure `requestedSection(text)` → `'MATH' | 'READING' | 'SCIENCE' | null`: a section only when the owner's message
   explicitly asks for exactly one TSA section. Unicode-aware word boundaries (`\b` does not work with Vietnamese
   letters: use `(?<![\p{L}\p{N}])` / `(?![\p{L}\p{N}])` with the `u` flag), case-insensitive, NFC. Phrases:
   - MATH: "toán", "toán học", "tư duy toán học", "math", "maths", "mathematics"
   - READING: "đọc hiểu", "bài đọc", "tư duy đọc hiểu", "reading"
   - SCIENCE: "khoa học", "tư duy khoa học", "science"
   Two or more sections named, or none: `null`. Examples that must give `null`: "1 tình huống Khoa học về toán học của
   phân rã phóng xạ", "a reading passage about the history of mathematics", "10 câu hỏi về hàm số". Examples that must
   give MATH: "Viết 10 câu Toán về hàm số", "10 Math questions on probability", "Tư duy Toán học: 5 câu khó".
2. Before the writer runs on an owner message (not on gap-fill or queued batches, not on retries of an already
   switched turn): when `requestedSection(text)` names another section than the chat's, switch
   `session.settings.section`, save, post a notice (role `notice`, tone `info`): "Switched this chat from Reading to
   Math: your message asks for Math questions. Change the subject in the chat settings if you meant Reading." Then
   write under the new section (its guide, ids, plan and blueprints).
3. After the writer answers: when `otherSection(document, section)` finds another section and the chat was not
   already switched in this turn, switch the chat to it with the same kind of notice (reason: "the writer's questions
   belong to Math") and run the writer once more for the same request under the new section. A second mismatch stops
   with today's message (no loop).
4. Writer prompt (`ai-studio.mjs`): replace "The platform stops a batch of another section and asks the owner to switch
   the chat." with "The platform moves the chat to that section and asks you again."

## B4 — Difficulty in admin summaries

`toSummary` in `admin-bank.mjs` adds `difficulty: detail.effectiveDifficulty` (`{ level, source, confidence }`). Same on
the public read-only site.

## B5 — Admin entrance on the public site

`/local/demo-notice` in public mode returns `publicDemo: { enabled: true, guestPath, adminPath: ADMIN_PAGE_PATH }`
(additive; the local shape is unchanged). Confirm the public admin page still signs in view-only and that every write
route stays 404 there (existing tests); update tests that assert the notice's exact shape.

## B7 — Studio rating on the admin page

When the studio saves a batch into the Bank (`publishTurn`, status SAVED), it already stores each version's AI review
in `reviews.json` (`saveReviews`). Store the decided rating there too, for every created version that has one
(`{ ...review?, rating: { level, decidedBy, raters, jev } }`), even when there is no review. Then:

- `GET questions`: a summary whose `difficulty.source` is `AUTHOR` but has a studio rating with the same level reports
  `source: 'AI'` (the level came from the raters, not the writer).
- `GET question`: adds `studioRating: { level, decidedBy, raters, at, batchId } | null` from that store.
- Nothing is written to the Bank by this.

## Tests (offline unless noted; no network, a fake `fetch` everywhere)

- `tests/ai/jev-rater.test.mjs`: request shape (model, zdr, the score question, the figure note, the passage);
  `parseJevAnswer` (probabilities argmax, score fallback, refusal → null, malformed → null); retry on 429 then
  success; 402 stops with the note; budget reached → no request; ledger updated with the cost; the key never appears in
  `status()`, the ledger file or a note.
- `requestedSection`: the examples above and a few more (diacritics, upper case, English).
- `tests/integration/local/ai-studio.test.mjs` (fake agent CLIs and fake fetch, as the file already does): Jev breaks a
  one-level split and no third (Opus) rater runs; raters unavailable → Jev decides alone with `decidedBy: 'jev'`; Jev
  off → behaviour and calls as before; `OPENROUTER_API_KEY` is not in the environment of any agent CLI call; a Math
  request in a Reading chat switches the chat before writing (notice present, writer prompt is the Math one); a writer
  batch of another section switches once and re-runs; a second mismatch stops.
- `tests/integration/local/admin-page.test.mjs` (PostgreSQL): summaries carry `difficulty`; overview carries `jev`
  locally and not publicly.
- `tests/integration/local/uni-demo-public.test.mjs` (PostgreSQL): the public notice carries `adminPath`.

## Checks for this phase

`node --test tests/ai/jev-rater.test.mjs` (and the section test), `node --test tests/integration/local/ai-studio.test.mjs`,
then `npm run test:admin` and `npm run test:demo:public` (PostgreSQL; `PG_BIN=/usr/lib/postgresql/18/bin`). They build
the contracts package; another agent may be typechecking at the same time, which is fine. Do not run browser suites.
