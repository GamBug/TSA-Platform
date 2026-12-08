# Pitch evidence — 2026-12-08

The measured numbers behind the lecturer pitch of Wednesday 2026-12-09 (OPS-105, phase 6, step 1). Written by Claude
Code (Opus 5.5, high effort), 2026-12-08, 13:40 Asia/Bangkok.

**How to read this page.** Every number names the command or the report it comes from. The Bank was not opened for this
page: Bank numbers are those of the [freeze report](content-campaign-261208-1318-at-freeze.md), measured on a `cp -a`
copy of the retained Bank at about 13:17 today, after the live publish. Where a number was never measured, the page
says **NOT MEASURED** instead. No question text, no gold label, no host detail. Difficulty levels are AI estimates, not
measured difficulty. E / M / H is EASY / MEDIUM / HARD; SC single choice, MC multiple choice, TF true/false group, NUM
numeric, FILL fill-in, DD drag-and-drop matching.

**Release.** `demo-261208-rc1` at commit `d67b63d` (`git tag --points-at d67b63d`, run today), published by the
owner on 2026-12-08 at 12:54 and served at https://tsa.smartnovi.tech/student/ (last line of
`.local/publish-log.jsonl`: `published`, counts Math 570, Reading 240, Science 245; recorded in the
[project state](../../docs/agents/PROJECT_STATE.md#deployed)).

## Statements the pitch makes

1. TSA-Platform is an **unofficial, non-profit** practice site for the HUST TSA test.
2. It has **no affiliation with HUST** (Hanoi University of Science and Technology).
3. **Scores are counts of correct answers** (each question 1 point, all or nothing), **not official TSA scores** and
   not a prediction of one.
4. **Difficulty levels are AI estimates, checked against 45 expert-style labels.** Those 45 labels were themselves
   written by a stronger AI model (Claude Fable 5.2) asked to judge as an expert, not by a human teacher; the stored
   levels agree with them at quadratic-weighted kappa 0.70 (table 3).
5. **The 70 new AI-written questions passed an independent AI review** (a different model from the writer), and **the
   owner has not read every one.**

**What is not built** (said plainly in the pitch):

- **Tests are not shaped 4:3:3 by level.** Every test is a random draw from the pool; shaping needs a migration and its
  own ADR (EXAM-102, [project state](../../docs/agents/PROJECT_STATE.md#known-gaps)).
- **833 older questions have no explanation** (counted 2026-12-06,
  [project state](../../docs/agents/PROJECT_STATE.md#content-retained-local-bank-localtrack-b); not re-counted at the
  freeze).
- **Accounts are guests only.** There is no student login; production authentication is out of scope
  ([project state](../../docs/agents/PROJECT_STATE.md#product)).

## 1. Stock

Source of every row: [freeze report](content-campaign-261208-1318-at-freeze.md), from `readBankSnapshot` and
`readLatestRatings` on one `cp -a` copy (copy deleted afterwards). "Outside the pool" is served minus pool.

| Measure | Math | Reading | Science | Total |
|---|---|---|---|---|
| Served questions | 570 | 240 | 245 | 1055 |
| In the one test pool ("TSA simulation taxonomy v1") | 392 | 140 | 245 | 777 |
| Served but drawn by no test | 178 | 100 | 0 | 278 |
| Served with a stored AI rating | 570 of 570 | 240 of 240 | 245 of 245 | 1055 of 1055 (100%) |
| of which two-rater decision (`ensemble`) / third-model decision (`adjudicator`) | 563 / 7 | 239 / 1 | 245 / 0 | 1047 / 8 |
| Served, rated E / M / H | 44 / 324 / 202 | 108 / 117 / 15 | 72 / 118 / 55 | 224 / 559 / 272 |
| Pool, rated E / M / H | 28 / 221 / 143 | 59 / 70 / 11 | 72 / 118 / 55 | 159 / 409 / 209 |

| Type | Served: Math / Reading / Science | Served total | Pool: Math / Reading / Science |
|---|---|---|---|
| SC | 303 / 223 / 128 | 654 | 166 / 123 / 128 |
| MC | 10 / 6 / 20 | 36 | 5 / 6 / 20 |
| TF | 114 / 7 / 67 | 188 | 78 / 7 / 67 |
| NUM | 103 / 0 / 15 | 118 | 103 / 0 / 15 |
| FILL | 17 / 1 / 7 | 25 | 17 / 1 / 7 |
| DD | 23 / 3 / 8 | 34 | 23 / 3 / 8 |

The 178 Math questions drawn by no test are 170 corpus copies of pool questions and 8 questions held back on
2026-12-07; the 100 Reading ones are filed in the other Reading taxonomy
([project state](../../docs/agents/PROJECT_STATE.md#content-retained-local-bank-localtrack-b)).

## 2. Tests

| Measure | Value | Source |
|---|---|---|
| Full test shape | Math 40 questions / 60 min, Reading 20 / 30, Science 40 / 60: 100 questions, per-section clocks, return navigation | [project state](../../docs/agents/PROJECT_STATE.md#product), ADR-009 |
| Full tests one guest can take without a repeated question | **6** (upper bound 6, 6 committed) | `node scripts/verify-simulation-capacity.mjs .local/track-b .local/pitch-261207/capacity-at-freeze`, exit 0, 2026-12-08 ([freeze report](content-campaign-261208-1318-at-freeze.md#capacity)) |
| Across those 6 tests | 600 distinct questions, 600 unique versions, 68 whole bundles, 68 unique passages | same command |
| Section that sets the limit | Science: 245 in the pool, 240 needed for six tests, 280 for a seventh | same command |
| Five full tests started in a row on a copy of the same stock (570 / 240 / 245) | 500 unique slots and questions; numeric, fill-in and drag-and-drop answers worked; 0 key leaks, 0 console errors | copy rehearsal of 2026-12-07 with `serve.mjs` in public mode ([project state](../../docs/agents/PROJECT_STATE.md#verified-baseline)) |
| A guest full test on the live site | starts with 40 slots, no answer-key field | `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load`, 2026-12-08 13:16 ([handoff](../../docs/agents/LAST_HANDOFF.md)) |
| All six question types inside one drawn full test | **NOT MEASURED** as a count. What is measured: the pool holds all six types in Math and in Science and five in Reading (no numeric), table 1; typed, fill-in and dragged answers pass in `npm run test:demo:uni:browser` | table 1; [project state](../../docs/agents/PROJECT_STATE.md#verified-baseline) |

## 3. Difficulty engine

Rubric `difficulty-rubric/1`, decision rule `difficulty-ensemble/1`: two AI raters per question, a third model
(Claude Opus) settles adjacent splits, and a stored level never blocks publication. Gold set: 45 questions, 15 per
section, labelled by Claude Fable 5.2 on the
[owner's decision of 2026-12-06](../../docs/decisions/OPEN_DECISIONS.md#owner-decision-claude-fable-labels-the-gold-set--2026-12-06);
the labels stay private.

| Compared | Questions | Exact agreement | EASY-HARD confusions | Quadratic-weighted kappa | Source |
|---|---|---|---|---|---|
| **Stored levels against the 45 gold labels** (after the 16 adjudications of 2026-12-07, 10:49) | 45 | 34 (76%) | 0 | **0.70** (0.7045) | adjudication run of 2026-12-07 (backlog card AI-102, [project state](../../docs/agents/PROJECT_STATE.md#content-retained-local-bank-localtrack-b)); no separate report |
| Target set before measuring | | | under 5% | at least 0.60 | backlog card AI-102: **met** |
| Two-rater decision against gold, before the adjudications | 43 decided | 79% | 0 | 0.73 | `npm run bank:rate-difficulty -- agreement` ([report](difficulty-agreement-261206-2203-fable-gold.md)) |
| Rater A (Claude Sonnet) alone against gold | 44 | 80% | 0 | 0.77 | same report |
| Rater B (Codex) alone against gold | 43 | 65% | 0 | 0.62 | same report |
| Rater A against rater B, whole backfill | 983 | 713 (73%) | 4 | 0.69 | `npm run bank:rate-difficulty` ([backfill report](difficulty-backfill-261206-1712-retained-bank.md)) |
| Outside rater Jev 1.14 (OpenRouter) against gold | 45 | 33 (73%) | 0 | 0.70 | [gold report](difficulty-agreement-261206-2203-fable-gold.md#additions-computed-outside-the-command) |
| Jev against the two-rater decision | 978 | 80% | 0 | 0.78 | [Jev report](jev-difficulty-rater-261206-2155.md) |
| Jev against high-confidence decisions only | 538 | 87% | 0 | 0.86 | Jev report |

Cost and speed of the outside rater: 989 questions rated, 0 failed, 2.3 minutes, $0.050
([Jev report](jev-difficulty-rater-261206-2155.md#run)). Its confidence is informative: agreement with the decision is
65% below confidence 0.4 and 99% at 0.8 and above (same report).

Limits of this evidence: the gold labels are by an AI model, not a human expert; Claude Fable belongs to the same model
family as rater A and the third rater, which can inflate their agreement; 45 questions is a small sample. A review of
the levels by lecturers is the next check being asked for.

## 4. Generation

The content campaign of 2026-12-07. Source of every row: [freeze report](content-campaign-261208-1318-at-freeze.md#batches);
the totals are sums of its seven batch rows.

| Measure | Value |
|---|---|
| Batches | 7 gap-planned batches of 10: Math 1, Reading 1, Science 5; 70 questions, all published to the test pool |
| Writer / independent reviewer | Batch A of each section: Claude Opus writes, Gemini 4 Hydrogen reviews. Science B to E: Gemini 4 Neon writes, Claude Opus reviews (owner's choice of 2026-12-07) |
| Review pass rate | 70 of 70 PASS (10 of 10 in every batch) |
| Lint findings left | 0 in every batch |
| Twins of existing questions | 0 in every batch |
| Difficulty ratings | 2 per question (Claude Sonnet and Gemini 4 Hydrogen), decision `ensemble` for all 70 |
| Types added | SC 11, MC 6, TF 14, NUM 18, FILL 9, DD 12 |

Rated levels against the plan (E / M / H; the stored level is always the raters', never the plan's):

| Section | Planned | Rated |
|---|---|---|
| Math (1 batch) | 6 / 2 / 2 | 1 / 7 / 2 |
| Reading (1 batch) | 4 / 2 / 4 | 1 / 4 / 5 |
| Science (5 batches) | 20 / 9 / 21 | 9 / 12 / 29 |
| Total | 30 / 13 / 27 | 11 / 23 / 36 |

Reading of these rows: the raters judged the new questions harder than planned: 36 HARD against 27 planned, 11 EASY
against 30 planned.

Effect on the test pool (before = today's pool without the 70 campaign questions, freeze report): Science 195 to 245
questions; Science NUM / FILL / DD 0 / 0 / 0 to 15 / 7 / 8; Reading HARD 6 to 11; Reading FILL + DD 0 to 4.

Thinking-demand checks, from trial batches on copies on 2026-12-06 (not published;
[report](thinking-quality-261206-1955-real-batches.md)):

| Trial batch | Minutes | Kept | Rated HARD | Paragraph-citing stems | DETAIL questions | Lint left |
|---|---|---|---|---|---|---|
| Earlier AI Reading batch, before the lint (reference) | | | 0 of 17 | 8 of 10 | 6 of 10 | |
| Reading A (Claude Opus / Gemini 4 Hydrogen) | 13.3 | 10 of 10 (review 10 PASS) | 4 | 0 | 2 | none |
| Reading B (Gemini 4 Hydrogen / Claude Sonnet) | 22.1 | 9 of 10 (1 dropped at review) | 4 | 0 | 2 | SKILL_MIX |

The Math (11.2 minutes) and Science (14.6 minutes) trial batches, written by Claude Opus and reviewed by Codex, kept
10 of 10 each with review PASS and matched their plan on every type and level by the writer's labels; their ratings
were not decided because Codex reached its usage limit (same report).

The writing time of the seven campaign batches is **NOT RECORDED** in a report.

## 5. Engineering

The release gate ran on 2026-12-07 on `1719bb3`. `git diff --name-only 1df415e origin/main` (run today) lists only
files under `docs/` and `plans/`, so the code, contracts and migrations of the release `d67b63d` and of today's
`main` are those the gate tested. Source of the gate rows:
[project state, verified baseline](../../docs/agents/PROJECT_STATE.md#verified-baseline) (Node.js 24.18.0,
PostgreSQL 18.6).

| Check | Result |
|---|---|
| `npm run verify` (same as the `verify` CI job) | PASS, 18.9 s, documentation check 0 errors |
| `npm run verify:student` (the `student-web` CI job) | PASS, 5.4 s, 8 tests |
| `npm run verify:db` | PASS, 28 PostgreSQL suites, 829 tests, 0 failures, 9 min 31 s |
| `npm run test:admin` | PASS, 24 tests, 0 failures |
| `npm run test:demo:public` | PASS, 15 tests, 0 failures (staff and legacy routes 404) |
| `npm run test:demo:uni:browser` | PASS, 67.3 s (typed, fill-in, dragged answers; reload returns to the same question; no console error at 1280 and 360 px) |
| `npm run test:student-web:browser` | PASS, 78.4 s (desktop, mobile, 360 px) |
| GitHub CI | PASS on `main` at `1df415e`, both jobs |
| Live `/healthz` | 200 `{"ok":true}`, 2026-12-08 13:16 ([handoff](../../docs/agents/LAST_HANDOFF.md)) |
| Live `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` | exit 0, 17 checks PASS: a guest full test starts, no key field, staff paths 404; 2026-12-08 13:16 (handoff) |
| `npm run verify` on this branch, today | recorded in the handoff of this session |

Time to start a test: **NOT MEASURED** on the current release by itself. Related numbers: the live check's p95 over all
its requests was 8203 ms (handoff, 2026-12-08, no load); the [runbook](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md)
records a first start after a restart of about 7 s on the older release `demo-261119-rc3`. Start one full test before
the pitch so the pool is warm.

Not run: the Firefox suites, the journeys of the old screens, `test:real-pool:browser`, `test:corpus:private`, and
any load test on the current live release. CI has no PostgreSQL or browser job (TEST-101); those suites run only on the
owner's machine.

## 6. Limits

| Limit | Measured value | Source |
|---|---|---|
| Tests not shaped 4:3:3 by level | random draws from the pool | EXAM-102, [project state](../../docs/agents/PROJECT_STATE.md#known-gaps) |
| Older questions without an explanation | 833 served questions | [project state](../../docs/agents/PROJECT_STATE.md#content-retained-local-bank-localtrack-b), counted 2026-12-06 |
| Accounts | guests only, no student login | [project state](../../docs/agents/PROJECT_STATE.md#product) |
| Reading, hard questions | 11 HARD of 140 in the pool | [freeze report](content-campaign-261208-1318-at-freeze.md#what-stayed-short-and-why) |
| Reading, typed and dragged questions | 4 in the pool (1 fill-in, 3 drag-and-drop, 0 numeric) | freeze report |
| Math, easy questions | 28 EASY of 392 in the pool | freeze report |
| Why those stayed short | the second Reading batch and the Math EASY batch were not run before the 10:00 freeze | freeze report |
| Capacity | 6 full tests per guest without a repeat; a seventh needs 35 more Science questions | freeze report |
| Served questions no test draws | 278 (Math 178, Reading 100) | table 1 |
| Math questions withheld for a doubtful key | 4 (owner's decision of 2026-12-06) | [record](../../docs/decisions/OPEN_DECISIONS.md#owner-decision-withhold-defective-served-math-questions--2026-12-06) |
| Who checked the new questions | an independent AI reviewer, lint and two AI raters; the owner has not read every one | freeze report; phase 3 risks |
| Difficulty validity | AI estimates; checked against 45 AI-written expert-style labels only | table 3 |
| Corpus | collected from public sources, non-profit use; rights attested by the owner on 2026-11-11 | [project state](../../docs/agents/PROJECT_STATE.md#content-retained-local-bank-localtrack-b) |
| Owner's own check of the live site on phone and laptop | **not yet reported** at 13:30 | [handoff](../../docs/agents/LAST_HANDOFF.md) |
