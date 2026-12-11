# Handoff — `WEB-105` and `OPS-106`: legacy screens and documents retired

- Date/time and agent identity/role: 2026-12-11 11:05 +07:00, Claude Code (Claude Sonnet 5.5), implementer in the main session.
- Task ID / status / accountable implementer: `WEB-105` DONE, `OPS-106` DONE / this session.
- Scope and exclusions: the owner wrote "Hoàn thiện WEB-105 và OPS-106 đi." ([record](../decisions/OPEN_DECISIONS.md#owner-instruction-retire-the-legacy-screens-and-documents--2026-12-11)). At 11:05 the owner also approved ("ok.") pushing the branch, opening a pull request and deleting `.local/pitch-261207`. Excluded: HTTP API routes, contracts, migrations, the Bank, other `.local/` data, tags and deployment. At 11:58 the owner approved the merge ("yes.").
- Starting repository state: clean `main` at `db563fc`, three commits ahead of `origin/main`.
- Current Git reference: `main` at merge commit `7fbad30` (pull request 31, which also carried the three commits `main` had not pushed). The records commit made after the merge is local and not pushed.
- Files changed: see the branch diff. Removals as listed on the two backlog cards; `server.mjs`, `track-b.mjs`, `uni-demo.mjs` (redirect options gone, home page redirects), `package.json`, `check-docs.mjs` and their tests; docs repointed or rewritten.
- Decisions: no ADR. No API route or contract was removed; the host no longer serves the deleted files, and `/mock/` stays.
- Implementation or documentation outcome: the React student app is the only student app. A bare `/` on a loopback server redirects to `/student/` in every mode (before, `dev:track-b` opened the staff workspace there).

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run verify` | Node 24.18.0, 2026-12-11 | PASS | First run failed on one rewritten docs-check test (a bug in the test); fixed and rerun |
| `npm run verify:student` | same | PASS | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db` | PostgreSQL 18, disposable clusters | PASS 28/28 | |
| `test:factory:reading`, `test:factory:generic`, `test:factory:manual:transport`, `test:topics`, `test:staff:review` | same | PASS | |
| `test:student-web:browser`, `test:student-web:public`, `test:demo:uni:browser` | same, disposable demos | PASS | |

Tests not executed: `test:real-pool:browser`, `test:corpus:private`; no live-site check, nothing was deployed.
Independent review: NOT PERFORMED.

## Continuation

- Known issues / blockers: `CONTENT-106` still waits for the owner. `.local/pitch-261207` (about 1.4 GB, no symlinks and no open files) was deleted; it cannot be restored.
- Remaining work: none for the two cards.
- Recommended next action: owner decides `CONTENT-106` (an ADR for manual revision of factory-imported passages, or another disposition for the 100 questions). Agent: Claude Code, Claude Opus 5.5, high effort, because it needs an impact analysis of a bank contract; the fallback is Claude Sonnet 5.5, high effort.
- Ownership transfer: no files reserved.
- State updates: backlog, project state, both plans' phase 7 checklists, decision record, `progress:build`.
- Recovery notes: everything removed is at commit `a85ab42` (`git show a85ab42:<path>`).
