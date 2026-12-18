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

## 3. Code release, outage and repair (17:37-18:13)

The owner ran `npm run publish:live` in their own terminal (the command needs a terminal to confirm). Preflight was clean
(0 active attempts, replica fresh). Release `demo-261218-rc1` (`b9423cc`) was deployed at 17:37 and the service did not come
back: "Public /healthz did not become ready." The public site answered 502 from about 17:40 to 18:13.

Causes, each proved on the server log and reproduced on the PC with a copy of the 2026-12-15 Bank as the serving copy and the
current PC Bank as the source:

1. **The shared Bank was never migrated.** In shared mode `publish:live` ships code only, and nothing applied migration
   `039` to `/var/lib/tsa/track-b`. The persistent serving copy reads that Bank with the new code at start:
   `relation "tsa.question_topic_labels" does not exist`. The runbook rollback command (17:41) could not help either: the new
   release had already applied `039` to the serving copy, so `demo-261216-rc1` stopped on "Applied migration is missing from
   disk: 039_topic_labels_and_reuse_window.sql".
2. **The serving-copy sync had two faults since 2026-12-15.** They show only when the Bank holds a question version the copy
   lacks, which happened for the first time at this restart. The taxonomy rows were inserted with `ON CONFLICT
   (question_version_id)`, which matches no unique index ("there is no unique or exclusion constraint matching the ON CONFLICT
   specification"). And `tsa_private.asset_inspections` was not copied, so 124 new versions with images (119 Science, 5 Math in
   the PC reproduction) would have failed the delivery gate in the copy and dropped silently out of the served stock.

Repair, with the owner's two approvals ([record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-push-ui-acceptance-and-the-live-rollout-of-the-handbook-topics-and-exam-ui-work--2026-12-18)):

| Time | Step | Evidence |
|---|---|---|
| 17:48 | Stopped `tsa-demo`; backed up the live Bank; applied `039` with the `rc1` code | backup `before-start-u7jZBw`; applied `["039_topic_labels_and_reuse_window.sql"]` |
| 17:49 | Started `rc1` again | failed on the `ON CONFLICT` fault; stopped at 17:56 so restart backups could not prune the pre-migration backup |
| 18:00-18:04 | Reproduced both sync faults on the PC; fixed them | reopened copy published Math 682, Reading 300, Science 494, the same as a fresh build; gate inputs identical for every version |
| 18:11 | Commit `0bdb25d` after `npm run verify` (exit 0) | persistent-serving suite 3/3 |
| 18:12 | `demo-261218-rc2` = `rc1` with only the fixed file and the commit marker changed; `current` switched; service started | `diff -rq` showed only those two files; file SHA-256 equal to the commit |
| 18:13 | Health and public smoke check | `/healthz` 200 locally and publicly, 0 restarts; `verify-public-live --skip-load`: "All checks passed", no 5xx |

Live now serves Math 600, Reading 260, Science 393 (the 393 matches section 2). Guest attempts in progress were cleared by the
restart, as `publish:live` warns.

Follow-ups in the same session: a regression test of the serving-copy sync that fails on both faults
(`tests/integration/local/serving-bank-sync.test.mjs`), and `scripts/bank-migrate.mjs`, which `infra/server/deploy.sh` now
runs with the new release before switching (see the [runbook](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md#deploy-a-release-manually)).
The next `publish:live` ships these and names its release `demo-261218-rc3` or later.

## 4. Topic labels on the live Bank (19:11-19:14)

With 0 active attempts, admissions were locked and drained (`bank-activity begin`/`drain`, owner `topic-labels`) and
`tsa-demo` stopped. `npm run bank:topics -- apply` with the PC labels file (1,274 labels, proposed with agy on the
handbook map): dry run "1274 labels to write, 0 unchanged, 0 skipped", then `--confirm "LABEL 1274"`: "Wrote 1274 labels",
after the backup `before-start-8FAjiw`. By topic: Math GEO 173, ALG 141, CALC 205, STAT 54, NUM 27; Reading PRESS 70,
SCITECH 180, LIT 10; Science BIO 157, PHYS 153, CHEM 104. The service started with 0 restarts, still serving Math 600,
Reading 260, Science 393, and the public smoke check passed. The serving copy takes the labels at start, since they are part
of the Bank fingerprint.

The first dry run printed nothing: the script was started through `/opt/tsa-platform/current`, and its "run when started
directly" check compared that symlinked path with the real release path. It ran from the release path instead. Sixteen
scripts had the same check; they now use `src/local/is-main-module.mjs`, which compares real paths.
