# Live rollout of the handbook topics and exam UI work — 2026-12-18

Owner go-ahead: "Em làm" (2026-12-18, [record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-push-ui-acceptance-and-the-live-rollout-of-the-handbook-topics-and-exam-ui-work--2026-12-18));
the owner loaded the deploy key at about 16:39 (`+07:00`). Times below are `+07:00`.

## 1. VPS baseline (read-only, 16:40)

Disk `/` (holds `/var/lib/tsa`): 79 GB, 44 GB free (58 %, above the 25 % floor). Memory: 11.9 GB, 9.6 GB available, swap
unused. 6 CPUs, load 0.79, about 92 % idle. Running: `tsa-demo.service`, `nginx.service`. Live release `demo-261216-rc1`
(`4e3c4e7`), shared Bank mode, persistent serving database on.

## 2. Science questions without a passage withheld (16:43)

Through the shared-Bank relay (the PC admin's channel; the server records the actor `AdminBao` from the PC and audits
`PC_BULKCHANGE`), after refreshing the PC replica: the fresh live Bank (2,489 versions) served 414 Science questions, 21 without
a passage, exactly the 21 versions of the [audit](science-passages-261218-1125-audit-and-withhold.md). Dry run "Bulk withhold: 21
question version(s) ready", then `WITHHOLD 21 QUESTIONS`: "Withheld 21 question(s)". The job backs up the Bank before writing.
After: 393 Science questions in the Bank's served pool, none without a passage (the pool includes the 120-question LAB set and
the 40 Science questions of paper 22 published on 2026-12-16). Students see the change after the next serving reload.
