# Progress board

Static live-progress dashboard for `TSA-Platform`, built from `docs/tasks/TASK_BACKLOG.md`, `plans/` (`plan.md` + `phase-*.md`), `tools/progress-board/board.config.json`, and GitHub Issues/PRs.

## Files

| File | Purpose |
| --- | --- |
| `board.config.json` | Area metadata, chronological `timeSlots`, milestone label, active plan slug, `plannedPrs` blueprint (branch/window/scope/gate per phase), and explicit card dependency edges |
| `lib.mjs` | Backlog parser, `plans/` multi-phase & checklist parser, time-slot mapper, `plannedPrs` <-> live GitHub PR reconciler, and JSON payload builder |
| `build.mjs` | CLI entrypoint that generates `index.html` and smoke-tests client rendering in a Node VM |
| `template.html` | Single-file Vietnamese cockpit UI (time-axis `Toàn cảnh` SVG map, `Kế hoạch & PR` Phase/PR Gantt + blueprint table, `Cần xử lý`, `Dòng thời gian`, and Card/Phase/Planned-PR detail inspector) |

## Local usage

```sh
npm run progress:build
# or offline without gh CLI:
node tools/progress-board/build.mjs . tools/progress-board --no-gh
```

This writes `tools/progress-board/index.html` (gitignored) so you can open it directly in a browser:

- `tools/progress-board/index.html` — default `Toàn cảnh` dependency cockpit
- `tools/progress-board/index.html#plans` — opens directly on the `Kế hoạch & PR` view

Agents should run `npm run progress:build` whenever `docs/tasks/TASK_BACKLOG.md`, `plans/`, or `tools/progress-board/board.config.json` changes.

## Enabling GitHub Pages

1. Push the workflows `.github/workflows/progress-board.yml` and `.github/workflows/progress-board-trigger.yml` to `main`.
2. In the GitHub repository, open **Settings -> Pages** and set **Source** to **GitHub Actions**.
3. Run the **Progress board** workflow once from the **Actions** tab (or wait for a push touching `docs/tasks/TASK_BACKLOG.md`, `plans/**`, or `tools/progress-board/**`, a CI run, an issue event, or the 30-minute cron).
