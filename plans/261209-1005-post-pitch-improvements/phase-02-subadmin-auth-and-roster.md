---
phase: 2
title: "Phase 2: Multi-Account RBAC, Security Hardening, TOTP 2FA & Audit Trail"
status: todo
priority: P1
effort: "10.5h"
dependencies: [1]
---

# Phase 2: Multi-Account RBAC, Security Hardening, TOTP 2FA & Audit Trail

## Context Links

- [Admin auth module](../../src/local/admin/admin-auth.mjs)
- [Admin HTTP routes](../../src/local/admin/admin-routes.mjs)
- [University demo launcher](../../src/local/uni-demo.mjs)
- [Demo CLI startup](../../scripts/start-uni-demo.mjs)
- [Child environment security test](../../tests/ai/child-environment.test.mjs)
- [Admin UI](../../apps/candidate-web/src/screens/AdminScreen.tsx)

## Overview

Backlog card: `AUTH-101`.

Build a production-grade, migration-free RBAC and security layer so `AdminBao` (`OWNER`) and contributor `SUB_ADMIN` accounts can operate safely on **both localhost and the public live web (`DEMO_LIVE_ADMIN_ENABLED=true`)**. Add a file-backed `scrypt` roster (`.local/admin-accounts.json` locally; `/var/lib/tsa/admin-accounts.json` on VPS), mandatory strong live-password enforcement, bounded per-IP/per-user lockouts, active-session management ("Sign out all devices"), an append-only admin audit log, strict fail-closed RBAC on `/local/admin/*` and `/api/admin/live/*`, and centralized secret scrubbing.

**Recommended agent assignment:**
- **Implementer:** Codex Plus (GPT-5.3 Codex / Sol 6.1, High reasoning) or Antigravity PRO (Gemini 4 Neon, High) — security-critical auth, RBAC boundary enforcement, audit log, atomic `0600` persistence, and tests. Fallback: Claude Code Opus (High).
- **Independent reviewer:** Separate read-only security-focused session (Antigravity PRO Gemini 4 Hydrogen High or Claude Code Opus) auditing privilege escalation, live-cookie isolation, CSRF, lockout bounds, and env scrubbing. (Verify live model availability before dispatch.)

## Key Insights

1. <!-- Red Team RT-05 --> **Writable live admin requires strict auth hardening**:
   - `DEFAULT_PASSWORD_HASH` (`admin-auth.mjs:7`) is committed in git and currently used on VPS (`infra/server/install.sh:68-81` sets no `DEMO_ADMIN_PASSWORD`). Writable live mode (`DEMO_LIVE_ADMIN_ENABLED=true`) MUST refuse startup unless an explicit, strong `DEMO_ADMIN_PASSWORD` or `DEMO_ADMIN_PASSWORD_HASH` (>= 12 chars) is set in `/etc/tsa/demo.env`.
   - `MAX_FAILURES_ALL = 50` (`admin-auth.mjs:12,89-96`) locks key `'*'` globally across all accounts, enabling trivial cross-account lockout DoS from rotated IPs; `failures` and `sessions` maps have no eviction/cap.
   - Username casing must be canonicalized (`toLowerCase()`) across login, sessions, `revokeUser()`, and ownership checks so disabling/resetting an account never leaves an active session behind.
2. <!-- Red Team RT-02 --> `admin-routes.mjs:80-84` unconditionally attaches `Path=/api/admin/live/` cookie on login, and lines `91-107` intercept `/api/admin/live/*` before role checks. Both MUST enforce `role === 'OWNER'` (and `/api/admin/live/*` stays loopback-only, never mounted on the public VPS).
3. <!-- Red Team RT-06 --> Decouple `readOnlyBank` (`overview.readOnly` stays `true` when `DEMO_LIVE_ADMIN_ENABLED` is off, preserving 100% of existing `uni-demo-public.test.mjs` checks) from `liveAdminEnabled` (`DEMO_LIVE_ADMIN_ENABLED === 'true'`). Also fix `AdminScreen.tsx:28` so `403 ROLE_FORBIDDEN` renders a friendly inline message instead of logging the user out.
4. <!-- Red Team RT-07 & RT-08 --> Public VPS `WorkingDirectory=/opt/tsa-platform/current` is read-only (`ProtectSystem=strict`, `tsa-demo.service:10,24,31`); derive `accountsFile` and `auditFile` unconditionally from `path.dirname(sourceDataDirectory)` (`/var/lib/tsa/`). Forward `adminEnv: env` in `start-uni-demo.mjs:113` and centralize secret scrubbing in `secret-env.mjs` covering `ai-agents.mjs`, `admin-generate.mjs:171`, `admin-jobs.mjs`, `postgres.mjs`, and `uni-demo.mjs`.
5. <!-- Red Team RT-12 & RT-13; Updated: Validation Session 1 --> Normalize legacy mock sessions missing `role` in `admin-page.test.mjs:190` ONLY for `ADMIN_USERNAME`. Per owner decision (2026-12-09), `AdminBao` controls each `SUB_ADMIN` account's granular authoring/inspection permissions (`canUseAiStudio`, `canCreateManual`, `canViewBank`, `canViewAnswerKeys`, `canViewHiddenQuestions`, `canViewFeedback`, `dailyAiLimit`) — defaulting to least privilege (`canViewAnswerKeys: false`, `canViewHiddenQuestions: false`, `canViewFeedback: false`) and evaluated live on every request from the account store, while keeping a hard non-delegatable `OWNER` ceiling on Bank mutations, publishing, live reloads, account admin, and CLI/paid APIs.

## Requirements

### Functional
- [ ] **Two strict roles**: `OWNER` (`AdminBao`) and `SUB_ADMIN` (create questions + view own sessions/drafts + read-only Bank duplicate search).
- [ ] **File-backed account roster with per-sub-admin permissions (`src/local/admin/admin-accounts.mjs`)**:
  - Atomic `0600` JSON store (`schemaVersion: 'admin-accounts/1'`, `ownerSecurity: { totpSecretEnc?, totpEnabled, recoveryCodeHashes[] }`, `accounts: [{ username, canonicalUsername, displayName, role: 'SUB_ADMIN', passwordHash, active, permissions: { canUseAiStudio, canCreateManual, canViewBank, canViewAnswerKeys, canViewHiddenQuestions, canViewFeedback, dailyAiLimit }, createdAt, updatedAt, lastLoginAt }]`).
  - Default `SUB_ADMIN` permissions follow least privilege: `{ canUseAiStudio: true, canCreateManual: true, canViewBank: true, canViewAnswerKeys: false, canViewHiddenQuestions: false, canViewFeedback: false, dailyAiLimit: 20 }`. `AdminBao` can toggle any of these live in `AccountsPanel` via `POST /local/admin/accounts/update` (changes apply immediately on the sub-admin's next request without re-login).
  - Canonical lowercase usernames (`^[A-Za-z0-9][A-Za-z0-9._-]{2,31}$`, never `adminbao`), password 10-200 chars, optional env bootstrap (`DEMO_SUBADMIN_USERNAME`/`DEMO_SUBADMIN_PASSWORD` or `DEMO_SUBADMIN_ACCOUNTS`).
  - Refuse startup when `publicOrigin` + `DEMO_LIVE_ADMIN_ENABLED=true` unless explicit `DEMO_ADMIN_PASSWORD` or `DEMO_ADMIN_PASSWORD_HASH` is configured (never `DEFAULT_PASSWORD_HASH`).
- [ ] **Optional RFC 6238 TOTP 2FA for `AdminBao` (`src/local/admin/admin-totp.mjs`, zero external npm deps)**:
  - Uses Node built-in `crypto.createHmac('sha1', ...)` with 30s steps (±1 window), replay guard (last used step), `otpauth://` URI + inline SVG QR code rendered in `AccountsPanel`, and 8 single-use scrypt-hashed recovery codes shown once on setup.
  - Opt-in from `AdminBao`'s Security panel (`POST /local/admin/security/totp/setup`, `verify`, `disable`); once enabled, `AdminBao` login requires a valid 6-digit TOTP code (or recovery code) before issuing a session cookie.
- [ ] **Session security & active-session controls (`src/local/admin/admin-auth.mjs`)**:
  - Timing-safe login (constant dummy scrypt verify when user is absent or disabled).
  - Bounded per-IP (`5 / 15m`) and per-canonical-username (`10 / 15m`) sliding lockouts (`maxKeys = 5000`); cap 5 active sessions per user (evicting oldest).
  - Shorter idle/max session lifetime on public live mode (e.g. 2h idle / 8h max) with `GET /local/admin/sessions` (list own or all sessions for `OWNER`, masked token IDs + IP + createdAt) and `POST /local/admin/sessions/revoke-all` ("Sign out all devices" button for `OWNER`!).
  - Disabling or resetting a `SUB_ADMIN` immediately calls `auth.revokeUser(canonicalUsername)`.
- [ ] **Append-only admin audit log (`src/local/admin/admin-audit.mjs`)**:
  - Records `{ at, actor, role, ip, action, targetId, outcome, detail }` into `.local/admin-audit.jsonl` (locally) or `/var/lib/tsa/admin-audit.jsonl` (VPS), `0600` mode, rotated/bounded size (e.g. 10 MiB cap).
  - Logs sign-in success/failure/lockout, account create/disable/reset, draft submit, publish/withhold/restore/move/bulk-change, live reload trigger, and feedback status updates.
  - `GET /local/admin/audit` (`OWNER` only) surfaces recent activity cleanly in the Admin UI.
- [ ] **Fail-closed RBAC gate (`src/local/admin/admin-routes.mjs`)**:
  - `/api/admin/live/*`: loopback `OWNER` only (`403 ROLE_FORBIDDEN` for `SUB_ADMIN`; NEVER issue `/api/admin/live/` cookie on `SUB_ADMIN` login; clear both paths on logout).
  - `SUB_ADMIN` permission-checked allowlist (re-read live from `accountStore` on every request): `GET session`, `POST logout`, `GET overview` (minimal role-scoped payload including live `permissions`), `GET questions`/`question`/`image` ONLY when `permissions.canViewBank` (stripping `answerKey`/`sources`/`quarantineReason` unless `permissions.canViewAnswerKeys`, omitting `QUARANTINED` unless `permissions.canViewHiddenQuestions`), `GET ai/catalog` + `ai/session/*` (own only, excluding `publish`, `fill`, `review-drafts`) ONLY when `permissions.canUseAiStudio`, `POST drafts/submit` + own draft reads ONLY when `permissions.canUseAiStudio || permissions.canCreateManual`, and read-only `GET /local/admin/feedback` ONLY when `permissions.canViewFeedback`.
  - Hard non-delegatable `OWNER`-only ceiling (`403 ROLE_FORBIDDEN` for EVERY `SUB_ADMIN` regardless of toggles): `publish`, `withhold`, `restore`, `move`, `bulk-change`, `coverage`, `inbox/*`, `pool/setup`, `refresh`, `generate`, `accounts/*`, `security/*`, `sessions/*`, `audit`, `live-apply`, `/api/admin/live/*`, `feedback/status`, and `ai/session/publish`.
- [ ] **Centralized secret scrubbing (`src/local/admin/secret-env.mjs`)**:
  - Single `SECRET_ENV` list covering all `DEMO_ADMIN_*`, `DEMO_SUBADMIN_*`, `OPENROUTER_*`, `JEV_*`, `OPENAI_*`, `AI_ENDPOINT_KEY`, `TRACK_B_DATA_DIRECTORY`, `PGPASSWORD`, wired into `ai-agents.mjs`, `admin-generate.mjs:171`, `admin-jobs.mjs`, `postgres.mjs`, and `uni-demo.mjs` (`livePublish` gets an explicit minimal allowlist).
- [ ] **Security headers & non-technical Accounts UI**:
  - Enforce strict security headers on `/local/admin/*` and `/student/?page=admin` (`Cache-Control: no-store`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, HSTS in nginx).
  - Build `AccountsPanel.tsx` (`OWNER` only, plain non-technical labels: "Add contributor", "Disable access", "Reset password", "Sign out all devices", recent activity log), and fix hardcoded `Sign out · AdminBao` -> `Sign out · <username>`.

### Non-Functional
- [ ] Zero changes to `packages/contracts`, `db/migrations`, or student routes `/api/v1`-`/api/v5`.
- [ ] Default public mode (`DEMO_LIVE_ADMIN_ENABLED` unset/false) remains 100% identical to today (`overview.readOnly === true`, `404` on all write routes).

## Related Code Files

- Create: `src/local/admin/secret-env.mjs`, `src/local/admin/admin-accounts.mjs`, `src/local/admin/admin-totp.mjs`, `src/local/admin/admin-audit.mjs`
- Create: `apps/candidate-web/src/screens/AccountsPanel.tsx`
- Create: `tests/ai/admin-accounts.test.mjs`, `tests/ai/admin-totp.test.mjs`
- Modify: `src/local/admin/admin-auth.mjs`, `src/local/admin/admin-routes.mjs`, `src/local/uni-demo.mjs`, `scripts/start-uni-demo.mjs`
- Modify: `src/local/admin/ai-agents.mjs`, `src/local/admin/admin-generate.mjs`, `src/local/admin/admin-jobs.mjs`, `src/local/postgres.mjs`
- Modify: `apps/candidate-web/src/api/admin.ts`, `apps/candidate-web/src/screens/AdminScreen.tsx`
- Modify: `tests/ai/child-environment.test.mjs`, `tests/integration/local/admin-page.test.mjs`, `tests/integration/local/uni-demo-public.test.mjs`

## Implementation Steps

1. Create `src/local/admin/secret-env.mjs` and wire it into `ai-agents.mjs`, `admin-generate.mjs:171`, `admin-jobs.mjs:301`, `postgres.mjs`, and `uni-demo.mjs:147`.
2. Create `src/local/admin/admin-accounts.mjs` (`0600` atomic roster, canonical usernames, password policy, env seed merge) and `src/local/admin/admin-audit.mjs` (bounded `0600` JSONL log).
3. Upgrade `src/local/admin/admin-auth.mjs` (multi-account roles, explicit live admin password guard, dummy-hash timing balance, bounded per-IP + per-user lockouts, 5-session cap, idle timeout, `revokeUser()`, `revokeAll()`, session listing).
4. Update `src/local/admin/admin-routes.mjs` (decouple `readOnlyBank` from `liveAdminEnabled`, pre-dispatch `OWNER`-only `/api/admin/live/*` + live cookie guard, strict `SUB_ADMIN` allowlist excluding `ai/session/publish`, redacted `SUB_ADMIN` Bank projections, `/local/admin/accounts/*`, `/local/admin/sessions/*`, `/local/admin/audit`).
5. Update `src/local/uni-demo.mjs` and `scripts/start-uni-demo.mjs` (`adminEnv: env` forwarding; unconditional `/var/lib/tsa/` paths in public mode; `DEMO_LIVE_ADMIN_ENABLED` flag).
6. Build `AccountsPanel.tsx` and update `AdminScreen.tsx` + `api/admin.ts` (`ROLE_FORBIDDEN` inline error instead of logout, dynamic username + role pill, active-session revocation UI, recent audit list).
7. Add exhaustive unit and integration RBAC/security tests (`admin-accounts.test.mjs`, `child-environment.test.mjs`, `admin-page.test.mjs`, `uni-demo-public.test.mjs`).

## Todo

- [ ] Implement `secret-env.mjs` and scrub all child process launchers
- [ ] Implement `admin-accounts.mjs` (with per-sub-admin permission toggles), `admin-totp.mjs` (optional RFC 6238 TOTP 2FA + recovery codes), and `admin-audit.mjs` (`0600` atomic persistence)
- [ ] Harden `admin-auth.mjs` (roles, explicit live password guard, bounded lockouts, session cap/revocation)
- [ ] Enforce fail-closed RBAC across `/api/admin/live/*` and `/local/admin/*` + redacted `SUB_ADMIN` views
- [ ] Wire `DEMO_LIVE_ADMIN_ENABLED` and `/var/lib/tsa/` writable paths in `uni-demo.mjs` and `start-uni-demo.mjs`
- [ ] Build `AccountsPanel.tsx` and update `AdminScreen.tsx` + `api/admin.ts`
- [ ] Add unit & integration RBAC, lockout, revocation, and secret-scrubbing tests

## Verification & Success Criteria

- `node --test tests/ai/admin-accounts.test.mjs tests/ai/admin-totp.test.mjs tests/ai/child-environment.test.mjs` — PASS.
- `npm run test:admin` & `npm run test:demo:public` — PASS (`SUB_ADMIN` gets `403 ROLE_FORBIDDEN` on every forbidden route; writable public mode refuses startup without explicit `DEMO_ADMIN_PASSWORD`; default public mode stays 100% read-only/404).
- `npm run verify:student` & `npm run verify` — PASS.
- Audit log records logins, account changes, and mutations with zero secrets or passwords written.

## Risk Assessment & Security

| Risk | Mitigation |
|---|---|
| Committed `DEFAULT_PASSWORD_HASH` cracked on writable live VPS | Hard startup refusal when `DEMO_LIVE_ADMIN_ENABLED=true` without explicit `DEMO_ADMIN_PASSWORD` / `DEMO_ADMIN_PASSWORD_HASH`. |
| `SUB_ADMIN` invokes `/api/admin/live/publish` or `ai/session/publish` | Live cookie never issued to `SUB_ADMIN`; `/api/admin/live/*` never mounted on public VPS and `OWNER`-gated locally; `ai/session/publish` removed from `SUB_ADMIN` allowlist. |
| Cross-account lockout DoS via global `'*'` key | Replaced with bounded per-IP and per-canonical-username limiters (`maxKeys = 5000`). |
| `SUB_ADMIN` scrapes all 1,055 exam answer keys | Strip `answerKey`, `sources`, `quarantineReason`, and `QUARANTINED` rows for `SUB_ADMIN` by default. |
| Leaked admin password or API keys in child processes | Shared `secret-env.mjs` strips all secrets across `ai-agents`, `admin-generate`, `admin-jobs`, `postgres`, and `livePublish`, proven by `child-environment.test.mjs`. |
