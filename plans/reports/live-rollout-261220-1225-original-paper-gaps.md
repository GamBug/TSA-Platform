# Live rollout: mock-paper questions and original-paper gaps — 2026-12-20

Status: DONE_WITH_CONCERNS. Seven of the nine newly published paper sections are visible to students; Kíp 2 and Kíp 3
Math stay hidden until four corrected questions move into the test-pool taxonomy (needs a short drained window).

Owner approvals (Claude Code session, Asia/Bangkok): 2026-12-19 09:53 "Duyệt cả bốn, câu bù viết mới bằng xưởng AI";
2026-12-20 12:04 "Duyệt luôn đi" (the nine studio questions and publishing the complete sections). Plan:
[fill original-paper gaps](../261219-0953-fill-original-paper-gaps/plan.md).

## Result

| Paper | Math | Reading | Science | Students see it |
| --- | --- | --- | --- | --- |
| `THITHU-2027-WEB` | 40/40 | 20/20 | 40/40 | yes, published 05:18–05:20Z |
| `AECK-2026-L2-02A` | 40/40 | 20/20 | 40/40 | yes, published 05:21–05:23Z |
| `TSA2026-D2-TOAN-K1` | 40/40, 5 substitutes | – | – | yes, published 05:23Z |
| `TSA2026-D2-TOAN-K2` | 40/40 | – | – | no: published 05:24Z, hidden by the catalog |
| `TSA2026-D2-TOAN-K3` | 40/40, 4 substitutes | – | – | no: published 05:25Z, hidden by the catalog |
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

## Open issue: Kíp 2 and Kíp 3 hidden

`tsa.exam_paper_catalog` lists an offering only when all its versions share one taxonomy
(`tsa_private.original_paper_taxonomy`). Read-only check of the serving copy: the corrected versions of K2-13
(`d36b3623`) and K3-8, 24, 30 (`be9080bb`, `44a33744`, `f9c46675`) are in taxonomy `39b7ddda`, while the rest of the
papers are in the test pool `d1cecc40`. Their first versions were withheld before the 2026-12-06 move into the test pool,
so they were never moved, and `bank:correct` keeps the parent's taxonomy. The rehearsal did not catch it because it
checked slot status, not the student catalog.

Fix (prepared, not run; the agent's server call was blocked pending the owner's go-ahead):

1. Drained window: `moveToTaxonomy` from `scripts/question-change.mjs` for the four versions into `d1cecc40` (dry run,
   then confirm "MOVE 4 TO d1cecc40"; it backs up the Bank first; content, key and explanation unchanged).
2. Relay `paper fill` of K2 câu 13 and K3 câu 8, 24, 30 with the moved versions, then `paper publish` K2 and K3.

Script: `.local/paper-gaps-261219/window4.sh` (private).

## Not done

- The PC's retained Bank lacks Q84, the corrections and the nine substitutes; the server Bank is authoritative.

## Unresolved questions

- Does the owner approve the drained window that moves the four corrected versions so Kíp 2 and Kíp 3 appear?
