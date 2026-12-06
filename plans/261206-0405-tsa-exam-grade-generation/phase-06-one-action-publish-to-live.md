---
phase: 6
title: "Phase 6: One-action publish to live"
status: todo
priority: P1
effort: "5h agent"
dependencies: [1]
---

# Phase 6: One-action publish to live

When: Monday, as a parallel track (it shares no file with phases 2-4 except two mount points), finished by Tuesday
12:00. Backlog card OPS-104. Needs D6 only for the real run; the dry run needs no decision.
Agent recommendation: implementer Codex (the owner's Codex Plus; the model the owner already uses in the studio, shown
as `gpt-6-luna` in the session records, high reasoning; availability of other models is unverified) in a separate
worktree, because the work is self-contained and shell-heavy. Fallback: a second Claude Code session, or the main
session after phase 4. Proposed reviewer (read-only): Claude Code on the shell argument handling and the public-mode test.

## Overview

The owner publishes the local Bank to `https://tsa.smartnovi.tech` with one command or one button: checks, a
consistent snapshot, upload, switch, restart, live verification, and a printed way back. Agents only ever run the dry
run; the real run is an owner operation (AGENTS.md).

## Key insights

- Today: `infra/server/release.sh <tag>` ships code and `infra/server/upload-bank.sh` ships the Bank by copying the
  PostgreSQL folder, which is why the local demo must be stopped first. The admin page runs inside that demo.
- The launcher already makes a consistent copy while the Bank is open (`src/local/database-backup.mjs`: `pg_dump` and
  roles) and restores such a copy into a fresh cluster on every start. `pg_basebackup` over the Unix socket is the direct
  way to get an uploadable folder; dump-and-restore into a fresh local cluster is the proven fallback.
- A newer Bank under older code is the dangerous order: the live release must be at least the commit whose migrations
  the Bank has. A newer release over an older Bank is safe, because the launcher migrates at start after its backup.
- Every restart of the live service clears guest attempts (they live in a disposable database).
- The agent has no SSH access; the owner's key needs `ssh-add` with the deploy key.

## Related code files

- Create `src/local/live-publish.mjs` (steps as functions that take an injectable `run`) and `scripts/publish-live.mjs`;
  add the npm script `publish:live`.
- Modify `infra/server/upload-bank.sh`: accept `BANK_SOURCE` (a prepared snapshot folder) so the command and the old
  manual path share the remote part; behaviour without the variable is unchanged.
- Create `src/local/admin/admin-publish.mjs` (the job) and mount it in `src/local/admin/admin-routes.mjs`:
  `GET /api/admin/live/status` and `POST /api/admin/live/publish` (loopback and full admin only; 404 in public mode).
- Create `apps/candidate-web/src/screens/PublishLivePanel.tsx`; mount it in `AdminScreen.tsx`; types in
  `apps/candidate-web/src/api/admin.ts`.
- Create `tests/ai/live-publish.test.mjs` (offline, fake `run`); extend `tests/integration/local/admin-page.test.mjs`
  and `tests/integration/local/uni-demo-public.test.mjs` (routes absent in public mode).
- Modify `docs/guides/PUBLIC_DEMO_RUNBOOK.md` and `docs/guides/ADMIN_PAGE.md` (the new route replaces two manual steps).

## What the action does

| Step | Detail | Stops the run when |
|---|---|---|
| 1. Preflight | Clean Git tree; `ssh -o BatchMode=yes` reaches the server; live `/healthz`; live release (`readlink /opt/tsa-platform/current`); local tests offered (section tests and full test from the launcher's plan); counts by section | Any check fails; the message says what to do (for example the `ssh-add` line) |
| 2. Snapshot | `pg_basebackup` of the open Bank into `.local/track-b-backups/publish-<stamp>/` (or `cp -a` when it is closed); start PostgreSQL on the snapshot, count questions, stop | The snapshot does not start or the counts differ from the Bank |
| 3. Release, when the live release is not the local commit | Tag `demo-<yymmdd>-rc<n>` and run `infra/server/release.sh` | The release script fails; the live site still runs the old release |
| 4. Bank | `upload-bank.sh` with `BANK_SOURCE`: upload, keep `*.previous`, switch, restart | Upload fails before the switch: nothing changed on live |
| 5. Verify | Wait for `/healthz`; `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` | Verification fails: print the two rollback commands of the runbook; `--rollback` runs them |
| 6. Record | Append commit, release, counts and result to `.local/publish-log.jsonl` | never |

`npm run publish:live -- --dry-run` runs steps 1 and 2 and prints what steps 3-5 would do. The real run asks for a typed
confirmation phrase, like the other owner commands, and states that guest attempts in progress are lost.

## Implementation steps

1. Tests first with a fake `run`: step order; release skipped when the live release equals the local commit; stop
   before the switch on upload failure; rollback commands printed on a failed verification; no shell string is built
   from input (arguments are fixed arrays; the SSH target comes from `SSH_TARGET`, default `vps`).
2. Implement the module and the command; make `upload-bank.sh` accept `BANK_SOURCE`.
3. Prove the snapshot path locally with no server: take a snapshot of a `cp -a` copy while a launcher has it open,
   start PostgreSQL on the snapshot, compare counts. If `pg_basebackup` is refused by the cluster's settings, switch to
   dump-and-restore into a fresh cluster (reusing `backupLocalDatabase` and the launcher's restore) and record why.
4. Owner runs `npm run publish:live -- --dry-run` on Monday evening after `ssh-add`; fix what the preflight reports.
5. Add the admin job, the two routes and the panel: status line (live release, last publish), **Check** (dry run),
   **Publish to live** (confirmation phrase, progress lines, result). The server process needs the terminal's
   `SSH_AUTH_SOCK`; the preflight reports a missing key in plain words.
6. Update the runbook and the admin guide.

## Todo

- [ ] Module, command and offline tests
- [ ] Snapshot proven on a copy
- [ ] Owner's dry run passes
- [ ] Admin button (Should: the command is the Must; cut the button first if Tuesday morning runs late)
- [ ] Runbook and admin guide updated

## Success criteria

- `node --test tests/ai/live-publish.test.mjs`, `npm run test:admin`, `npm run test:demo:public`, `npm run verify` and
  `npm run verify:student` pass.
- The owner's dry run prints a passing preflight, the snapshot counts and the planned steps.
- The real run in phase 7 ends with a passing `verify-public-live` and one line in the publish log.

## Risks

- First real use is on Tuesday afternoon: the dry run on Monday proves everything except the switch, and the switch is
  the existing, already used script.
- A publish during a student's test wipes their attempt: the confirmation states it; publish outside demo hours.
- Disk growth on the server from `*.previous` and start backups: unchanged from today; the runbook's cleanup line stays.

## Security

The routes exist only on loopback with the full admin session and are absent in public mode (tested). No credential is
stored or logged; the command uses the owner's SSH agent. No user-supplied text reaches a shell.
