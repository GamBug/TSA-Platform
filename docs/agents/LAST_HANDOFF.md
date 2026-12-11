# Handoff — live-publish tags and the PC recheck queue (phase 5, CONTENT-107)

- Date/time and agent identity/role: 2026-12-11 20:45 +07:00, GitHub Copilot CLI (Muse Ember 1.1), implementer in the main session of a dedicated worktree.
- Task ID / status / accountable implementer: `CONTENT-107` DONE on branch `feat/live-publish-tags`, stacked on
  `feat/live-admin-parity` at `24a6e91` (pull request 35 tip). Built in worktree
  `/home/wolfleo/Documents/Projects/TSA-Platform-phase5-live-tags` in parallel with phase 4 (`AI-107`), which ran in
  the main checkout and was not touched. Not merged, pushed or published.
- Scope and exclusions: the phase-5 file only. No contracts, migration or student-route change; no schema change (the
  tag file stays consistent as sibling state next to `bank-generation.json`, fetched by the pull like the watermark);
  no server switch-on (`OPS-112` stays the owner's phase 7).
- Starting repository state: clean worktree at `24a6e91`; the main checkout concurrently held phase-4 work on
  `feat/live-admin-parity` (uncommitted when this session started, committed by that session during it).
- Current Git reference: commits on `feat/live-publish-tags` (feat + docs/tracking, see git log); worktree node_modules
  are local symlinks to the main checkout and were removed before committing — re-run `npm install` (or re-symlink
  locally, never commit) to re-verify inside this worktree.
- Files changed: new `src/local/admin/live-publish-tags.mjs` (tag store, parse/merge, recheck summary) and
  `tests/ai/live-publish-tags.test.mjs`; `src/local/admin/admin-jobs.mjs` (tag writer on change, bulkChange,
  publishVersions, publishVersionsInteractive, pool publish), `admin-routes.mjs` (actor threading, `liveTag` list/detail
  enrichment, owner-only `question/recheck`), `ai-studio.mjs` (actor threaded to publishVersions),
  `src/local/uni-demo.mjs` (live store + snapshot resolvers; PC read/recheck store), `scripts/pull-live-bank.mjs`
  (fetch + idempotent merge after the Bank swap); frontend `api/admin.ts`, `admin/question-filters.ts`,
  `admin/admin-i18n.ts`, `screens/AdminScreen.tsx` (filter, badge, recheck line/button) and one filter test case in
  `apps/candidate-web/test/admin-helpers.test.mjs`; docs: runbook section "Live and PC both publish", admin guide,
  backlog, phase-5 and plan status, project state, this handoff.
- Decisions: none new (owner answer Q2 of 2026-12-11). Design choices within the phase: RESTORE is tagged as well as
  publish/withhold/move so the queue is complete; the recheck endpoint is available wherever a tag store is configured
  (the PC is the intended surface); pool publish tags the DRAFT versions captured from the snapshot before the run.
- Implementation or documentation outcome: every confirmed live Bank change appends a tag (version id, display id,
  action/bulk/section, username, time, `generatedViaFreeApi`) to `live-publish-tags.jsonl` beside
  `bank-generation.json`; `bank:pull-live` merges it into `.local/` without duplicates and preserves local rechecks;
  the PC admin shows the **Đăng trên web — cần kiểm tra lại** filter and badge, and **Đã kiểm tra lại** appends a
  recheck entry. PC publishes stay untagged; the `publish:live` divergence guard is unchanged.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `node --test tests/ai/live-publish-tags.test.mjs` | Node 24.18.0, 2026-12-11 | PASS 5/5 (store, merge, jobs tagging incl. dry-run/failure no-tag, two-copy pull rehearsal, routes recheck) | fake job commands and ssh/tar; no real PostgreSQL Bank in the rehearsal |
| `npm run test:admin` | same | PASS 42/42 | |
| `npm run verify:student` | same | PASS (typecheck, build, 27/27 unit incl. new liveNeedsRecheck case) | |
| `npm run verify` | same | PASS (exit 0; contracts, offline suites incl. existing pull-live test, docs/progress-board checks) | first run failed only on a symlinked contracts `dist/` (boundary realpath check); fixed with a real local build, then PASS |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db` | PostgreSQL 18.7, 2026-12-11 | PASS 28/28 suites, exit 0 | |
| `npm run docs:check` | same | PASS, 0 errors/warnings | |

Tests not executed: browser suites (`test:demo:uni:browser`, `test:student-web:browser`, `test:student-web:public`) —
the phase gate (PR-A4) lists `test:admin`, `verify:db`, `verify`; the rehearsal Bank has no tag store, so the new UI is
covered by typecheck + unit tests only. `test:real-pool:browser`, `test:corpus:private` not run.
Independent review: NOT PERFORMED (the plan recommends a separate `/code-review` for PR-A4).

## Continuation

- Known issues / blockers: none in phase 5. Merge overlap to expect against phase 4 (`AI-107`, separate session in the
  main checkout): `ai-studio.mjs` (disjoint hunks expected), `docs/guides/ADMIN_PAGE.md`, backlog, `PROJECT_STATE.md`,
  `plan.md` and this handoff.
- Remaining work: merge pull request 35, then this branch (retarget or rebase onto `main`); phase 6 (`OPS-110`,
  `OPS-111`) depends on `CONTENT-107` and is now unblocked on that card; `OPS-110` also waits for `AI-107`.
- Recommended next action: owner reviews/merges, then phase 6. Agent per plan: Claude Code, Claude Opus 5.5, high
  effort (live-write safety, sync and undo semantics). Fallback: Antigravity, Gemini 4 Neon, High (availability unverified).
- Ownership transfer: worktree `/home/wolfleo/Documents/Projects/TSA-Platform-phase5-live-tags` reserved until merge;
  no other files reserved. The phase-4 session owns the main checkout.
- State updates: backlog `CONTENT-107`, phase-5 checkboxes/status, plan table, project state and this handoff updated
  by this session; progress board rebuilt with `npm run progress:build`.
- Recovery notes: all writes used disposable tmp copies; the retained Bank was not written. To resume: work in the
  worktree above, restore deps (`npm install` or local symlinks), and re-run the gates in the table.
