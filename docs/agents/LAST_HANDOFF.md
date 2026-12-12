# Handoff — OPS-112 live admin switched on

- Date/time and agent identity/role: 2026-12-12 11:05 +07:00, Claude Code (Sonnet 5.5): guided the owner and recorded the result.
- Task ID / status / accountable implementer: `OPS-112` DONE; plan `261211-1233-roomy-admin-and-live-admin` completed.
- Scope and exclusions: merge of pull request 38, the live publish, the owner's server steps, outside checks, tracking docs. No code change.
- Starting repository state: branch `feat/ai-studio-chat-layout` clean, 28 commits ahead of `main`.
- Current Git reference: `main` at merge `e062ee3`; this record is on branch `docs/ops-112-live-admin-on`.
- Files changed: phase 7 and plan index, backlog card, `PROJECT_STATE.md` (Deployed table), runbook note, this handoff.
- Decisions: none new. Owner approved the publish on 2026-12-12 ("yes, publish"), including 10 more Science questions going live (255 against 245).
- Outcome: pull request 38 merged after a flaky temp-folder cleanup in one auth test passed on re-run; the owner ran `npm run publish:live` in a terminal (the script needs a real terminal); release `demo-261212-rc1` is live; the owner set the env flags, the free key and a new `AdminBao` password on the server and restarted; the owner signed in at `/student/?page=admin` and saw all four items.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `gh pr checks 38` | GitHub CI, 2026-12-12 | all pass; first PR run failed once on an ENOTEMPTY temp-dir cleanup in `tests/ai/admin-accounts.test.mjs`, passed on re-run and in the push run | cause of the race not investigated |
| `npm run publish:live -- --dry-run` | PC, 2026-12-12 | preflight passed, would deploy `demo-261212-rc1` | — |
| `npm run publish:live` | owner's terminal, 2026-12-12 | "Published and verified demo-261212-rc1" | — |
| `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` | 2026-12-12 after the restart | all checks passed | no load run |
| owner's sign-in and look | live site, 2026-12-12 | same tabs as PC, free AI studio, red publish notice, health strip all seen | — |

Tests not executed: load run (`--skip-load`); a real free-AI studio reply on the live server.
Independent review: NOT PERFORMED.

## Continuation

- Known issues / blockers: none. `tsa-demo` needs more than 5 s after a restart before it answers on port 4180.
- Remaining work: owner may send one studio message to prove the OpenRouter Free key on the server (REQUIRES_VERIFICATION).
- Recommended next action: the next READY card in the backlog.
- Ownership transfer: none.
- State updates: backlog, plan, project state, runbook and handoff updated; board rebuilt with `npm run progress:build`.
- Recovery notes: to undo, set `DEMO_LIVE_ADMIN_ENABLED=false` in `/etc/tsa/demo.env` and restart `tsa-demo`; the page returns to view-only with no database rollback (ADR-011). Release rollback target is `demo-261210-rc3`.
