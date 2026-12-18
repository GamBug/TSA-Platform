# Phase 2: Paper registry

Migration `040` (after ADR-017): papers and ordered slots, append-only, bound to content hashes; a command
`npm run bank:papers -- plan|apply` builds them from the inventory, dry run by default, backup before apply. Rehearse on a
`cp -a` copy; PostgreSQL tests for immutability, hash binding and gap rows.
