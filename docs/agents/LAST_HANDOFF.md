# Handoff — readable formulas in the admin question list and student matching controls

- Date/time and agent identity/role: 2026-12-08, 21:13–21:55 Asia/Bangkok. Antigravity, model Gemini 4 Hydrogen (highest reasoning setting).
- Task ID / status / accountable implementer: `WEB-104` and `WEB-107` DONE on branch `fix/readable-formulas-261208` (pull request 30, awaiting review); Antigravity session.
- Scope and exclusions: render formulas in the admin "All questions" list previews (`AdminScreen.tsx`, `admin-bank.mjs`) and in student interaction labels (`Interactions.tsx`, `ResultView.tsx`, `ContentBlocks.tsx`, `plain-math.ts`) with unit and browser test coverage. Excluded: modifying `.local/track-b`, editing questions/versions/answer keys, changing `packages/contracts`, `db/migrations`, or HTTP routes, making paid LLM calls, or merging pull request 30.
- Starting repository state: `main` at `791af0c` (synced with `origin/main`). Untracked `plans/reports/lecturer-qa-drill-261208-1358.md` and the running local demo on port 4180 (PID 712676 / postgres PID 712784) were left untouched.
- Current Git reference: branch `fix/readable-formulas-261208`, commits `47dbfd5` (admin list preview rendering), `da726c7` (student interaction labels and matching review), `7b07693` (rehearsal fixture and browser suites), and this handoff commit, pushed to `origin/fix/readable-formulas-261208` with open pull request 30 into `main`.
- Files changed:
  - Admin preview rendering: `src/local/admin/admin-bank.mjs`, `apps/candidate-web/src/screens/AdminScreen.tsx`, `apps/candidate-web/src/index.css`, `tests/integration/local/admin-page.test.mjs`.
  - Student interaction & review rendering: `apps/candidate-web/src/content/plain-math.ts` (new), `apps/candidate-web/src/content/ContentBlocks.tsx`, `apps/candidate-web/src/attempt/Interactions.tsx`, `apps/candidate-web/src/screens/ResultView.tsx`, `apps/candidate-web/test/plain-math.test.mjs` (new).
  - Rehearsal fixture and browser suites: `scripts/uni-demo-rehearsal-source.mjs`, `scripts/verify-student-web-browser.mjs`, `scripts/verify-uni-demo-browser.mjs`.
  - Records: `docs/tasks/TASK_BACKLOG.md`, `docs/agents/LAST_HANDOFF.md`.
- Decisions: none required (`packages/contracts`, `db/migrations`, HTTP routes, and Bank data unchanged).
- Implementation or documentation outcome:
  - `questionPreview` in `admin-bank.mjs` wraps `math` blocks in `$...$` and avoids splitting `$...$` or `\italic{...}` across the 220-character limit while leaving search on `item.preview` unchanged; `AdminScreen.tsx` renders previews via `TextWithMath` inside memoized `QuestionListRow` items with `line-clamp-2` and `leading-[1.5]`, and `index.css` keeps inline math inline inside `[data-testid="admin-question-preview"]` so narrow screens do not clip vector arrows or italic swashes.
  - `plainMathText` / `texToPlainText` (`plain-math.ts`) convert common TeX commands, fractions, roots, scripts, vectors, angles, functions, and Greek/math symbols into Unicode plain text without `$` or backslash commands for native `<select>` options and `aria-label` strings (`MatchingControl`, `TrueFalseControl`, `NumericControl`, `ClozeControl`, `plainCaption`, `plainText`). `MatchingControl` rows, cards, assigned drop buttons, `NumericControl` labels, `ClozeControl` field labels, and `ResultView` matching summary labels render with `TextWithMath`.
  - Measured on a `cp -a` copy of `.local/track-b` before any change (unchanged afterwards): 4 of 1,055 served questions (`Q-A6F26E87`, `Q-231AD97C`, `Q-240C38E6`, `Q-08D335A6`, all `MATCHING`, 14 unique labels) carry TeX in labels; across all 1,526 Bank versions, 53 previews previously split `$...$` at 220 characters (0 remain; 3,486 preview formulas KaTeX-checked with 0 errors).

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run verify` | Node.js 24.18.0, 2026-12-08 | PASS (19s–22s across pre-commit runs): `typecheck`, `build`, `test:built` 2/2, `test:consumers` 12/12, `test` 239/239, `test:b0` 112/112, `test:offline` 191/191, `test:docs` 13/13, `contracts:check`, `contracts:consumer-check`, `docs:check` 0 errors | no PostgreSQL or browser checks |
| `npm run verify:student` | Node.js 24.18.0, Vite 8.3.8, 2026-12-08 | PASS: typecheck 0 errors, build 419ms (`index-DRXcthoV.js` 691.89 kB), `test:student-web` 19/19 across 5 suites | SSR unit tests |
| `npm run test:admin` | PostgreSQL 18.6, 2026-12-08 | PASS (19s): 40/40 | synthetic fixtures |
| `npm run test:demo:uni:browser` | Chromium (snap), PostgreSQL 18.6, 2026-12-08 | PASS (1m15s): matching select/cards/rows/drops, admin DRAFT & page 1 previews, `\vec u` search, 2-line clamp, `cleanup: { orphans: [], leftovers: [], listening: false }` | synthetic rehearsal Bank |
| `npm run test:student-web:browser` | Chromium (snap), Playwright, PostgreSQL 18.6, 2026-12-08 | PASS (1m40s): 2 numeric, 9 cloze, 10 matching answered (drag & tap), `ResultView` review checked, 0 horizontal overflow | synthetic rehearsal Bank |
| `npm run test:student-web:public` | Chromium (snap), Playwright, TLS proxy, 2026-12-08 | PASS (1m25s): 1280x800, 768x1024, 360x740; tap-card-then-row matching, full test 6/100, view-only admin | synthetic rehearsal Bank |
| `npm run test:demo:uni` and `npm run test:demo:public` | PostgreSQL 18.6, 2026-12-08 | PASS: 21/21 (31s) and 15/15 (30s) | synthetic rehearsal Bank |
| Before/after Bank copy check & screenshots | `cp -a` copy of `.local/track-b` in mode-700 temp folder, Chromium, 1280 & 360 px, 2026-12-08 | Page-2 switch rendered 50 rows (152 formulas) in 193 ms, 0 leaks, 0 px overflow; `Q-231AD97C` and `\vec u` previews verified; screenshots saved under `.local/readable-formulas-261208/` | local screenshots only, not committed |

Tests not executed: full `npm run verify:db` (28 suites), Firefox browser suites, `test:real-pool:browser`, `test:corpus:private`.
Independent review: NOT PERFORMED (pending separate Claude Code session review of pull request 30).

## Continuation

- Known issues / blockers: none; pull request 30 is open for review before merging into `main`.
- Remaining work: independent Claude Code review of pull request 30, merge into `main` after review passes, and update `docs/agents/PROJECT_STATE.md` when merged/published if desired.
- Recommended next action: have a separate Claude Code session (Opus, high effort) review pull request 30 (`fix/readable-formulas-261208` -> `main`).
- Ownership transfer: all files released.
- State updates: `docs/tasks/TASK_BACKLOG.md` (`WEB-104`, `WEB-107` set to DONE) and `docs/agents/LAST_HANDOFF.md` updated by this session.
- Recovery notes: branch `fix/readable-formulas-261208` is pushed to `origin` with pull request 30 open; before/after screenshots remain locally in `.local/readable-formulas-261208/`.
