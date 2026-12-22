# Public demo runbook

How the unofficial TSA practice demo runs on the shared VPS at `https://tsa.smartnovi.tech`. Everything here is run
from the owner's PC over SSH (host alias `vps`, user `deploy` with passwordless `sudo`). The server also hosts other
projects, so nothing below touches their nginx sites, Docker, firewall or users.

The site launched on 2026-11-24; the checklist used for the launch days is in Git history
([launch run of show](https://github.com/GamBug/TSA-Platform/blob/a85ab42437a51b5e2d70e3076f09fe162bf30ddb/docs/guides/PUBLIC_LAUNCH_RUN_OF_SHOW.md)).

## What runs where

| Part | Place |
|------|-------|
| Public edge | The existing nginx and Certbot; one extra site `tsa.smartnovi.tech` proxies to `127.0.0.1:4180` |
| App | `/opt/tsa-platform/releases/<release>`; `/opt/tsa-platform/current` points to the live one |
| Service | `tsa-demo.service` (user `tsa`, `Restart=always`), runs `scripts/start-uni-demo.mjs` in public mode |
| Node and PostgreSQL | Node 24.18.0 in `/opt/node` (not on the system path); PostgreSQL 18.6 binaries from the PGDG repository, held with `apt-mark hold` to keep the server on one tested release (the launcher accepts 18.6 or a later 18.x); **no cluster and no system service**, the launcher starts its own private PostgreSQL |
| Private Bank | `/var/lib/tsa/track-b` and `/var/lib/tsa/track-b-images` (mode 700, owner `tsa`), uploaded from the PC |
| Settings | `/etc/tsa/demo.env` (mode 640, root:tsa), no secrets |

On every start the launcher backs up the Bank into `/var/lib/tsa/track-b-backups/before-start-*`, restores it into a
disposable database, and seeds offerings that stay open for `DEMO_OFFERING_DAYS` days (14). Guest attempts live only in
that disposable database, so a restart clears them. Restart only through a drained maintenance window.

A practice test skips the questions of the candidate's last `DEMO_REUSE_WINDOW` attempts (default `3`; `0` allows any
question; `lifetime` restores the old rule that a candidate never sees a question twice). When the stock is short, the window
narrows to 2, 1 and 0 before a test is refused ([ADR-016](../decisions/OPEN_DECISIONS.md#adr-016--topic-labels-topic-spread-selection-a-three-attempt-reuse-window-and-long-lived-guest-sessions-approved-2026-12-18)).
A guest keeps the browser session for 30 days, which outlives a restart only with the persistent serving database below.

## Planned maintenance window and crash limitations

Planned restarts (`npm run publish:live`, `infra/server/deploy.sh`, and AdminBao's `live-apply` reload) use a
maintenance lock exposed over `/var/lib/tsa/maintenance.sock` (`scripts/bank-activity.mjs`) and owner-only
`/local/admin/maintenance`:

1. **Close new admissions atomically:** New guest logins without an active session and new attempt creations (`CREATED`
   reservations) are blocked (`503`), while in-flight admissions settle before reading counts.
2. **Drain active work:** Students already in progress keep saving, switching sections, and submitting normally, and
   existing `CREATED` reservations and ungraded grading jobs (`QUEUED`, `RUNNING`, `FAILED_RETRYABLE`) are counted until
   they finish or expire (5-minute preparation TTL).
3. **Recheck under the same lock and reopen safely:** Right before switching `current` or restarting `tsa-demo.service`,
   the lock rechecks zero active attempts, zero reservations, zero ungraded jobs, and zero in-flight starts. On drain
   timeout, missing activity data, cancellation, or a failed restart before shutdown, maintenance cancels and reopens
   admissions safely without restarting.
4. **Crash limitations:** Planned maintenance cannot protect against sudden crashes (`SIGKILL`, OOM kills, power loss,
   PostgreSQL crashes, or host reboots) or a direct `systemctl restart tsa-demo` invoked without draining. Until
   persistent serving storage (`/var/lib/tsa/serving-db`, [ADR-015](../decisions/OPEN_DECISIONS.md#adr-015--persistent-serving-storage-low-cost-runtime-optimizations-and-reporting-guardrails-approved-2026-12-14))
   ships, any ungraceful stop or crash still clears guest sessions and attempts in the ephemeral `PrivateTmp` cluster.
   If `tsa-demo.service` is active on an older release that lacks `scripts/bank-activity.mjs`, `deploy.sh`,
   `upload-bank.sh`, and `publish:live` fail closed until the service is stopped safely by the owner.

Demo reservations expire after five minutes or at the end of admission, whichever comes first.
After a full test starts, five minutes of total waiting between exhausted sections is allowed.
The server grades saved responses when this allowance runs out, even if the browser has closed.
Section budgets stay unchanged. See [the timing decision](../decisions/OPEN_DECISIONS.md#adr-014--five-minute-demo-preparation-approved-2026-12-13).

## Persistent serving database and low-cost tuning (ADR-015)

By default the demo restores the Bank into an ephemeral temporary cluster. To preserve acknowledged student attempts,
guest sessions, and scores across restarts without running a second PostgreSQL service ([ADR-015](../decisions/OPEN_DECISIONS.md#adr-015--persistent-serving-storage-low-cost-runtime-optimizations-and-reporting-guardrails-approved-2026-12-14)):

- **Enable opt-in persistent serving storage:** set `DEMO_PERSISTENT_SERVING_DB=true` (defaults to `/var/lib/tsa/serving-db`
  beside `/var/lib/tsa/track-b`) or an explicit `DEMO_SERVING_DB_DIRECTORY`. The serving cluster stays strictly separate
  from the retained Bank, backs up into `<serving-db>-backups/before-start-*` on startup, mints single-use `CANDIDATE`
  guests on demand (`038_persistent_serving_guests.sql`), and incrementally syncs Bank deltas on restart without mutating
  active/completed attempt snapshots.
- **Independently reversible runtime tuning flags** (keep calibrated to measured VPS hardware; never hardcode concurrency caps):
  - Worker polling: `DEMO_WORKER_POLL_MS` (active, default `100`), `DEMO_WORKER_IDLE_POLL_MS` (idle backoff),
    `DEMO_WORKER_IMMEDIATE_WAKE=true` (wake grading immediately on submission/expiry).
  - Pool limits: `DEMO_PG_EXAM_POOL_MAX`, `DEMO_PG_IDENTITY_POOL_MAX`, `DEMO_PG_BANK_POOL_MAX`, `DEMO_PG_WORKER_POOL_MAX`,
    and `DEMO_RELEASE_UNUSED_BANK_POOL=true` (closes unused `bankPool` after public startup seeding).
  - Serving PostgreSQL memory/JIT: `DEMO_PG_SHARED_BUFFERS`, `DEMO_PG_WORK_MEM`, `DEMO_PG_MAINTENANCE_WORK_MEM`,
    `DEMO_PG_MAX_CONNECTIONS`, `DEMO_PG_JIT` (`on` or `off`; full ACID/`fsync` preserved).
  - Transient admin Bank spawns: `DEMO_TRANSIENT_LOW_MEM` (default `true`; uses 16 MB `shared_buffers`, 2 MB `work_mem`,
    `max_connections=16`, `jit=off` for short-lived Bank reads/exports).
- **Disk growth and rollback:** never delete rows from `tsa.attempts` or weaken immutability triggers. Bound serving-DB
  disk growth via planned drained epoch rotation (`rotateServingDbEpoch`) under a maintenance lock after confirming zero
  active attempts, reservations, and ungraded jobs. Code rollbacks keep `/var/lib/tsa/serving-db` mounted; disabling
  persistent mode requires draining first and archiving the cluster intact (`deactivateServingDb`).

## Exam traffic and admin login history

- **Exam traffic reporting:** enabled by default (`DEMO_TRAFFIC_ENABLED=true`, stored under `TSA_TRAFFIC_DIRECTORY` or
  `<state-dir>/traffic`, 30-day pseudonymous lifecycle events and 12-month hourly rollups, off the answer-save path).
  Set `DEMO_TRAFFIC_EXCLUDE_SECRET` on the VPS and PC smoke runner (`scripts/verify-public-live.mjs`) to authenticate
  `x-tsa-traffic-origin: smoke` headers; without it the `smoke`, `benchmark` and `rehearsal` labels are ignored and
  those attempts are counted. `GET /local/admin/traffic` and `GET /local/admin/traffic.csv` are `OWNER`-only;
  the PC reads live VPS summaries over the existing SSH channel with explicit `Live` vs `Local` labels.
- **Admin login history:** `OWNER`-only (`GET /local/admin/audit`), records every login outcome including public-edge
  `ORIGIN_REJECTED`, separates `claimedUsername` from verified `actor`, masks raw IPs (`/24` IPv4, `/48` IPv6) after
  rate-limit/lockout processing, reads `.1` rotation, and surfaces incomplete coverage or audit write failures.
- **Admin login geographic enrichment and export (Task H):** opt-in via `DEMO_GEOIP_DB_PATH` pointing to an offline
  **DB-IP Lite (CC BY 4.0)** or **MaxMind GeoLite2** `.mmdb` file kept outside Git (lazy file-backed reader; supports
  Country + Region `City` DB with automatic Country-only fallback; set `DEMO_GEOIP_PREFER_REGION=false` for Country-only).
  Independent kill-switches: `DEMO_GEOIP_ENABLED=false` disables enrichment while preserving core login auditing;
  `DEMO_GEOIP_EXPORT_ENABLED=false` disables export while preserving auditing/enrichment. Records expire automatically
  after 30 days (`TSA_ADMIN_GEO_FILE`, default `<state-dir>/admin-geo-history.jsonl`), store zero raw IP addresses, and
  export only for `OWNER` via `Xuất khu vực (CSV)` or unadvertised `Ctrl+Alt+Shift+L` after fresh password (+ TOTP when
  enabled), preview, and explicit confirmation.
- **Student contact options (Task I):** set `DEMO_SUPPORT_EMAIL` and optional `DEMO_SUPPORT_ZALO_URL` (`https://zalo.me/...`)
  in `/etc/tsa/demo.env` (never in Git) to display the Vietnamese **Liên hệ hỗ trợ** section on Home, About/Help, and
  Results (never during timed work). Removing `DEMO_SUPPORT_ZALO_URL` disables the Zalo link without rebuilding or
  removing email.

## One-time setup

1. **DNS.** Add an `A` record `tsa.smartnovi.tech` pointing to `103.72.56.139`. Check: `getent hosts tsa.smartnovi.tech`.
2. **Provision** (idempotent; adds the `tsa` user, Node, PostgreSQL 18 binaries, folders and `/etc/tsa/demo.env`):
   `ssh vps 'bash -s' < infra/server/install.sh`
3. **Settings.** Edit `/etc/tsa/demo.env` (`sudo nano`): set `DEMO_UNI_SOURCE_CREDIT` to the real source-credit text. It is
   shown to every student and the service refuses to start without it.
4. **Service unit:** `scp infra/server/tsa-demo.service vps:/tmp/ && ssh vps 'sudo install -m 644 /tmp/tsa-demo.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable tsa-demo'`
5. **Release and Bank:** see "Deploy a release" and "Upload the Bank".
6. **nginx site** (after DNS resolves):
   `scp infra/server/nginx-tsa.conf vps:/tmp/ && ssh vps 'sudo install -m 644 /tmp/nginx-tsa.conf /etc/nginx/sites-available/tsa.smartnovi.tech && sudo ln -sfn /etc/nginx/sites-available/tsa.smartnovi.tech /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx'`
7. **TLS:** `ssh vps 'sudo certbot --nginx -d tsa.smartnovi.tech'` (accept the redirect to https). Certbot renews on its own.

## Shared admin Bank

[ADR-013](../decisions/OPEN_DECISIONS.md#adr-013--shared-admin-bank-approved-2026-12-13) covers this opt-in mode.
The VPS holds the authoritative Bank. The following Bank upload and pull instructions apply to standalone installations.

1. Pause admin writes and check active attempts before a restart. Compare private copies of both Banks, including
   version IDs, content, workflow, answer keys, media hashes, reviews and recheck tags. Check that neither side
   changed during comparison. Stop on unexplained differences. Keep verified backups of both Banks, images and
   sibling state before enabling. Never infer equality from counts or generation alone.
2. Deploy matching committed code using the manual release procedure. Keep the strong owner password on each host.
   Keep `DEMO_LIVE_ADMIN_ENABLED=true` in the service environment. The December 13 deployment sets
   `Environment=DEMO_BANK_SYNC=true` under `[Service]` in `/etc/systemd/system/tsa-demo.service.d/shared-bank.conf`.
   Run `sudo systemctl daemon-reload` after changing the drop-in. Restart the demo
   when no attempts are active. Check health and `sudo -u tsa test -S /var/lib/tsa/bank.sock`.
3. On the PC verify the SSH host key and access with `ssh -o BatchMode=yes vps true`. Use the existing deploy alias
   or set `SSH_TARGET`. Enable `DEMO_BANK_SYNC=true` for the published local demo and restart it.
   With the default PC Bank, a private `.local/bank-sync-enabled` marker also enables this mode on
   `npm start` when no explicit setting is present. The owner-approved PC password lives in
   `.local/adminbao-password` (0600). Only the default connected PC launcher with the marker and no explicit
   password or password hash uses this file. Keep the SSH deploy identity unlocked in the same session. Disable it with `DEMO_BANK_SYNC=false` for rollback. The PC uses SSH
   to run [the relay](../../scripts/bank-relay.mjs) as `tsa`. The socket is private (0600). No nginx change is needed.
   Check the same version and recheck state in both admin pages and confirm the PC reports synced.
4. Keep the private PC `bank-sync/<target>/` folder beside the retained cluster. It holds question keys, cached
   images, the outbox and reviewed conflicts. Keep VPS `bank-receipts/` with the Bank to deduplicate retries.
   Protect both locations like Bank backups. Stop writes before moving either folder.
5. Use code-only releases. The persistent `bank-sync-enabled` marker prevents an old PC workflow from switching
   the Bank with the updated upload script. Do not use older upload scripts, pull commands or local CLI writers.
   For rollback, stop the PC client, preserve its queue, disable sync on both hosts and restore the previous
   release. Remove the shared service drop-in and reload systemd before that restart. Keep the VPS marker and reconcile outstanding work before resuming any standalone transfers.

## Publish a release and Bank

From a clean checkout on the owner's PC, load the deploy key with `ssh-add` and run
`npm run publish:live -- --dry-run`. The check reads the live release over the owner's SSH agent (`SSH_TARGET` defaults
to `vps`), checks public health, and verifies that the local Bank can offer all three section tests and the full
simulation. It saves the Bank and images in `.local/track-b-backups/publish-*` by default, starts PostgreSQL on the
snapshot, and compares its published counts with the source. The snapshot uses `pg_basebackup` if the Bank is open.
Set `TRACK_B_DATA_DIRECTORY` and `TSA_IMAGE_STORE_DIRECTORY` together to use a Bank outside the checkout.
The snapshot then goes beside that Bank in its backup directory.

Run `npm run publish:live` and type `PUBLISH TO LIVE` when prompted. Publishing restarts the public demo and clears
guest attempts in progress. The command ships a new release only when the live commit differs from the checkout,
then stages and switches the Bank and images. It waits for public health and runs the public smoke check with
`--skip-load`. The outcome is appended to `.local/publish-log.jsonl`. The local admin page offers the same check and
publish actions. See [Admin page](ADMIN_PAGE.md#publish-to-the-public-demo).

On a failed smoke check the command prints the applicable rollback commands. With `npm run publish:live -- --rollback`,
it runs them automatically after a failed verification during that confirmed publish. If SSH disconnects during the
upload, confirm which Bank the server is serving before applying any rollback. A dry run leaves a private snapshot on
the PC for inspection. Remove old `publish-*` snapshots when they are no longer needed.

## Deploy a release manually

1. Commit, then tag: `git tag demo-<date>-rc<n>`. Only committed files are shipped.
2. `bash infra/server/release.sh demo-<date>-rc<n>` packs the tag, copies it to the server, runs `npm ci --ignore-scripts`,
   the contract build and the student app build as user `tsa`, switches `current` and restarts the service. The three newest
   releases stay on disk. Before switching, while the service is drained, it runs the new release's
   [`scripts/bank-migrate.mjs`](../../scripts/bank-migrate.mjs) on the server Bank (`TSA_BANK_DIR`, default
   `/var/lib/tsa/track-b`): the persistent serving copy reads that Bank with the new code, so pending migrations are applied
   first, after a backup in `track-b-backups/`. A failed migration, or a Bank newer than the release, leaves `current` and
   the service unchanged. `npm run publish:live` ships code through this script, so a shared-Bank code release migrates
   the live Bank too.
3. Check: `ssh vps 'curl -fsS http://127.0.0.1:4180/healthz'` and `ssh vps 'journalctl -u tsa-demo -n 40 --no-pager'`.
   The log ends with the summary ("Full simulation: offered") when the service is ready.

## Upload the Bank manually

Run on the PC with the local demo and Bank server stopped: `bash infra/server/upload-bank.sh`. It refuses if
`.local/track-b` is open, keeps a local copy in `.local/track-b-backups/pre-upload-*`, checks `bank-generation.json`
to avoid overwriting edits made directly on the live server (pull first with `npm run bank:pull-live` or pass
`--force-overwrite-live`), uploads, stops the service, keeps the previous server Bank as `/var/lib/tsa/track-b.previous`,
installs the new one, records `.local/live-bank-sync.json`, and starts the service. Unless `DEMO_LIVE_ADMIN_ENABLED=true`
is explicitly enabled in `/etc/tsa/demo.env` (ADR-011), the server never edits the Bank directly.

## Live and PC both publish

Owner decision of 2026-12-11 (Q2): the PC and the live site may both publish, and every change made on the live site
is tagged so the PC can recheck it. The owner switched the live admin on on 2026-12-12 (`OPS-112`); it opens at `/student/?page=admin` (`/local/admin/` is
only the API prefix). With `DEMO_LIVE_ADMIN_ENABLED=false` the server is view-only and writes no tags.

- **Tag file.** Every confirmed live change through the admin jobs — single and bulk publish, AI-studio and pool
  publish, withhold, restore and move — appends one JSONL line to `/var/lib/tsa/live-publish-tags.jsonl` (0600, beside
  `bank-generation.json`): version id, display id, action (plus `bulk`, plus the target section for a move), username,
  time, and whether the version came from the free AI API. Publishes from the PC are not tagged. If a tag write fails,
  the job still succeeds (the Bank already changed) and the server log prints `Live publish tag write failed:` — that
  change then has no tag; check `journalctl -u tsa-demo` if the PC queue looks short.
- **Standalone pull.** `npm run bank:pull-live` fetches the tag file like the generation watermark and merges it into
  `.local/live-publish-tags.jsonl`, by tag identity and oldest first. Re-pulling adds nothing, and local rechecks are
  preserved. The merge runs only after the Bank swap succeeds, and an older server release without the file pulls as
  empty. The tags are sibling state, not part of the Bank cluster: a `cp -a` Bank copy does not carry them, and
  restoring the Bank from a backup does not restore them — pull after a restore.
- **PC recheck queue.** The PC admin's **All questions** list has a **Đăng trên web — cần kiểm tra lại** filter and a
  **Đăng trên web** badge on rows changed on live. The detail line names who changed it, when, and whether it is
  free-AI output; **Đã kiểm tra lại** appends a recheck entry (the tag history stays, and a newer live change queues
  the question again).
- **Standalone divergence guard.** `publish:live` from the PC still refuses to overwrite newer live edits: when the
  server generation is ahead it stops and asks for `npm run bank:pull-live` first (or `--force-overwrite-live`).

Implemented in phase 5 (`CONTENT-107`) with unit tests for the tag file, the merge and the jobs; no schema change.

## Daily operation

| Task | Command |
|------|---------|
| Status | `ssh vps 'systemctl status tsa-demo --no-pager'` |
| Live log | `ssh vps 'journalctl -u tsa-demo -f'` |
| Restart (drain first; direct restart clears guest attempts) | `ssh vps 'sudo -n -u tsa /opt/node/bin/node /opt/tsa-platform/current/scripts/bank-activity.mjs'` then `sudo systemctl restart tsa-demo` |
| Health | `curl -fsS https://tsa.smartnovi.tech/healthz` |
| Disk | `ssh vps 'df -h / ; sudo du -sh /var/lib/tsa/*'` |
| Pull live edits back to local PC | `npm run bank:pull-live` |

`track-b-backups/before-start-*` grows by about 4 MB per start and is automatically pruned by rolling retention
(keep last `20` and last `7` days via `TSA_BACKUP_KEEP_LAST` / `TSA_BACKUP_KEEP_DAYS`).

## Pre-made tests

`DEMO_PAPERS_ENABLED=true` turns on "Đề soạn sẵn" ([ADR-017](../decisions/OPEN_DECISIONS.md#adr-017--original-papers-as-pre-made-tests-approved-2026-12-18)):
the `/api/v6` routes, the two buttons on every student card and the list of pre-made full tests. It is `false` by default and
`start-uni-demo` refuses any other value than `true` or `false`. Students see only the sections published in the Bank; the
serving copy carries the papers, their publications and withdrawals with the rest of the Bank. Going live takes the owner's
approval for each step: register the papers on the server Bank (`npm run bank:papers -- apply`), fill or publish each
complete section (the [admin page](ADMIN_PAGE.md#original-papers) or the CLI), then set the variable in the service
environment and restart. Rollback: set it to `false` and restart; the buttons and the v6 routes disappear, random tests are
unchanged, and the paper tables stay unused.

On the server the command starts its own PostgreSQL on the Bank, so it runs in a drained window with the service stopped:
`scripts/bank-activity.mjs begin` and `drain` (as `tsa`), then `systemctl stop tsa-demo`; a reservation also blocks the
drain, so wait until `bank-activity.mjs status` shows no active work. Run it as `tsa` from `/opt/tsa-platform/current`
with `HOME=/var/lib/tsa TRACK_B_DATA_DIRECTORY=/var/lib/tsa/track-b PG_BIN=/usr/lib/postgresql/18/bin` and
`/opt/node/bin/node scripts/bank-papers.mjs`. The release is a `git archive` without `question-inbox`: copy the imported
files of the kíp papers' batch (`question-inbox/math/imported/*SRC-MATH-261124-A*`) to a private folder whose path
contains `/imported/`, pass its parent with `--inbox`, and remove it afterwards. Start the service again at the end
([first rollout](../../plans/reports/live-rollout-261219-0023-premade-tests.md)).

Pre-made full tests are put together by hand ([admin page](ADMIN_PAGE.md#original-papers), migration `041`). A release with that migration shows
none until the owner adds them (**Ghép đề mới** or `bank:papers full-add`), so add them in the same maintenance window.

Students see a published section only when all its question versions share one taxonomy version. `bank:correct` keeps
the parent's taxonomy, so a correction of a question withheld before the 2026-12-06 move into the test pool needs
`bank:question -- --taxonomy-version <test pool> --version <id>` (drained window) and a refill of its slot. A newly
published section reaches students only after a drained restart (the serving copy loads offerings at start). After
publishing, check `/api/v6/papers?scope=…` as a guest, not only `bank:papers status`
([gaps rollout](../../plans/reports/live-rollout-261220-1225-original-paper-gaps.md)).

## Live checks

`node scripts/verify-public-live.mjs https://<host> [--guests 50] [--full 10]` checks the public surface (the bare link redirects to `/student/` through nginx, staff paths 404, foreign
Origin refused), guest isolation, that the delivered test contains no key or staff field, and then runs the given numbers of
concurrent Math section attempts and full 100-question tests, with grading. It needs `DEMO_GUESTS_PER_HOUR` above the guest count.
Restart the service afterwards to clear the test guests and attempts.

## Test creation speed (2026-11-19)

Creating a test re-checks rights and delivery for the whole published pool inside the database. Unmodified, that took about 30 s
for a full 40/20/40 test on this server (8-14 s on a laptop), and simultaneous starts timed out. In public mode the launcher now
applies two exact changes to its disposable database copy (`src/local/public-demo-speedups.mjs`): nested loops are switched off
for the three assembly functions, whose enemy-pair check was planned over intermediate results of an estimated single row, and
the per-question source lookup is computed once per version and cached, with the original kept as a fallback. Every start proves
the cached function equals the original for every version and keeps its owner and execute rights, or it refuses to start.
Result on this server: a first start after restart takes about 7 s, and 50 simultaneous Math section attempts plus 10 simultaneous
full 100-question tests all completed with no 5xx answer (`scripts/verify-public-live.mjs`, release `demo-261119-rc3`).
The retained Bank and the migrations are unchanged; the local (non-public) demo is unchanged.

## Rollback

If both Bank and code changed, restore the Bank before switching back to the previous code.

- **Code:** `ssh vps 'sudo ln -sfn /opt/tsa-platform/releases/<previous> /opt/tsa-platform/current && sudo systemctl restart tsa-demo'`
  (`ls /opt/tsa-platform/releases` lists what is kept).
- **Bank:** `ssh vps 'sudo systemctl stop tsa-demo && cd /var/lib/tsa && sudo rm -rf track-b track-b-images && sudo mv track-b.previous track-b && sudo mv track-b-images.previous track-b-images && sudo systemctl start tsa-demo'`.

## Take the demo down

Stop and disable the service (`sudo systemctl disable --now tsa-demo`), remove the nginx site and its certificate
(`sudo rm /etc/nginx/sites-enabled/tsa.smartnovi.tech && sudo nginx -t && sudo systemctl reload nginx && sudo certbot delete --cert-name tsa.smartnovi.tech`),
delete the DNS record, then delete the data: `sudo rm -rf /var/lib/tsa /opt/tsa-platform /etc/tsa`.
The data on the server is the questions and synthetic guest attempts; there is no personal data.
Record the takedown in [OPEN_DECISIONS](../decisions/OPEN_DECISIONS.md).

## Boundaries

- The firewall (`ufw`) is inactive on this host and is left alone: SSH listens on port 2222, and other projects share the machine.
- The pending operating-system restart on this host is the VPS owner's decision.
- Only ports 80 and 443 reach the demo, through nginx. The app listens on `127.0.0.1:4180` only.
