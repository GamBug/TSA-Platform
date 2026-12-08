# Handoff — WEB-108 Viewport-locked admin workbench and UI cleanup

- Date/time and agent identity/role: 2026-12-08, about 22:44–23:05 Asia/Bangkok. Antigravity, Gemini 4 Hydrogen,
  implementer.
- Task ID / status / accountable implementer: `WEB-108` DONE on `main` (owner request with screenshots on 2026-12-08).
- Scope and exclusions: `apps/candidate-web` admin UI (`App.tsx`, `index.css`, `src/admin/*`, `src/screens/AdminScreen.tsx`,
  `AiStudio.tsx`, `CoveragePanel.tsx`, `PublishLivePanel.tsx`, `test/admin-helpers.test.mjs`) and
  `scripts/verify-uni-demo-browser.mjs`. Excluded: student exam flows, contracts, migrations, server routes, `.local/track-b`,
  live server deployment, pushing.
- Starting repository state: `main` at `4bcc049` (equal to `origin/main`, tag `demo-261208-rc3`), clean working tree.
  Pre-existing background process on loopback port `4180`/`5435` left untouched.
- Current Git reference: `main` at commits `4d74560` (implementation + unit test) and `89e4920` (browser layout
  assertions), plus the docs commit for this handoff and backlog entry.
- Files changed:
  - Admin shell and workbench: `apps/candidate-web/src/App.tsx`, `apps/candidate-web/src/index.css`,
    `apps/candidate-web/src/screens/AdminScreen.tsx`, `apps/candidate-web/src/screens/AiStudio.tsx`,
    `apps/candidate-web/src/screens/CoveragePanel.tsx`, `apps/candidate-web/src/screens/PublishLivePanel.tsx`.
  - Admin primitives and tests: `apps/candidate-web/src/admin/AdminIcons.tsx`,
    `apps/candidate-web/src/admin/Pagination.tsx`, `apps/candidate-web/src/admin/StateBadge.tsx`,
    `apps/candidate-web/src/admin/question-labels.ts`, `apps/candidate-web/test/admin-helpers.test.mjs`,
    `scripts/verify-uni-demo-browser.mjs`.
  - Tracking: `docs/tasks/TASK_BACKLOG.md`, `docs/agents/LAST_HANDOFF.md`.
- Decisions: none required; no contract, migration, route, or product scope change.
- Implementation or documentation outcome: replaced full-page vertical scroll on `All questions` and `AI studio` with
  a `lg:h-dvh` viewport-locked workbench and independently scrolling panes; pinned filters and two-row pagination;
  moved AI Studio to a 3-column layout from `1280px` (`xl:`) with compact inline settings, inline delete confirmation,
  bulleted markdown reports, human-readable interaction labels, structured typed/matching answer keys, `Prev`/`Next`
  detail stepping, and `ArrowUp`/`ArrowDown` list navigation.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run verify:student` | Node.js 24.18.0, 2026-12-08 | PASS: typecheck, build, 21/21 unit tests | SSR/unit tests; after final code edit |
| `npm run verify` | Node.js 24.18.0, 2026-12-08 | PASS: typecheck, build, built/consumer/contract/offline/docs checks | No PostgreSQL or browser; re-run after docs edit too |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | PostgreSQL 18.6, 2026-12-08 | PASS | Local integration suites on disposable DBs |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Chromium, PostgreSQL 18.6, 2026-12-08 | PASS (`status: "PASS"`, zero outer-page scroll at 1280/1920 px, clean teardown) | Rehearsal Bank + canned live publish |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:public` | Chromium, PostgreSQL 18.6, 2026-12-08 | PASS (1280/768/360 student + 1280 view-only admin) | Rehearsal Bank over local TLS proxy |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:browser` | Chromium, PostgreSQL 18.6, 2026-12-08 | PASS (desktop + mobile student flows) | Rehearsal Bank |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni` | PostgreSQL 18.6, 2026-12-08 | PASS (21/21 tests) | Disposable DB copy |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | PostgreSQL 18.6, 2026-12-08 | PASS (15/15 tests) | Local TLS proxy |

Tests not executed: Firefox suites, `npm run verify:db` full 28-suite sweep (server/DB code was untouched; `test:admin`,
`test:demo:uni`, `test:demo:public`, and all browser suites ran and passed), `test:real-pool:browser`, `test:corpus:private`.
Independent review: NOT PERFORMED (single implementer session; screenshots at 1280 px and 1920 px visually inspected).

## Continuation

- Known issues / blockers: none.
- Remaining work: local commits stay on `main` unpushed; push/deploy/publish stays with the owner (`npm run publish:live`
  for the public site, or restart local demo to serve the updated bundle).
- Recommended next action: inspect the local admin UI (`npm start` -> `/student/?page=admin`) and push / publish when ready.
- Ownership transfer: all files released.
- State updates: added `WEB-108` (`DONE`) to `docs/tasks/TASK_BACKLOG.md` and replaced `docs/agents/LAST_HANDOFF.md`.
- Recovery notes: local commits on `main` (`4d74560`, `89e4920`, plus docs commit) can be reverted cleanly with `git revert`.
