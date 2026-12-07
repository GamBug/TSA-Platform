# Project state

Snapshot of verified facts, rebaselined on 2026-11-29 and re-measured on 2026-12-07. Replace a line when a fact
changes; do not append history here. Dated history before 2026-11-29 is at the Git tag `archive/pre-cleanup-261207`
([file](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/archive/2026-11-29/PROJECT_STATE.md)).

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
| Public site https://tsa.smartnovi.tech/student/ serves release `demo-261125-rc1` (choice-only tests; the mixed tests, the reload fix and the new questions are local until the next release) | VERIFIED 2026-12-07, 10:02: `/healthz` answers 200 `{"ok":true}`, `/student/` answers 200 | the release name was recorded on 2026-11-25 and is not re-read from the server |
| Live Bank lacks the 2026-11-29 section re-filing and duplicate removal; live credit line still English | RECORDED 2026-11-29, not re-checked | the release is planned for Tuesday 2026-12-08, 13:00-16:00 ([phase 5](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-05-release-gate-and-live-release.md)) |
| Server access | The owner runs every server command; agents have no SSH access | [runbook](../guides/PUBLIC_DEMO_RUNBOOK.md) |

One-action publish (OPS-104) VERIFIED locally on 2026-12-06: `npm run publish:live` checks a Bank snapshot before it
publishes; an open and a closed copy each matched the served stock and the mixed-simulation smoke check passed over
local HTTPS. The owner's dry run against the server has never been run.

## Content (retained local Bank, `.local/track-b`)

Measured on 2026-12-07 on a `cp -a` copy; the retained Bank was last written on 2026-12-07 at 07:54 and is closed.

| | Math | Reading | Science | Total |
|---|---|---|---|---|
| Served questions | 560 | 230 | 195 | 985 |
| In the one test pool ("TSA simulation taxonomy v1") | 382 | 130 | 195 | 707 |
| Served outside the pool, drawn by no test | 178 | 100 | 0 | 278 |
| Pool, rated EASY / MEDIUM / HARD | 27 / 213 / 139 | 58 / 66 / 6 | 63 / 106 / 26 | 148 / 385 / 171 |
| Pool, typed, fill-in or drag-and-drop questions | 135 | 0 | 0 | 135 |
| Full tests of stock (40 / 20 / 40 per test) | 9 | 6 | 4 | 4 |

- Full tests without a repeated question VERIFIED 2026-12-07: `scripts/verify-simulation-capacity.mjs` committed 4
  full tests for one guest on a copy (400 distinct questions, 45 whole passages). Science limits it: six tests need
  240 Science questions (CONTENT-103).
- The 178 Math questions outside the pool are 170 corpus copies of pool questions and 8 questions held back on
  2026-12-07 (CONTENT-104). 18 others were moved into the pool that day (backup `before-start-sLZc86`). The 100
  Reading questions outside the pool are filed in the other Reading taxonomy.
- AI difficulty ratings (AI-102): 977 of 985 served questions carry a `DIFFICULTY_RATING` validation record, all
  decided by the two-rater ensemble (EASY 213, MEDIUM 530, HARD 234). On a copy, a blind adjudication by a third
  model added 16 ratings: 985 of 985 rated, and against the 45 gold labels 34 exact, 0 EASY-HARD, quadratic-weighted
  kappa 0.70. These are AI estimates, not measured difficulty
  ([backfill](../../plans/reports/difficulty-backfill-261206-1712-retained-bank.md),
  [gold labels](../../plans/reports/difficulty-agreement-261206-2203-fable-gold.md)).
- Content campaign of 2026-12-07, on copies only: three gap-planned batches of 10 (Math, Reading, Science) written by
  Claude Opus, all 30 questions passed the independent review by Gemini 4 Hydrogen, lint 0, twins 0. Rated levels
  EASY / MEDIUM / HARD: Math 1 / 7 / 2 (planned EASY-first), Reading 1 / 4 / 5, Science 2 / 2 / 6. They are not in the
  retained Bank ([phase 2](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-02-land-the-campaign-results.md)).
- AI studio VERIFIED on 2026-12-06 on copies (AI-103, AI-104): each batch is planned from the Bank's coverage gaps; a
  thinking-demand lint, a paragraph audit and two difficulty raters (Claude Sonnet and Gemini 4 Hydrogen in
  Antigravity; Codex is not used, owner decision of 2026-12-06) run in the write loop
  ([report](../../plans/reports/thinking-quality-261206-1955-real-batches.md)).
- 4 served Math questions with a doubtful key were withheld on the owner's decision of 2026-12-06
  ([record](../decisions/OPEN_DECISIONS.md#owner-decision-withhold-defective-served-math-questions--2026-12-06)).
  833 served questions have no explanation (counted 2026-12-06). Corpus rights are owner-attested (2026-11-11).

## Verified baseline

Commands run on 2026-12-07 on the owner's machine (Node.js 24.18.0, PostgreSQL 18.6), each alone.

| Gate | Result |
|---|---|
| `npm run verify` (identical to the `verify` CI job) | PASS at `f59b541` and again after the documentation cleanup |
| `npm run verify:student` (the `student-web` CI job) | PASS: typecheck, build, tests |
| `npm run verify:db` (28 PostgreSQL suites) | PASS at `f59b541`: 829 tests, 0 failures, 10 minutes |
| `npm run test:admin` | PASS |
| `npm run test:demo:uni:browser` | PASS: typed, fill-in and dragged answers; a reload returns to Reading question 7; a fresh guest at 1280 and 360 px sends no exam request and logs no console error; no process left |
| `npm run test:student-web:browser` | PASS |
| GitHub CI | PASS on `main` at `4d135b3` (run 47669897239, both jobs) |

Not run: the Firefox suites, the `test:student:*` journeys of the old screens, `test:real-pool:browser`,
`test:corpus:private`, and every server-side check.

## Known gaps

- The pool supports 4 different full tests, not 6; Reading and Science have no typed, fill-in or drag-and-drop
  questions in the pool; Math has few EASY ones (CONTENT-103).
- Tests are random draws, not shaped 4:3:3 by level; shaping needs a migration and its own ADR (EXAM-102).
- The live site is one release behind the repository (OPS-102).
- CI has no PostgreSQL or browser job; those suites run only locally (TEST-101).
- The old student and staff screens in `apps/practice-prototype` remain only as the harness of legacy browser suites
  (WEB-105). The legacy guides and the documents that the documentation check pins are listed in
  [phase 7](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-07-after-the-pitch-retire-legacy.md) (OPS-106).
- The campaign scripts in `.local/pitch-261207` are ad-hoc and untracked; read them before use.

## Open owner decisions

None may be assumed.

1. A cloud GPU machine for the self-hosted rater benchmark (optional; the owner's laptop does not run models).
2. Whether the 170 corpus Math copies of pool questions, which no test draws, are withheld together with the 8 held
   questions (CONTENT-104).

Decided on 2026-12-07 ([record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-pitch-recovery-plan--2026-12-07)): Claude Code sessions may publish reviewed campaign batches to the retained
Bank and apply the AI adjudications, each after a matching rehearsal on a copy and a backup, and may merge verified
pull requests; the live publish stays the owner's own command; Codex is not used before the pitch and the follow-up
fixes wait until after it; after the pitch the legacy screens, guides and pinned history are retired, the old Bank
backups pruned and the 8 held Math questions withheld.

In force as before: decisions D1-D7 and ADR-010 of 2026-12-06
([record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06)) and the campaign
authority of 2026-12-07 ([record](../decisions/OPEN_DECISIONS.md#lecturer-pitch-campaign-authority--2026-12-07)). The
live operation is approved for Tuesday 2026-12-08, 13:00-16:00. Work is tracked on GitHub: milestone "Lecturer pitch
2026-12-09", tracking issue 9, open issues 2, 7 and 8.
