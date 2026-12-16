# Question import: LAB "120 câu hỏi Tư duy khoa học" + "Đề 22" (2026-12-16)

Status: imported as **DRAFT** (not published). Taxonomy version `d1cecc40-8278-4858-93f2-018652322969`.
Backups: `.local/track-b-backups/before-start-*` (2026-12-16 15:51).

## Counts

| Source | Subject | Questions | Figures | Inbox files |
|---|---|---|---|---|
| 120 câu hỏi Tư duy khoa học (LAB) | Science | 120 | 51 | SRC-SCIENCE-261216-A-P1..P5 |
| Đề 22 ĐGTD BKHN 2024 (có giải) | Math | 40 | 5 | SRC-MATH-261216-B-T1, T2 |
| Đề 22 | Reading | 20 | 0 | SRC-READING-261216-B-P1 |
| Đề 22 | Science | 40 | 16 | SRC-SCIENCE-261216-B-P1, P2 |
| **Total** | | **220** | **72** | |

Every file passed `tools/question-bank/validate.mjs` and the inbox dry run. All figures were cropped from the PDFs and checked by eye. One answer highlight (Đề 22 Science Q35 option A) was painted out.

## Owner review needed (answer keys)

Tags: `key-disagreement` = my answer differs from the source key; `key-uncertain` = the source key is kept but doubtful; `source-corrected` = the source text was fixed.

**120 câu (SCIE-S261216A-…)**
- Q5: answer A (key B), key-disagreement. Q12: key B kept.
- Q20 and Q30: key-uncertain.
- Q21: SDD. Q25: volume typo corrected. Q28: order swapped. Q36: SD. Q45: 6.07. Q50: SDDS. Q52: C fixed. Q62: SSSD.
- Q80: key S, key-uncertain.
- Q86: accepts 124 or 421, key-uncertain.
- Q91: "Ag, Au" is mapped to an added target "không thuộc quá trình nào ở trên" (format-adapted).
- Q108: answer "Thanh niên" (the key has the typo "Thanh thiên"), key-uncertain.
- Q109: DDDS, key-uncertain; the data has nothing for "trung niên".
- Q118: answer B vs key C, key-disagreement.

**Đề 22 Math (MATH-S261216B-…)**
- Q10: answer 36√3 (B) vs key 18√3 (A), key-disagreement.
- Q15: answer −10 vs key −9 (arithmetic error in the source), key-disagreement.
- Q37: |1+z+z²| = √13, not the key's √37. Added a "√13" option (key-disagreement, source-corrected).

**Đề 22 Reading (READ-S261216B-…)**
- Q10: the source's third statement was garbled (copied from a Q8 option) and was dropped (source-corrected).
- Q12: the key says "sự sinh sản", but the word bank and passage have "sự sản sinh"; mapped to that option.

**Đề 22 Science (SCIE-S261216B-…)**
- Q12: the stem said "tế bào A", but only cell B reaches 3.5 million (at 20 μM calcium). The stem was changed to "tế bào B" (source-corrected).
- Q22: the key lists "Xeton". The C=O is bonded to the ring O, so it is an ester (lactone). Answer used: vòng thơm 6 cạnh, phenol, este, dị vòng chứa O (key-disagreement).
- Q26: the key A (4840 g) assumes 1 : 1, but the equation needs 2 phenol. The correct total is 40·94 + 20·148 = 6720 g, which matches no option. Converted to NUMERIC 6720 (key-disagreement, source-corrected, format-adapted).
- Q29: kept the key (left end Bắc, right end Nam); the figure is ambiguous, tagged key-uncertain.
- Q30: the summary key was garbled; the ticked answers S-N-S-N and N-S-N-S are used.

## Live publication (2026-12-16, owner-approved in chat)

Shared Bank mode is on (ADR-013), so `upload-bank.sh` refused a whole-Bank upload, as designed. The same 8 files and 72 figures were then imported through the live inbox (`/var/lib/tsa/inbox`) as user `tsa`. The import found 220 new and 0 rejected. They were published with `owner-publish.mjs --taxonomy-version d1cecc40-… --versions <the 220 ids>`, which printed "Approved and published: 220" and "Passage bundles created: 32".
The pool also held older unrelated drafts (for example SCIE-G261212A-*), so the `--versions` limit kept them unpublished. Server backups were taken first (`/var/lib/tsa/track-b-backups/before-start-*`). `bank-generation.json` was bumped to 5.

Still for the owner: press **Update live exams** in the live admin so students are served the new questions. The PC Bank also has its own copy of the 220 questions from the local import; check the sync indicator for conflicts.

Untouched: three older reading files from 2026-11-24 are still pending in `question-inbox/reading/`. Two of them would be rejected (duplicate prompts or ids).
