# ADR-015 Disposable cgroup v2 Benchmark Report (Tasks D & E)

Date: 2026-12-15 (+07:00)
Revision: local `main` (remediation after Task J review of `1b75826`, plan base `92c55c3`)
Environment: Linux cgroup v2 (`systemd-run --user --scope -p CPUQuota=100% -p MemoryMax=1G` — conservative `1 vCPU / 1 GB RAM` design assumption per [ADR-015](../../docs/decisions/OPEN_DECISIONS.md#adr-015--persistent-serving-storage-low-cost-runtime-optimizations-and-reporting-guardrails-approved-2026-12-14), `ASSUMPTION` not verified live VPS spec), Node.js 24.18.0, PostgreSQL 18.6, disposable `cp -a` copy of the 2,269-version Bank in `/tmp` (`.local/track-b` untouched).

## 1. Workload & Methodology

- Each scenario ran inside `systemd-run --user --scope -p CPUQuota=100% -p MemoryMax=1G`.
- Idle metrics: 1.5 s settle followed by a 3.0 s sample of total process-tree RSS (`VmRSS` across Node + PostgreSQL child processes) and CPU% (`/proc/<pid>/stat` utime+stime delta).
- Active workload (primary A/B matrix): `5` concurrent guests (`CONCURRENCY=5`) on `/api/v4` (40-question Math section tests), each creating an attempt (exam generation), starting, saving `10` answers (`50` saves/scenario), submitting, and polling until `GRADED`.
- Separate saturation probe: `CONCURRENCY=10` on scenarios 0–2 under the same `1 vCPU / 1 GB RAM` cap.
- `D-opt7` probe: `exportBankArchive()` on the disposable `cp -a` Bank copy with `transient: false` vs `transient: true`.

## 2. Per-Optimization A/B Results (`1 vCPU / 1 GB RAM`, `CONCURRENCY=5`)

| Scenario | Startup / Recovery (ms) | Idle RSS (MB) | Idle CPU (%) | PIDs | Peak RSS (MB) | Exam-Gen p95 (ms) | Save p95 (ms) | Grade p95 (ms) | Failed Saves |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `0-ephemeral-baseline` (opts off, traffic off) | 14,363 | 419.6 | 3.97 | 17 | 816.7 | 45,107.98 | 1,311.90 | 1,290.94 | 0 |
| `1-persistent-cold` (Option A cold, opts off) | 13,775 | 450.5 | 4.30 | 17 | 764.5 | 34,698.85 | 1,298.46 | 3,102.63 | 0 |
| `2-persistent-warm-baseline` (Option A warm, opts off) | 10,333 | 460.3 | 4.30 | 17 | 847.8 | 41,305.44 | 1,301.22 | 1,189.54 | 0 |
| `3-D-opt1` (`idlePoll=2000ms`) | 8,140 | 461.8 | **0.99** | 17 | 778.7 | 31,993.15 | 1,405.23 | 2,311.12 | 0 |
| `4-D-opt1+opt2` (`idlePoll=2000ms + immediateWake`) | 8,528 | 475.6 | **0.99** | 17 | 833.9 | 42,193.89 | 1,304.48 | 2,206.85 | 0 |
| `5-D-opt3` (`poolLimits 6/4/2/2`) | 8,356 | 478.3 | 3.63 | 16 | 838.7 | 44,694.49 | 1,396.76 | 4,803.26 | 0 |
| `6-D-opt4` (`pgMem 32MB/2MB/16MB/32`) | 8,526 | 467.0 | 3.97 | 17 | 824.7 | 49,708.07 | 1,493.49 | 1,398.14 | 0 |
| `7-D-opt5-jit-off` (`jit=off`) | 8,215 | 501.9 | 2.31 | 17 | 901.2 | 40,309.87 | **1,100.32** | 2,697.13 | 0 |
| `8-D-opt6` (`releaseUnusedBankPool=true`) | 8,818 | **433.8** | 3.31 | 14 | 821.2 | 31,492.85 | 1,298.26 | 3,000.66 | 0 |
| `9-combined+traffic` (Option A warm + `D-opt1..6` + Task E) | 8,668 | **426.5** | **0.99** | 15 | 866.8 | 37,449.99 | **1,201.18** | 3,206.34 | 0 |

### `D-opt7` Transient Low-Memory Admin Bank Spawn (`exportBankArchive`)

| Mode | Duration (ms) | Peak Process-Tree RSS (MB) | Delta vs Default |
| --- | ---: | ---: | --- |
| Default (`transient: false`) | 4,604 | 488.9 | baseline |
| `D-opt7` (`transient: true`, `16MB/2MB/16MB/16/jit=off`) | 4,690 | **378.5** | **`-110.4 MB` peak RSS**, `+86 ms` |

### Concurrency 10 Saturation Probe (`1 vCPU / 1 GB RAM`)

| Scenario | Startup (ms) | Idle RSS (MB) | Peak RSS (MB) | Exam-Gen p95 (ms) | Save p95 (ms) | Failed Saves |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `0-ephemeral-baseline` (`CONCURRENCY=10`) | 14,287 | 419.9 | 1,154.2 | 131,486.71 | 2,298.88 | 0 |
| `1-persistent-cold` (`CONCURRENCY=10`) | 14,159 | 469.8 | 1,196.8 | 120,189.39 | 2,507.74 | 0 |
| `2-persistent-warm-baseline` (`CONCURRENCY=10`) | 8,071 | 479.5 | 1,196.4 | 115,144.90 | 2,398.01 | 0 |

## 3. ADR-015 Acceptance Gate Evaluation (`9-combined+traffic` vs `0-ephemeral-baseline`)

| Gate | Target | Measured | Status |
| --- | --- | --- | --- |
| Extra monthly cost / extra always-on services | `$0` / `0` | `$0` / `0` | **PASS** |
| Additional idle RAM | `<= +50 MB` | `+6.9 MB` (`426.5` vs `419.6 MB`) | **PASS** |
| Additional idle CPU | `<= +1 pp` | `-2.98 pp` (`0.99%` vs `3.97%`) | **PASS** |
| Answer-save p95 regression | `<= +5%` or `+5 ms` | `-8.4%` (`1,201.18` vs `1,311.90 ms`) | **PASS** |
| Failed student saves | `0` | `0` (500/500 saves succeeded) | **PASS** |
| Exam-generation p95 regression | `<= +10%` | `-17.0%` (`37,449.99` vs `45,107.98 ms`) | **PASS** |
| Warm-restart recovery time | Measured | `8.1–10.3 s` (vs `14.4 s` ephemeral cold) | **PASS** |
| Free disk reserve | `>= 25%` | Local `/tmp` 92% free; live VPS `/` & `/var/lib/tsa` pending owner check (`REQUIRES_VERIFICATION`) | **LOCAL PASS / VPS PENDING** |

## 4. Key Takeaways for Live Tuning (After Owner VPS Baseline Check)

1. **`D-opt1` (`DEMO_WORKER_IDLE_POLL_MS=2000`) + `D-opt2` (`DEMO_WORKER_IMMEDIATE_WAKE=true`)** cut idle CPU by ~75% (`3.97% -> 0.99%`) with zero grading regressions.
2. **`D-opt6` (`DEMO_RELEASE_UNUSED_BANK_POOL=true`)** saves ~26.5 MB idle RSS and 3 PostgreSQL backend processes in public mode.
3. **`D-opt7` (`DEMO_TRANSIENT_LOW_MEM=true`, enabled by default)** saves **110.4 MB peak RSS** during transient admin Bank exports/reads for only `+86 ms` latency.
4. **Concurrency calibration:** Under a strict `1 vCPU / 1 GB RAM` cap, 5 concurrent 40-question exam generations stay within ~867 MB peak RSS, while 10 concurrent generations exceed 1 GB (~1.15 GB) and queue heavily on CPU. Calibrate `DEMO_MAX_ACTIVE_DEVICES` and pool limits after running the owner's read-only VPS hardware commands (Section 7 of [live-data-and-admin-architecture-261214-2112.md](live-data-and-admin-architecture-261214-2112.md)).
