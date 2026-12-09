# Claude Code entrypoint

@AGENTS.md

Follow [AGENTS.md](AGENTS.md) for all shared repository rules, session startup, verification gates, and handoff workflow.

## Visual progress board

This repository includes a live single-file progress dashboard at `tools/progress-board/index.html` (gitignored; see [progress board guide](tools/progress-board/README.md)).

- Generated from `docs/tasks/TASK_BACKLOG.md`, `plans/`, `tools/progress-board/board.config.json`, and GitHub Issues/PRs.
- Rebuild locally with `npm run progress:build` whenever you change backlog cards, plan phases/checkboxes, or dependency edges (also deployed via GitHub Actions Pages).
