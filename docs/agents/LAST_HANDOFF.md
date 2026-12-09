# Handoff — WEB-109 Distinct plum/amethyst palette for Science card and admin indicators

- Date/time and agent identity/role: 2026-12-08 23:53 – 2026-12-09 00:05 Asia/Bangkok (UTC+7). Antigravity, Gemini 4
  Hydrogen, implementer.
- Task ID / status / accountable implementer: `WEB-109` DONE on `main` (owner request with screenshot on 2026-12-08;
  owner selected Plum/Amethyst).
- Scope and exclusions: `apps/candidate-web` (`src/index.css`, `src/admin/SectionChip.tsx`, `src/screens/AdminScreen.tsx`,
  `test/admin-helpers.test.mjs`), plus backlog and handoff records. Excluded: contracts, migrations, server routes,
  `.local/track-b`, live server deployment, pushing.
- Starting repository state: `main` at `b8dc11f` (clean working tree; pre-existing owner process on `127.0.0.1:4180` /
  `127.0.0.1:5435` left untouched).
- Current Git reference: `main` at commit `e5df1d2` (Science palette update and unit test), followed by the docs commit
  recording this handoff and backlog entry.
- Files changed:
  - Student card and admin section palette: `apps/candidate-web/src/index.css`,
    `apps/candidate-web/src/admin/SectionChip.tsx`, `apps/candidate-web/src/screens/AdminScreen.tsx`.
  - Regression test: `apps/candidate-web/test/admin-helpers.test.mjs`.
  - Tracking: `docs/tasks/TASK_BACKLOG.md`, `docs/agents/LAST_HANDOFF.md`.
- Decisions: owner chose Plum/Amethyst (`#6B3A6E` ink / `#522A55` strong / `#F1E8F2` wash) over Warm Amber/Ochre and
  Burgundy/Mulberry on 2026-12-08.
- Implementation or documentation outcome: replaced Science teal (`#1E6B73` on `#E2F0F1`) with Plum/Amethyst across
  `.magic-card--science` and admin section indicators (`SECTION_CHIP`, `SECTION_ACCENT`, and centralized `SECTION_DOT`),
  eliminating visual overlap with Reading (`#2F6B4F` on `#E6F0EB`) while preserving WCAG AA contrast.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run verify:student` | Node.js 24.18.0, 2026-12-08 | PASS: typecheck, build, 22/22 unit tests | Unit/SSR tests; run after final code edit |
| `npm run verify` | Node.js 24.18.0, 2026-12-08/09 | PASS: typecheck, build, built/consumer/contract/offline/docs checks | No PostgreSQL or browser; re-run after docs edit |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:browser` | Chromium, PostgreSQL 18.6, 2026-12-08 | PASS (`status: "PASS"`; desktop, mobile, 360 px screenshots inspected) | Rehearsal Bank |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Chromium, PostgreSQL 18.6, 2026-12-08 | PASS (`status: "PASS"`; admin stock strip and AI studio screenshots inspected; clean teardown) | Rehearsal Bank + canned live publish |

Tests not executed: `npm run test:student-web:public`, `npm run test:admin`, `npm run test:demo:uni`,
`npm run test:demo:public`, Firefox suites, `npm run verify:db` (no server/DB/API code changed; browser suites covered
both student home/practice cards and admin views).
Independent review: NOT PERFORMED (single implementer session; Chromium screenshots visually inspected).

## Continuation

- Known issues / blockers: none.
- Remaining work: local commits remain unpushed on `main`; push/deploy/publish (`npm run publish:live`) or restart local
  demo server stays with the owner.
- Recommended next action: restart local demo if previewing locally, and push / publish when ready.
- Ownership transfer: all files released.
- State updates: added `WEB-109` (`DONE`) to `docs/tasks/TASK_BACKLOG.md` and replaced `docs/agents/LAST_HANDOFF.md`.
- Recovery notes: local commit `e5df1d2` and the docs commit can be reverted cleanly with `git revert`.

## Addendum 2026-12-09: PostgreSQL 18.7

Ubuntu updated the owner's machine to PostgreSQL 18.7 and `npm start` refused to run. The launcher, live-publish
snapshot and database suites now accept 18.6 or a later 18.x. `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db`
on 18.7: all 28 suites PASS. Publishing from this machine to the server (still 18.6) was not run.
