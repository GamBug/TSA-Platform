# Handoff — Phase 4 (`WEB-110`): Live-Parity Non-Technical Admin & Sub-Admin Workbench

- Date/time and agent identity/role: 2026-12-10 08:40 +07:00, Antigravity (Gemini 4 Hydrogen, High), coding agent.
- Task ID / status / accountable implementer: `WEB-110` / DONE (Phase 4 of [post-pitch improvements](../../plans/261209-1005-post-pitch-improvements/plan.md)) / Antigravity.
- Scope and exclusions: live-web `AdminBao` parity (`DEMO_LIVE_ADMIN_ENABLED=true`), rolling backups, live-vs-local Bank divergence guard (`bank-generation.json` + `npm run bank:pull-live`), pre-body cookie+CSRF gate (`server.mjs`), interactive bulk publish/withhold (`admin-jobs.mjs`, `owner-publish.mjs`, `question-change.mjs`), unified `drafts/submit` + `drafts` + inline `editQuestion` (`ai-studio.mjs`, `admin-routes.mjs`, `uni-demo.mjs`), Vietnamese-default non-technical Admin & Sub-Admin UI (`admin-i18n.ts`, `BatchQuestionEditor.tsx`, `CreateQuestionPanel.tsx`, `AdminScreen.tsx`, `AiStudio.tsx`, `CoveragePanel.tsx`, `AccountsPanel.tsx`, `PublishLivePanel.tsx`), and infra/docs updates (`nginx-tsa.conf`, `tsa-demo.service`, `install.sh`, `ADMIN_PAGE.md`, `PUBLIC_DEMO_RUNBOOK.md`). Excluded: student exam UX/feedback (`WEB-111`), live deployment (owner-only), `packages/contracts`, `db/migrations`, and student `/api/v1`–`/api/v5` routes.
- Starting repository state: clean `main` at `b09f1c7` (after Phases 1–3).
- Current Git reference: local `main` ahead of `origin/main` with Phase 4 commits `09fee92` (backend/sync/tests), `f8c88bf` (web admin UI & browser checks), `b9f416a` (infra/docs), plus this tracking commit.
- Files changed: see commits `09fee92`, `f8c88bf`, `b9f416a`, and updated tracking (`docs/tasks/TASK_BACKLOG.md`, `plans/261209-1005-post-pitch-improvements/{plan.md,phase-04-subadmin-workbench-and-staging.md}`, `docs/agents/LAST_HANDOFF.md`, `tools/progress-board/index.html` regenerated).
- Decisions: executed approved [ADR-011](../decisions/OPEN_DECISIONS.md#adr-011--live-web-adminbao-parity-configurable-sub_admin-rbac-openrouter-free-provider-in-exam-feedback-and-waiting-room-approved-2026-12-10) and owner choices `Q1`–`Q3` (Vietnamese default with EN toggle).

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `PG_BIN=/usr/lib/postgresql/18/bin node --test tests/ai/backup-retention.test.mjs tests/ai/live-sync.test.mjs` | Node 24.18.0, 2026-12-10 | PASS (5/5) | SSH/tar in `live-sync.test.mjs` mocked |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:question-change` | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (4/4) | Synthetic fixtures only |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (17/17) | Live apply callback & PNG upload tested against loopback `startUniDemo` |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (42/42) | Fake agent/OpenRouter stubs |
| `npm run verify:student` | Node 24.18.0, Vite 8.3.8, 2026-12-10 | PASS (typecheck + build + 23/23) | Unit tests + build inspection |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Node 24.18.0, PG 18.7, Chromium, 2026-12-10 | PASS (`status: PASS`, clean cleanup) | Rehearsal Bank mode |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:public` | Node 24.18.0, PG 18.7, Chromium, 2026-12-10 | PASS (`status: PASS`) | Public view-only admin + student flows |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:critical:privacy` | Node 24.18.0, PG 18.7, 2026-12-10 | PASS (2/2, 159 responses) | None |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run verify` | Node 24.18.0, 2026-12-10 | PASS (all offline, contracts, docs 0 errors) | CI jobs run offline checks only |

Tests not executed: live VPS deployment (`DEMO_LIVE_ADMIN_ENABLED=true` on production host), live OpenRouter `:free` API network calls, legacy `test:student:*` UI journeys.
Independent review: NOT PERFORMED (self-verified via full test and browser suites).

## Continuation

- Known issues / blockers: none on local `main`. An external demo process on `pts/2` (PID 27012, port `4180`) was already running outside this session and left untouched.
- Remaining work: Phase 5 (`WEB-111` — Student 100-question review, choice-first in-exam feedback, Admin Feedback Inbox, browser-local history & print sheet) and Phases 6–8 of [post-pitch improvements](../../plans/261209-1005-post-pitch-improvements/plan.md).
- Recommended next action: start `WEB-111` ([phase 5](../../plans/261209-1005-post-pitch-improvements/phase-05-ux-convenience-and-review.md)) in Antigravity (`Gemini 4 Hydrogen`, High reasoning) or Claude Code (`Opus`, high reasoning) — strong fit for end-to-end React UI state + student API DTO integration; alternatively run an independent review of Phase 4 (`09fee92..HEAD`) first.
- Ownership transfer: no files reserved or locked; all Phase 4 work committed locally on `main`.
- State updates: `WEB-110` moved to `Done`, `plan.md` & `phase-04-subadmin-workbench-and-staging.md` marked Done, `tools/progress-board/index.html` rebuilt with `npm run progress:build`, and `LAST_HANDOFF.md` replaced cleanly.
- Recovery notes: `main` is ahead of `origin/main` cleanly; `git push`, `nginx` config reload, and live service enablement remain owner-only operations.
