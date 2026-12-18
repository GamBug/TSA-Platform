# Live rollout of pre-made tests with paper DE22 — 2026-12-19

Owner approval: [decision record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-pre-made-tests-go-live-with-paper-de22--2026-12-19).
Times are Asia/Bangkok (`+07:00`); the server prints UTC.

## Result

- Release `demo-261218-rc3` (`f47a0e0`) published by the owner with `npm run publish:live` (code only; the deploy
  migrated the server Bank to `040`).
- Six papers registered on the server Bank (`PAPERS 6 SLOTS 420`); `DE22-DGTD-2024` Math, Reading and Science
  published at 00:29–00:30; `DEMO_PAPERS_ENABLED=true` set and the service restarted.
- Checked from outside: `/healthz` 200, `/local/demo-notice` reports `papers.enabled`; a guest sees DE22 in Math
  (40 questions, 60 min), Reading (20, 30 min) and Science (40, 60 min) and the pre-made full test (100, 150 min).

## Server state of the papers

| Paper | Server Bank | Published |
|---|---|---|
| `DE22-DGTD-2024` | 40/40, 20/20, 40/40 | all three sections |
| `THITHU-2027-WEB` | 0/40, 0/20, 0/40 | no |
| `AECK-2026-L2-02A` | 0/40, 0/20, 0/40 | no |
| `TSA2026-D2-TOAN-K1` | 35/40 (gaps 36–40; slot 15 not servable) | no |
| `TSA2026-D2-TOAN-K2` | 39/40 (gap 13, withheld) | no |
| `TSA2026-D2-TOAN-K3` | 33/40 (gaps 8, 24, 30 withheld; 37–40 missing) | no |

The questions of `THITHU-2027-WEB` (`*-S261215A`) and `AECK-2026-L2-02A` (`*-S261215B`) exist only in the PC's
retained Bank (a dry run on a `cp -a` copy filled them, apart from AECK Science 84). The
[inventory](inventory-261218-1536-original-papers.md) had marked their server presence REQUIRES_VERIFICATION.

## What happened

1. The imported Math batch `SRC-MATH-261124-A` (12 files) was copied to `/var/lib/tsa/paper-inbox` for the kíp
   papers: the release is a `git archive` and has no `question-inbox`. It was removed after each attempt.
2. First attempt: the server dry run differed from the PC preview (the two papers above were empty). The agent stopped as
   agreed, removed the flag and restarted the service; nothing was written. Outage about one minute.
3. Second attempt: the drain timed out after two minutes on one reservation; the flag was removed again and the service
   kept running. The agent waited until `bank-activity.mjs status` showed no active work.
4. Third attempt: drain, stop, the same dry run, then the registration, three publications (each backs the Bank up
   first) and the restart. Outage about three minutes.

## Follow-ups

- Moving the questions of the two mock papers to the server Bank is a publication of questions for the owner; afterwards
  `bank:papers -- apply` again appends their slots (with the kíp batch passed through `--inbox` again).
- The kíp papers and AECK Science need substitutes (admin **Đề gốc** tab) before they can be published.
