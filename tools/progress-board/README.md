# Progress board

Static live-progress dashboard for `TSA-Platform`, built from `docs/tasks/TASK_BACKLOG.md`, `tools/progress-board/board.config.json`, and GitHub Issues/PRs.

## Files

| File | Purpose |
| --- | --- |
| `board.config.json` | Area metadata, milestone label, and explicit card dependency edges |
| `lib.mjs` | Backlog parser, GitHub Issue/PR matcher, and JSON payload builder |
| `build.mjs` | CLI entrypoint that generates `index.html` and smoke-tests client rendering |
| `template.html` | Single-file Vietnamese UI with SVG dependency graph, timeline, and detail pane |

## Local usage

```sh
npm run progress:build
# or offline without gh CLI:
node tools/progress-board/build.mjs . tools/progress-board --no-gh
```

This writes `tools/progress-board/index.html` (gitignored) so you can open it directly in a browser.

## Enabling GitHub Pages

1. Push the workflows `.github/workflows/progress-board.yml` and `.github/workflows/progress-board-trigger.yml` to `main`.
2. In the GitHub repository, open **Settings -> Pages** and set **Source** to **GitHub Actions**.
3. Run the **Progress board** workflow once from the **Actions** tab (or wait for a push/PR/issue/30-minute cron).
