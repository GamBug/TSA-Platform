# Live Data, Low-Cost VPS Architecture & Storage ADR Report (Tasks A & A2)

Date: 2026-12-14 (+07:00)
Base revision: `d35f5a4` (`main`, plan base `92c55c3`)
Role: Read-only analyst consolidated into integrator record on owner confirmation (2026-12-14 20:36 and 21:12 +07:00).
Related records: [Plan](../261214-2004-live-data-and-admin/plan.md), [Task prompts](../handoffs/live-data-and-admin-20261214-2010.md), [ADR-015](../../docs/decisions/OPEN_DECISIONS.md#adr-015--persistent-serving-storage-low-cost-runtime-optimizations-and-reporting-guardrails-approved-2026-12-14).

## 1. Existing Resource Architecture & Evidence Separation

### Verified runtime architecture (`VERIFIED` in source)

- **Public edge (`nginx`)**: Shared system nginx proxies `80/443` to `127.0.0.1:4180`, serves static `waiting-room.html` (`2,636 bytes`) on `502/503/504` at zero Node/DB cost, and declares 30 MB shared memory (`tsa_conn`, `tsa_guest_req`, `tsa_feedback_req`) in [nginx-tsa.conf](../../infra/server/nginx-tsa.conf).
- **Node.js processes**: Two always-running Node 24.18.0 processes (`scripts/start-uni-demo.mjs` parent + `--demo-worker`) managed by [tsa-demo.service](../../infra/server/tsa-demo.service). The worker serves HTTP, holds the in-memory Bank snapshot (2,269 versions), `capacityGate`, `adminAuth` sessions/lockouts, the private `bank.sock` Unix socket, and the exam sweeper/grading loop.
- **Background worker loop**: `pollMilliseconds: 100` in [track-b.mjs](../../src/local/track-b.mjs) and [student.mjs](../../src/local/student.mjs) executes two PostgreSQL transactions every 100 ms (`exam_worker_sweep` + `exam_worker_claim` = 20 tx/s) even at zero active attempts.
- **PostgreSQL 18 lifecycle**: One always-running serving PG18 postmaster on a disposable `PrivateTmp` copy (`/tmp/tsa-uni-demo-*/cluster`, Unix socket only) with PG18 default memory/connection flags (`shared_buffers=128MB`, `max_connections=100`, `work_mem=4MB`, `jit=on`) in [postgres.mjs](../../src/local/postgres.mjs). Startup runs a transient PG18 postmaster on `/var/lib/tsa/track-b` (`pg_dump`), restores into the temp cluster, and runs a second `backupLocalDatabase()` on the temp cluster. Every live admin Bank write spawns a concurrent transient PG18 postmaster (`adminJobs`), followed by another transient start in `refreshLiveSnapshot()`.
- **Connection pools**: `examPool` (`max: 16`), `identityPool` (`max: 8`), `bankPool` (`max: 6`, unused after startup in `publicMode`), and `workerPool` (`max: 4` default), all with `idleTimeoutMillis: 5000` ([track-b.mjs](../../src/local/track-b.mjs), [pool.mjs](../../src/modules/database/pool.mjs)).
- **Backups & local store sizes**: Rolling `before-start-*` retention keeps last `20` and `7` days (~4 MB each, [database-backup.mjs](../../src/local/database-backup.mjs)). Verified local PC `du -sh` sizes: `.local/track-b` `251M`, `.local/track-b-images` `3.3M`, `.local/bank-sync` `11M`, `.local/ai-studio` `7.7M`, `.local/admin-audit.jsonl` `8.0K`.

### Evidence separation

- **Verified live measurements**: `demo-261213-rc2` (`a74b275`) passed `--skip-load` public smoke on 2026-12-13; PC synced 2,269 versions + 84 image refs ([PROJECT_STATE.md](../../docs/agents/PROJECT_STATE.md)).
- **Historical VPS benchmark**: `demo-261119-rc3` (2026-11-19, prior to ADR-011..014 and `examPool 4->16`) completed 50 Math + 10 full 100-question tests with zero `5xx`; first start after restart ~7 s ([PUBLIC_DEMO_RUNBOOK.md](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md)). No VPS RAM/CPU telemetry recorded.
- **Local PC benchmark (2026-12-10)**: On a `cp -a` Bank copy (`examPool max: 16`, `identityPool max: 8`), process-tree RSS scaled from `975 MB` (5 concurrent) to `1,964 MB` (20 concurrent) and `2,642 MB` (50 concurrent) ([capacity-and-optimization-report.md](capacity-and-optimization-report.md)). Uncapped `examPool=16` risks OOM on a 1–2 GB VPS.
- **Unknown VPS specifications (`REQUIRES_VERIFICATION`, owner-run only)**: vCPU count/steal, total RAM/swap, `/tmp` filesystem type (`tmpfs` vs disk), free disk on `/` and `/var/lib/tsa`, co-hosted app memory footprint, current `DEMO_MAX_ACTIVE_DEVICES`, live nginx proxy/CDN topology, and live TOTP/sub-admin state.

## 2. Store Inventory, Authority & Rollback

| Store | PC Path | VPS Path | Authority | Lifetime / Retention | Rollback & Protection |
| --- | --- | --- | --- | --- | --- |
| Retained Bank | `.local/track-b` | `/var/lib/tsa/track-b` | VPS (shared mode, ADR-013) | Persistent | `before-start-*` rolling (`20`/`7d`), standalone `*.previous`; never write from tests. |
| Image library | `.local/track-b-images` | `/var/lib/tsa/track-b-images` | VPS (PC caches by hash) | Persistent | Include in matched backup set with Bank and receipts. |
| Serving DB (sessions, attempts, answers, scores) | Temp (or persistent copy in tests) | `/var/lib/tsa/serving-db` (Task D, Option A) | Host runtime only | Persistent per epoch; bounded by drained epoch rotation | Keep mounted on compatible code rollback; drain + archive before deactivating persistent mode; never delete rows in place. |
| Shared Bank markers & receipts | `.local/bank-sync-enabled`, `.local/adminbao-password` | `/var/lib/tsa/bank-sync-enabled`, `bank.sock`, `bank-receipts/` | VPS (socket & receipts) | Persistent | Preserve across code rollback; reconcile retries before any restore. |
| PC replica cache & outbox | `.local/bank-sync/<target>/` | N/A | PC queue; VPS canonical snapshot | Persistent | Preserve `outbox.json` & `reviewed-*.json` when disabling sync. |
| Live publish tags | `.local/live-publish-tags.jsonl` | `/var/lib/tsa/live-publish-tags.jsonl` | VPS (synced in snapshot) | Persistent append-only | Include in matched backup set. |
| Admin accounts & TOTP | `.local/admin-accounts.json` | `/var/lib/tsa/admin-accounts.json` | Per-host independent | Persistent (`0600`) | Never sync across hosts; include in host-local private backup inventory. |
| Admin audit log | `.local/admin-audit.jsonl` (+ `.1`) | `/var/lib/tsa/admin-audit.jsonl` (+ `.1`) | Per-host independent | `10 MiB` x 2 rotation; mask raw IP after permitted processing | Never replicate raw IPs; preserve core audit when GeoIP disabled. |
| Student feedback | `.local/student-feedback.jsonl` | `/var/lib/tsa/student-feedback.jsonl` | Per-host (live VPS authoritative for students) | `10,000` rows / `10 MiB` compaction | Expose read-only live summaries to PC over SSH with `Live` vs `Local` label. |
| Traffic events & hourly rollups (Task E) | Optional PC aggregate pull | Serving DB / host-local bounded store | VPS runtime | 30d pseudonymous events; 12mo hourly rollups | Off answer-save path; independent kill-switch; zero student answers/keys/IPs. |
| Admin GeoIP metadata (Task H) | Local optional | Separate 30d store + offline MMDB | Host-local | 30d auto-purge; lazy file-backed DB | Independent enrichment/export kill-switches; Country+Region preferred, Country-only fallback. |
| AI Studio & ledgers | `.local/ai-studio/` | `/var/lib/tsa/ai-studio/` (`<=100 MiB`) | Separate per host | Persistent | Never sync credentials or chats; only explicit Bank actions cross hosts. |

## 3. Mandatory Storage ADR Resolutions (Task D, Option A)

Selected architecture: **Option A — convert the existing always-running serving PG18 runtime to persistent `/var/lib/tsa/serving-db`** (0 extra always-on PG postmasters; rejects Option B separate always-on PG instance, C1 write-journal replay, and C2 merging runtime into the retained Bank).

Six mandatory corrective-review findings resolved before implementation:

1. **`bootstrapLocalSyntheticIdentity()` guest rejection** ([local-synthetic.mjs](../../src/modules/identity/local-synthetic.mjs)): add explicit opt-in persistent-serving validation that verifies all 7 `LOCAL_SYNTHETIC_ACTORS` plus strict synthetic `CANDIDATE`-only namespace checks on existing guest rows (fail-closed on any unexpected actor or role).
2. **`preparePublicGuestIdentity()` session revocation** ([local-synthetic.mjs](../../src/modules/identity/local-synthetic.mjs)): split fresh Bank-archive initialization (keep full revocation) from reopening an existing persistent serving DB (`preserveActiveSessions: true` preserves active non-expired `CANDIDATE` guest sessions while revoking non-guest staff sessions in `guestsOnly` mode).
3. **`attempts_no_delete` & append-only immutability triggers** ([002_exam_integrity.sql](../../db/migrations/002_exam_integrity.sql), [003_local_identity.sql](../../db/migrations/003_local_identity.sql)): **never** weaken triggers or `DELETE` historical attempts, answers, or sessions in place. Bound serving-DB disk growth via **planned drained serving-DB epoch rotation** under Task C maintenance lock (once `CREATED + IN_PROGRESS == 0` and ungraded jobs `== 0`), flushing Task E hourly rollups first and pruning expired closed epoch archives.
4. **Strict non-recycling of guest identities** ([local-synthetic.mjs](../../src/modules/identity/local-synthetic.mjs)): **never** recycle a `user_id` that has had a session or attempt. Add additive migration `038_*` for on-demand single-use synthetic guest minting (`urn:tsa:local-synthetic`, `CANDIDATE`-only role) so a long-lived persistent epoch never exhausts a fixed pool and never exposes prior students' history or results.
5. **Rollback preserves acknowledged student writes**: code rollback (N -> N-1) keeps `/var/lib/tsa/serving-db` mounted via additive-only compatibility; disabling persistent mode is allowed only after Task C drain confirms zero active/ungraded work and archives `/var/lib/tsa/serving-db` intact; backup restores freeze writes, compare committed watermarks/receipts, and archive newer state before restoring.
6. **Unified save-status indicator**: `AttemptScreen` already displays `Đã lưu lúc HH:MM` while `SimulationScreen` displays static `Đã lưu`. Optional follow-up `9a` unifies both into one shared save-status indicator with offline/reconnect recovery guidance rather than duplicating UI.

Additional verified idempotency requirements: make `installDemoPreparation()` ([demo-preparation.mjs](../../src/local/demo-preparation.mjs)), `seedUniDemoOfferings()` ([uni-demo-seed.mjs](../../src/local/uni-demo-seed.mjs)), and `public-demo-speedups.mjs` cache refresh idempotent across warm restarts and incremental Bank syncs.

## 4. Low-Cost Runtime Optimizations (Independently Reversible in Task D)

Each optimization lands as an independently toggleable/reversible change so its impact is measured individually while preserving grading correctness, deadline enforcement, automatic expiration, and exactly-once processing:

1. **D-opt1**: Adaptive idle worker polling (`DEMO_WORKER_IDLE_POLL_MS`, fast when active/pending work exists, backed off when idle).
2. **D-opt2**: Immediate worker wake-up on grading submission/expiry trigger (reusing `wakeTimer`; SQL lease remains sole authority).
3. **D-opt3**: Configurable DB connection pool limits (`DEMO_PG_EXAM_POOL_MAX`, `DEMO_PG_IDENTITY_POOL_MAX`, `DEMO_PG_WORKER_POOL_MAX`; no hardcoded concurrency caps).
4. **D-opt4**: Configurable PostgreSQL memory settings (`DEMO_PG_SHARED_BUFFERS`, `DEMO_PG_WORK_MEM`, `DEMO_PG_MAX_CONNECTIONS`, `DEMO_PG_MAINTENANCE_WORK_MEM`; full ACID/`fsync` preserved).
5. **D-opt5**: `DEMO_PG_JIT` toggle (`on` vs `off`), benchmarked before choosing default.
6. **D-opt6**: Close unused `bankPool` after startup seeding in `publicMode` where `bankHandler` is `null`.
7. **D-opt7**: Lower-memory PG settings for transient admin Bank spawns (`exportBankArchive`, `adminJobs`, `refreshLiveSnapshot`).

## 5. Graceful Degradation & Infrastructure Budget

Priority order under resource pressure: (1) existing student saves & submissions, (2) existing exam continuity & grading, (3) new student admission (bounded by `capacityGate` + static `waiting-room.html`), (4) administrative operations (serialized `adminJobs` + low-RAM transient PG), (5) reporting, exports, and optional analytics (independent kill-switches + automatic backpressure shedding with explicit gap markers).

Adopted validation gates (conservative design assumption: **1 vCPU / 1 GB RAM shared VPS** — `ASSUMPTION`, not verified VPS spec):

- `$0` additional monthly infrastructure cost; `0` additional always-running services.
- Additional idle RAM `<= 50 MB`; preserve sufficient memory for OS and co-hosted apps.
- Additional idle CPU `<= 1 percentage point`.
- Answer-save `p95` regression `<= 5%` or `+5 ms` (whichever is larger); `0` failed student saves under supported load.
- Exam-generation `p95` regression `<= 10%`.
- At least `25%` free disk reserve across `/` and `/var/lib/tsa`.
- VPS remains fully functional when the owner's PC is offline.

## 6. Benchmark Matrix (Disposable Local Copies Only)

Test under Linux cgroups v2 (`1 vCPU / 1 GB`, `1 vCPU / 2 GB`, `2 vCPU / 2 GB`, `2 vCPU / 4 GB` — hypothetical profiles, not verified VPS specs) across safe concurrencies from `{5, 10, 20, 30, 50}` on a `cp -a` Bank copy (never `.local/track-b`):

- A/B baseline vs each `D-opt1..D-opt7` (including `JIT on` vs `off`).
- Mixed workload: concurrent exam starts (`/api/v4` + `/api/v5`), answer saves, grading, Task E analytics/CSV, transient admin Bank backup/write, Task C drained restart, and Task D crash/restart recovery.

## 7. Required Owner-Run VPS Baseline Commands (`REQUIRES_VERIFICATION`)

```bash
nproc && lscpu | grep -E 'Model name|CPU\(s\):' && free -h && df -h / /tmp /var/lib/tsa && findmnt -T /tmp -o TARGET,FSTYPE,SIZE,AVAIL
systemctl status tsa-demo --no-pager | head -n 25
ps -eo pid,ppid,user,pcpu,pmem,rss,comm --sort=-rss | head -n 20
sudo du -sh /var/lib/tsa/* /opt/tsa-platform/releases/* 2>/dev/null
sudo grep -Ev '^\s*#|^\s*$|PASS|KEY|SECRET|TOKEN|TOTP' /etc/tsa/demo.env
sudo ls -la /etc/systemd/system/tsa-demo.service.d/ 2>/dev/null || true
sudo grep -nE 'proxy_set_header|limit_|error_page|client_max_body_size|listen' /etc/nginx/sites-available/tsa.smartnovi.tech
/usr/lib/postgresql/18/bin/postgres --version
```
