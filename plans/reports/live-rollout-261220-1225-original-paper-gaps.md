# Live rollout: mock-paper questions and original-paper gaps — 2026-12-20

Status: DONE. All nine newly published paper sections are visible to students (Kíp 2 and Kíp 3 since 17:16 after a
taxonomy fix, see below).

Owner approvals (Claude Code session, Asia/Bangkok): 2026-12-19 09:53 "Duyệt cả bốn, câu bù viết mới bằng xưởng AI";
2026-12-20 12:04 "Duyệt luôn đi" (the nine studio questions and publishing the complete sections). Plan:
[fill original-paper gaps](../261219-0953-fill-original-paper-gaps/plan.md).

## Result

| Paper | Math | Reading | Science | Students see it |
| --- | --- | --- | --- | --- |
| `THITHU-2027-WEB` | 40/40 | 20/20 | 40/40 | yes, published 05:18–05:20Z |
| `AECK-2026-L2-02A` | 40/40 | 20/20 | 40/40 | yes, published 05:21–05:23Z |
| `TSA2026-D2-TOAN-K1` | 40/40, 5 substitutes | – | – | yes, published 05:23Z |
| `TSA2026-D2-TOAN-K2` | 40/40 | – | – | yes, republished 10:13Z |
| `TSA2026-D2-TOAN-K3` | 40/40, 4 substitutes | – | – | yes, republished 10:13Z |
| `DE22-DGTD-2024` | unchanged | unchanged | unchanged | yes |

VERIFIED 2026-12-20 12:28 (+07:00) with a fresh guest on `https://tsa.smartnovi.tech`: `/api/v6/papers?scope=MATH` lists
K1, DE22, AECK and THITHU (40 questions each); Reading and Science list DE22, AECK and THITHU; the pre-made full test is
available (100 questions, 150 min).

## What was done

1. **Rehearsal** on a restored copy of the server backup `before-start-NELR9b`: import 200 + 13, publish 200, restore and
   correct 5, `bank:papers apply` ("PAPERS 0 SLOTS 205").
2. **Questions to the server Bank** through the shared-Bank relay (no outage): the 28 exchange files of S261215A/B plus
   9 V2 files; Science Q84 transcribed from the AECK PDF (key O₂). "Approved and published: 200", 25 passage bundles.
3. **Five corrections** (Kíp 1 câu 15, Kíp 2 câu 13, Kíp 3 câu 8, 24, 30): relay RESTORE, then `bank:correct` in a drained
   window (2026-12-20 11:52–11:54 +07:00).
4. **Slots**: `bank:papers apply --inbox <kíp batch>` in a second window (11:55–11:57). The first window's dry run showed
   311 slots, not 205, because the release has no `question-inbox`; the guard skipped the write.
5. **Nine substitutes** written in the AI studio (Claude Opus writer, Antigravity reviewer, all PASS, keys re-solved by the
   agent), shown to the owner as an HTML file, published from the studio and filled through relay `paper fill`.
6. **Publish** the nine complete sections through relay `paper publish`, then a drained restart (12:26:16–12:27:45).

Every outage passed `/healthz` and the external `/healthz` returned 200. The temporary server folder with the
correction spec and the kíp batch was removed.

## Kíp 2 and Kíp 3 were hidden, then fixed

`tsa.exam_paper_catalog` lists an offering only when all its versions share one taxonomy
(`tsa_private.original_paper_taxonomy`). The corrected versions of K2-13 (`d36b3623`) and K3-8, 24, 30 (`be9080bb`,
`44a33744`, `f9c46675`) were in taxonomy `39b7ddda`, while the rest of the papers are in the test pool `d1cecc40`. Their
first versions were withheld before the 2026-12-06 move into the test pool, so they were never moved, and `bank:correct`
keeps the parent's taxonomy. The rehearsal did not catch it because it checked slot status, not the student catalog.

Fix, approved by the owner on 2026-12-20 ("Ừ vậy làm nốt đi", then "chạy tiếp đi" after loading the SSH key again):

1. Drained window 17:01:37–17:09:06 (+07:00): `moveToTaxonomy` from `scripts/question-change.mjs` moved the four
   versions into `d1cecc40` ("MOVE 4 TO d1cecc40", Bank backup first, served stock unchanged at Math 694, Reading 300,
   Science 473). New versions: K2-13 `aeaf70ac`, K3-8 `c68f2026`, K3-24 `21aa5b5e`, K3-30 `9864e8aa`.
2. Relay `paper fill` of the four slots, then `paper publish` of K2 (offering `d1ab3526`) and K3 (`fad87edc`).
3. The serving copy picks up new offerings only at a restart: drained restart 17:14:50–17:16:10.

VERIFIED 2026-12-20 17:16 (+07:00) with a fresh guest: Math lists Kíp 1 (5 substitutes), Kíp 2, Kíp 3 (4 substitutes),
DE22, AECK and THITHU, all with 40 questions; external `/healthz` 200. The temporary server folder was removed.

## Not done

- The PC's retained Bank lacks Q84, the corrections and the nine substitutes; the server Bank is authoritative.
