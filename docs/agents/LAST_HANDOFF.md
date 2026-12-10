# Handoff — Phase 2 multi-account RBAC, TOTP 2FA, audit trail, and secret scrubbing (`AUTH-101`)

- Date/time and agent identity/role: 2026-12-10 00:17 – 00:31 Asia/Bangkok (UTC+7). Antigravity, Gemini 4 Hydrogen (High), implementer.
- Task ID / status / accountable implementer: `AUTH-101` (Phase 2 of [post-pitch plan](../../plans/261209-1005-post-pitch-improvements/phase-02-subadmin-auth-and-roster.md)), `DONE`, Antigravity / Gemini 4 Hydrogen.
- Scope and exclusions:
  - Implemented `src/local/admin/secret-env.mjs` and wired centralized child-process secret scrubbing across `ai-agents.mjs`, `admin-generate.mjs`, `admin-jobs.mjs`, `postgres.mjs`, and `uni-demo.mjs` (`livePublishEnv` minimal allowlist).
  - Implemented `src/local/admin/admin-accounts.mjs` (`0600` atomic scrypt roster, canonical lowercase usernames, least-privilege per-account permissions, env seeding, mandatory strong `AdminBao` password check in writable live mode), `src/local/admin/admin-totp.mjs` (RFC 6238 SHA-1 TOTP, replay guard, AES-256-GCM secret wrapping, single-use recovery codes, zero-dep QR encoder), and `src/local/admin/admin-audit.mjs` (`0600` size-bounded JSONL log).
  - Hardened `src/local/admin/admin-auth.mjs` (timing-safe dummy scrypt verify, per-IP `5/15m` and per-user `10/15m` bounded lockouts, 5-session-per-user cap, 2h live idle timeout, `revokeUser`/`revokeAll`/`listSessions`) and `src/local/admin/admin-routes.mjs` (fail-closed `OWNER` vs `SUB_ADMIN` RBAC, `/api/admin/live/*` cookie & role isolation, live-evaluated permissions, redacted Bank views, own-only AI Studio chats, strict security headers on `/local/admin/*` and `/student/?page=admin`).
  - Wired `DEMO_LIVE_ADMIN_ENABLED` and `/var/lib/tsa/` paths in `src/local/uni-demo.mjs` and `scripts/start-uni-demo.mjs`; added `AccountsPanel.tsx` and updated `AdminScreen.tsx` + `api/admin.ts` (`ROLE_FORBIDDEN` inline handling, dynamic `Sign out · <username>`, role pill, 2FA QR setup, session revocation, audit log).
  - Excluded: Phase 3 (`AI-106` OpenRouter `:free` provider), Phase 4 (`WEB-110` live Bank parity & VI Admin UI), Phase 5 (`WEB-111`), Phase 6 (`AI-101`, `TEST-101`, `OPS-103`, `CONTENT-104`), `packages/contracts`, `db/migrations`, `.local/track-b`, and `git push` / `npm run publish:live`.
- Starting repository state: branch `main` at `3e95eb8` with in-progress Phase 2 skeleton changes (`secret-env.mjs`, `admin-totp.mjs`, and partial `scrubEnv` wiring in working tree).
- Current Git reference: branch `main`, implementation commit `98e9ef1`, followed by tracking/handoff commit on local `main`.
- Files changed:
  - Security & roster backend: `src/local/admin/secret-env.mjs`, `src/local/admin/admin-accounts.mjs`, `src/local/admin/admin-totp.mjs`, `src/local/admin/admin-audit.mjs`, `src/local/admin/admin-auth.mjs`, `src/local/admin/admin-routes.mjs`, `src/local/admin/ai-studio.mjs`, `src/local/admin/ai-agents.mjs`, `src/local/admin/admin-generate.mjs`, `src/local/admin/admin-jobs.mjs`, `src/local/postgres.mjs`, `src/local/uni-demo.mjs`, `scripts/start-uni-demo.mjs`, `apps/practice-prototype/server.mjs`.
  - Admin frontend: `apps/candidate-web/src/api/admin.ts`, `apps/candidate-web/src/admin/AdminIcons.tsx`, `apps/candidate-web/src/screens/AccountsPanel.tsx`, `apps/candidate-web/src/screens/AdminScreen.tsx`.
  - Tests: `tests/ai/admin-accounts.test.mjs`, `tests/ai/admin-totp.test.mjs`, `tests/ai/child-environment.test.mjs`, `tests/integration/local/admin-page.test.mjs`, `tests/integration/local/uni-demo-public.test.mjs`.
  - Tracking: `docs/tasks/TASK_BACKLOG.md`, `plans/261209-1005-post-pitch-improvements/{plan.md,phase-02-subadmin-auth-and-roster.md}`, `docs/agents/LAST_HANDOFF.md`, `tools/progress-board/index.html` (gitignored, rebuilt).
- Decisions: followed approved `ADR-011` (`Status: APPROVED`, 2026-12-10); kept `Accounts & security` as a header button (`data-testid="admin-accounts-button"`) so `[data-testid^="admin-tab-"]` preserves existing browser checks.
- Implementation or documentation outcome: `AUTH-101` / Phase 2 complete with full RBAC, live permission toggles, optional TOTP 2FA, session controls, audit trail, and secret scrubbing verified locally.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `node --test tests/ai/admin-accounts.test.mjs tests/ai/admin-totp.test.mjs tests/ai/child-environment.test.mjs` | Node.js 24.18.0, 2026-12-10 | PASS: 10/10 tests, 0 failures | Offline unit tests |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | PostgreSQL 18.7, 2026-12-10 | PASS: 41/41 tests, 0 failures | Uses rehearsal archive + mock studio |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | PostgreSQL 18.7, 2026-12-10 | PASS: 16/16 tests, 0 failures | Loopback proxy simulation |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni` | PostgreSQL 18.7, 2026-12-10 | PASS: 21/21 tests, 0 failures | — |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Chromium + PG 18.7, 2026-12-10 | PASS: 12 browser checks, 0 leftovers | Owner UI tested on rehearsal |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:auth` | PostgreSQL 18.7, 2026-12-10 | PASS: 5/5 tests, 0 failures | — |
| `npm run verify:student` | Node.js 24.18.0, 2026-12-10 | PASS: typecheck, Vite build, 22/22 unit tests | Unit tests only |
| `npm run verify` | Node.js 24.18.0, 2026-12-10 | PASS: all offline, contracts, docs:check 0 errors, progress-board 7/7 | Offline CI gate |
| `npm run progress:build` | Node.js 24.18.0, 2026-12-10 | PASS: rebuilt `tools/progress-board/index.html` | Local static artifact |

Tests not executed: full `npm run verify:db` (28 PG suites), `npm run test:student-web:browser`, `npm run test:student-web:public`, Firefox suites, `test:corpus:private`.
Independent review: NOT PERFORMED (recommended before pushing/deploying).

## Continuation

- Known issues / blockers: local `main` is ahead of `origin/main` and live `tsa.smartnovi.tech`; live VPS `/etc/tsa/demo.env` will need an explicit strong `DEMO_ADMIN_PASSWORD` (>= 12 chars) before turning on `DEMO_LIVE_ADMIN_ENABLED=true`.
- Remaining work: Phase 3 (`AI-106`, OpenRouter `:free` provider), Phase 6 (`AI-101`, `TEST-101`, `OPS-103`, `CONTENT-104`), and Phase 4 (`WEB-110`).
- Recommended next action: start Phase 3 (`AI-106` OpenRouter Free API provider) or Phase 6 (`AI-101`/`TEST-101`). Recommended agent: Antigravity PRO (Gemini 4 Hydrogen, High) or Codex Plus (GPT-5.3 Codex, High) for `AI-106` fail-closed `:free` pricing/quota enforcement, with a separate read-only reviewer before merge.
- Ownership transfer: all files released.
- State updates: updated `docs/tasks/TASK_BACKLOG.md` (`AUTH-101` DONE), `plans/261209-1005-post-pitch-improvements/{plan.md,phase-02-subadmin-auth-and-roster.md}`, `docs/agents/LAST_HANDOFF.md`, and rebuilt `tools/progress-board/index.html` via `npm run progress:build`.
- Recovery notes: all Phase 2 changes are committed locally on `main` (`origin/main` remains untouched until the owner pushes).
