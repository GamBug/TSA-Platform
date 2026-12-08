---
phase: 5
title: "Phase 5: Release gate and live release"
status: todo
priority: P1
effort: "3h agent, 45 min owner"
dependencies: [2, 3]
---

# Phase 5: Release gate and live release

Backlog cards: OPS-104 (the owner's dry run) and OPS-102 (the release). GitHub issues 7 and 8.

## Overview

The live site still serves release `demo-261125-rc1`: choice-only tests and an English credit line. This phase puts
the current code and the retained Bank on https://tsa.smartnovi.tech in the window the owner approved, Tuesday
2026-12-08, 13:00-16:00, after a full gate and a rehearsal, with a rollback ready.

**Executor:** Claude Code, Opus 5.5, high effort, for the gate, the rehearsal and the live checks. **The owner** runs
the three server acts (key, dry run, publish): a real publish asks for a typed phrase in a terminal and no agent
holds the deploy key. No model call is needed in this phase.

## Requirements

- [ ] Content freeze reached (Tuesday 10:00); `main` holds everything that ships; nothing merges until the window ends.
- [ ] The retained Bank is closed; the capacity at the freeze is measured (phase 3, step 7).
- [ ] The owner's dry run passed (re-timed on 2026-12-08 to Tuesday 12:30-13:00, task 1 of the plan's Tuesday schedule).
- [ ] Students see Vietnamese only, including the credit line.

## Implementation Steps

### A. Owner's dry run (Monday evening, 15 minutes)

1. In a terminal in the repository, on a clean checkout of `main`: `ssh-add` with the deploy key, then
   `npm run publish:live -- --dry-run`.
2. Expected: every check passes and the command says what would change; nothing changes on the server. It leaves a
   private snapshot of the Bank on the owner's machine. Paste the summary lines (no host details) into issue 8.
3. If a check fails, the lead fixes the cause on a branch on Monday night; the dry run is repeated.

### B. Release gate (Tuesday 10:15-11:45, at the release commit)

Run one at a time, nothing else running (two false failures on 2026-12-07 came from parallel builds):

| # | Command | Passes when |
|---|---|---|
| 1 | `npm run verify` | exit 0; documentation check reports 0 errors |
| 2 | `npm run verify:student` | exit 0 |
| 3 | `npm run verify:db` | every suite PASS |
| 4 | `npm run test:admin` | exit 0 |
| 5 | `npm run test:demo:public` | exit 0: staff and local routes are absent in public mode |
| 6 | `npm run test:demo:uni:browser` | status PASS, including the reload and fresh-guest checks, no orphan process |
| 7 | `npm run test:student-web:browser` | exit 0 |

Record the commit, each exit code and the duration in the handoff. A failure is fixed and the whole gate is rerun at
the new commit; a failure that cannot be fixed by 12:30 moves the release to the fallback (section F).

### C. Rehearsal on a copy in public mode (Tuesday 11:45-12:30)

1. `cp -a .local/track-b .local/pitch-261207/lecturer-rehearsal/bank` and
   `cp -a .local/track-b-images .local/pitch-261207/lecturer-rehearsal/images`.
2. `npm run build && npm run build:student`, then `node .local/pitch-261207/lecturer-rehearsal/serve.mjs` (public mode,
   port 4467, Vietnamese credit line; it prints the stock and the capacity without repeats). Track the process id.
3. In a browser at 1280 px and at 360 px, as a guest: one section test per section; five full-test starts in a row
   (all start, none repeats a question); one full test worked to the end with typed, fill-in and drag-and-drop
   answers, a reload in the middle (same question returns), and the result page. No English student text, no answer
   key before submission, no console error.
4. Stop the server (Ctrl-C, it removes its temporary password file); confirm with `ss -ltnp | grep 4467` that the
   port is free; delete the two copies.

### D. Live release (owner, re-timed to Tuesday 13:30-14:15)

1. On the server, set the credit line once: in `/etc/tsa/demo.env`,
   `DEMO_UNI_SOURCE_CREDIT="Câu hỏi được sưu tầm từ các nguồn công khai trên Internet, sử dụng phi lợi nhuận."`
   The publish restarts the service, so no separate restart is needed.
2. `npm run publish:live -- --rollback`, read the warning, type `PUBLISH TO LIVE`. The command releases the code,
   uploads the Bank, restarts the public demo (every guest attempt is cleared) and runs its smoke check. The
   `--rollback` flag makes this same publish run the printed rollback by itself when the health wait or the smoke check
   fails after the upload has installed the Bank (`src/local/live-publish.mjs`). It is not a restore command: run after
   a failed publish, it starts a new publish.
3. If the publish fails, it prints what applies:
   - "Rollback commands (run in this order)", a Bank line and a code line: with the flag it runs them and reports
     "Rollback commands completed". If it reports "Rollback stopped on an error", check the live service, then run
     the lines that did not complete, in order.
   - "Check the live Bank state before restoring the previous code": the code release or the Bank upload broke off and
     nothing ran by itself. Find which Bank the server serves before running the printed code line.
   - No printed command: the publish stopped before it changed the server.

   The manual commands are in the [runbook](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md#rollback): the Bank is restored
   before the code.

### E. Live verification (lead and owner, re-timed to Tuesday 14:15-15:15)

1. `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` passes (public surface, redirect to
   `/student/`, staff paths 404).
2. `curl -s https://tsa.smartnovi.tech/healthz` answers `{"ok":true}`.
3. Owner, on a phone and on a laptop: guest start, one full test with at least one typed, one fill-in and one
   drag-and-drop question, a reload in the middle, submission, result. The credit line is Vietnamese.
4. Write the release name, the Bank counts and the check results into the project state (section Deployed), close
   OPS-102 and OPS-104 on the backlog, post the checkpoint on issue 9.

### F. Fallback and rollback rules

- Roll back at once when: `/healthz` is not 200 five minutes after the restart; a guest cannot start or submit a
  full test; any answer key or explanation is visible before submission; staff routes answer on the public host.
- If the release is rolled back or never starts, the pitch runs on the laptop: the rehearsal server of section C on
  the release commit and a copy of the retained Bank, and the site stays on `demo-261125-rc1`. The run of show has
  this branch written out.
- After 16:00 no second attempt is made. The owner alone decides on another window.

## Todo

- [x] Owner's dry run passed and is recorded on issue 8
- [x] Gate green at the release commit (7 commands)
- [x] Rehearsal on a copy passed at 1280 px and 360 px; server stopped, copies deleted
- [x] Credit line set on the server
- [x] Live publish done by the owner, or rolled back (`demo-261208-rc1`, 2026-12-08 12:54; automatic checks passed 13:16)
- [x] Live verification passed on phone and laptop (owner, 2026-12-08; slow start and cramped layout noted)
- [x] Project state, backlog and issue 9 updated

## Success Criteria

- The live site serves the new release and the Bank of the freeze; `verify-public-live.mjs` passes.
- A guest full test on the live site contains typed, fill-in and drag-and-drop questions and keeps its place after a
  reload.
- The rollback path was not needed, or it was used and the site is healthy on the previous release.
- Nothing was merged or changed after 18:00.

## Risks

| Risk | Answer |
|---|---|
| The deploy key or the SSH target is not set up on the owner's machine | Found by the dry run on Monday, not in the window |
| The restart clears a visitor's attempt | The window is the owner's choice of a quiet time; the restart happens once |
| The credit line stays English | It is a server setting, not part of the release; step D1 and the check in E3 |
| The first start after a restart takes about 7 seconds per test | Known from the runbook; start one full test before the pitch so the pool is warm |
