# Phase 0: Records and ADR-017

1. Record the owner's answers of 2026-12-18 in `docs/decisions/OPEN_DECISIONS.md` (done with this plan).
2. Draft ADR-017: an append-only paper registry (`tsa.original_papers`, `tsa.original_paper_slots`: paper, section,
   ordinal, question version or gap with reason, content hash), additive migration `040`, sealing complete papers into
   `PUBLISHED_FIXED` forms with the existing sealing module, and the student entry. List the contract impact: the student
   catalog must tell a pre-made form from a random offering; check whether the existing v4 fixed catalog covers it before
   adding anything.
3. The owner approves ADR-017 before Phase 2.

Status: decisions recorded; ADR-017 drafted in [decisions](../../docs/decisions/OPEN_DECISIONS.md#adr-017--original-papers-as-pre-made-tests-proposed-2026-12-18-awaiting-the-owner), PROPOSED.
