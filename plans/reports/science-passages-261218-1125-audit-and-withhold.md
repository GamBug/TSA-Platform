# Science passages: audit and withhold rehearsal — 2026-12-18

Card: `CONTENT-108`. Owner decision: [Science passages are required](../../docs/decisions/OPEN_DECISIONS.md) (2026-12-18):
a served Science question without its original passage is withdrawn from the Bank.

## Audit (read-only)

`npm run bank:science-audit` on the shared-Bank cache of 2026-12-16 (`.local/bank-sync/vps/snapshot.json`, 2,269
versions): 254 Science questions are served, 21 have no stimulus. All 21 come from the corpus source "TSA_KhoaHoc_SinhHoc HTML
captures 2026-11-19" (19 single-choice, 2 true/false groups). The captured pages have no passage for them, so none can be
repaired; they are withheld.

Q-0A51AAC4, Q-202D3263, Q-21527447, Q-2528E135, Q-3220DBE5, Q-37A8951B, Q-42CEF74D, Q-4DF1BD39, Q-4EF38C07, Q-52C7587F, Q-58251C1E, Q-5C59EA01, Q-67207519, Q-7F18BBA6, Q-87807283, Q-88529DE0, Q-9FF6F7CE, Q-C47DAB0C, Q-CAB39D4F, Q-D0D825C7, Q-E367F47F.

## Rehearsal on a copy

On a `cp -a` copy of the retained Bank (`.local/track-b` was not touched), `npm run bank:correct -- --spec <private spec>`
listed exactly these 21 versions as `WITHHOLD … APPROVED (served) MISSING_PASSAGE` with no problems; `--confirm "CORRECT 21"`
withheld all 21 (exit 0). `scripts/verify-simulation-capacity.mjs` on the withheld copy then committed 9 disjoint full
tests (40/20/40, 900 unique questions, 103 whole passages; upper bound 9). Served Science on the live snapshot goes from 254 to
233, below the 240 of six disjoint full tests' Science share, so new Science passages are the next content need.

## What changed in code

- `src/local/science-passage.mjs`: the rule (`SCIENCE_PASSAGE_REQUIRED`), the audit and the WITHHOLD specification.
- The AI studio's local checks and the exchange importer reject a Science question without `passage_ref`; the writer's format
  rules say so. `bank:correct` accepts the classification `MISSING_PASSAGE`.
- Docs: [question format](../../docs/question-bank/QUESTION_FORMAT.md), [Science subject guide](../../docs/guides/chatgpt-projects/SUBJECT_SCIENCE.md),
  [Bank corrections](../../docs/guides/BANK_CORRECTIONS.md).

## Owner step (live)

In shared-Bank mode the VPS Bank is authoritative and local CLI writers are not used. Withhold the 21 display ids above on the
admin page (question, Withhold, reason "Science question without its reading passage"), or run the private specification
`.local/withhold-261218/spec.json` on the VPS Bank after a backup. Then check that served Science reads 233.

Checks: `node --test tests/ai/science-passage-audit.test.mjs` 3/3; `npm run test:admin` 43/43; `npm run test:question-inbox` 7/7;
`npm run test:exchange-import` 8/8; `npm run verify` passed before the commit.
