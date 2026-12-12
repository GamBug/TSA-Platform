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
| Public site https://tsa.smartnovi.tech/student/ serves release `demo-261210-rc3` (commit `48a467d`: Phases 1–8 as in rc2, plus `CONTENT-105` 725 Vietnamese explanations applied to the retained Bank and published, and the backfill pipeline resilience/twin-confirmation fixes `a2e548b`); deployed on 2026-12-11 at 01:41 | VERIFIED 2026-12-11: `/healthz` 200; `verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` all 17 checks passed (`p50 156 ms`, `p95 12.5 s`, 0 5xx); publish log `.local/publish-log.jsonl` result `published` for `demo-261210-rc3` | VPS `current -> /opt/tsa-platform/releases/demo-261210-rc3`; published Bank counts Math 562, Reading 240, Science 245; Git tag `demo-261210-rc3` (local). Rollback target is `demo-261210-rc2` |
| The live Bank is the frozen retained Bank (it includes the 2026-11-29 re-filing and duplicate removal); the live credit line is Vietnamese | VERIFIED 2026-12-08 for the credit (`/local/demo-notice`, `contentMode` `PUBLISHED`); Bank counts RECORDED by the publish command | owner's phone and laptop check passed on 2026-12-08: typed-number question seen, fill-in and drag-and-drop saved, reload kept the answer, submission showed the correct count and the credit line |
| Live admin is writable: release `demo-261212-rc1` (merge `e062ee3`) published on 2026-12-12 at about 10:40 with `DEMO_LIVE_ADMIN_ENABLED=true`, the OpenRouter Free key and a non-default `AdminBao` password in `/etc/tsa/demo.env`; opens at `/student/?page=admin` | VERIFIED 2026-12-12: `/healthz` 200; `verify-public-live.mjs --skip-load` all checks passed; the owner signed in and saw the same tabs as the PC (no Live site tab), the free AI studio, the red publish notice and the health strip. The Bank went live with Science 255 (was 245). A real free-AI studio reply on the server is REQUIRES_VERIFICATION | `OPS-112`; rollback: `DEMO_LIVE_ADMIN_ENABLED=false` and restart |
| Server access | The owner runs every server command; agents have no SSH access | [runbook](../guides/PUBLIC_DEMO_RUNBOOK.md) |

One-action publish (OPS-104) VERIFIED locally on 2026-12-06: `npm run publish:live` checks a Bank snapshot before it
publishes; an open and a closed copy each matched the served stock and the mixed-simulation smoke check passed over
local HTTPS. The owner's dry run against the server passed on 2026-12-08 (GitHub issue 8) and the real publish
followed. The `--rollback` flag publishes and rolls back only if the final checks fail; it is not a restore command.

## Content (retained local Bank, `.local/track-b`)

Measured at the 2026-12-08 content freeze on a `cp -a` copy ([report](../../plans/reports/content-campaign-261208-1318-at-freeze.md)), and re-verified on a fresh `cp -a` copy on 2026-12-10 after withholding the 8 held Math questions (`CONTENT-104`, backup `pre-content-104-261210`); the retained Bank was last written on 2026-12-10.

| | Math | Reading | Science | Total |
|---|---|---|---|---|
| Served questions | 562 | 240 | 245 | 1047 |
| In the one test pool ("TSA simulation taxonomy v1") | 392 | 140 | 245 | 777 |
| Served outside the pool, drawn by no test | 170 | 100 | 0 | 270 |
| Pool, rated EASY / MEDIUM / HARD | 28 / 221 / 143 | 59 / 70 / 11 | 72 / 118 / 55 | 159 / 409 / 209 |
| Pool, typed, fill-in or drag-and-drop questions | 143 | 4 | 30 | 177 |
| Full tests of stock (40 / 20 / 40 per test) | 9 | 7 | 6 | 6 |

- Full tests without a repeated question VERIFIED 2026-12-07, 2026-12-08, and 2026-12-10 (after `CONTENT-104`): `scripts/verify-simulation-capacity.mjs` committed 6
  full tests for one guest on a `cp -a` copy (`deliverable` Math 392, Reading 140, Science 245; `upperBound` 6;
  600 distinct questions, 600 unique versions, 68 whole bundles, 68 unique passages; CONTENT-103 target met).
- The 170 Math questions outside the pool are corpus copies of pool questions (kept served per owner decision of
  2026-12-07). The 8 held-back Math questions were withheld on 2026-12-10 (`CONTENT-104`, backup `pre-content-104-261210`).
  18 others were moved into the pool on 2026-12-07 (backup `before-start-sLZc86`). The 100 Reading questions outside the
  pool are filed in the other Reading taxonomy.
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
  100 of 1,047 served questions (0 in the test pool; counted 2026-12-11 after `CONTENT-105`) still carry the source-capture placeholder explanation: all are factory-imported Reading passage questions outside the pool whose reviewed explanations are preserved NEEDS_OWNER in `.local/explanation-backfill/state.json` (`CONTENT-106`, closed on 2026-12-11: the owner leaves them as they are). Corpus rights are owner-attested (2026-11-11).

## Verified baseline

Commands run on 2026-12-10 on local `main` (Phases 1–8, including `EXAM-102` ADR-012 + migration `037_difficulty_shaped_assembly.sql` + 4:3:3 shaping, `CONTENT-105` resumable explanation backfill pipeline & copy rehearsal, and `OPS-108` Phase 7 bundle splitting, PG speedups/pool tuning, benchmark, static waiting room, active-device gate; Node.js 24.18.0, PostgreSQL 18.7 at `PG_BIN=/usr/lib/postgresql/18/bin`), and re-verified 2026-12-11 on `main` at `48a467d` for the `CONTENT-105` campaign (`npm run verify` PASS, `test:bank` 190/190, `test:local` 164/164, `test:question-change` 4/4, explanation-backfill unit 4/4 and PG integration 2/2, copy rehearsal and retained apply of 725 explanations with stock and all 1,047 answer keys unchanged, publish dry-run PASS and live `demo-261210-rc3` 17/17):

| Gate | Result |
|---|---|
| `npm run verify` (identical to the `verify` CI job; run 2026-12-10 on `main`) | PASS (`npm test`, `test:built`, `test:consumers`, `test:b0`, `test:offline` including `difficulty-shaping` 5/5 & `explanation-backfill` 3/3, `test:docs`, `test:progress-board`, `contracts:check`, `contracts:consumer-check`, `docs:check` 0 errors) |
| `npm run verify:student` (run 2026-12-10 on `main`) | PASS (typecheck, `vite build` with `251.77 kB` initial JS and `0` `>500 kB` warnings, 26/26 unit tests) |
| `node --test tests/ai/capacity-gate.test.mjs` (run 2026-12-10 on `main`) | PASS (2/2 tests, `waiting-room.html` `2,636 bytes`) |
| `npm run progress:build` (run 2026-12-10 on `main`) | PASS (`tools/progress-board/index.html` built cleanly, SVG rendered) |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db` (28 PostgreSQL suites; run 2026-12-10 on `main`, PG 18.7) | PASS (28/28 suites green including `test:assembly` 86/86 with ADR-012 / migration `037`, `test:bank` 190/190, `test:local` 163/163 with `explanation-backfill`, `test:demo:uni` 21/21, `test:demo:public` 18/18) |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` (run 2026-12-10 on `main`) | PASS (cards, guest start, mixed v4 40/40, full simulation 6/100, admin tabs, feedback inbox, AI Studio, Live site tab; `cleanup.listening: false`) |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:browser` (run 2026-12-10 on `main`) | PASS (desktop + mobile 40/40 + 6/100, `submit-cancel` check, reload restore, in-exam feedback, 100-item review, local history) |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:public` (run 2026-12-10 on `main`) | PASS (`1280`/`768`/`360`, general feedback, view-only `AdminBao`, static `/waiting-room.html` check) |
| Shaped 6-full-test verification on `cp -a` Bank copy (run 2026-12-10) | PASS (migration `037` applied on copy; 6 full tests committed, 600 unique questions; Test 1 Math `16/12/12`, Reading `8/7/5`, Science `16/12/12`; Test 2 Science `16/12/12`; per-section unshaped fallback on remaining tests) |
| `scripts/benchmark-capacity.mjs` (local `cp -a` Bank copy, `--levels 5,10,20,35,50`) | PASS (`50/50` zero-error after `examPool max: 16` / `identityPool max: 8`; `recommendedMaxActiveDevices: 32`) |
| GitHub CI (`verify` + `verify-db`, `TEST-101`) | PASS (2 consecutive green runs on `main`: `4847569` at `82342b0` in `14m27s` and `4848926` at `82d09f4` in `17m57s`, 28/28 PG suites) |

Not run: `test:real-pool:browser`,
`test:corpus:private`, a real Jev request (tests use a fake; no paid call was made). The live site was checked from outside only (see Deployed).

Re-verified 2026-12-11 after the legacy removal (Node.js 24.18.0, PostgreSQL 18, disposable clusters): `npm run verify`, `verify:student`, `verify:db` 28/28, `test:factory:reading`, `test:factory:generic`, `test:factory:manual:transport`, `test:topics`, `test:staff:review`, `test:student-web:browser`, `test:student-web:public`, `test:demo:uni:browser` all passed
(`verify:db`: `test:bank` 188, `test:local` 164, `test:student` 74).

## Known gaps

- The live site (`demo-261210-rc3` at `48a467d` on https://tsa.smartnovi.tech/student/) now serves all Phases 1–8 improvements plus the `CONTENT-105` explanation backfill (`WEB-106`–`WEB-111`, `AUTH-101`, `AI-105`–`AI-106`, `OPS-107`–`OPS-108`, `AI-101`, `OPS-103`, `CONTENT-104`, `CONTENT-105`, `TEST-101`, `EXAM-102` 4:3:3 shaping, `DEMO_MAX_ACTIVE_DEVICES=32`, `/waiting-room.html`, and the `251.77 kB` split student bundle). Jev rating a real studio batch remains REQUIRES_VERIFICATION; an off-peak live capacity benchmark (`node scripts/benchmark-capacity.mjs --origin https://tsa.smartnovi.tech`) can be run whenever desired.
- The pool now supports 6 different full tests (Science 245 >= 240); Reading has 4 typed/fill-in/drag-and-drop questions
  (3 matching, 1 fill-in, 0 numeric) and 11 HARD questions; Math has 28 EASY questions in the pool of 392
  (CONTENT-103). The 8 held corpus Math questions were withheld on 2026-12-10 (`CONTENT-104`); the live VPS Bank
  still reflects the 2026-12-08 `demo-261208-rc2` release until the owner runs `npm run publish:live`.
- Tests now shape to 4:3:3 (`EASY:MEDIUM:HARD`) per section when stock allows (`EXAM-102`, `ADR-012`, `037_difficulty_shaped_assembly.sql`, `DEMO_SHAPED_TESTS` default `true`), automatically falling back to unshaped draws per section once remaining unseen EASY/HARD stock drops below 4:3:3.
- 100 served questions (0 in the test pool) still carry the placeholder explanation: factory-imported Reading passage copies outside the pool. Their reviewed explanations wait in `.local/explanation-backfill/state.json`; the owner decided on 2026-12-11 to leave them as they are (`CONTENT-106` closed). Moving these questions into the test pool would need this solved first.
- The old student and staff screens, their journeys and the legacy documents are removed (`WEB-105`, `OPS-106`,
  2026-12-11) and merged into `main` by pull request 31 (`7fbad30`); they are in Git history at `a85ab42`. The live site
  is unchanged until the owner publishes. No manual accessibility check of the student app has been executed.

## Open owner decisions

None on 2026-12-11. A decision that comes up is asked, never assumed. The owner's answers of 2026-12-11 (roomier admin
page, live admin parity on OpenRouter Free, publish notice, live-publish tags, health strip, change history) are
recorded in [decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11);
the [plan](../../plans/261211-1233-roomy-admin-and-live-admin/plan.md) (cards `WEB-112`, `OPS-109`, `WEB-113`,
`AI-107`, `CONTENT-107`, `OPS-110`, `OPS-111`, `OPS-112`) has phases 1–5 implemented and merged into `main` (pull
requests 34 to 37), none of it published yet. The live-writable admin is proven end to end in a browser on a Bank copy
([parity report](../../plans/reports/live-admin-parity-261211-1741.md)); every live publish there waits for an important
notice and one checkbox, and is tagged so the PC can recheck it (`CONTENT-107`). Phase 6 (`OPS-110`, `OPS-111`) is
implemented on `feat/live-health-and-history` (health strip, owner-only change history with undo; commits `8827714`,
`968b1af`), not yet pushed or merged. The live admin is still view-only on
the server until the owner's phase 7 switch-on (`OPS-112`).

VERIFIED 2026-12-11 ([report](../../plans/reports/openrouter-free-real-261211-2022.md)): with the owner's free key on
Bank copies, OpenRouter Free wrote and reviewed Math, Reading and Science batches at cost 0; all pinned and default
requests that answered were served by Muse Ember. OpenRouter also limits free requests per account and day, so the
studio's "calls left" can be higher than what OpenRouter accepts.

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
