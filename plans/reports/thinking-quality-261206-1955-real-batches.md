# Thinking-demand real batches — 2026-12-06

Numbers only (no question text). Studio code of pull request 14 (lint, paragraph audit, blueprints, two difficulty raters
with one "make it harder" round). Every batch ran on its own `cp -a` copy of the retained Bank with gap filling on and
auto-publish off; nothing was published and the copies are discarded. Agent: Claude Code (Opus 5.5).

## Reading (acceptance of issue 4 and checkpoint CP-C)

| Batch | Writer / reviewer | Minutes | Fix rounds | Questions kept | Rated HARD (two raters) | Paragraph-citing stems | First-sentence paragraphs | DETAIL | Passage words | Lint left |
|---|---|---|---|---|---|---|---|---|---|---|
| A, 19:31-19:45 | Claude Opus high / Gemini 4 Hydrogen high (Antigravity) | 13.3 | 0 | 10 of 10 (review 10 PASS) | 4 | 0 | 2 | 2 | 972 (9 paragraphs) | none |
| B, 19:31-19:53 | Gemini 4 Hydrogen high / Claude Sonnet medium | 22.1 | 4 | 9 of 10 (1 dropped at review) | 4 | 0 | 4 | 2 | 958 (7 paragraphs) | SKILL_MIX |

- Plan of both batches (from the Bank's gaps): SINGLE_CHOICE 3, TRUE_FALSE_GROUP 2, MATCHING 3, MULTIPLE_CHOICE 1, CLOZE 1;
  EASY 4, MEDIUM 2, HARD 4. Blueprint assigned: delayed-thesis (both).
- Batch A, rated levels: HARD 4, MEDIUM 6 (the four EASY slots were rated MEDIUM, which is above the slot, so no
  "harder" round). The two raters (Claude Sonnet medium, Gemini 4 Hydrogen medium) agreed on all 10.
- Batch B, rated levels: HARD 4, MEDIUM 2, EASY 3; a third rater (Claude Opus) settled 2 splits. The paragraph
  restructure round was asked once and left 4 first-sentence paragraphs; the batch card shows it.
- Before (2026-12-06 plan): one AI Reading batch had 8 of 10 paragraph-citing stems, 6 of 10 DETAIL questions and 0 of
  17 questions HARD.

## Other sections

| Batch | Writer / reviewer | Minutes | Plan against result | Review | Rating |
|---|---|---|---|---|---|
| Math, 17:47 | Claude Opus high / Codex | 11.2 | equal on every type and level (EASY 6, MEDIUM 2, HARD 2) | 10 PASS | not decided: Codex reached its usage limit, writer's labels kept |
| Science, 17:47 | Claude Opus high / Codex | 14.6 | equal on every type and level (EASY 4, MEDIUM 1, HARD 5) | 10 PASS | not decided: same limit |

After the Codex limit the owner decided that Antigravity replaces Codex (decision record of 2026-12-06); the Reading
batches above ran without Codex.

## Curated exemplar

`docs/question-bank/examples/valid/reading-passage-inductive.json` (889 words, 7 paragraphs, labels EASY 4, MEDIUM 3,
HARD 3): `questions:validate` VALID, lint clean; the two raters decided all 10: EASY 2, MEDIUM 6, HARD 2.
