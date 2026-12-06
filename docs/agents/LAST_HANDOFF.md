# Handoff: AI-102 difficulty decision engine (2026-12-06)

- Date/time and agent: 2026-12-06, 15:23-17:20 Asia/Bangkok, Claude Code (Opus 5.5), single agent, implementer.
- Task: AI-102, GitHub issue 2, pull request 11 (branch `feat/difficulty-engine` from `90cbcfc`). Status IN_PROGRESS:
  everything except the gold agreement report, which waits for the owner's labels.
- Scope: [phase 2](../../plans/261206-0405-tsa-exam-grade-generation/phase-02-difficulty-decision-engine.md) under
  decisions D2, D3, D7 and the owner's standing authority of 2026-12-06. No contract, migration or student route change.
- Files changed: `src/local/admin/difficulty-rating.mjs` (pure engine), `src/local/difficulty-store.mjs` (ratings as
  validation records, gold hiding), `scripts/difficulty-rate.mjs` (`npm run bank:rate-difficulty`),
  `src/local/admin/ai-agents.mjs` (`endpoint` provider), `src/local/admin/admin-bank.mjs`, `src/local/uni-demo.mjs`,
  `src/local/uni-demo-seed.mjs` (exports `readStock`), admin page (`apps/candidate-web/src/api/admin.ts`,
  `AdminScreen.tsx`), tests (`tests/ai/difficulty-rating.test.mjs`, `difficulty-rate-command.test.mjs`,
  `agent-endpoint.test.mjs`, `tests/integration/local/difficulty-store.test.mjs`, `difficulty-command.test.mjs`,
  fixture hook), docs (`docs/question-bank/DIFFICULTY_RUBRIC.md`, `docs/guides/ai-studio/RATER.md`,
  `docs/guides/DIFFICULTY_RATINGS.md`, codebase map, backlog, project state, this handoff,
  [backfill report](../../plans/reports/difficulty-backfill-261206-1712-retained-bank.md)).
- Bank: rehearsal on a `cp -a` copy (30 ratings) passed; then `apply` on the retained Bank wrote 978 PASS rows after
  the backup `.local/track-b-backups/before-start-MslKDW`. Private files: `.local/difficulty-ratings/`.

## Verification evidence (2026-12-06, Node.js 24.18.0, PostgreSQL 18.6)

| Command | Result |
|---|---|
| `node --test tests/ai/difficulty-rating.test.mjs tests/ai/difficulty-rate-command.test.mjs tests/ai/agent-endpoint.test.mjs` | 16 pass, 0 fail |
| `node scripts/verify-db.mjs test:bank test:admin test:local test:demo:uni test:demo:public` | 190, 20, 134, 21, 15 pass; 0 fail |
| `node scripts/verify-db.mjs test:admin test:bank` after the review fixes | 20 and 190 pass, 0 fail |
| `npm run verify` | PASS before each commit |
| `npm run verify:student` | PASS (typecheck, build, 8 tests) |
| Admin page on a demo started from the rehearsal copy (Playwright, Chromium) | rated question shows "Target MEDIUM · AI-rated HARD, high confidence" with both raters' reasons; demo stopped |
| GitHub CI on pull request 11 | both jobs green |

Tests not executed: the full `verify:db` and the browser suites (no student-facing change).
Independent review: Codex (`codex review --base main`, read-only) raised 8 findings; all were fixed in `cdfbbc4`.

## Continuation

- Owner: label `.local/difficulty-ratings/gold-labels.csv` (M1, M2 or M3; read `gold-candidates.md`), then run
  `npm run bank:rate-difficulty -- agreement --report plans/reports/difficulty-agreement-261207-gold.md`. G05 and G08
  were withheld as defective on the owner's decision; leave them unlabelled.
- Owner: decide the 4 NEEDS_OWNER questions with `npm run bank:rate-difficulty -- set --version <uuid> --level M1|M2|M3`
  (the uuids are printed by `apply`); the 7 undecided ones are in `.local/difficulty-ratings/unresolved.txt`.
- Next block: issue 3 (AI-103), prompt 2 of the
  [execution guide](../../plans/261206-0405-tsa-exam-grade-generation/execution-guide.md).
- Withheld on the owner's decision (17:16): 4 defective Math questions; served Math is now 560
  ([record](../decisions/OPEN_DECISIONS.md#owner-decision-withhold-defective-served-math-questions--2026-12-06)).
- Recovery: `rate` resumes from `ratings.jsonl`; `apply` writes only changed ratings; restore from the backup above if
  a Bank write must be undone.
