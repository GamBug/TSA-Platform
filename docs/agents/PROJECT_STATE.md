# Project state

Snapshot of verified facts, rebaselined on 2026-11-29. Replace a line when a fact changes; do not append history here.
Dated history before this date is in the [2026-11-29 archive](../archive/2026-11-29/PROJECT_STATE.md).

## Product

An unofficial, non-profit practice site for the HUST TSA test, built as a university demo that can grow into a product.
Students practise three real-length section tests (Math 40 questions / 60 min, Reading 20 / 30, Science 40 / 60) and a
full 100-question simulation with per-section clocks and return navigation; results show correct-answer counts per
section and in total. The owner (the only reviewer) curates the question Bank through a local admin page with an AI
studio. Owner direction and its limits are in [decisions](../decisions/OPEN_DECISIONS.md#university-demo-product-direction--2026-11-07)
and the [2026-11-18 launch decision](../decisions/OPEN_DECISIONS.md#public-demo-launch-and-real-full-simulation--2026-11-18).

Out of scope until the owner says otherwise: topic practice (paused 2026-11-17), numeric and cloze/matching in the
student app (removed 2026-11-21), production authentication, payments, live AI during exams.

## Deployed

| Fact | Status | Evidence |
|---|---|---|
| Public site https://tsa.smartnovi.tech/student/ serves release `demo-261125-rc1` | VERIFIED 2026-11-29: `/healthz` answers 200 `{"ok":true}` | release recorded in the [archived handoff](../archive/2026-11-29/LAST_HANDOFF.md) |
| Live Bank lacks the 2026-11-29 section re-filing | RECORDED 2026-11-29, not re-checked | the upload is an owner operation ([runbook](../guides/PUBLIC_DEMO_RUNBOOK.md)) |
| Server access | The owner runs every server command; agents have no SSH access | [runbook](../guides/PUBLIC_DEMO_RUNBOOK.md) |

## Content (retained local Bank, `.local/track-b`)

Served stock recorded on 2026-11-29 (not re-queried in this rebaseline): Math 615, Reading 230, Science 195. Student tests
deliver only single choice, multiple choice and true/false groups; typed and drag-and-drop questions, and any passage
that holds one, reach no test. Corpus rights are owner-attested (2026-11-11).

## Verified baseline

Commands run on 2026-11-29 on the owner's machine (Node.js 24.18.0, PostgreSQL 18.6) at the commits of this rebaseline.

| Gate | Result |
|---|---|
| `npm run verify` (identical to the `verify` CI job) | PASS, also in a clean clone |
| `npm run verify:student` (the `student-web` CI job) | PASS: typecheck, build, 8 tests |
| `npm run verify:db` (27 PostgreSQL suites) | PASS: 808 tests, 0 failures; per-suite counts in the [handoff](LAST_HANDOFF.md) |
| `npm run test:demo:uni:browser` | PASS, launcher exits 0 and leaves no process |
| GitHub CI | FAILING on the pushed commits since 2026-11-15; the repair is committed locally and not pushed |

Not run in this rebaseline: the other browser suites (`test:student-web:browser`, `test:real-pool:browser`, Firefox
suites, `test:student:*` journeys), `test:corpus:private`, and every server-side check.

## Known gaps

- CI has no PostgreSQL or browser job; database suites run only locally.
- Open QA findings from 2026-11-23 are in the [backlog](../tasks/TASK_BACKLOG.md); the others were fixed and are listed
  in the [archived handoff](../archive/2026-11-29/LAST_HANDOFF.md#previous-handoff--qa-follow-up-2026-11-23).
- The old student and staff screens in `apps/practice-prototype` remain only as the harness for legacy browser suites.
- Documentation is large (about 200 Markdown files). Agents should rely on this page, the backlog, the onboarding page
  and the codebase map; most of `docs/reviews`, `docs/decisions` proposals and `docs/tasks/IMPLEMENTATION_ROADMAP.md` are history.

## Open owner decisions

Each has a backlog card; none may be assumed.

1. Deliver typed and drag-and-drop answers in the section and full tests (new contracts and ADR): EXAM-101.
2. Withhold the 49 apparent second copies in batch `MATH-S261122A`: CONTENT-101.
3. Upload the re-filed Bank to the live site: OPS-102.
4. Push the repaired branch so GitHub CI turns green: OPS-101.
5. A Vietnamese source-credit line for students: WEB-103.
