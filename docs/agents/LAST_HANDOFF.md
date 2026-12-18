# Handoff — Handbook knowledge, topics and exam UI

Claude Code (Opus 5.5), 2026-12-18 +07:00. Owner request of 2026-12-18 on `main`; see the
[plan](../../plans/261218-1111-knowledge-topics-and-exam-ui/plan.md), [ADR-016](../decisions/OPEN_DECISIONS.md#adr-016--topic-labels-topic-spread-selection-a-three-attempt-reuse-window-and-long-lived-guest-sessions-approved-2026-12-18)
and the [review with the owner's gates](../../plans/reports/review-261218-1346-adr015-and-owner-gates.md).

All ten phases are committed locally (local commits after `origin/main` at `5f8f379`, not pushed): Science questions need a passage
(the 21 without one are withheld on a rehearsal copy only), Jev 1.16, the handbook knowledge map and topic labels (1,054
labels applied on a copy only), topic-spread selection with a three-attempt reuse window and 30-day guests (migration
`039`), the question board on the left, the pixel cat, the per-type review, the red full-test card, the complete
Vietnamese admin mode, the compact table switch and the admin coverage, traffic and feedback refinements.

## Verification evidence

Node 24.18.0, PostgreSQL 18 and Chromium on disposable data. `npm run verify`, `verify:student`,
`test:student-web:browser`, `test:student-web:public`, `test:demo:uni:browser` and `test:demo:public` passed on the
final commits; the topic-spread, difficulty-shaping and reuse-window PostgreSQL tests passed when migration `039` was committed. Nine alternating capacity runs
under a 1 vCPU / 1 GB cgroup showed no exam-generation regression. The retained Bank was not written; an attempt to apply
the labels to it was refused by the session's safety check and not repeated.

## Continuation

Owner gates, in order: push, VPS baseline, live Science withhold, `publish:live` (applies migration `039`), live topic
labels, one real Jev 1.16 batch, the traffic exclusion secret. New Science passages are the next content need (served
Science drops to 233 after the withhold). The owner accepted the before/after screenshots and asked the agent to push and to run the live
steps ([record](../decisions/OPEN_DECISIONS.md#owner-decisions-push-ui-acceptance-and-the-live-rollout-of-the-handbook-topics-and-exam-ui-work--2026-12-18)).

## Previous handoff

The shared admin Bank handoff of 2026-12-13 is in Git history (`git log -- docs/agents/LAST_HANDOFF.md`).
