# Task J — Independent acceptance review (live data and admin visibility)

Date: 2026-12-16 (+07:00) · Reviewer: Claude Code (Opus 5.5), read-only · Range: `92c55c3..4e3c4e7` (15 commits, 82 files, +15,678/−459)

## Verdict

**Locally ready, with three low-severity findings.** No blocking or high-severity defect was found. Every ADR-015 gate that can be measured locally passes. This verdict does not authorize deployment; live cut-over still needs the owner-run VPS checks listed under "Untested or deferred".

## Verification run

| Command | Result |
| --- | --- |
| `npm run verify` | exit 0 (docs check: 0 errors, 0 warnings) |
| `npm run verify:student` | exit 0 — 41 tests pass |
| `node --test --test-concurrency=1` on `tests/integration/local/{exam-traffic,maintenance-window,persistent-serving-db,shared-bank-safeguards,uni-demo-public,admin-page}.test.mjs` and `tests/integration/student-runtime/backup-restore.test.mjs` | exit 0 — 46/46 pass (≈8 min, real PostgreSQL 18) |
| Disposable reproduction of finding 1 (scratch script, no repo change) | Reproduced: 0 lines kept, 1 expected |

`.local/track-b` was not touched. No processes were left running.

## Findings

### 1. Geographic store purge can drop a concurrent login record — Low

`src/local/admin/admin-geoip.mjs:744-758`. `purgeExpired()` reads the file, then queues `writeAllAtomic(kept)` **behind** any `append()` that arrived during the read. The rewrite then overwrites the newly appended line.
- **Reproduction:** append a 40-day-old entry, start `purgeExpired()`, append a fresh entry before it resolves. The file ends with 0 lines; 1 was expected.
- **Impact:** a login that happens while an owner runs a geo export preview (query triggers purge) loses its geographic row. Core login audit (`admin-audit`) is unaffected.
- **Smallest fix:** do the read-filter-write inside one `writeQueue` task (`writeQueue = writeQueue.then(async () => { const all = await readAllRaw(); … await writeAllAtomic(kept) })`), and add a test for this ordering.

### 2. Geographic 30-day purge only runs at startup and on export — Low

`src/local/uni-demo.mjs:656` (startup) and `admin-geoip.mjs:763` (query) are the only callers of `purgeExpired`. A server running longer than 30 days with no export keeps expired rows on disk, against the phase-3 requirement for an "automatic purge".
- **Smallest fix:** call `geoStore.purgeExpired()` from the existing `trafficMaintenanceTimer` interval (`uni-demo.mjs:602`). This adds no new timer or service.

### 3. Traffic exclusion is spoofable when `DEMO_TRAFFIC_EXCLUDE_SECRET` is unset — Low

`src/local/exam-traffic.mjs:350-352`: `hasValidExclusionToken()` returns `true` when no secret is configured. Any student can then send `x-tsa-traffic-origin: smoke` (`src/http/attempts.mjs:312`) to hide their attempts from the traffic calendar. Reconciliation will not re-add them, because `excludedAttempts` short-circuits.
- **Impact:** reporting accuracy only. Exams, saves and grading are unaffected.
- **Smallest fix:** fail closed when no secret is configured (treat the labels as not excluded), or log a startup warning. Either way, set the secret on the VPS as the runbook already says (`docs/guides/PUBLIC_DEMO_RUNBOOK.md:80`).

### Note (not a defect)
- `infra/server/upload-bank.sh` passes `TSA_MAINTENANCE_TOKEN` as an SSH positional argument, so it shows in the remote process list while the script runs. This is acceptable on a single-user VPS. Pass it via stdin if the host is ever shared.

## Criteria checked

| Area | Evidence | Status |
| --- | --- | --- |
| Release safeguards vs active exams | `upload-bank.sh` preflight blocks shared authority, wrong target, missing backup, newer remote generation (unless forced), unavailable/stale/non-zero activity — force does **not** bypass the activity check | PASS (tests) |
| Drained maintenance | `src/local/maintenance.mjs`, `maintenance-window` unit + integration suites | PASS (tests) |
| Persistent serving DB | migration `038` is additive (new table + `SECURITY DEFINER` mint function, `tsa_identity` only); `preparePublicGuestIdentity` `preserveActiveSessions` revokes only base-actor/unbound sessions; no `DELETE`/trigger disabling on attempts or sessions (only cache-table probes in `public-demo-speedups.mjs:136`) | PASS |
| Non-recycling guest minting | `tsa_private.mint_synthetic_guest()` uses fresh `gen_random_uuid()` | PASS |
| Task D optimizations, independently reversible | env toggles per ADR-015 §C; `tests/ai/task-d-optimizations.test.mjs` | PASS |
| ADR-015 resource budget | `plans/reports/adr015-cgroup-benchmark-261215.md`: +6.9 MB idle RAM, −2.98 pp idle CPU, save p95 −8.4 %, exam-gen p95 −17 %, 0/500 failed saves | PASS locally; VPS disk pending |
| Traffic events off the save path, dedup, retention | lifecycle hook only on create/start/submit, skipped on replays (`attempts.mjs:310`); `eventKey` dedup; 30 d / 12 mo retention; backpressure shedding | PASS (finding 3 aside) |
| Role boundaries | OWNER-only GET/POST sets, denied attempts audited (`admin-routes.mjs:589`, `:844`) | PASS |
| Masked IPs / trusted proxy | `resolveClientIp` trusts XFF only from a loopback peer and uses the last entry, matching `nginx-tsa.conf` `$proxy_add_x_forwarded_for` | PASS |
| Geo export | fresh password + TOTP when enabled, single-use session-bound 5-min token, explicit `confirm`, `no-store`, formula-safe CSV, audited, independent kill-switches | PASS (findings 1–2 aside) |
| Contact options | env-only values; `rel="noopener noreferrer"`, clipboard fallback; not shown during timed work | PASS (tests) |

## Untested or deferred

- Live VPS hardware, `/var/lib/tsa` free-disk reserve and live concurrency calibration (owner-run, `REQUIRES_VERIFICATION`).
- Real DB-IP / GeoLite2 `.mmdb` file: only the synthetic MMDB built in tests was exercised.
- Manual browser check of `Ctrl+Alt+Shift+L` across browsers/OS shortcuts (unit-tested via `isGeoExportShortcut` only).
- Real support email / Zalo values (not in Git by design).
- Optional Phase-4 follow-ups (9a save-status unification, maintenance notice) were not assigned and not checked.

## Resolution (2026-12-16, owner asked for all three to be fixed)

1. `purgeExpired()` now reads, filters and rewrites inside one `writeQueue` task. A new test in `tests/ai/admin-geoip-export.test.mjs` failed against the old code and passes now.
2. The existing 60-second maintenance timer in `src/local/uni-demo.mjs` now also calls `geoStore.purgeExpired()`.
3. `hasValidExclusionToken()` fails closed when no secret is configured. The unit and integration traffic tests now configure the secret, a new unit test proves that unauthenticated labels are counted, `scripts/benchmark-capacity.mjs` sends the token when it is set, and the runbook says so.

After the fixes: `npm run verify` exit 0; `node --test` on the two unit files 13/13 pass; `tests/integration/local/{exam-traffic,uni-demo-public,admin-page}.test.mjs` 33/33 pass.

## Unresolved questions

- Set `DEMO_TRAFFIC_EXCLUDE_SECRET` on the VPS and the PC smoke runner before the next deploy. Until then, smoke runs against live count as real traffic.
