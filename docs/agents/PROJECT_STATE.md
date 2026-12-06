# Project state

Snapshot of verified facts, rebaselined on 2026-11-29. Replace a line when a fact changes; do not append history here.
Dated history before this date is in the [2026-11-29 archive](../archive/2026-11-29/PROJECT_STATE.md).

## Product

An unofficial, non-profit practice site for the HUST TSA test, built as a university demo that can grow into a product.
Students practise three real-length section tests (Math 40 questions / 60 min, Reading 20 / 30, Science 40 / 60) and a
full 100-question simulation with per-section clocks and return navigation; results show correct-answer counts per
section and in total. Since 2026-11-29 both test kinds mix all six question types (choice, multiple choice, true/false,
numeric, fill-in, drag-and-drop matching; ADR-009), each question 1 point, all-or-nothing. The owner (the only reviewer) curates the question Bank through a local admin page with an AI
studio. Owner direction and its limits are in [decisions](../decisions/OPEN_DECISIONS.md#university-demo-product-direction--2026-11-07)
and the [2026-11-18 launch decision](../decisions/OPEN_DECISIONS.md#public-demo-launch-and-real-full-simulation--2026-11-18).

Out of scope until the owner says otherwise: topic practice (paused 2026-11-17), numeric and cloze/matching in the
student app (removed 2026-11-21), production authentication, payments, live AI during exams.

## Deployed

| Fact | Status | Evidence |
|---|---|---|
| Public site https://tsa.smartnovi.tech/student/ serves release `demo-261125-rc1` (choice-only tests; the mixed tests are local until the next release) | VERIFIED 2026-11-29: `/healthz` answers 200 `{"ok":true}` | release recorded in the [archived handoff](../archive/2026-11-29/LAST_HANDOFF.md) |
| Live Bank lacks the 2026-11-29 section re-filing and duplicate removal; live credit line still English | RECORDED 2026-11-29, not re-checked | the upload is an owner operation ([runbook](../guides/PUBLIC_DEMO_RUNBOOK.md)) |
| Server access | The owner runs every server command; agents have no SSH access | [runbook](../guides/PUBLIC_DEMO_RUNBOOK.md) |

OPS-104 verified locally on 2026-12-06. The owner command and loopback admin can check a Bank snapshot before publish.
An open and a closed copy each matched 560 Math, 230 Reading and 195 Science published questions. The mixed-simulation
smoke check passed over local HTTPS. Claude Code reviewed pull request 15 and merged it on 2026-12-06; the owner's VPS dry run is pending.

## Content (retained local Bank, `.local/track-b`)

Served stock VERIFIED on 2026-12-06 after the owner withheld 4 defective Math questions: Math 560, Reading 230, Science 195. Corpus
rights are owner-attested (2026-11-11).

One test pool VERIFIED on 2026-12-06 (CONTENT-102): 80 typed corpus Math questions and the whole practice pool (114 Math, 3
Reading passages) were moved into "TSA simulation taxonomy v1" as new versions on the retained Bank; served stock is
unchanged and the moved questions kept their AI ratings. The section tests and the full test now draw from that one pool
(Math 364, Reading 130, Science 195); one `/api/v5` full test on a copy held all six types, and the pool supports 4 full
tests without repeats. 26 corpus Math choice questions without a twin in the pool are served but drawn by no test (owner
decision pending). New inbox and studio batches import into the test pool. Its level mix (Math EASY 30, Reading HARD 6,
Science HARD 26) is why per-test 4:3:3 shaping was a no-go (EXAM-102, issue 5).

Composition VERIFIED on 2026-12-06 on a copy: Reading is 220 single choice, 5 multiple choice and 5 true/false with no
typed, drag-and-drop or HARD question (23 passages); Science has choice types only, every question labelled MEDIUM;
Math has 15 HARD and 276 unlabelled questions; the full-test pool (465) is labelled MEDIUM throughout. The AI studio has produced 5 batches. Numbers and causes:
[plan of 2026-12-06](../../plans/261206-0405-tsa-exam-grade-generation/plan.md).

AI studio VERIFIED on 2026-12-06 on copies (AI-103, AI-104): each batch is planned from the Bank's coverage gaps and the
accepted batch matched its plan; a thinking-demand lint, a paragraph audit and two difficulty raters (Claude Sonnet and
Gemini 4 Hydrogen in Antigravity; Codex is no longer used, owner decision of 2026-12-06) run in the write loop. A real
Reading batch written by Claude Opus had 4 of 10 questions rated HARD and no paragraph-citing stem
([report](../../plans/reports/thinking-quality-261206-1955-real-batches.md)). No AI batch of this kind is published yet.

AI difficulty ratings VERIFIED on 2026-12-06 in the retained Bank (AI-102): 978 of 989 served questions carry a
`DIFFICULTY_RATING` validation record (EASY 213, MEDIUM 531, HARD 234; all outcome PASS; served stock unchanged); 4
wait for the owner (EASY against HARD) and 7 were left undecided by the raters. Against the 45 gold labels written by Claude
Fable 5.2 (owner decision of 2026-12-06) the ensemble reaches quadratic-weighted kappa 0.73 on the 43 decided gold
questions with no EASY-HARD confusion; the formal verdict waits for 2 undecided Math gold questions
([report](../../plans/reports/difficulty-agreement-261206-2203-fable-gold.md)). These are AI estimates, not measured difficulty
([report](../../plans/reports/difficulty-backfill-261206-1712-retained-bank.md)). The 4 served Math questions whose
stored explanations called their key doubtful were withheld on the owner's decision of 2026-12-06
([record](../decisions/OPEN_DECISIONS.md#owner-decision-withhold-defective-served-math-questions--2026-12-06)); 833
served questions have no explanation.

## Verified baseline

Commands run on 2026-11-29 on the owner's machine (Node.js 24.18.0, PostgreSQL 18.6) at the commits of this rebaseline.

| Gate | Result |
|---|---|
| `npm run verify` (identical to the `verify` CI job) | PASS, also in a clean clone |
| `npm run verify:student` (the `student-web` CI job) | PASS: typecheck, build, 8 tests |
| `npm run verify:db` (28 PostgreSQL suites) | PASS 2026-11-29 after ADR-009: 813 tests, 0 failures |
| `npm run test:demo:uni:browser`, `npm run test:student-web:browser` | PASS with typed, cloze and dragged matching answers; launcher exits 0 and leaves no process |
| GitHub CI | PASS: run 46245771563 on `6a81091`, both jobs (first green run since 2026-11-15) |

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

None may be assumed.

1. A cloud GPU machine for the self-hosted rater benchmark (optional stretch; the owner's laptop does not run models).
2. AI-102: the level of the 4 NEEDS_OWNER questions (`npm run bank:rate-difficulty -- set`) and how to decide the 2
   undecided gold questions now that Codex is not used (the owner's `set`, or a run with another rater B).
3. WEB-105: go-ahead before deleting the legacy student screens.
4. CONTENT-102 follow-up: whether the 26 corpus Math choice questions that have no twin in the test pool move there too
   (`npm run bank:question -- --taxonomy-version d1cecc40-8278-4858-93f2-018652322969 --from-taxonomy 2930cbd8-e2e1-4b69-aa36-54f7aa656302`,
   rehearsed as a dry run on a copy: 26 move, 170 identical ones skipped, stock unchanged). Since the move they are served
   but no test draws them.

Decided on 2026-12-06 (no longer open): D1-D7 of the
[plan of 2026-12-06](../../plans/261206-0405-tsa-exam-grade-generation/plan.md) and its design ADR-010, all approved as
recommended, with standing authority for agents inside the plan except for especially serious acts
([record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06)). The
typed questions are in the full test's pool (CONTENT-102, DONE 2026-12-06); the live operation is approved for Tuesday
2026-12-08, 13:00-16:00 and stays the owner's act (OPS-102). Work is tracked on GitHub: milestone "Lecturer pitch
2026-12-09", tracking issue 9, issues 2 to 8; how to run it is in the
[execution guide](../../plans/261206-0405-tsa-exam-grade-generation/execution-guide.md).
