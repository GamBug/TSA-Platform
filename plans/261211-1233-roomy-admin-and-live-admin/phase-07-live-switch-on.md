---
phase: 7
title: "Phase 7: Owner switches the live admin on and checks it"
status: completed
priority: P1
effort: "1h owner + 1h agent"
dependencies: [1, 2, 3, 4, 5, 6]
---

# Phase 7: Owner switches the live admin on and checks it

## Context Links

- [Public demo runbook](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md), [install script env notes](../../infra/server/install.sh) (lines 80-81)
- [Live check](../../scripts/verify-public-live.mjs)

## Overview

Backlog card: `OPS-112`. Every step on the server is the owner's. The agent writes the exact checklist and verifies
from outside afterwards.

## Owner steps (prepared by the agent, run by the owner)

1. Publish the release that holds phases 1-6 with `npm run publish:live` (after `npm run bank:pull-live` if needed).
2. In `/etc/tsa/demo.env`: `DEMO_LIVE_ADMIN_ENABLED=true`, `OPENROUTER_FREE_API_KEY=<free key with $0 limit>`.
3. Set a strong, non-default `AdminBao` password in `/var/lib/tsa/admin-accounts.json` (the server refuses the
   default in writable mode).
4. nginx: `location ^~ /local/admin/ { client_max_body_size 6m; }` as in `nginx-tsa.conf`; reload nginx; restart
   `tsa-demo`.

## Agent steps

1. `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` and `curl -fsS https://tsa.smartnovi.tech/healthz`.
2. Ask the owner to sign in and confirm by eye: same tabs as the PC (no **Live site** tab), the free AI studio, the red
   publish notice, the health strip.
3. Record the result in `PROJECT_STATE.md` (Deployed table) and the handoff.

## Todo

- [x] Owner: release published
- [x] Owner: env flags, free key, password, nginx, restart
- [x] Agent: public checks pass; owner confirms by eye
- [x] Project state and handoff updated

## Result (2026-12-12)

Release `demo-261212-rc1` published at about 10:40; the owner set the env flags, the free key and a new `AdminBao` password in
`/etc/tsa/demo.env`, confirmed the nginx `/local/admin/` block (`client_max_body_size 6m`), and restarted `tsa-demo`
(the service needs more than 5 s before it answers). `verify-public-live.mjs --skip-load` passed and `/healthz` was 200.
The owner signed in and saw all four items. The live admin opens at `/student/?page=admin`, not `/local/admin/` (that
path is the API prefix and answers `UNAUTHENTICATED`).

## Rollback

Set `DEMO_LIVE_ADMIN_ENABLED=false` and restart: the page returns to view-only with no database rollback (ADR-011).
