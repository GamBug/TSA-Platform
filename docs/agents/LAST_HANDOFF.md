# Handoff — phase 6 health strip and change history with undo (OPS-110, OPS-111)

- Date/time and agent identity/role: 2026-12-11 23:10 +07:00, GitHub Copilot CLI (Muse Ember 1.1): implementer.
- Task ID / status / accountable implementer: `OPS-110` and `OPS-111` DONE on branch `feat/live-health-and-history`
  (commits `8827714`, `968b1af`, plus this tracking commit). Not pushed, not merged; publishing stays the owner's call.
- Scope and exclusions: phase 6 files only (admin overview/jobs/routes, backup helpers, uni-demo wiring, admin UI,
  browser harness, admin guide). No `packages/contracts`, migration or student-route change; no server step; the
  retained Bank was never written (all rehearsals on disposable copies).
- Starting repository state: branch created in the main worktree from `feat/live-publish-tags` at `fe4c62b` (the
  owner's base choice: stacked instead of waiting). During the session pull request 37 merged into `main` as
  `49edaca`, whose tree is this branch's base tree, so the pull request targets `main` directly with no retargeting.
  Worktree was clean; a parallel session held the phase 5 worktree and merged phases 4–5 — no conflict arose.
- Files changed: `src/local/database-backup.mjs` (backup listing, restore), `src/local/admin/admin-jobs.mjs`
  (pre-change backup capture), `src/local/admin/admin-routes.mjs` (health fields, undo routes, audit enrichment),
  `src/local/uni-demo.mjs` (backup restore wiring, live and retained), `apps/candidate-web/src/admin/HistoryView.tsx`
  and `history-format.ts` (new), `ConfirmModal.tsx` (notice variant), `AdminIcons.tsx`, `admin-i18n.ts`,
  `api/admin.ts`, `screens/AdminScreen.tsx` (strip + tab), `scripts/verify-uni-demo-browser.mjs`,
  `tests/integration/local/admin-page.test.mjs`, `apps/candidate-web/test/admin-helpers.test.mjs`,
  `docs/guides/ADMIN_PAGE.md`, this branch's tracking records.
- Decisions: none new — Q4 of the 2026-12-11 owner decisions covers both cards. Two recorded implementation choices:
  the newest Bank change must carry a recorded backup for restore-undo (AI-studio turns record none, so they offer
  reverse-or-nothing), and reverse-undo of a withhold uses the existing restore, which lands the question as a draft.
- Implementation outcome: owner-only health strip under the admin header (pending reload, unrechecked live publishes,
  free AI left today, last backup, active sessions — each only where measurable, refreshed with the overview);
  owner-only Lịch sử thay đổi tab with plain-language audit sentences (VI default, EN kept) filtered by actor and
  kind; undo-latest restores the pre-change backup (409 `BACKUP_GONE` when pruned, UI button hidden), older
  single-question changes undo via reverse actions, all behind the red notice + one checkbox with the live-reload
  warning, and every undo is audit-logged (and live-tagged through the existing job path).

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | PostgreSQL 18.7, node --test, 2026-12-11 | PASS 43/43, incl. the new undo test on a disposable Bank (restore returns previous state with matching counts; reverse undo; pruned backup refused; sub-admin refused both undo routes) | One earlier full run failed only on the new test's missing `sourceCredit` setup, fixed and rerun green |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | PostgreSQL 18.7, 2026-12-11 | PASS 18/18 | |
| `npm run verify` | 2026-12-11 | PASS (exit 0, docs check 0 errors) | |
| `npm run verify:student` | 2026-12-11 | PASS, 29/29 unit tests (incl. 2 new history-format tests) | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | headless Chromium, 2026-12-11 | PASS (`status: PASS`, cleanup listening false); asserts the strip, the history tab, and all three tab lists | First rerun failed on the harness's own filter state after the new tab excursion; the excursion was moved after the filter section and passes |
| `node --test test/admin-helpers.test.mjs` (in `apps/candidate-web`) | 2026-12-11 | PASS 12/12 | |

Tests not executed: `npm run verify:db` beyond `test:admin`/`test:demo:public` (phase 6 changed no Bank schema,
assembly or scoring code; the PG admin suites above are the area suites from the codebase map). `test:real-pool:browser`
and `test:corpus:private` as usual. Independent review: NOT PERFORMED — the plan recommends a separate `/code-review`
session for this pull request.

## Continuation

- Known issues / blockers: none blocking. Restore-undo is unavailable for AI-studio publishes (no backup name
  recorded) and for changes made before this phase; the server refuses rather than guessing. The undo integration
  test is slow (~2 minutes of the admin suite) because each step runs the real owner commands.
- Remaining work: push and open the phase 6 pull request when the owner asks; independent `/code-review`; then
  phase 7 (`OPS-112`, owner's server switch-on) once merged.
- Recommended next action: owner pushes `feat/live-health-and-history` for pull request A5 (base `main`), then a
  separate Claude Code session runs `/code-review`. Implementer for any fix round: GitHub Copilot CLI, Muse Ember
  1.1 (it holds the context); fallback Claude Code, Claude Sonnet 5.5, medium. Reviewer must be a different session.
- Ownership transfer: no files reserved; the phase 5 sibling worktree belongs to the earlier session.
- State updates: backlog cards OPS-110/OPS-111 DONE with evidence, phase 6 and plan marked completed, board config
  PR-A5 dates set to 2026-12-11, project state updated (phases 1–5 merged; phase 6 on its branch), this handoff
  replaced, progress board rebuilt via `npm run progress:build` (gitignored output).
- Recovery notes: branch base `fe4c62b` equals pull request 37's head, merged as `49edaca`; if `main` tracking files
  moved meanwhile, rebase is a docs-only conflict at most. Never rehearse undo against the retained Bank — the test
  harness pattern (disposable `buildPublishedBank` copy) is the safe path.
