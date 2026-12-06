# Handoff for OPS-104 one-action publish to live

- Date and implementer — 2026-12-06, Asia/Bangkok. Codex, single implementer.
- Status — implementation and local rehearsal complete. See [OPS-104](../tasks/TASK_BACKLOG.md#ops-104-one-action-publish-to-live).
- Branch — `feat/publish-live`, fast-forwarded from `d3cb87d` to `f4dbd3b` before integration.
- Authority — [ADR-010 part E](../decisions/OPEN_DECISIONS.md#adr-010--difficulty-ratings-gap-planned-generation-one-test-pool-and-owner-run-publish-approved-2026-12-06).
  The owner runs the VPS checks and live publish.
- Changes — `npm run publish:live`, the snapshot and rollback workflow, server script inputs, the private admin panel
  and endpoints, and the owner runbook. The public smoke check now selects the mixed full simulation when available.

## Verification evidence

| Command or check | Result on Node.js 24.18.0 and PostgreSQL 18.6 |
|---|---|
| `node --test --test-isolation=none tests/ai/live-publish.test.mjs` | 9 passed, including injected rsync failure before the Bank switch |
| `npm run test:admin` | 24 passed, including authenticated dry-run job progress and CSRF |
| `npm run test:demo:public` | 15 passed, including both live publish endpoints returning 404 |
| `npm run verify` | Exit 0. The sandbox denied subprocesses on the first attempt. The full gate passed with local execution approval. |
| `npm run verify:student` | Typecheck, build and student tests passed |
| `npm run test:student-web:browser` | PASS in Chromium on the disposable rehearsal, including section and full-test journeys |
| Bank and image directories copied with `cp -a`, then selected through `TRACK_B_DATA_DIRECTORY` and `TSA_IMAGE_STORE_DIRECTORY` | A running copy used `pg_basebackup` and `pg_verifybackup`. A closed copy used a locked filesystem snapshot. Each snapshot restarted and matched 560 Math, 230 Reading and 195 Science questions. |
| `node scripts/verify-public-live.mjs https://127.0.0.1:4447 --skip-load` | All 17 checks passed through a disposable local HTTPS proxy using the snapshot. |

## Continuation

- Claude Code reviews the PR before merging. Recommended reviewer is Claude Code with Opus 5.5 at high effort for
  shell ordering, rollback and HTTP authorization. The owner can review if that model is unavailable.
- The owner runs `npm run publish:live -- --dry-run` with the deploy key loaded. The first live publish is part of
  OPS-102. The rehearsal made no VPS calls and removed its copied Bank, snapshots and processes.
