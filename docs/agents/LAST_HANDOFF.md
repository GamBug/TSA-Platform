# Handoff — student and admin UI upgrade, Jev in the AI studio

- Date/time and agent identity/role: 2026-12-08, 16:32-21:30 Asia/Bangkok (paused 18:50-19:50 at the owner's request).
  Claude Code, model Opus 5.5. Main session with sub-agents, which the owner allowed for this task ("allow [SUBAI]").
- Task ID / status / accountable implementer: `WEB-106` and `AI-105` DONE; Claude Code main session.
- Scope and exclusions: the owner's ten UI requests of 2026-12-08 ([plan](../../plans/261208-1632-ui-upgrade/plan.md)).
  Excluded: the live site (it changes only with the owner's `npm run publish:live`), contracts, migrations, student
  routes, writes to `.local/track-b`, every server and SSH command, paid calls (Jev's tests use a fake `fetch`).
- Starting repository state: `feat/ui-upgrade-261208` at `767ef4c` (the plan commit). Another session's untracked
  `plans/reports/lecturer-qa-drill-261208-1358.md` was left untouched and uncommitted.
- Current Git reference: `3ec1309` (studio), `f70aeae` (student app), `b76455b` (admin page), `f373ad4` (browser
  suites), `50737b0` (guides) and the records commit holding this handoff, on `feat/ui-upgrade-261208`, merged into
  `main` by pull request 27 as `b8ebad4` after both CI jobs passed (runs 48075897862 and 48075951425); this record of
  the merge follows in a docs pull request.
- Files changed:
  - Student app: `apps/candidate-web/src/App.tsx`, `api/mode.ts`, `api/public.ts`, `attempt/`, `components/`,
    `index.css`, `ui/Shell.tsx` and the home, catalog, attempt, sign-in and simulation screens.
  - Admin page: `AdminScreen.tsx`, `AiStudio.tsx`, `CoveragePanel.tsx`, `PublishLivePanel.tsx`, `src/admin/`,
    `api/admin.ts`, `test/admin-helpers.test.mjs`.
  - Studio and keys: `src/local/admin/` (`ai-studio`, new `jev-rater`, `ai-review`, `ai-agents`, `admin-jobs`,
    `admin-routes`, `admin-bank`, `thinking-lint`), `src/local/uni-demo.mjs`, `postgres.mjs`, `live-publish.mjs`,
    `scripts/question-change.mjs`, tests in `tests/ai/` and `tests/integration/local/`.
  - Browser suites and launcher text: `scripts/verify-*-browser.mjs`, `verify-student-web-public.mjs`,
    `start-uni-demo.mjs`.
  - Docs: guides (admin page, student app, difficulty ratings, ChatGPT inbox and Projects, both run-of-show guides),
    codebase map, decisions, backlog, project state, plan, [review report](../../plans/reports/review-261208-1846-ui-upgrade-findings.md).
- Decisions: the request and the owner's answers of 2026-12-08 are recorded in
  [decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-student-and-admin-ui-upgrade-and-jev-in-the-ai-studio--2026-12-08)
  (Jev "rates all, breaks ties", an amendment of ADR-010 part A; shipping by pull request). No new decision since.
- Implementation outcome:
  - Students land on four cards (Math, Reading, Science, full test); "Thi từng phần" shows only the three section
    cards; the site header and footer are hidden during a test; the question board has hide and show controls that
    the browser remembers; a "Quản trị" button leads to the admin sign-in on the local demo and the public site.
  - The admin page has no Import & publish tab, a Live site tab when the live publish is available, difficulty
    badges in colour (list, detail, studio, coverage) with AA contrast, a difficulty filter and numbered pages with
    First, Last and Go to page; the AI studio layout no longer overlaps at 1280-1920 px.
  - Jev rates every new studio question when `OPENROUTER_API_KEY` is set, within a ledger and `JEV_BUDGET_USD`; its key
    never reaches agents, imports, PostgreSQL programs or the live publish. A framed request for another section
    switches the chat before writing; a batch from another section switches it once.
  - A seven-lens review confirmed 29 of 30 findings; all were fixed, the worst being a race that could replace the
    full-test result page with the full-test home.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run verify` | Node.js 24.18.0, 2026-12-08 20:30 | PASS, 20.4 s; `docs:check` 0 errors | none |
| `npm run verify:student` | same | PASS, 5.8 s: typecheck, build, 15 tests | bundle size warning only |
| `npm run test:admin` | PostgreSQL 18.6 | PASS, 40 tests, 19.3 s | fake agents, fake Jev |
| `npm run test:demo:uni`, `npm run test:demo:public` | PostgreSQL 18.6 | PASS, 21 and 15 tests | none |
| `npm run test:demo:uni:browser` | Chromium (snap), rehearsal demo | PASS, 80.5 s | the rehearsal Bank has only EASY rows in the list |
| `npm run test:student-web:browser` | Chromium (snap) | PASS, 103.9 s | none |
| `npm run test:student-web:public` | Chromium (snap), public mode | PASS, 85.9 s | none |
| `npm run verify:db` | PostgreSQL 18.6 | PASS, 28 suites, 861 tests, 0 failures, 9 min 42 s | none |
| Visual check of a throwaway demo on a `cp -a` copy of the Bank | Chromium, 1280, 1680 and 360 px | PASS: 36 screenshots of the student and admin pages, no horizontal overflow, no console error; kept in `.local/ui-review-261208/` (not committed) | live publish runner stubbed, no server contact |

Tests not executed: the Firefox suites, `test:real-pool:browser`, `test:corpus:private`, a real Jev request, and the
"no full test offered" state in a browser (no suite's server lacks a full test; a fake-DOM probe covered it).
Independent review: seven read-only sub-agent reviewers with a skeptic per finding
([report](../../plans/reports/review-261208-1846-ui-upgrade-findings.md)); the fixes were checked by the gates above
and the fix agents' mutation checks, not by a second review.

## Continuation

- Known issues / blockers: the live site keeps `demo-261208-rc2` until the owner publishes; Jev in the studio has made no
  real request yet (REQUIRES_VERIFICATION); a full test still takes about 15 s to start; the admin list previews still
  show raw TeX (WEB-104, READY); the visual check found a served Math matching question whose rows and cards show raw
  TeX on the student pages, an older defect now recorded as WEB-107 (READY).
- Remaining work: none for WEB-106 and AI-105 beyond the owner's live publish.
- Recommended next action: the owner looks at the local demo (`npm start`, with `OPENROUTER_API_KEY` set in the shell to
  try Jev), then runs `npm run publish:live` when satisfied.
- Ownership transfer: all files released.
- State updates: backlog (WEB-106, AI-105, new WEB-107, roadmap), project state, plan and this handoff, by this
  session.
- Recovery notes: the branch history is the record; the pre-fix tree exists only as a temporary patch in the session
  scratchpad.
