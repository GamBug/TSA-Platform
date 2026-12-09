---
phase: 4
title: "Phase 4: Live-Parity Non-Technical Admin & Sub-Admin Workbench"
status: todo
priority: P1
effort: "12h"
dependencies: [2, 3]
---

# Phase 4: Live-Parity Non-Technical Admin & Sub-Admin Workbench

## Context Links

- [Admin UI](../../apps/candidate-web/src/screens/AdminScreen.tsx)
- [AI Studio UI](../../apps/candidate-web/src/screens/AiStudio.tsx)
- [Coverage panel](../../apps/candidate-web/src/screens/CoveragePanel.tsx)
- [Admin jobs runner](../../src/local/admin/admin-jobs.mjs)
- [Database backup utility](../../src/local/database-backup.mjs)
- [HTTP host server](../../apps/practice-prototype/server.mjs)
- [University demo runtime](../../src/local/uni-demo.mjs)
- [Live publish & SSH helpers](../../src/local/live-publish.mjs)
- [Systemd service unit](../../infra/server/tsa-demo.service)
- [Nginx config](../../infra/server/nginx-tsa.conf)

## Overview

Backlog card: `WEB-110`.

Deliver **full local-to-live parity for `AdminBao`** and a **create-only workbench for `SUB_ADMIN`**, redesigned from the ground up for **non-technical admins who know nothing about programming**:

1. **Full `AdminBao` parity on live web (`DEMO_LIVE_ADMIN_ENABLED=true`)**: browse, single & bulk publish/withhold/restore/move, coverage view, AI Studio (using OpenRouter Free API), inline question editor, 6-type manual composer, contributor account management, audit log, and Feedback Inbox (wired in Phase 5) all work directly on `tsa.smartnovi.tech`.
2. **Safe live Bank writes + one-click "Apply updates to live exams"**: because `uni-demo.mjs` serves students from a disposable `/tmp` copy and stops `/var/lib/tsa/track-b` immediately after boot backup, `/var/lib/tsa/track-b` is unlocked for safe `admin-jobs` writes with automatic rolling backups! When `AdminBao` is ready for students to see newly published/withheld questions, a one-click **"Update live exams"** button shows how many unpublished Bank changes are waiting and how many student exams are currently in progress, then triggers a clean reload under `systemd` while nginx serves the static Waiting Room for the brief ~5s restart.
3. **Live-vs-Local Bank divergence guard**: running `npm run publish:live` from the owner's laptop later checks whether `/var/lib/tsa/track-b` on the VPS changed since the last upload (refusing to clobber newer live edits until synced via `npm run bank:pull-live`).
4. **Prominent live Free-API quality warning**: both `AdminBao` and `SUB_ADMIN` see a persistent, clear banner on the live web reminding them that live web runs on a free AI API and every question's logic, math, and answer key MUST be verified carefully.
5. **Non-programmer-friendly UI overhaul**: plain human labels (with clean Vietnamese / English UI toggle for Vietnamese lecturers/admins), guided 1-click confirmation modals instead of typed `CONFIRM-PHRASE`, hidden raw `<pre>` CLI logs / UUIDs / `schemaVersion` behind an optional "Technical details" toggle, and 1-tap AI prompt presets.

**Recommended agent assignment:**
- **Implementer (Backend live parity, bulk jobs, pre-auth body limits & sync guard):** Codex Plus (GPT-5.3 Codex / Sol 6.1, High) or Antigravity PRO (Gemini 4 Neon, High) — live `adminJobs` wiring, `server.mjs` pre-body auth gate, rolling backup retention, interactive bulk publish/withhold, and `bank:pull-live` sync guard.
- **Implementer (Frontend non-technical Admin/Sub-Admin UI, inline editor & manual composer):** Antigravity PRO (Gemini 4 Neon, High) or Claude Code Opus (High) — accessible editorial UI, VI/EN admin copy toggle, live KaTeX preview, zero dev jargon.
- **Independent reviewer:** Separate read-only session auditing live-write attack surface, pre-body OOM protection, rolling backup safety, live-vs-local clobber protection, and browser tests. (Verify live model availability before dispatch.)

## Key Insights

1. **Why writable live Bank works cleanly with ZERO lock conflict**: `src/local/uni-demo.mjs:199-210` runs `exportBankArchive()` on `sourceDataDirectory` (`/var/lib/tsa/track-b`), which starts PG, runs `pg_dump`, and **stops** `/var/lib/tsa/track-b` before restoring the disposable serving copy into `/tmp/tsa-uni-demo-*`. Therefore `/var/lib/tsa/track-b` is completely idle while students take tests — `createAdminJobs({ dataDirectory: sourceDataDirectory })` can safely mutate `/var/lib/tsa/track-b` on the VPS exactly as it does `.local/track-b` locally!
2. **Critical VPS disk & sync guards**:
   - `src/local/database-backup.mjs:42` creates a new `before-start-XXXXXX/` backup folder on every Bank write and never prunes old ones. On a writable VPS, 50 admin edits would exhaust disk space unless `database-backup.mjs` enforces **rolling backup retention** (keep newest `N = 20` backups + 1 per day for 7 days, never deleting a backup from the current run).
   - `src/local/live-publish.mjs` + `infra/server/upload-bank.sh` push `.local/track-b` to `/var/lib/tsa/track-b`. Once `AdminBao` edits `/var/lib/tsa/track-b` directly on the live web, `publishLive()` MUST compare a Bank write watermark (e.g. `/var/lib/tsa/bank-generation.json` updated on every live Bank job) and abort before overwriting if the VPS has unpulled edits, offering `npm run bank:pull-live` (`sudo -n -u tsa` safe sync) first!
3. <!-- Red Team RT-03 --> **Public-mode body limits & pre-body auth**: `apps/practice-prototype/server.mjs:315` hard-ignores `localPostBodyLimits` when `publicOrigin !== null`. Add `authorizeLargePost(headers, pathname)` so `4 MiB` limits on `/local/admin/ai/session/send` and `/local/admin/drafts/submit` apply in public mode ONLY after verifying a valid admin session cookie + `x-admin-csrf` header before buffering >1 MiB; pass identical `bodyLimits` into `createAdminRoutes`; require scoped nginx `location ^~ /local/admin/ { client_max_body_size 6m; ... }` when enabling live admin.
4. <!-- Red Team RT-10 --> **Interactive bulk publish & multi-protocol bulk withhold**:
   - Do NOT reuse auto-confirming `jobs.publishVersions` (`admin-jobs.mjs:269-277`). Add `jobs.publishVersionsInteractive({ versionIds, keepOneOfTwins, confirm })` with whole-passage validation (`groupByPassage`) and restored `IN_REVIEW` version support (`recordExisting: true`).
   - For bulk `WITHHOLD`, extend `scripts/question-change.mjs` (`--versions id1,id2,...`) to boot ONE multi-protocol `createTrackBRuntime` (`v1`, `v2`, `v4` all enabled) so mixed `question/1` + `question/2` + `question/3` selections succeed in one backup & run.
5. <!-- Red Team RT-07 & RT-11 --> **Dual batch sync, author attribution & `SRC-` blocking**:
   - Inline `editQuestion` atomically updates BOTH `batches/<messageId>/batch.json` AND `session.json`, clears `review` and `rating` on edited questions, and sets `batch.reviewed = false`.
   - Always record `{ author, authorRole, at, batchId, generatedViaFreeApi }` in `reviews.json` regardless of whether a reviewer/rater ran; propagate `author` in `withStudioRecord` (never expose synthetic `createdBy` UUID).
   - Every `SUB_ADMIN` submission routes through `POST /local/admin/drafts/submit` (never `ai/session/publish` or `jobs.ensurePool()`), forces a server-assigned `GPT-` batch ID, and rejects `SRC-` prefixes.
6. **Non-programmer UX audit of current `AdminScreen.tsx` & `AiStudio.tsx`**:
   - Currently exposes `question/1`, `taxonomyVersionId`, `Version ID` UUID, `QUARANTINED`, typed `CONFIRM-PHRASE`, raw `<pre>` CLI stdout logs, `"npm start"`, `"OPENROUTER_API_KEY"`, and `"Rehearsal mode"`.
   - Replace every user-facing admin control with clear, friendly language (with clean Vietnamese / English switcher defaulting to Vietnamese for non-technical lecturers/admins, while code/comments/docs remain 100% English).

## Requirements

### Functional — Full Live-Web `AdminBao` Parity & Safety
- [ ] **Enable full `AdminBao` tools on live web when `DEMO_LIVE_ADMIN_ENABLED=true`**:
  - Wire `createAdminJobs({ dataDirectory: sourceDataDirectory, inboxDirectory: path.join(stateRoot, 'inbox'), imageStoreDirectory })`, `refreshSnapshot`, `createAiStudio({ allowedCostTiers: ['free'], disableJev: true, rootDirectory: path.join(stateRoot, 'ai-studio') })`, `createAccountStore`, `createAuditLog`, and `createStagingQueue` on the live VPS under `/var/lib/tsa/` (`stateRoot = path.dirname(path.resolve(sourceDataDirectory))`).
  - Keep `livePublish` (`/api/admin/live/*`) loopback-only (never mounted on VPS).
  - Track `pendingLiveReload: { count, lastChangedAt }` in memory whenever a Bank write (`publish`, `withhold`, `restore`, `move`, `bulk-change`) succeeds on the live VPS, and write `/var/lib/tsa/bank-generation.json` (`{ generation, updatedAt, updatedBy }`).
- [ ] **One-click "Apply changes to live exams" (`POST /local/admin/live-apply`, `OWNER` on public mode only)**:
  - `GET /local/admin/overview` reports `pendingLiveReload` and `activeExamSessions` (count of active student attempts from Phase 7's lightweight tracker / DB read).
  - Clicking **"Update live exams now"** opens a friendly confirmation modal showing: *"X question changes are ready. Y students currently have an active exam (reloading takes ~5 seconds and resets active guest sessions)."*
  - Confirmed click waits for any running `adminJobs` to finish, flushes audit/accounts/feedback files, and triggers a graceful worker exit (`code 0`) so `systemd` (`Restart=always`, `RestartSec=2`) rebuilds the disposable copy from updated `/var/lib/tsa/track-b` while nginx serves the static Vietnamese Waiting Room (`502/503 -> waiting-room.html`) for ~5 seconds!
- [ ] **Rolling backup retention (`src/local/database-backup.mjs`)**:
  - Automatically prune old `before-start-*` backup folders beyond a configurable retention policy (`TSA_BACKUP_KEEP_LAST = 20`, plus 1 newest per day for 7 days), preventing VPS disk exhaustion during active live editing.
- [ ] **Live-vs-Local Bank divergence guard (`src/local/live-publish.mjs` + `scripts/pull-live-bank.mjs`)**:
  - Before `publishLive()` uploads `.local/track-b` to the VPS, check remote `/var/lib/tsa/bank-generation.json` via `sudo -n -u tsa cat ...`. If remote has newer live web edits than last synced, abort with a clear message instructing the owner to run `npm run bank:pull-live` first (unless `--force-overwrite-live` is explicitly passed).
  - `npm run bank:pull-live` pulls `/var/lib/tsa/track-b` + `/var/lib/tsa/track-b-images` safely via `sudo -n -u tsa` (keeping `/var/lib/tsa` `0700 tsa:tsa`, `--no-links`, taking a local backup in `.local/track-b-backups/` first).

### Functional — Non-Programmer-Friendly Admin & Sub-Admin Workbench
- [ ] **Persistent Live Free-API Quality Warning Banner**:
  - Shown prominently at the top of AI Studio and inside Publish confirmation dialogs whenever on the live web or when `batch.generatedViaFreeApi === true`:
    - Plain clear warning (VI/EN): *"Trang web trực tuyến dùng AI miễn phí (OpenRouter Free) — chất lượng có thể chưa ổn định. Bắt buộc kiểm tra kỹ đề bài, công thức, lời giải và đáp án trước khi xuất bản!"* / *"Live web uses Free AI (OpenRouter Free) — quality varies. Carefully verify wording, formulas, explanations, and answer keys before publishing!"*
- [ ] **Zero-jargon Admin UI redesign (`AdminScreen.tsx`, `AiStudio.tsx`, `CoveragePanel.tsx`, `CreateQuestionPanel.tsx`, `AccountsPanel.tsx`)**:
  - <!-- Updated: Validation Session 1 --> **Vietnamese default (`vi`) with 1-click English toggle (`en`)** in the admin header (stored in `localStorage`; all existing `data-testid` hooks preserved so browser tests stay stable).
  - Plain human labels: `Published` (`Đang dùng`), `Draft` (`Bản nháp`), `Hidden` (`Đang ẩn`) instead of `APPROVED`/`IN_REVIEW`/`QUARANTINED`.
  - Hide `Version ID` UUID, `schemaVersion`, `taxonomyVersionId`, and raw CLI `<pre>` logs inside a collapsed **"Technical details"** accordion; show clean status banners ("Saved to draft!", "Published 10 questions!") instead of raw terminal output.
  - Replace manual confirmation-phrase typing on single/bulk question changes with a clear 1-click **Confirmation Modal** (the client sends the server-provided `confirmation` token automatically once the admin clicks "Confirm" in the modal — zero friction while keeping server dry-run integrity!).
  - Add 1-click **Quick AI Presets** inside AI Studio (`5 câu Toán mới`, `1 bài Đọc hiểu (10 câu)`, `1 tình huống Khoa học (5 câu)`) + simple Difficulty/Type selector chips so non-technical admins don't have to write complex prompts.
  - Add clean **interactive Bulk Publish & Bulk Withhold** toolbar in `All questions` (`OWNER` only) + `Missing explanation` & `Author / Batch` filters + quick-copy ID button.
- [ ] **Inline Batch Question Editor & 6-Type Manual Composer (`BatchQuestionEditor.tsx`, `CreateQuestionPanel.tsx`)**:
  - Click **"Edit"** on any question inside a `READY` AI batch to fix typos, formulas, options, answer key, difficulty, topic, or explanation directly with live KaTeX preview (atomically updates `batch.json` + `session.json`, clears `review`/`rating`, sets `batch.reviewed = false`).
  - Standalone **"New Question" manual composer** supporting all 6 TSA types with live student-accurate KaTeX preview, image upload (max 2 MiB, `sniffMediaType`), and instant `validateExchange` feedback.
- [ ] **Permission-driven `SUB_ADMIN` creation workspace**:
  - Tabs render dynamically from the sub-admin's live `permissions` configured by `AdminBao`: **`Create with AI`** (if `canUseAiStudio`: OpenRouter Free + daily quota bar + Free-API warning), **`Manual Question`** (if `canCreateManual`), **`My Drafts`** (their created `DRAFT` batches + status), **`Search Bank`** (if `canViewBank`: read-only search, showing `answerKey` / hidden items ONLY when `AdminBao` toggled those permissions on), and read-only **`Feedback`** (if `canViewFeedback`).
  - Submits ONLY via `POST /local/admin/drafts/submit` (writes `DRAFT` into retained Bank with server-assigned `GPT-` ID + `author` attribution in `reviews.json`, never `jobs.ensurePool()`, never `APPROVED`). Never sees or accesses Publish, Withhold, Move, Coverage, Live-Apply, Accounts, or CLI agents.
  - Public studio disk caps: max 2 MiB image attachment (`sniffMediaType()`, images only in public free mode), max 20 sessions/user, 20 submits/hour, 100 MiB total ceiling on `/var/lib/tsa/ai-studio/`.
- [ ] **Pre-body auth for large public POSTs (`apps/practice-prototype/server.mjs`, `track-b.mjs`)**:
  - Add `authorizeLargePost(headers, pathname)` so `4 MiB` public limits on `/local/admin/ai/session/send` and `/local/admin/drafts/submit` are granted ONLY after verifying cookie + CSRF before buffering >1 MiB (unauthenticated clients stay hard-capped at 1 MiB).
  - Add scoped nginx block `location ^~ /local/admin/ { client_max_body_size 6m; ... }` in `infra/server/nginx-tsa.conf`.

### Non-Functional
- [ ] When `DEMO_LIVE_ADMIN_ENABLED` is unset or `'false'` (default), public mode stays 100% view-only/404 (`localPostBodyLimits: {}`, existing `test:demo:public` unchanged).
- [ ] Zero changes to `packages/contracts`, `db/migrations`, or student `/api/v1`-`/api/v5` routes.

## Architecture & Extension Trace

### Live-Web Admin Parity Flow

```text
[Live VPS: DEMO_LIVE_ADMIN_ENABLED=true]
  Student traffic  ---> Disposable /tmp PG copy (fast, isolated, read-only)
  AdminBao / Sub   ---> Pre-body cookie+CSRF gate (server.mjs) -> /local/admin/*
                          |
                          +-> AI Studio (OpenRouter :free ONLY + persistent Quality Warning)
                          +-> Inline Editor / 6-Type Manual Composer (live KaTeX preview)
                          +-> SUB_ADMIN: POST drafts/submit -> DRAFT in /var/lib/tsa/track-b (GPT- ID)
                          +-> AdminBao:  Single/Bulk Publish, Withhold, Restore, Move, Accounts, Feedback
                                           -> writes unlocked /var/lib/tsa/track-b
                                           -> rolling backup in /var/lib/tsa/track-b-backups/ (keep 20)
                                           -> updates /var/lib/tsa/bank-generation.json
                          +-> AdminBao:  Click "Update live exams" (shows active student count)
                                           -> graceful exit -> systemd restarts in ~5s
                                           -> nginx serves static waiting-room.html during restart
```

### Extension Trace (Required Boundary Check)

- **Boundary created**: `POST /local/admin/drafts/submit` unified draft intake + `database-backup.mjs` rolling retention + `bank-generation.json` sync watermark.
- **Next credible variant**: adding a spreadsheet/Word bulk importer for lecturers (converting `.xlsx`/`.docx` question tables into validated exchange JSON).
- **What stays stable**: `drafts/submit` validation + `GPT-` ID stamping + `reviews.json` attribution + rolling backups + live-reload banner.
- **What changes for the second variant**: add one offline/browser parser producing exchange JSON and submitting through `POST /local/admin/drafts/submit`.
- **How this plan proves it**: both AI Studio batches and Manual Composer questions flow through the exact same `POST /local/admin/drafts/submit` route and tests.

## Related Code Files

- Create: `src/local/admin/live-sync.mjs` (`bank-generation.json` watermark read/write + divergence check), `scripts/pull-live-bank.mjs` (`npm run bank:pull-live` via `sudo -n -u tsa`)
- Create: `apps/candidate-web/src/admin/admin-i18n.ts` (plain non-technical VI/EN admin UI dictionary), `apps/candidate-web/src/admin/BatchQuestionEditor.tsx`, `apps/candidate-web/src/screens/CreateQuestionPanel.tsx`
- Create: `tests/ai/backup-retention.test.mjs`, `tests/ai/live-sync.test.mjs`
- Modify: `src/local/database-backup.mjs` (rolling retention pruning old `before-start-*` folders safely)
- Modify: `apps/practice-prototype/server.mjs` & `src/local/track-b.mjs` (pre-body `authorizeLargePost` callback)
- Modify: `src/local/admin/ai-studio.mjs` (session ownership, `editQuestion` dual sync + stale review reset, public disk/attachment caps, unconditional author recording in `reviews.json`)
- Modify: `src/local/admin/admin-jobs.mjs`, `scripts/question-change.mjs`, `scripts/owner-publish.mjs` (interactive dry-run-first `publishVersionsInteractive` with whole-passage guard + restored `IN_REVIEW` support; multi-protocol `--versions` bulk `WITHHOLD`; update `bank-generation.json` on write)
- Modify: `src/local/admin/admin-routes.mjs` (parameterized `bodyLimits`, `drafts/submit`, `ai/session/edit-question`, `questions/bulk-change`, `live-apply`, `author` in `withStudioRecord`, `pendingLiveReload` in `overview`)
- Modify: `src/local/uni-demo.mjs`, `scripts/start-uni-demo.mjs`, `src/local/live-publish.mjs` (`DEMO_LIVE_ADMIN_ENABLED`, live writable Bank jobs + graceful reload hook, Bank divergence guard before laptop upload)
- Modify: `apps/candidate-web/src/api/admin.ts`, `apps/candidate-web/src/screens/AdminScreen.tsx`, `apps/candidate-web/src/screens/AiStudio.tsx`, `apps/candidate-web/src/screens/CoveragePanel.tsx`
- Modify: `infra/server/nginx-tsa.conf`, `infra/server/install.sh`, `infra/server/tsa-demo.service` (`RestartSec=2`), `docs/guides/ADMIN_PAGE.md`, `docs/guides/PUBLIC_DEMO_RUNBOOK.md`, `package.json`
- Modify: `scripts/verify-uni-demo-browser.mjs`, `tests/integration/local/admin-page.test.mjs`, `tests/integration/local/uni-demo-public.test.mjs`, `tests/integration/local/question-change.test.mjs`

## Implementation Steps

1. Add rolling backup retention to `src/local/database-backup.mjs` (keep newest 20 + 1/day for 7 days; never prune current backup) and unit-test in `tests/ai/backup-retention.test.mjs`.
2. Add `src/local/admin/live-sync.mjs`, `scripts/pull-live-bank.mjs` (`npm run bank:pull-live` using `sudo -n -u tsa --no-links`), and the remote divergence check in `src/local/live-publish.mjs`.
3. Add `authorizeLargePost(headers, pathname)` in `apps/practice-prototype/server.mjs` and `src/local/track-b.mjs` so 4 MiB public limits on `/local/admin/ai/session/send` and `/local/admin/drafts/submit` apply only to authenticated requests with valid CSRF.
4. Implement interactive bulk publish (`publishVersionsInteractive` with whole-passage check + `recordExisting: true` for restored `IN_REVIEW` versions) and multi-protocol `--versions` bulk `WITHHOLD` in `admin-jobs.mjs`, `owner-publish.mjs`, and `question-change.mjs`.
5. Update `ai-studio.mjs`, `admin-routes.mjs`, and `uni-demo.mjs`:
   - Wire `DEMO_LIVE_ADMIN_ENABLED=true` on public mode with writable `adminJobs` on `sourceDataDirectory`, OpenRouter-Free-only `createAiStudio` (`disableJev: true`, 100 MiB studio ceiling, `sniffMediaType`), `POST /local/admin/drafts/submit` (server `GPT-` IDs, rejects `SRC-`, unconditional author record), `POST /local/admin/ai/session/edit-question` (dual `batch.json` + `session.json` sync), `POST /local/admin/questions/bulk-change`, and `POST /local/admin/live-apply` (`OWNER` only, graceful exit for systemd restart).
6. Build the non-technical Admin & Sub-Admin UI:
   - `admin-i18n.ts` (clean VI/EN dictionary, plain non-technical terms), persistent Free-API quality warning banner on live web & free-generated batches, 1-click confirmation modals (no manual phrase typing), collapsed "Technical details" expander, AI quick presets, `BatchQuestionEditor.tsx`, `CreateQuestionPanel.tsx`, bulk-action toolbar, and `AdminBao`'s **"Update live exams"** banner with active-exam count.
7. Update `nginx-tsa.conf`, `install.sh`, `PUBLIC_DEMO_RUNBOOK.md`, `ADMIN_PAGE.md`, and run full PG + browser verification (including live-admin-enabled public tests, 2 MiB authenticated vs unauthenticated upload checks, bulk publish/withhold, and sub-admin round-trip).

## Todo

- [ ] Implement rolling backup retention in `database-backup.mjs` and `tests/ai/backup-retention.test.mjs`
- [ ] Implement `live-sync.mjs`, `scripts/pull-live-bank.mjs`, and live-vs-local divergence guard in `live-publish.mjs`
- [ ] Add pre-body `authorizeLargePost` public body-limit gate in `server.mjs` and `track-b.mjs`
- [ ] Implement interactive bulk publish (whole-passage + restored versions) and multi-protocol bulk withhold
- [ ] Wire `DEMO_LIVE_ADMIN_ENABLED=true`, `drafts/submit`, `edit-question` dual sync, `live-apply`, and unconditional author attribution
- [ ] Overhaul Admin & Sub-Admin UI for non-technical users (`admin-i18n.ts`, Free-API warning banner, 1-click modals, hidden dev logs, AI presets, `BatchQuestionEditor`, `CreateQuestionPanel`)
- [ ] Update `nginx-tsa.conf`, `install.sh`, runbook, and add PG + browser integration tests

## Verification & Success Criteria

- `node --test tests/ai/backup-retention.test.mjs tests/ai/live-sync.test.mjs` — PASS.
- `npm run test:question-change` & `npm run test:admin` — PASS (bulk publish dry-run stops before confirm, rejects partial passages, bulk withhold works across `question/1`+`2`+`3`, inline edit clears stale `PASS`).
- `npm run test:demo:public` — PASS (default `false` stays 100% 404/read-only; `DEMO_LIVE_ADMIN_ENABLED=true` enables full `AdminBao` parity + `SUB_ADMIN` create-only + 2 MiB auth upload `201` + unauth 2 MiB `413` + 0 Jev calls).
- `npm run verify:student` & `npm run test:demo:uni:browser` & `npm run test:critical:privacy` & `npm run verify` — PASS.

## Risk Assessment & Security

| Risk | Mitigation |
|---|---|
| Laptop `publish:live` accidentally overwrites edits `AdminBao` made on the live web | `bank-generation.json` watermark check aborts `publish:live` if remote VPS has newer edits, requiring `npm run bank:pull-live` first. |
| Live Bank edits fill VPS disk with backups | Rolling retention in `database-backup.mjs` caps backups cleanly (`keep 20` + 7 daily snapshots). |
| Non-technical admin clicks "Update live exams" while 30 students are mid-exam | Banner and modal prominently display `activeExamSessions` count before confirming; nginx serves static `waiting-room.html` during the ~5s restart. |
| Unauthenticated OOM via 4-6 MiB public POSTs | Pre-body `authorizeLargePost` checks cookie + CSRF before buffering >1 MiB; nginx scopes `6m` strictly to `/local/admin/`. |
| Free-API question quality slips into live exams unchecked | Non-dismissible Free-API warning banner in Studio + explicit accuracy checklist inside the Publish modal for every free-API batch. |
