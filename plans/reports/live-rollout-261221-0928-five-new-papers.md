# Live rollout: five new practice papers — 2026-12-21

Status: DONE. Students see all five papers (nine sections) since 10:11 (+07:00).

Owner approval: [decision record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-five-new-practice-papers-go-live--2026-12-21).
Plan: [five new pre-made papers](../261220-2122-five-new-premade-papers/plan.md). Times are Asia/Bangkok (`+07:00`).

## Result

| Paper | Math | Reading | Science | Offerings |
| --- | --- | --- | --- | --- |
| `DGTD-2K9-TOAN-02` | 40/40 | – | – | `d564222e` |
| `DGTD-2K9-TOAN-03` | 40/40 | – | – | `9937f606` |
| `DGTD-2K9-TOAN-04` | 40/40 | – | – | `e7cc7418` |
| `LAB-TSA2027-DOT03` | 40/40 | 20/20 | 40/40 | `2d5a1315`, `7802bc8c`, `17d15bd0` |
| `VTCG-TSA2027-L3` | 40/40 | 20/20 | 40/40 | `6585455c`, `0148e9fc`, `89e1db80` |

VERIFIED 2026-12-21 10:12 with a fresh guest on `https://tsa.smartnovi.tech`: `/api/v6/papers?scope=MATH` lists eleven
papers (the six earlier ones and the five new ones, 40 questions and 60 minutes each); Reading and Science list DE22,
AECK, THITHU, LAB and VTCG (20 and 40 questions); `scope=FULL` still offers the full test (100 questions, 150 minutes).
External `/healthz` 200. The six earlier papers kept their offerings, and Kíp 1 and Kíp 3 kept their 5 and 4 substitutes.

## What was done

1. **Check** (09:30–09:32): the nine exchange files of `.local/paper-intake-261220/` through the shared-Bank relay
   without importing; every file passed with no problems.
2. **Import** (09:33–09:49, no outage): 320 questions and 52 figures, all in the test pool taxonomy `d1cecc40`.
3. **Publish questions** (09:49–09:52, no outage): relay `publishVersions` for the 320 versions. The channel gave up after
   its 3-minute limit and the client queued the request, but the server had finished: a fresh snapshot shows all 320
   APPROVED and eligible, every Reading and Science question with its passage (20 passages). The queued copy was
   deleted, never resent.
4. **Register, first window** (09:54:25–09:56:45): `bank:papers apply` with the merged registry (the release
   `demo-261220-rc1` predates it, so it was passed with `--definitions`) and the kíp batch. The dry run asked for
   `PAPERS 5 SLOTS 329`, not 320; the guard skipped the write. The 9 extra rows would have replaced the substitutes of
   Kíp 1 câu 36–40 and Kíp 3 câu 37–40 with `MISSING` rows ([issue #50](https://github.com/GamBug/TSA-Platform/issues/50)).
5. **Register, second window** (09:57:45–10:00:43): `--definitions` with only the five new papers; `PAPERS 5 SLOTS 320`
   applied (Bank backup first). Status: every new section 40/20/40 filled, the earlier twelve sections unchanged.
6. **Publish sections** (10:01–10:09, no outage): relay `paper publish` of the nine sections.
7. **Drained restart** (10:09:59–10:11:46) so the serving copy picks up the new offerings.

Every window drained with no active work, and `/healthz` passed after each one. The temporary server folder
`/var/lib/tsa/five-papers-261221` (registry files and kíp batch) was removed; the window scripts and logs stay in
`/root/five-papers-*`.

## Not done

- The PC's retained Bank lacks these 320 questions; the server Bank is authoritative.
- The live release still ships the old `data/original-papers.json`; the next release carries the five papers. Until
  issue #50 is fixed, run `bank:papers apply` only with a definitions file holding the papers to add.
