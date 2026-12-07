# Handoff — post-Science capacity verification and 2026-12-07 campaign records

- Date/time and agent identity/role: 2026-12-07, 15:58-16:10 Asia/Bangkok. Antigravity (model Gemini 4 Hydrogen,
  XHigh reasoning), coordinator and documenter on `docs/science-campaign-261207` in the main checkout. No subagent used.
- Task ID / status / accountable implementer: owner's request of 2026-12-07 (measure capacity after the Science
  batches; record the 10:46 owner choice, 10:49 promotion and adjudications, subsequent Science batches and capacity;
  verify, commit, push, open PR without merging, comment on issue 9). `AI-102` DONE 2026-12-07; `CONTENT-103`
  IN_PROGRESS (Must target of 6 full tests met). Accountable session: this session.
- Scope and exclusions: read-only capacity check (`verify-simulation-capacity.mjs`) and snapshot counts on a `cp -a` copy
  of `.local/track-b`; update `OPEN_DECISIONS.md`, `PROJECT_STATE.md`, `TASK_BACKLOG.md` and `LAST_HANDOFF.md` while
  keeping the 4 existing uncommitted doc edits (including `phase-07-after-the-pitch-retire-legacy.md`); run
  `npm run verify`, commit, push, open PR, comment on issue 9. Excluded: writes to `.local/track-b`, server commands,
  generating or editing questions, merging the PR.
- Starting repository state: branch `docs/science-campaign-261207` at `1df415e` (equal to `main`), with 4 uncommitted
  doc edits from the 10:43 owner answers (`docs/agents/PROJECT_STATE.md`, `docs/decisions/OPEN_DECISIONS.md`,
  `docs/tasks/TASK_BACKLOG.md`, `plans/261207-0302-pitch-recovery-and-cleanup/phase-07-after-the-pitch-retire-legacy.md`).
- Current Git reference: branch `docs/science-campaign-261207` based on `main` (`1df415e`), committed and pushed with an
  open pull request against `main` (not merged).
- Files changed:
  - Decisions: `docs/decisions/OPEN_DECISIONS.md` (kept 10:43 items 5-7; added 10:46 Science pairing as item 8)
  - State, backlog and handoff: `docs/agents/PROJECT_STATE.md`, `docs/tasks/TASK_BACKLOG.md`,
    `docs/agents/LAST_HANDOFF.md`
  - Preserved uncommitted plan update: `plans/261207-0302-pitch-recovery-and-cleanup/phase-07-after-the-pitch-retire-legacy.md`
- Decisions: recorded the owner's 2026-12-07 10:46 choice ("Gemini 4 Neon writes, Claude Opus reviews" for Science)
  under the 2026-12-07 record in `docs/decisions/OPEN_DECISIONS.md`, preserving the 10:43 items 5-7. No agent
  architecture decision was taken.
- Implementation or documentation outcome:
  - Retained Bank closed at 15:55 (`postmaster.pid` absent): 1055 served questions (Math 570, Reading 240, Science 245),
    777 in the one test pool ("TSA simulation taxonomy v1": Math 392, Reading 140, Science 245), 278 outside the pool
    (Math 178, Reading 100, Science 0).
  - `AI-102` closed: at 10:49, after promoting the first 30 reviewed campaign questions (`GPT-MATH-261207-A`,
    `GPT-READING-261207-A`, `GPT-SCIENCE-261207-A`; Claude Opus writer, Gemini 4 Hydrogen reviewer; backup
    `pre-promotion-261207`), 16 blind adjudications by Claude Opus (`claude-opus-5-5`, decision source `adjudicator`,
    backup `before-start-fEUkz3`) were applied (`1015 of 1015` served rated: EASY 217, MEDIUM 549, HARD 249; 34 of 45
    gold labels exact, 0 EASY-HARD, quadratic-weighted kappa `0.7045` / `0.70`).
  - Science campaign batches promoted since 10:49 under the 10:46 pairing (Gemini 4 Neon writer, Claude Opus reviewer;
    raters Claude Sonnet and Gemini 4 Hydrogen medium; all lint 0, twins 0, review PASS): `GPT-SCIENCE-261207-B`
    (11:16, backup `pre-science-B-261207`, EASY 3 / MEDIUM 1 / HARD 6; logged in
    `.local/pitch-261207/retained-promotion-261207.log`), plus `GPT-SCIENCE-261207-C` (15:01, `pre-science-C-261207`,
    1 / 3 / 6), `GPT-SCIENCE-261207-D` (15:27, `pre-science-D-261207`, 0 / 5 / 5) and `GPT-SCIENCE-261207-E` (15:55,
    `pre-science-E-261207`, 3 / 1 / 6) verified in the retained studio session `278ce882-8f95-40fd-bf10-2d8c731f7894`
    and on the `cp -a` Bank copy.
  - All 1055 served questions carry a stored `PASS` `DIFFICULTY_RATING` (`ensemble` 1047, `adjudicator` 8; EASY 224,
    MEDIUM 559, HARD 272). Pool rated levels: Math 28 / 221 / 143, Reading 59 / 70 / 11, Science 72 / 118 / 55. Pool
    typed, fill-in or drag-and-drop stock: Math 143 (103 numeric, 17 fill-in, 23 matching), Reading 4 (1 fill-in,
    3 matching), Science 30 (15 numeric, 7 fill-in, 8 matching) — 177 total.
  - Full-simulation capacity reached **6** full tests without repeats (`upperBound: 6`, `committedForms: 6`,
    `uniqueQuestions: 600`, `uniqueVersions: 600`, `wholeBundles: 68`, `uniquePassages: 68`).

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `node scripts/verify-simulation-capacity.mjs .local/track-b .local/pitch-261207/capacity-after-science` | Node.js 24.18.0, PostgreSQL 18.6, 2026-12-07 | exit 0; `deliverable` Math 392, Reading 140, Science 245; `upperBound: 6`; `committedForms: 6`, `uniqueQuestions: 600`, `uniqueVersions: 600`, `wholeBundles: 68`, `uniquePassages: 68` | one guest, one run on a `cp -a` copy (`run-xciyHZ`) |
| Read-only `readBankSnapshot`, `readLatestRatings` and `seedUniDemoOfferings` inspection | Node.js 24.18.0, PostgreSQL 18.6, 2026-12-07, on `.local/pitch-261207/capacity-after-science/run-xciyHZ/bank` | served 1055 (570 / 240 / 245), pool 777 (392 / 140 / 245), outside pool 278 (178 / 100 / 0); 1055 of 1055 rated (`ensemble` 1047, `adjudicator` 8); all 7 `261207` batches (10 each) verified published & rated | inspected on the `cp -a` copy created by the capacity run |
| `npm run verify` | Node.js 24.18.0, 2026-12-07, final tree before commit | exit 0; `docs:check` 0 errors | offline + contract + doc suites only |
| `pgrep -af 'postgres.*TSA-Platform\|start-uni-demo\|track-b\.mjs'` and `ls .local/track-b/postmaster.pid` | 2026-12-07 | no TSA demo or local PostgreSQL running; `postmaster.pid` absent | local check only |

Tests not executed: `npm run verify:db`, `npm run verify:student`, `npm run test:admin`, `npm run test:demo:uni:browser`,
`npm run test:student-web:browser`, Firefox suites, `test:real-pool:browser`, `test:corpus:private`, and every
server-side check — reason: this session made documentation updates only and changed no runtime, schema or UI code
(latest full suite pass: 2026-12-07 at `f59b541`).
Independent review: NOT PERFORMED (documentation-only update; pull request opened unmerged for owner/CI review).

## Continuation

- Known issues / blockers: the live site still serves release `demo-261125-rc1` (`OPS-102` scheduled for Tuesday
  2026-12-08, 13:00-16:00); the owner's dry run (`npm run publish:live -- --dry-run`) has not yet run; Math EASY
  stock in the pool is 28 of 392 and Reading has 11 HARD and 0 numeric questions (optional `Should` batches before the
  Tuesday 10:00 freeze); the phase 2/3 campaign reports in `plans/reports/` have not yet been written.
- Remaining work: merge the `docs/science-campaign-261207` pull request once CI passes; optionally run Reading/Math
  `Should` batches before Tuesday 2026-12-08 10:00 content freeze and write the freeze report in `plans/reports/`
  (`CONTENT-103`, phase 3); run `npm run test:demo:uni:browser` on a copy of the frozen Bank; owner dry run and live
  release gate/publish (phase 5); pitch pack and timed rehearsals (phase 6); legacy retirement after the pitch
  (phase 7).
- Recommended next action: review and merge the `docs/science-campaign-261207` pull request, then continue phase 3
  (optional Reading/Math batches if desired before Tuesday 10:00, freeze report, and browser smoke check) and phase 5
  release preparation. Recommended agent: Claude Code, Opus 5.5 (`high` effort; fallback Claude Fable 5.2 in Claude
  Code, or Antigravity Gemini 4 Hydrogen for studio reviews / optional writing; Codex is excluded before the pitch per
  owner decision of 2026-12-07). Reason: phase 3/5 require running local PostgreSQL/browser release gates and studio
  promotion/backup scripts carefully. No separate reviewer agent is proposed for the doc PR; if phase 3/5 touches code,
  propose an independent Claude Opus/Fable read-only session to review the diff. Prompt: "Check if optional Reading/Math
  batches are wanted before the Tuesday 10:00 freeze, write the freeze report in plans/reports/ with exact counts and
  verify npm run test:demo:uni:browser on a cp -a copy, then prepare phase 5 release gate."
- Ownership transfer: nothing reserved; `.local/pitch-261207` holds the campaign sessions, backups and
  `capacity-after-science` witness (`run-xciyHZ/witness.json`).
- State updates: `docs/decisions/OPEN_DECISIONS.md`, `docs/agents/PROJECT_STATE.md`, `docs/tasks/TASK_BACKLOG.md` and
  this handoff updated; checkpoint numbers posted on GitHub issue 9.
- Recovery notes: `.local/track-b` is closed (`postmaster.pid` absent) and untouched since `15:55` (physical backups
  `pre-promotion-261207` and `pre-science-B-261207` through `pre-science-E-261207`). Do not delete `.local/pitch-261207`
  before phase 4 is finished.
