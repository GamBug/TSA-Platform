# Phase 1: Every served Science question has a passage (CONTENT-108)

## Findings

The PC cache of the live Bank (`.local/bank-sync/vps/snapshot.json`, read 2026-12-16) serves 254 Science questions; 21 have no
passage. All 21 come from the Biology HTML captures of 2026-11-19, a standalone question bank whose pages hold no passage, so
no original passage exists. Owner decision: withdraw them.

## Steps

1. `scripts/science-passage-audit.mjs`: read-only audit of a snapshot or Bank copy; prints the served Science questions without a
   stimulus and writes a `bank:correct` WITHHOLD spec.
2. Rehearse the spec on a `cp -a` copy of the retained Bank; record the served counts before and after.
3. AI studio and inbox import reject a SCIENCE question whose `passage_ref` is empty (tests).
4. Owner: apply the withhold on the live Bank (command in the report).

## Risk

Science stock falls from 254 to 233 (below six full tests of 40). The reuse window keeps tests starting; new Science passages
from the studio refill the pool.
