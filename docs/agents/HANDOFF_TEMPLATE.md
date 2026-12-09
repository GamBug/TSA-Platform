# Handoff — <task ID and title>

This is a reusable form; replace bracketed fields when used. This template is not a completed task or evidence record.

- Date/time and agent identity/role: <actual identity, UTC or explicit timezone>
- Task ID / status / accountable implementer: <backlog reference>
- Scope and exclusions: <authorized work>
- Starting repository state: <branch, HEAD or unborn, tracked/untracked changes, known concurrent owners>
- Current Git reference: <commit if actually created; otherwise uncommitted, branch, diff scope>
- Files changed: <paths grouped by purpose; preserve unrelated changes>
- Decisions: <ADR IDs, proposed/approved distinction, actual approval reference if any>
- Implementation or documentation outcome: <concrete behavior/deliverables>

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| <actual command, not intended command> | <runtime/version/DB/browser as relevant> | <exit/result/failure> | <skips or scope> |

Tests not executed: <names and reasons; explicitly none when applicable>.
Independent review: <actual reviewer, record, outcome; otherwise NOT PERFORMED>.

## Continuation

- Known issues / blockers: <reproducible facts, severity, related task/ADR>
- Remaining work: <acceptance gaps, not speculative features>
- Recommended next action: <one actionable task and prerequisites>
- Ownership transfer: <released/reserved files; next agent only if actually assigned>
- State updates: <backlog/plans/project state/decision records updated, `tools/progress-board/index.html` rebuilt via `npm run progress:build` when tracking files changed, and by whom>
- Recovery notes: <how to resume safely after crash or conflict; no destructive shortcuts>
