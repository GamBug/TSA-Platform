# Agent onboarding

A fresh session should be able to pick up, implement, verify and record one backlog card using only this page, the
[project state](PROJECT_STATE.md), the [backlog](../tasks/TASK_BACKLOG.md) and the [codebase map](../architecture/CODEBASE_MAP.md).
History lives in Git: everything removed from the tree on 2026-12-07 (review records, older plans, the 2026-11-29
archive) is at the tag `archive/pre-cleanup-261207`, and the old student and staff screens, their browser journeys,
the legacy guides, the first research and review documents and the 2026-11-08 archive are at commit `a85ab42`
(`git show <tag or commit>:<path>`); open them only when a card asks.

## Setup (once per machine)

```sh
npm ci                  # root dependencies; Node.js 24.18.0, npm 11.16.0
npm run setup:student   # React student app dependencies
```

PostgreSQL 18.6 (or later 18.x) binaries are needed for the database suites and the demo (`PG_BIN=/usr/lib/postgresql/18/bin` on the
owner's machine). Browser suites need headless Chromium (`STUDENT_BROWSER`, default `/snap/bin/chromium`) and, for
the Firefox suites, Firefox.

## Workflow for one card

1. **Claim.** Run `git status --short`, `git branch --show-current`, `git log --oneline -1`. Preserve changes you did not
   make. Set the card to IN_PROGRESS with your identity and the starting commit.
2. **Check the gates.** If the card is BLOCKED on an owner decision, stop and ask; do not implement against an
   assumption. If your change would alter a contract, migration or route, write an ADR proposal first.
3. **Reproduce.** For a bug, reproduce it with the card's command before changing code, and find the cause.
4. **Change the smallest surface.** Follow nearby code. Add or update a test that fails without the change.
5. **Verify.** Run the card's commands, then `npm run verify`. Add `npm run verify:student` for
   `apps/candidate-web`, and the PG suites from the [codebase map](../architecture/CODEBASE_MAP.md#which-suite-proves-which-area)
   for server code. Run `npm run verify:db` when shared modules changed.
6. **Clean up.** Stop every demo, PostgreSQL cluster and browser you started; confirm with `ss -ltnp` and `ps`.
7. **Commit** in focused conventional commits (no plan IDs or card IDs in messages). Do not push unless asked.
8. **Record.** Card status DONE with commit hashes and the commands you ran; update `plans/` checkboxes and
   `tools/progress-board/board.config.json` when adding cards/dependencies, then rebuild `tools/progress-board/index.html`
   via `npm run progress:build` ([progress board](../../tools/progress-board/README.md)); update project state only if a
   verified fact changed; replace [LAST_HANDOFF](LAST_HANDOFF.md) using the [template](HANDOFF_TEMPLATE.md).

## Definition of done

- Every acceptance criterion on the card is met and shown by an executed command or an inspected result.
- `npm run verify` passes, plus the area suites for the code touched. Tests that were not run are listed with the reason.
- No new failures in `npm run verify:db` compared with the baseline in [project state](PROJECT_STATE.md#verified-baseline).
- No process, port or temporary cluster you started is left running.
- Backlog, plans, handoff (and project state when needed) are updated in the same commit series, and
  `tools/progress-board/index.html` is rebuilt via `npm run progress:build` when tracking files changed.

## When to stop and ask the owner

- Any product decision, contract change, new dependency or migration.
- Publishing, withholding or editing questions in the retained Bank, or changing a published answer key.
- Deploying, uploading the Bank, touching the VPS, pushing, merging or anything else outside this machine.
- A card whose acceptance criteria cannot be met as written.

Multi-agent rules (one accountable implementer, read-only reviewers, separate worktrees) are in the
[handoff protocol](HANDOFF_PROTOCOL.md).
