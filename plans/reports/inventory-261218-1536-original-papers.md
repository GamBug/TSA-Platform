# Original papers in the Bank: inventory (2026-12-18)

Phase 1 of [pre-made and random tests](../261218-1536-premade-and-random-tests/plan.md). Read-only; no corpus text here.

## Method

- PC Bank: a `cp -a` copy of `.local/track-b` in the session scratchpad, migrated on the copy to 039 and read with
  `readBankSnapshot` (2,693 versions). The retained Bank was not opened. The copy was deleted afterwards.
- Live Bank: the shared-Bank cache `.local/bank-sync/vps/snapshot.json` (read 2026-12-16 14:26 +07, 2,269 versions); it
  predates the live import of 2026-12-16 15:51 ([import report](import-261216-1520-lab-120-science-and-de22.md)).
- Paper structure: the inbox exchange files (`question-inbox/*/imported`), their question ids and their `kip-N`/`cau-N` tags.
  Mock papers number their questions as in the exam: Math 1–40, Reading 41–60, Science 61–100.

## Whole papers

| Paper | Math | Reading | Science | State (PC Bank) | On live | Use |
|---|---|---|---|---|---|---|
| Đề 22 ĐGTD BKHN 2024 (có giải), `*-S261216B` | 40/40 | 20/20 | 40/40 | all APPROVED, simulation taxonomy | published 2026-12-16 (import report) | full test and each section |
| Mock paper A, imported 2026-12-15, `*-S261215A` | 40/40 | 20/20 | 40/40 | all APPROVED | not in the 2026-12-16 cache: REQUIRES_VERIFICATION | full test and each section |
| Mock paper B, imported 2026-12-15, `*-S261215B` | 40/40 | 20/20 | 39/40, **gap Câu 84** | all APPROVED; 13 revised versions (V2) | as A | Math and Reading now; Science and full test after the gap is filled |
| TSA 2026 đợt 2 Toán, Kíp 1, `MATH-S261124A` | 35/40, **gaps 36–40** | – | – | APPROVED, practice pool (not served) | yes (cache) | Math after 5 gaps |
| TSA 2026 đợt 2 Toán, Kíp 2 | 39/40 usable, **Câu 13 quarantined** | – | – | as above | yes | Math after 1 gap |
| TSA 2026 đợt 2 Toán, Kíp 3 | 33/40 usable, **gaps 37–40, Câu 8, 24, 30 quarantined** | – | – | as above | yes | Math after 7 gaps |

Sources of the mock papers (SUPPORTED_BY_RESEARCH: 7-word passages of each question searched in the source text, no text
kept): **A** is the web mock paper "Đề thi thử TSA 2027 (miễn phí)" captured under `TSA_Example_Questions/Another source`
(000001–000004; 31/40 Math, 19/20 Reading, 38/40 Science questions found, the rest differ by formula layout); **B** is
"Thi thử TSA lần 2, đề số 02A (bộ đề AECK, 2026)" in the PDF of the same folder (31/45, 21/24, 35/43 including the revised
versions). Both are third-party mock papers, not official exams; their display names must say so.
`SRC-MATH-261122-A` (51 versions) is an earlier transcription of the same Kíp papers, all QUARANTINED; it is not counted.

## Not papers (stay in the random pool only)

- TSA 2026 đợt 1 summary (`MATH-T26K1/K2/K3`, `READ-T26RD`, `SCIE-T26SC`; 39, 26, 41, 9 and 26 versions): every version
  is DRAFT, and the numbering (Math 1–45 in one shift, Science 101–805) shows a compilation of remembered questions, not a
  paper. REQUIRES_VERIFICATION before any use as a paper.
- "120 câu hỏi Tư duy khoa học" (`SCIE-S261216A`, 120 APPROVED): a question collection.
- Corpus topic captures (`math-batch-*`, Science HTML captures, the ten Reading groups) and their `SIM-*` copies; studio
  batches `GPT-*`; partial transcriptions `SRC-*-261125-A/B/C` (7–10 questions each, no paper order); the three Reading
  files of 2026-11-24 still pending in the inbox.

## Gaps to fill (the owner's "bù câu" mechanism, phase 3)

| Paper | Slots |
|---|---|
| Mock B | Science Câu 84 |
| Toán Kíp 1 | 36, 37, 38, 39, 40 |
| Toán Kíp 2 | 13 (quarantined version) |
| Toán Kíp 3 | 8, 24, 30 (quarantined versions), 37, 38, 39, 40 |

A quarantined slot can also be filled by a corrected new version of the same question after the owner's review, which keeps
the original paper closer than a new question.

## What this means for the plan

- Two papers are complete today (Đề 22 and mock A), so the full-test card can offer whole original papers without
  combining sections; the plan's first open question can keep its assumption.
- Section cards: Toán has up to five papers (Đề 22, A, B, Kíp 2 after one fill, Kíp 1 and 3 after fills), Đọc hiểu three,
  Khoa học two (three after Câu 84).
- The Kíp papers sit in the practice-pool taxonomy and are not served in random tests today; serving them as papers
  does not change the random pool.
