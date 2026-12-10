# Project state

Snapshot of verified facts, rebaselined on 2026-11-29 and re-measured on 2026-12-08. Replace a line when a fact
changes; do not append history here. Dated history before 2026-11-29 is at the Git tag `archive/pre-cleanup-261207`
([file](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/archive/2026-11-29/PROJECT_STATE.md)).

## Product

An unofficial, non-profit practice site for the HUST TSA test, built as a university demo that can grow into a product.
Students practise three real-length section tests (Math 40 questions / 60 min, Reading 20 / 30, Science 40 / 60) and a
full 100-question simulation with per-section clocks and return navigation; results show correct-answer counts per
section and in total. Since 2026-11-29 both test kinds mix all six question types (choice, multiple choice, true/false,
numeric, fill-in, drag-and-drop matching; ADR-009), each question 1 point, all-or-nothing. Since 2026-12-08 (WEB-106,
not yet live) the student app opens on four cards (Math, Reading, Science, full test), hides the site header during
tests and lets the student hide the question board. The owner (the only reviewer) curates the question Bank through a local admin page with an AI
studio. Owner direction and its limits are in [decisions](../decisions/OPEN_DECISIONS.md#university-demo-product-direction--2026-11-07)
and the [2026-11-18 launch decision](../decisions/OPEN_DECISIONS.md#public-demo-launch-and-real-full-simulation--2026-11-18).

Out of scope until the owner says otherwise: topic practice (paused 2026-11-17), numeric and cloze/matching in the
student app (removed 2026-11-21), production authentication, payments, live AI during exams.

## Deployed

| Fact | Status | Evidence |
|---|---|---|
| Public site https://tsa.smartnovi.tech/student/ serves release `demo-261208-rc2` (commit `6068b19`: rc1 plus the compact full-test header, the waiting message and the formula display fix); published by the owner on 2026-12-08 at 14:29 | VERIFIED 2026-12-08, 14:34: `/healthz` 200; `verify-public-live.mjs --skip-load` 17 checks passed (p95 9.7 s, the test creation); the served script holds the new waiting message | `.local/publish-log.jsonl` last line: `published`, counts Math 570, Reading 240, Science 245; Git tag `demo-261208-rc2`. Rollback target is `demo-261208-rc1` |
| The live Bank is the frozen retained Bank (it includes the 2026-11-29 re-filing and duplicate removal); the live credit line is Vietnamese | VERIFIED 2026-12-08 for the credit (`/local/demo-notice`, `contentMode` `PUBLISHED`); Bank counts RECORDED by the publish command | owner's phone and laptop check passed on 2026-12-08: typed-number question seen, fill-in and drag-and-drop saved, reload kept the answer, submission showed the correct count and the credit line |
| Server access | The owner runs every server command; agents have no SSH access | [runbook](../guides/PUBLIC_DEMO_RUNBOOK.md) |

One-action publish (OPS-104) VERIFIED locally on 2026-12-06: `npm run publish:live` checks a Bank snapshot before it
publishes; an open and a closed copy each matched the served stock and the mixed-simulation smoke check passed over
local HTTPS. The owner's dry run against the server passed on 2026-12-08 (GitHub issue 8) and the real publish
followed. The `--rollback` flag publishes and rolls back only if the final checks fail; it is not a restore command.

## Content (retained local Bank, `.local/track-b`)

Measured again on 2026-12-08 at the content freeze on a `cp -a` copy ([report](../../plans/reports/content-campaign-261208-1318-at-freeze.md)); the retained Bank was last
written on 2026-12-07 at 15:55.

| | Math | Reading | Science | Total |
|---|---|---|---|---|
| Served questions | 570 | 240 | 245 | 1055 |
| In the one test pool ("TSA simulation taxonomy v1") | 392 | 140 | 245 | 777 |
| Served outside the pool, drawn by no test | 178 | 100 | 0 | 278 |
| Pool, rated EASY / MEDIUM / HARD | 28 / 221 / 143 | 59 / 70 / 11 | 72 / 118 / 55 | 159 / 409 / 209 |
| Pool, typed, fill-in or drag-and-drop questions | 143 | 4 | 30 | 177 |
| Full tests of stock (40 / 20 / 40 per test) | 9 | 7 | 6 | 6 |

- Full tests without a repeated question VERIFIED 2026-12-07 and again 2026-12-08: `scripts/verify-simulation-capacity.mjs` committed 6
  full tests for one guest on a `cp -a` copy (`deliverable` Math 392, Reading 140, Science 245; `upperBound` 6;
  600 distinct questions, 600 unique versions, 68 whole bundles, 68 unique passages; CONTENT-103 target met).
- The 178 Math questions outside the pool are 170 corpus copies of pool questions and 8 questions held back on
  2026-12-07 (CONTENT-104). 18 others were moved into the pool that day (backup `before-start-sLZc86`). The 100
  Reading questions outside the pool are filed in the other Reading taxonomy.
- AI difficulty ratings (AI-102, DONE 2026-12-07): on 2026-12-07 at 10:49, after promoting the first 30 campaign
  questions, 16 blind adjudications by Claude Opus (`claude-opus-5-5`, decision source `adjudicator`, backup
  `before-start-fEUkz3`) were applied to the retained Bank: 1015 of 1015 served questions rated (EASY 217, MEDIUM 549,
  HARD 249), and against the 45 gold labels 34 exact, 0 EASY-HARD, quadratic-weighted kappa 0.70 (0.7045). After four
  subsequent Science batches (40 questions), 1055 of 1055 served questions carry a stored rating (EASY 224, MEDIUM 559,
  HARD 272; `ensemble` 1047, `adjudicator` 8). These are AI estimates, not measured difficulty
  ([backfill](../../plans/reports/difficulty-backfill-261206-1712-retained-bank.md),
  [gold labels](../../plans/reports/difficulty-agreement-261206-2203-fable-gold.md)).
- Content campaign of 2026-12-07 (retained Bank): 7 gap-planned batches of 10 (70 questions total), all lint 0,
  twins 0, independent review PASS and two decided ratings (Claude Sonnet and Gemini 4 Hydrogen medium), rehearsed on
  copies and promoted with backups:
  - At 10:49 (backup `pre-promotion-261207`): `GPT-MATH-261207-A` (EASY 1 / MEDIUM 7 / HARD 2),
    `GPT-READING-261207-A` (1 / 4 / 5) and `GPT-SCIENCE-261207-A` (2 / 2 / 6) — 30 questions written by Claude Opus and
    reviewed by Gemini 4 Hydrogen.
  - Since 10:49, under the owner's 10:46 Science choice ("Gemini 4 Neon writes, Claude Opus reviews"):
    `GPT-SCIENCE-261207-B` (11:16, backup `pre-science-B-261207`, EASY 3 / MEDIUM 1 / HARD 6; logged in
    `.local/pitch-261207/retained-promotion-261207.log`), `GPT-SCIENCE-261207-C` (15:01, `pre-science-C-261207`,
    1 / 3 / 6), `GPT-SCIENCE-261207-D` (15:27, `pre-science-D-261207`, 0 / 5 / 5) and `GPT-SCIENCE-261207-E` (15:55,
    `pre-science-E-261207`, 3 / 1 / 6) — 40 Science questions (verified on the `cp -a` Bank copy and in the retained
    studio session).
- AI studio VERIFIED on 2026-12-06 on copies (AI-103, AI-104): each batch is planned from the Bank's coverage gaps; a
  thinking-demand lint, a paragraph audit and two difficulty raters (Claude Sonnet and Gemini 4 Hydrogen in
  Antigravity; Codex is not used, owner decision of 2026-12-06) run in the write loop
  ([report](../../plans/reports/thinking-quality-261206-1955-real-batches.md)). Since 2026-12-08 (AI-105, owner's
  answer "Rates all, breaks ties") Jev also rates every new studio question when the demo starts with
  `OPENROUTER_API_KEY`: it decides one-level splits and decides alone when the raters cannot run; EASY against HARD stays
  with the owner. A framed request for another section switches the chat before the writer starts. VERIFIED with fake
  agents and a fake Jev in `tests/integration/local/ai-studio.test.mjs`.
- 4 served Math questions with a doubtful key were withheld on the owner's decision of 2026-12-06
  ([record](../decisions/OPEN_DECISIONS.md#owner-decision-withhold-defective-served-math-questions--2026-12-06)).
  833 served questions have no explanation (counted 2026-12-06). Corpus rights are owner-attested (2026-11-11).

## Verified baseline

Commands run on 2026-12-10 on local `main` (`0995b44`, after merging `fix/accept-postgres-18-minor` `b7ee92c` and
`feat/progress-board` `21bed4f`; Node.js 24.18.0, PostgreSQL 18.7 at `PG_BIN=/usr/lib/postgresql/18/bin`), plus the
2026-12-08 pre-commit full baseline on `feat/ui-upgrade-261208` (commit `8b8e13d`, merged as `b8ebad4`).

| Gate | Result |
|---|---|
| `npm run verify` (identical to the `verify` CI job; run 2026-12-10 on `main`) | PASS (`npm test`, `test:built`, `test:consumers`, `test:b0`, `test:offline`, `test:docs`, `test:progress-board`, `contracts:check`, `contracts:consumer-check`, `docs:check` 0 errors) |
| `npm run verify:student` (run 2026-12-10 on `main`) | PASS (typecheck, build, 22/22 unit tests; main bundle 686 kB, an advisory warning) |
| `npm run test:db:foundation` (run 2026-12-10 on `main`, PG 18.7) | PASS (37/37 tests, 0 failures) |
| `npm run progress:build` (run 2026-12-10 on `main`) | PASS (`tools/progress-board/index.html` built cleanly, SVG rendered) |
| `npm run verify:db` (28 PostgreSQL suites; last full run 2026-12-08 on PG 18.6; 18.7 verified on `b7ee92c` 2026-12-09) | PASS (`9m 42s`: 861 tests, 0 failures on 2026-12-08; 28/28 suites on PG 18.7 on 2026-12-09) |
| `npm run test:admin` (last run 2026-12-08) | PASS (`19.3s`: 40 tests, 0 failures) |
| `npm run test:demo:uni` (last run 2026-12-08) | PASS (`32.5s`: 21 tests, 0 failures) |
| `npm run test:demo:public` (last run 2026-12-08) | PASS (`32.7s`: 15 tests, 0 failures; staff/legacy 404, HTTPS public origin) |
| `npm run test:demo:uni:browser` (last run 2026-12-08) | PASS (`80.5s`: cards, guest start, typed, fill-in and dragged answers, full test 6/100 still shown 4 s later; admin tabs, level colours, filter and numbered pages; the AI studio on a throwaway folder with Jev's level and confidence and the struck writer label; the Live site tab with every live request answered in the browser; no process left) |
| `npm run test:student-web:browser` (last run 2026-12-08) | PASS (`103.9s`: desktop and phone journeys, board hidden and shown, no site header during tests, returning signed-in guest's cards, 44 px targets on the signed-in full-test home, result still shown 4 s later) |
| `npm run test:student-web:public` (last run 2026-12-08) | PASS (`85.9s`: public build at 1280, 768 and 360 px: 40/40 section tests, full test 6/100, returning guest's home, view-only admin) |
| GitHub CI | PASS on pull request 27 at `8b8e13d` (runs 48075897862 and 48075951425, both jobs), merged into `main` as `b8ebad4` on 2026-12-08 |

Not run: the Firefox suites, the `test:student:*` journeys of the old screens, `test:real-pool:browser`,
`test:corpus:private`, a real Jev request (tests use a fake; no paid call was made). The copy rehearsal of the
retained Bank was last run on 2026-12-07. The live site was checked from outside only (see Deployed).

## Known gaps

- Local `main` is ahead of `origin/main` and the live site (`demo-261208-rc2`), awaiting the owner's `git push` and
  optional `npm run publish:live`: `WEB-106`, `WEB-107`, `WEB-108`, `WEB-109`, `AI-105`, `OPS-107`, `AUTH-101`, `AI-106`,
  `WEB-110`, `WEB-111`, the PG 18.7 fix, and the reconciled `OPS-105` pitch pack are on local `main` only. Jev rating
  a real studio batch is REQUIRES_VERIFICATION (no paid call has been made from the studio).
- A full test takes about 15 seconds to start (owner's check, 2026-12-08). Release `demo-261208-rc2` shows a waiting
  message but does not shorten it. The new layout and formulas are not yet confirmed by the owner on the live site.
- The pool now supports 6 different full tests (Science 245 >= 240); Reading has 4 typed/fill-in/drag-and-drop questions
  (3 matching, 1 fill-in, 0 numeric) and 11 HARD questions; Math has 28 EASY questions in the pool of 392
  (CONTENT-103). The content freeze passed on 2026-12-08 at 10:00 with no further batch; the retained Bank was last
  written on 2026-12-07 at 15:55.
- Tests are random draws, not shaped 4:3:3 by level; shaping needs a migration and its own ADR (EXAM-102).
- CI has no PostgreSQL or browser job; those suites run only locally (TEST-101).
- The old student and staff screens in `apps/practice-prototype` remain only as the harness of legacy browser suites
  (WEB-105). The legacy guides and the documents that the documentation check pins are listed in
  [phase 7](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-07-after-the-pitch-retire-legacy.md) (OPS-106).
- The campaign scripts in `.local/pitch-261207` are ad-hoc and untracked; read them before use.

## Open owner decisions

None on 2026-12-10. A decision that comes up is asked, never assumed.

Approved on 2026-12-09/10 ([ADR-011](../decisions/OPEN_DECISIONS.md#adr-011--live-web-adminbao-parity-configurable-sub_admin-rbac-openrouter-free-provider-in-exam-feedback-and-waiting-room-approved-2026-12-10)):
post-pitch directions `A1–A7`, validation choices `Q1–Q3`, `ADR-011`, and reconciliation/closure of `OPS-105` (PR `#26`,
issues `#7`, `#8`, `#9` closed on 2026-12-10). The active post-pitch plan is
[post-pitch improvements](../../plans/261209-1005-post-pitch-improvements/plan.md) (Phases 1–8), tracked alongside
`docs/tasks/TASK_BACKLOG.md` and GitHub PRs in the visual [progress board](../../tools/progress-board/README.md)
(`npm run progress:build` writes gitignored `tools/progress-board/index.html`). Issue `#2` (`AI-102` historical) remains
open on GitHub; pitch issues `#7`, `#8`, `#9` and PR `#26` are closed.

In force from before: decisions D1-D7 and ADR-010 of 2026-12-06
([record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06)), the pitch recovery
decisions of 2026-12-07 ([record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-pitch-recovery-plan--2026-12-07))
(retiring legacy screens/guides/old backups and withholding the 8 held Math questions after the pitch), and the UI
upgrade / Jev rules of 2026-12-08
([record](../decisions/OPEN_DECISIONS.md#owner-decisions-student-and-admin-ui-upgrade-and-jev-in-the-ai-studio--2026-12-08)).
