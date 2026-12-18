---
title: "Pre-made tests from original papers beside random tests"
status: completed
priority: P1
branch: feat/original-papers
created: 2026-12-18
---

# Pre-made tests from original papers beside random tests

Owner request of 2026-12-18 ([decisions](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-pre-made-tests-from-original-papers-and-random-tests--2026-12-18)):
every student card offers two ways in, **"Đề soạn sẵn"** (an original paper, its questions in their original order) and
**"Đề ngẫu nhiên"** (today's random assembly). Bank questions that came from an original paper are regrouped into that
paper; they stay in the random pool too. A paper with missing questions is marked, and a later step fills each gap with a
question written by a person or by the AI studio.

## Outcome

A student opens Toán học, Đọc hiểu, Khoa học or the full test and picks "Đề soạn sẵn" or "Đề ngẫu nhiên". "Đề soạn sẵn"
lists the published original papers for that card; each can be taken again. The owner sees every paper on the admin page
with its slots, its gaps and the questions that fill them, and publishes a paper only when it is complete.

## Constraints

- Questions and question versions stay immutable; a paper slot points at a version bound to its content hash.
- No corpus text in Git (the repository is public); original papers stay in `.local` and `TSA_Example_Questions` (ignored).
- Student text in Vietnamese; no official-score or HUST-affiliation claim ("đề gốc" is labelled as the source's paper, not an
  official exam form).
- Prefer the existing `PUBLISHED_FIXED` forms and `src/modules/bank/fixed-form-sealing.mjs`; a new table or route needs
  ADR-017 approved first.
- Never write the retained Bank from tests; rehearse on `cp -a` copies; live changes are the owner's go-ahead.

## Phases

| # | Phase | Exit test |
|---|---|---|
| 0 | [Records and ADR-017](phase-00-records-and-adr.md) (done) | Decisions recorded; ADR-017 approved by the owner |
| 1 | [Paper inventory](phase-01-paper-inventory.md) (done) | Report lists each original paper, its sections and slots, the Bank versions that fill them and every gap |
| 2 | [Paper registry](phase-02-paper-registry.md) (done) | Papers and slots stored append-only on a copy; validator refuses a slot whose version changed |
| 3 | [Gap filling](phase-03-gap-filling.md) (done) | Admin fills a gap by hand or through the AI studio; the new version is validated and approved before it fills the slot |
| 4 | [Sealing and publication](phase-04-sealing-and-publication.md) (done) | A complete paper seals into a fixed form; the owner publishes it; attempts repeat on the same form |
| 5 | [Student entry](phase-05-student-entry.md) (done) | Each card shows "Đề soạn sẵn" and "Đề ngẫu nhiên"; browser journeys pass at desktop and phone widths |
| 6 | [Documents and release](phase-06-documents-and-release.md) (done) | Guides, state, backlog updated; `npm run verify` and the touched suites pass |

Order: 0 → 1 → 2 → (3, 4) → 5 → 6.

## Acceptance

1. Each card offers both ways in; "Đề ngẫu nhiên" behaves exactly as today.
2. A published pre-made paper shows its questions in the original order, keeps the paper's section clocks, and can be
   taken again; results and review work as for random tests.
3. The admin page lists every paper with complete and missing slots; an incomplete paper cannot be published.
4. No published question, answer key or past attempt changes.
5. `npm run verify`, `verify:student`, the PostgreSQL suites touched and the browser suites pass.

## Status (2026-12-18)

Phases 0–6 are done on `feat/original-papers`; the implementation note is in
[ADR-017](../../docs/decisions/OPEN_DECISIONS.md#adr-017--original-papers-as-pre-made-tests-approved-2026-12-18). Left for the
owner: registering and publishing the papers on the live Bank and setting `DEMO_PAPERS_ENABLED=true` there
([runbook](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md#pre-made-tests)). Live since 2026-12-19 with paper `DE22-DGTD-2024`
([rollout report](../reports/live-rollout-261219-0023-premade-tests.md)); the other papers wait for their questions or
substitutes.

## Open questions for the owner (answered 2026-12-18 in ADR-017: section papers combined into the full test; 60/30/60 minutes)

1. Does the full-test card's "Đề soạn sẵn" need all three sections from one original paper, or may it combine section
   papers? (ASSUMPTION until answered: one original paper with all three sections.)
2. Time limits of a pre-made paper: the original paper's limits when known, else the platform's 60/30/60 minutes?
   (ASSUMPTION: the platform's limits.)
