# Protect live data before improving reporting

Read [shared mode](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md#shared-admin-bank), [prior reconciliation](../261213-1532-shared-bank/plan.md) and [publish logic](../../src/local/live-publish.mjs). The December 13 comparison found eight additional live Science drafts. This is a concrete regression case. The local marker exists. The release code checks the environment or remote marker. Standalone upload has a different replacement path and a force option.

| Data | Proposed ownership and flow |
| --- | --- |
| Code | Reviewed PC release to VPS. Revert code separately from data. |
| Questions, versions, images | Keep [shared authority](../../src/local/admin/shared-bank.mjs). PC fetches state and queues validated commands. Preserve receipts, assets and unresolved edits across retries. |
| Attempts, answers, results | Live runtime only. Today [startup](../../src/local/uni-demo.mjs) restores a temporary cluster. Keep immutable exam snapshots with durable attempts if approved. |
| Feedback, audit, analytics, admin accounts | Inventory actual configured files, permissions, rotation, backup and restore coverage per host. Keep credentials and raw logs off the sync channel. Label local versus live views. |
| Studio, private drafts, PC queue | Keep studios separate. Show pending work and last confirmed sync. Only explicit Bank actions cross hosts. |

## Sequence and proof

1. In the CLI and admin release preview show target, release, authority, last successful refresh, queue/conflicts, backup age, active attempts and restart impact. Block on unknown or inconsistent authority, missing backup evidence or unavailable activity counts. Test remote timeout, stale marker, wrong target and standalone force against a protected target. Check both publish and upload scripts.
2. In disposable environments create one live-only draft with an image and an offline edit to the same version. Reconnect, drop an acknowledgement and retry. Require one accepted mutation, preserved conflicting input and explicit review. Compare version IDs, fingerprints, assets and receipts before and after code release and rollback. Never resolve by newest clock or by replacing the cluster.
3. Cover publish, live apply and planned restart. Close new admissions first, account for reservations, let active students save and finish, then recheck under the same maintenance lock before restart. Test a start racing the lock. On timeout cancel maintenance and reopen safely. This cannot protect against crashes.
4. For crash recovery, compare a persistent serving database with snapshot-aware seeding against replaying a separate write journal. Prefer the former to avoid two writes per save. First prove seed idempotency, guest session recovery, expiry, stable version references and exactly-once grading in a clone. Restart after an acknowledged save, change the Bank and resume the original exam with its original deadline. Check a submitted score survives. Require approved retention, schema compatibility and recovery objectives before cutover.
5. Rehearse restoring matched backups of the Bank, images, receipts, runtime and private state into isolation. Compare checksums and latest acknowledged records. On mismatch freeze writes and reconcile newer changes before any restore. Roll back compatible code and preserve the queue. Never restore an old dump over newer live writes.

Start with tests/ai/live-publish.test.mjs and tests/integration/student-runtime/backup-restore.test.mjs. Add the race and restart cases to demo integration coverage.
