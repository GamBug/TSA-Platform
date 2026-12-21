# Live rollout: practice paper PTK-40DE-TSA-05 — 2026-12-21

Status: DONE. Students see `PTK-40DE-TSA-05` in Math since 17:15 (+07:00).

Owner approval: [decision record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-practice-paper-ptk-40de-tsa-05-goes-live--2026-12-21).
Plan: [Đề 05 Phạm Tú Khanh](../261221-1453-tu-khanh-paper-05/plan.md). Times are Asia/Bangkok (`+07:00`).

## Result

| Paper | Math | Offering |
| --- | --- | --- |
| `PTK-40DE-TSA-05` ("40 Đề Thi Thử TSA" – Đề 05, Phạm Tú Khanh) | 40/40 | `6a63b1df` |

VERIFIED 2026-12-21 17:15 with a fresh guest on `https://tsa.smartnovi.tech`: `/api/v6/papers?scope=MATH` lists twelve
papers, among them "Đề 05 – bộ 40 đề thi thử TSA (Phạm Tú Khanh)" with 40 questions and 60 minutes; Reading and Science
still list DE22, AECK, THITHU, LAB and VTCG; `scope=FULL` still offers the full test (100 questions, 150 minutes).
External `/healthz` 200. The earlier papers kept their offerings, and Kíp 1 and Kíp 3 kept their 5 and 4 substitutes.

## What was done

1. **Check** (15:41–15:42): the exchange file `SRC-MATH-261221-A.json` and its 6 figures through the shared-Bank relay
   without importing; no problems.
2. **Import** (15:42–15:44, no outage): 40 questions and 6 figures into the test pool taxonomy `d1cecc40`.
3. **Publish questions** (sent 15:44, no outage): relay `publishVersions` for the 40 versions. The session ended before
   the reply arrived and the VPS key then expired from the agent. After the owner reloaded it, a fresh snapshot (separate
   relay-state directory) at 17:08 showed all 40 APPROVED, so the queued copy was parked, never resent.
4. **Register** (drained window 17:08:35–17:11:43): `bank:papers apply` with a definitions file holding only this paper
   (the live release `demo-261220-rc1` predates the fix of issue #50); `PAPERS 1 SLOTS 40`, 0 problems. Status: the new
   section 40/40 filled, every earlier section unchanged.
5. **Publish the section** (17:11:58–17:13:00, no outage): relay `paper publish`, published 17:12:25.
6. **Drained restart** (17:13:15–17:15:09) so the serving copy picks up the new offering.

Both windows drained with no active work, and `/healthz` passed after each. The temporary server folder
`/var/lib/tsa/paper-ptk-261221` was removed; the window scripts and logs stay in `/root/paper-ptk-*`.

## Not done

- The PC's retained Bank lacks these 40 questions; the server Bank is authoritative.
- The live release still ships an older `data/original-papers.json`; the next release carries this paper.
