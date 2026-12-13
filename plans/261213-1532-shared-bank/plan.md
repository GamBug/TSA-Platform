# Shared admin Bank

Owner approval on 2026-12-13. Deployed and verified on December 13 after owner approval to clear the old attempt. Keep exams on their existing snapshots.

1. Expose the authoritative admin snapshot and validated jobs through a private Unix socket over authenticated SSH.
2. Add the PC cache, durable outbox, conflict detection, retry receipts, online refresh and status. Preserve separate studios.
3. Keep releases code-only in connected mode. Verify with disposable stores and integration tests.
4. Compare both Banks, back up and deploy only on safe reconciliation and passing checks. Do not replace either Bank.
   Roll back the code symlink and disable connected mode with the outbox preserved if verification fails.

## Validation

The disposable writable Bank test covers offline conflict preservation across restart, a lost acknowledgement,
a PC draft import, image retrieval, live recheck and a stale bulk confirmation. Two disposable copies of the PC
Bank produced the same snapshot fingerprint across 2,261 versions. All 84 referenced images validated after
using the same private image adapter settings as the demo. The live copy contains all 2,261 matching versions and eight additional
Science drafts. All 84 image references match. Verified both backups and the staged review metadata on the VPS.
See the [handoff](../../docs/agents/LAST_HANDOFF.md) for the activation checkpoint.
