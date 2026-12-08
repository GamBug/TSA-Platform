# Content campaign at the freeze (CONTENT-103)

Numbers and batch names only. The content freeze was Tuesday 2026-12-08, 10:00 (Asia/Bangkok). The retained Bank was
last written on Monday 2026-12-07 at 15:55 and was measured on 2026-12-08 at about 13:17, after the live publish.

Commands:

- `node scripts/verify-simulation-capacity.mjs .local/track-b .local/pitch-261207/capacity-at-freeze` (exit 0, 22 s).
- One `cp -a` copy of `.local/track-b`, read with `readBankSnapshot` (`src/local/admin/admin-bank.mjs`) and
  `readLatestRatings` (`src/local/difficulty-store.mjs`); the copy was deleted afterwards.

Levels are AI estimates, not measured difficulty. In the tables, E / M / H is EASY / MEDIUM / HARD. SC is single choice,
MC multiple choice, TF true/false group, NUM numeric, FILL fill-in, DD drag-and-drop matching.

## Capacity

- Deliverable: Math 392, Reading 140, Science 245. Upper bound 6.
- Committed: **6 full tests** for one guest without a repeat: 600 distinct questions, 600 unique versions, 68 whole
  bundles, 68 unique passages.
- Science sets the limit (245 against 240 needed for six tests; a seventh needs 280).

## Batches

All 7 batches: 10 questions published and in the test pool, review PASS 10 of 10 by the independent reviewer, lint 0,
twins 0, decision source `ensemble` (two ratings). Batch A of each section: writer Claude Opus, reviewer Gemini 4
Hydrogen. Science B to E: writer Gemini 4 Neon, reviewer Claude Opus (owner's choice of 2026-12-07).

| Batch | Planned E / M / H | Rated E / M / H | SC | MC | TF | NUM | FILL | DD |
|---|---|---|---|---|---|---|---|---|
| `GPT-MATH-261207-A` | 6 / 2 / 2 | 1 / 7 / 2 | 2 | 0 | 3 | 3 | 1 | 1 |
| `GPT-READING-261207-A` | 4 / 2 / 4 | 1 / 4 / 5 | 3 | 1 | 2 | 0 | 1 | 3 |
| `GPT-SCIENCE-261207-A` | 4 / 1 / 5 | 2 / 2 / 6 | 1 | 1 | 2 | 3 | 1 | 2 |
| `GPT-SCIENCE-261207-B` | 4 / 1 / 5 | 3 / 1 / 6 | 1 | 1 | 2 | 3 | 2 | 1 |
| `GPT-SCIENCE-261207-C` | 4 / 1 / 5 | 1 / 3 / 6 | 2 | 1 | 1 | 3 | 1 | 2 |
| `GPT-SCIENCE-261207-D` | 4 / 3 / 3 | 0 / 5 / 5 | 1 | 1 | 2 | 3 | 2 | 1 |
| `GPT-SCIENCE-261207-E` | 4 / 3 / 3 | 3 / 1 / 6 | 1 | 1 | 2 | 3 | 1 | 2 |

## Test pool before and after the campaign

"Before" is today's pool without the 70 campaign questions.

| Section | Questions | E / M / H | SC | MC | TF | NUM | FILL | DD |
|---|---|---|---|---|---|---|---|---|
| Math, before | 382 | 27 / 214 / 141 | 164 | 5 | 75 | 100 | 16 | 22 |
| Math, after | 392 | 28 / 221 / 143 | 166 | 5 | 78 | 103 | 17 | 23 |
| Reading, before | 130 | 58 / 66 / 6 | 120 | 5 | 5 | 0 | 0 | 0 |
| Reading, after | 140 | 59 / 70 / 11 | 123 | 6 | 7 | 0 | 1 | 3 |
| Science, before | 195 | 63 / 106 / 26 | 122 | 15 | 58 | 0 | 0 | 0 |
| Science, after | 245 | 72 / 118 / 55 | 128 | 20 | 67 | 15 | 7 | 8 |

## Pool stock per type and level (E / M / H)

| Type | Math | Reading | Science |
|---|---|---|---|
| SC | 15 / 103 / 48 | 56 / 58 / 9 | 44 / 64 / 20 |
| MC | 0 / 3 / 2 | 1 / 4 / 1 | 3 / 11 / 6 |
| TF | 1 / 38 / 39 | 2 / 5 / 0 | 16 / 31 / 20 |
| NUM | 9 / 57 / 37 | 0 / 0 / 0 | 7 / 5 / 3 |
| FILL | 1 / 8 / 8 | 0 / 1 / 0 | 1 / 4 / 2 |
| DD | 2 / 12 / 9 | 0 / 2 / 1 | 1 / 3 / 4 |

## Served questions (in and outside the pool)

| Section | Served | E / M / H | SC | MC | TF | NUM | FILL | DD | `ensemble` / `adjudicator` |
|---|---|---|---|---|---|---|---|---|---|
| Math | 570 | 44 / 324 / 202 | 303 | 10 | 114 | 103 | 17 | 23 | 563 / 7 |
| Reading | 240 | 108 / 117 / 15 | 223 | 6 | 7 | 0 | 1 | 3 | 239 / 1 |
| Science | 245 | 72 / 118 / 55 | 128 | 20 | 67 | 15 | 7 | 8 | 245 / 0 |
| Total | 1055 | 224 / 559 / 272 | 654 | 36 | 188 | 118 | 25 | 34 | 1047 / 8 |

The test pool holds 777 of them (E / M / H 159 / 409 / 209; `ensemble` 771, `adjudicator` 6).

## What stayed short, and why

- **Reading HARD and typed questions:** 11 HARD of 140 in the pool; 4 typed questions (1 fill-in, 3 drag-and-drop, no
  numeric).
- **Math EASY:** 28 of 392 in the pool. The one Math batch was planned with 6 EASY and 1 was rated EASY.
- **Why:** the optional second Reading batch and the Math EASY batch were not run before the 10:00 content freeze. The
  Must target, six full tests, was met on Monday.
- Tests are random draws, not shaped 4:3:3 by level (EXAM-102).
