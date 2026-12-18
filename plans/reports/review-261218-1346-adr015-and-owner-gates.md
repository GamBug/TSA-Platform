# ADR-015 review of the handbook, topics and exam UI work, and the owner's gates — 2026-12-18

Reviewer: Claude Code (Opus 5.5), local, read-only on the retained Bank · Range: `da913b5^..1361105` (15 commits ahead of
`origin/main` at `5f8f379`; 144 files, +5,413/−778) and the traffic and history styling commit that follows it.

## Verdict

**Locally ready for the owner's release steps.** The work stays inside ADR-015: no new service, timer or daemon, no change to
`packages/contracts` or a student route, and the one migration is additive apart from widening one session check. Exam
generation is not slower with topic labels and the three-attempt reuse window (measured below). Nothing here authorizes a
push, a deployment or a live Bank change; those are listed under "Owner gates".

## ADR-015 checks

| Area | Evidence | Status |
| --- | --- | --- |
| Extra services or timers | None added. The pixel cat runs in the browser; the waiting room is still one static file (3,823 bytes) | PASS |
| Contracts and routes | `git diff` shows no change under `packages/contracts`; `src/http/attempts.mjs` only passes `reuseWindowAttempts` through; `local-auth.mjs` gives the guest cookie a 30-day max-age | PASS |
| Migration `039` | New append-only table `tsa.question_topic_labels` (`reject_immutable_row` trigger, bound to the version's content hash), a `SECURITY DEFINER` label reader granted to `tsa_exam` only, a reuse-history function, re-created assembly functions, and the session check widened from 8 hours to 30 days (staff sessions are still issued for 8 hours by the application). No row is deleted or rewritten; migrations `001`–`038` are unchanged | PASS (ADR-016) |
| Immutable history and guests | The reuse window only reads past attempts; guests are still minted single-use (migration `038`), never recycled | PASS |
| Waiting room | The 503 page and the static route send a hash-based Content-Security-Policy, so its countdown, retry and cat run under the public `script-src 'self'` policy; `X-Frame-Options DENY` kept | PASS (tests) |
| Exam generation p95 (gate: at most +10 %) | Table below: median p95 65.5 s with labels and window against 65.9 s before (−0.6 %) | PASS |
| Failed saves (gate: 0) | 0 failed in 9 runs (45 guests, 450 saves) | PASS |
| Idle RAM and CPU | Not re-measured: the change adds no idle work on the server | PASS by construction |
| Free disk on the VPS | Labels add one small row per question version | Pending owner VPS check (`REQUIRES_VERIFICATION`) |

### Benchmark

`scripts/benchmark-capacity.mjs --levels 5` inside `systemd-run --user --scope -p CPUQuota=100% -p MemoryMax=1G` (the
conservative 1 vCPU / 1 GB assumption), 5 concurrent guests, 30 % full simulations, each on its own `cp -a` copy made by
the script. "Before" is the retained Bank (no topic labels) with `DEMO_REUSE_WINDOW=lifetime`, the old selection.
"After" is the rehearsal copy with all 1,054 labels applied and the 21 Science versions withheld, with the default window of
three attempts. Runs alternated to spread machine noise.

| Run | Create p50 (ms) | Create p95 (ms) | All requests p50 (ms) | Process-group RSS (MB) |
| --- | ---: | ---: | ---: | ---: |
| Before 1 | 49,772 | 56,102 | 205 | 595 |
| After 1 | 57,085 | 66,009 | 306 | 775 |
| Before 2 | 57,092 | 65,406 | 390 | 705 |
| After 2 | 47,580 | 54,946 | 295 | 577 |
| Before 3 | 58,114 | 66,326 | 308 | 642 |
| After 3 | 59,499 | 65,015 | 206 | 721 |
| Before 4 | 59,589 | 67,877 | 295 | 731 |
| After 4 | 58,483 | 66,265 | 200 | 701 |
| Window only (no labels) | 55,885 | 65,188 | 313 | 574 |

Medians: create p95 before 65,866 ms, after 65,512 ms; all-requests p50 before 302 ms, after 251 ms. One pair alone
(Before 1 against After 1) would have suggested +18 %; the repeats show that spread is noise. The single-request workload
of this script is heavier than the 2026-12-15 cgroup report's, so its absolute numbers are not comparable with that report.

## Owner gates

Each is the owner's action; agents have no SSH access and push only when asked.

1. **Push.** `git push origin main` (every local commit after `5f8f379`), then watch the `verify` and `verify-db` jobs.
2. **VPS baseline (ADR-015, still pending).** Read-only: free disk on `/` and `/var/lib/tsa` (at least 25 % free), memory
   and CPU at idle, before the release.
3. **Science passages.** Withhold the 21 display ids of the
   [audit](science-passages-261218-1125-audit-and-withhold.md) on the live admin page (reason "Science question without its
   reading passage"), or run the private specification `.local/withhold-261218/spec.json` on the VPS Bank after a backup.
   Served Science then reads 233, below the 240 that six disjoint full tests need, so new Science passages come next.
4. **Release.** `npm run publish:live -- --dry-run`, then `npm run publish:live` and type `PUBLISH TO LIVE`. The restart
   applies migration `039` to the serving database; publish in a quiet window (the drain refuses while exams run).
5. **Topic labels on the live Bank.** In a maintenance window on the VPS as user `tsa` with
   `TRACK_B_DATA_DIRECTORY=/var/lib/tsa/track-b`: `npm run bank:topics -- apply --labels <file>` (dry run), then
   `npm run bank:topics -- apply --labels <file> --confirm "LABEL n"` ([guide](../../docs/guides/TOPIC_LABELS.md)). The PC's
   file `.local/topic-labels/labels.json` holds 1,054 labels from the 2026-12-16 snapshot; re-run `propose` on a fresh
   snapshot first if the live Bank changed. Until labels are applied tests still assemble, with no topic caps.
6. **Jev 1.16.** One real studio batch with `OPENROUTER_API_KEY` set, inside the $1 cap, to confirm the model id
   `typesafe/jev-1.16` answers; this also closes the unverified Jev batch of the post-pitch plan. Done 2026-12-18: five
   studio questions, all answered by `typesafe/jev-1.16-20261216`, $0.000151.
7. **Traffic secret.** Set `DEMO_TRAFFIC_EXCLUDE_SECRET` on the VPS and on the PC smoke runner (open since the
   2026-12-16 acceptance review), otherwise smoke runs count as real traffic.

## Finished after the first version of this report

- The admin toolbar's "Gọn" switch (comfortable rows of at least 40 px, compact 32 px; checked in the browser suite), the
  traffic page's "Cách đọc số liệu" block (error notices stay outside it), day/month/year dates beside the traffic date
  inputs in Vietnamese mode, no red zeros, the mono face kept for ids, counts and times, and neutral feedback counters.
- The owner accepted the before/after screenshots (identity plan criterion 8) on 2026-12-18 ("Duyệt hết",
  [record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-push-ui-acceptance-and-the-live-rollout-of-the-handbook-topics-and-exam-ui-work--2026-12-18));
  the gallery is `tmp/ui-acceptance-2026-12-18/index.html` (local, not committed). Whether the browser's own date input shows
  day/month on the owner's PC stays `REQUIRES_VERIFICATION`; the Vietnamese date beside it does not depend on it.

## Checks run for this report

`npm run verify`, `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:student-web:public` and
`npm run test:demo:uni:browser` passed on the final commit (see the commit). `.local/track-b` was not written; every
benchmark used a fresh copy and stopped its server. No paid call was made.
