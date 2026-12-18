---
title: "Handbook knowledge, Science passages, topic spread, reuse window, exam UI and waiting cat"
status: completed
priority: P1
branch: main
created: 2026-12-18
---

# Handbook knowledge, topics and exam UI

Owner request of 2026-12-18 after a lecturer's feedback, with every pending item merged in. Decisions and ADR-016:
[owner decisions](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-handbook-knowledge-science-passages-topic-spread-reuse-window-and-waiting-animation--2026-12-18)
and [ADR-016](../../docs/decisions/OPEN_DECISIONS.md#adr-016--topic-labels-topic-spread-selection-a-three-attempt-reuse-window-and-long-lived-guest-sessions-approved-2026-12-18).
Merged plans: [identity refinement](../261216-2152-ui-ux-identity-refinement/plan.md) (all phases),
[live data and admin](../261214-2004-live-data-and-admin/plan.md) (Task J and owner gates),
[post-pitch improvements](../261209-1005-post-pitch-improvements/plan.md) (the unverified Jev batch).

## Outcome

Questions are written against the handbook's topic map; every Science question a student sees has a passage; a test spreads
over topics instead of piling up one kind; a returning guest does not meet questions from their last three tests; the exam
reads left to right with the question board on the left; waiting shows an original pixel cat; the pending UI refinement is done.

## Working rules

One implementer per phase (Claude Code). agy reads the 454-page handbook and labels topics in bulk; Codex
(`gpt-6.3-astra`, effort low) draws the cat. Checks are tests and machine validators, not agents reviewing each other; one code
review only for the migration. Live publish, VPS Bank changes, deployment and push stay with the owner.

## Phases

| # | Phase | Card | Exit test |
|---|---|---|---|
| 0 | [Records and baseline](phase-00-records-and-baseline.md) | — | Revert committed, decisions and ADR-016 recorded, cards opened, verify passes |
| 1 | [Science passages](phase-01-science-passages.md) | CONTENT-108 | Audit lists every served Science question without a passage; withhold spec rehearsed on a copy; studio and import reject new ones |
| 2 | [Jev 1.16](phase-02-jev-1-16.md) | AI-108 | Model id `typesafe/jev-1.16` everywhere; tests pass |
| 3 | [Handbook knowledge map](phase-03-handbook-knowledge-map.md) | CONTENT-109 | Map doc and JSON validated; the studio writer gets topic targets and knowledge notes |
| 4 | [Topic labels](phase-04-topic-labels.md) | CONTENT-110 | Every served question labelled on a copy; validator rejects unknown codes; admin shows topic coverage |
| 5 | [Topic spread and reuse window](phase-05-topic-spread-and-reuse-window.md) | EXAM-103 | Migration 039; caps hold; K = 3 with fallback; 30-day guests; PostgreSQL suites pass |
| 6 | [Exam workspace](phase-06-exam-workspace.md) | WEB-116 | Board on the left; tokens and primitives of the identity plan; browser journeys pass |
| 7 | [Pixel cat](phase-07-pixel-cat.md) | WEB-117 | Cat on every waiting state, reduced motion respected |
| 8 | [Results, entry and admin refinement](phase-08-results-entry-admin.md) | WEB-118 | Identity plan Phases 4–7 done |
| 9 | [Operations and documents](phase-09-operations-and-documents.md) | OPS-113 | Task J review, owner gates listed, guides and state updated |

Order: 0 → 1 → 2 → 3 → 4 → 5; 6 → 7 → 8 after 0; 9 last.

Closed locally on 2026-12-18 ([review and owner gates](../reports/review-261218-1346-adr015-and-owner-gates.md)). The owner
accepted the screenshots and asked the agent to push and run the live steps.

## Acceptance

1. No served Science question without a passage once the owner applies the withhold; no new one can be created.
2. Tests respect the topic caps and the reuse window on rehearsal data; `npm run verify`, `verify:student` and the touched
   PostgreSQL and browser suites pass at each commit.
3. The identity plan's acceptance criteria 1–7 hold.
