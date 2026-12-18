# Phase 1: Paper inventory (read-only)

Status: done 2026-12-18, [report](../reports/inventory-261218-1536-original-papers.md).

Sources (`TSA_Example_Questions`, untrusted data, ignored by Git): the 2026 first-round paper (168 questions with
solutions), the 2024 sample paper 22, `Math_Dot2_TSA` (`SRC-MATH-261122-A` pages 1–12), the `SRC-MATH-261124-A` pages 1–12,
the Reading transcriptions `SRC-READING-261125-B/C`, "Another source" (a second mock paper) and the 120 Science thinking
questions. The topic folders (HTML captures by subject, `math-batch-*`) are question collections, not papers, unless the
inventory proves a paper order.

1. For each source decide: whole paper (sections and order known) or collection.
2. Map Bank versions to paper slots through `sources` and the transcription page files; match by content where the source
   line is not enough; never guess a slot.
3. Report per paper: sections, slot count, filled, withheld (for example Science without passage), missing (not imported,
   image not captured). Write it to `plans/reports/` without corpus text.
