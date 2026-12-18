# Phase 2: Paper registry

Migration `040` (after ADR-017): papers and ordered slots, append-only, bound to content hashes; a command
`npm run bank:papers -- plan|apply` builds them from the inventory, dry run by default, backup before apply. Rehearse on a
`cp -a` copy; PostgreSQL tests for immutability, hash binding and gap rows.

## Implementation notes (read-only study, 2026-12-18)

- **Two engines.** The section cards run the blueprint/4 section-test profiles (`034_section_tests.sql`,
  `035_mixed_section_tests.sql`) through the practice API that `apps/practice-prototype/public/app/persistent-api.js`
  calls (`startDemo`); the full-test card runs the blueprint/5 chess-clock simulation (`036_mixed_full_simulation.sql`)
  through `/api/v5`. Section papers therefore need a fixed form on the section-test engine, the combined full test a fixed
  form on the simulation engine.
- **Existing fixed path.** `024_fixed_student_practice.sql` (`tsa.exam_fixed_attempt_create`, the catalog's `fixed` phase with
  `repeatsAllowed: true`) and the legacy client's `PUBLISHED_FIXED`/`FIXED_AS_PUBLISHED` reader exist, but
  `src/modules/assembly/allocation.mjs` rejects `PUBLISHED_FIXED` whenever cloze/matching or the full simulation is on, and
  `src/modules/attempts/directory.mjs` turns the short and Reading-experiment types off for fixed entries.
- **Sealing.** `buildFixedSealPlan` (`src/modules/bank/fixed-form-sealing.mjs`) seals what the fixed reference assembly picks
  from a blueprint; a paper needs sealing from an explicit ordered version list.
- **Views.** The v3/v5 simulation views fix `formMode: PERSONALIZED_PRACTICE` and `reuseMode: NEW_ONLY`
  (`packages/contracts/src/student-v3.ts`), hence the additive v6 views of ADR-017.
- **Serving copy.** The persistent serving database copies chosen Bank tables (`src/local/serving-bank-sync.mjs`) and
  fingerprints them (`computeBankFingerprint`); the paper tables and their sealed forms must join both lists.
- **Release order.** `publish:live` ships the checkout's HEAD, so paper code lands on `main` only when it is complete and
  verified, or behind `DEMO_PAPERS_ENABLED` defaulting to off.
