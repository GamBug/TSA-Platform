# Live rollout: SHIBA 01–03 (AECK) and ILP Toán 01 — 2026-12-21

Status: DONE. Since 00:37 on 2026-12-22 (+07:00), students see four new papers: three in all three sections and one in Math only.

Owner approval: [decision record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-shiba-0103-and-ilp-toán-01-go-live--2026-12-21).
Plan: [SHIBA and ILP papers](../261221-2122-shiba-ilp-papers/plan.md). Times are Asia/Bangkok (`+07:00`).

## Result

| Paper | Math | Reading | Science | Offerings |
| --- | --- | --- | --- | --- |
| `AECK-SHIBA-2027-01` (Đề SHIBA 01, AECK) | 40/40 | 20/20 | 40/40 | `896a3bd7`, `6718f5dd`, `7d5499ad` |
| `AECK-SHIBA-2027-02` (Đề SHIBA 02, AECK) | 40/40 | 20/20 | 40/40 | `347d4415`, `03c16e8c`, `e3f44f34` |
| `AECK-SHIBA-2027-03` (Đề SHIBA 03, AECK) | 40/40 | 20/20 | 40/40 | `cfba0f30`, `aab23559`, `d0336fbd` |
| `ILP-TSA-TOAN-01` (Đề tư duy Toán học TSA số 01, ILP) | 40/40 | – | – | `b3e9e082` |

VERIFIED 2026-12-22 00:37 with a fresh guest on `https://tsa.smartnovi.tech`:
- `/api/v6/papers?scope=MATH` lists sixteen papers (the twelve earlier ones plus the four new ones, each with 40 questions and 60 minutes).
- Reading and Science list eight papers each (the five earlier ones plus SHIBA 01–03, with 20 questions in 30 minutes and 40 questions in 60 minutes).
- `scope=FULL` still offers the full test (100 questions, 150 minutes).
- External `/healthz` returns 200. `bank:papers status` shows every earlier section unchanged, and Kíp 1 and Kíp 3 kept their 5 and 4 substitutes.

## What was done

The sources had no answer keys. One subagent solved each question and a second subagent re-solved it independently. The owner reviewed
`.local/paper-intake-261221b/review.html` and approved with "duyệt" at 22:15.

1. **Check** (22:16–22:18): the 10 exchange files went through the shared-Bank relay without being imported, and none had problems.
2. **Import** (22:19–22:40, no outage): 340 questions and 39 figures went into the test pool taxonomy `d1cecc40`. All of them are
   new, each with version 1.
3. **Publish questions** (22:41–22:59, no outage): relay `publishVersions` ran in 10 batches of 20–40, one batch per exchange
   file, and each batch finished within the channel limit (85–133 s). This published 340 questions and created 30 passage bundles.
4. **Register** (window `paper-shiba-261221a`): the window started at 23:00:32 and waited for one active attempt to end. It drained at
   00:16:39 and ran `bank:papers apply` with a definitions file holding only the four new papers (the live release
   `demo-261220-rc1` predates the fix for issue #50). The dry run matched `PAPERS 4 SLOTS 340` with 0 problems, so the window
   applied it. Every earlier section stayed unchanged. The service restarted at 00:18:01. The window logged "HEALTHZ FAILED" because
   its 2-minute check ended before the server came up, but the server was healthy from 00:20:34.
5. **Publish sections** (00:21–00:33, no outage): relay `paper publish` for the 10 sections.
6. **Drained restart** (window `paper-shiba-261221b`, 00:34:29–00:36:55) so the serving copy picks up the new offerings.

The total outage was about 4 minutes in the register window and 2.5 minutes in the restart window. The temporary server folder
`/var/lib/tsa/paper-shiba-261221` was removed. The window scripts and logs stay in `/root/paper-shiba-*`, and the local logs
are in `.local/paper-intake-261221b/`.

## Key decisions the owner approved

- SHIBA 01 Toán câu 28: the key is 18.54, not the 22,08 left in the PDF text layer (that value comes from an algebra slip).
- SHIBA 02 Toán câu 2 ý a is Sai, and SHIBA 02 Đọc hiểu câu 14 is C. Both are tagged `key-uncertain`, and the two solvers disagreed on them.
- Three faulty source questions were reworded:
  - SHIBA 01 Khoa học câu 35 now asks for the pressure inside the cup, key C.
  - SHIBA 03 Toán câu 40 has option A changed to 198/900, key A.
  - ILP Toán câu 32 now says "tại mọi điểm x ∈ ℝ", key A.
- The remaining 22 `key-uncertain` questions keep the keys shown on the review page.

## Lessons for the next rollout

- Server startup now takes about 2.5 minutes, so a window should wait at least 5 minutes for `/healthz` (the restart script
  was raised to 150 × 2 s).
- The relay client's second argument is the inbox folder (`publish <inbox> <ids>`, `snapshot <inbox> <regex>`). Passing IDs
  in its place sends nothing to the server and fails at once.
- A window that waits for no active work can wait over an hour for one student's attempt in the evening.

## Not done

- The PC's retained Bank lacks these 340 questions; the server Bank is authoritative.
- The live release still ships an older `data/original-papers.json`; the next release carries these papers.
- SHIBA 03 Đọc hiểu câu 8 is still a one-statement Đúng/Sai group, while similar one-statement items in the other papers became single-choice Đúng/Sai.
- ILP Toán câu 26 has the same stem as `MATH-S261220B-000012` in `DGTD-2K9-TOAN-03`. Its labels and order differ, so it is not an exact twin, but a student may meet it twice.
