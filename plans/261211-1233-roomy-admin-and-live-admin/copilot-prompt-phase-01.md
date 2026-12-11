# Copilot prompt for WEB-112 (phase 1: roomier admin page)

## Agent recommendation

- Implementer: GitHub Copilot coding agent, model **Muse Ember** if your Copilot model picker offers it
  (REQUIRES_VERIFICATION), otherwise **Claude Sonnet** in Copilot. Reason: a self-contained React/Tailwind layout change
  in three files plus one browser assertion; no backend, Bank or live-write logic.
- Fallback: Claude Code, Claude Sonnet 5.5, medium effort.
- Reviewer (separate from the implementer): a Claude Code session on the owner's PC runs `/code-review` and the
  PostgreSQL browser checks before merge.
- Owner decision allowing Copilot: [record](../../docs/decisions/OPEN_DECISIONS.md#owner-decision-github-copilot-as-an-implementing-agent--2026-12-11).

## How to start it

Paste everything under "Prompt" into a GitHub issue titled
`WEB-112 Roomier admin page: page scroll with a pinned question detail` and assign it to Copilot, or paste it into
Copilot agent mode in your editor on a fresh branch from `main`.

## Prompt

You are implementing backlog card `WEB-112` in the TSA-Platform repository.

**Read first, in this order:** `AGENTS.md`; the card `WEB-112` in `docs/tasks/TASK_BACKLOG.md`;
`plans/261211-1233-roomy-admin-and-live-admin/phase-01-roomier-admin-page.md`; the owner decisions
"Owner decisions: roomier admin page and live admin — 2026-12-11" in `docs/decisions/OPEN_DECISIONS.md`.
Write all code, comments and commits in English; every admin label you add needs Vietnamese (default) and English copy
in `apps/candidate-web/src/admin/admin-i18n.ts`.

**Goal.** The admin page is locked to one screen height on desktop, so at 1853 x 878 the question list shows about two
and a half questions. The owner wants the page to scroll to about three screen heights, with the question detail pinned
beside the list.

**Change (files you may edit):**

1. `apps/candidate-web/src/App.tsx` (around line 266): remove `lg:h-dvh lg:overflow-hidden` from the admin shell; keep
   `min-h-dvh flex flex-col`.
2. `apps/candidate-web/src/screens/AdminScreen.tsx`:
   - In the workspace tabs (around lines 394-455) drop the `lg:min-h-0 lg:overflow-y-auto` wrappers so long tabs grow
     the page.
   - In `QuestionsTab` (around lines 724-835): the list section flows in the page; the list
     (`data-testid="admin-question-list"`) gets `lg:max-h-[300dvh]` and scrolls inside only beyond that, so 50 rows
     show without an inner scrollbar at 1280 x 720 and 1920 x 1080. The detail section (`aria-label="Question"`)
     becomes `lg:sticky lg:top-2 lg:self-start` with `lg:max-h-[calc(100dvh-1rem)]`, and its body keeps its own scroll.
   - Add a compact copy of the pagination above the list (reuse `Pagination`; give its buttons distinct test ids such
     as `admin-top-next-page` so existing ids stay unique), keep the bottom one.
   - Row stepping (`focusRow`, Prev/Next, ArrowUp/ArrowDown) must keep the selected row visible by scrolling the
     window (`scrollIntoView({ block: 'nearest' })` already works once the list no longer scrolls itself; check it).
   - Update the comment at the top of the file (lines 31-32) to describe the new layout.
3. `apps/candidate-web/src/screens/AiStudio.tsx`: the conversation thread gets a tall minimum (`lg:min-h-[70dvh]`)
   instead of filling a locked viewport; the composer stays at the bottom of the thread.
4. `scripts/verify-uni-demo-browser.mjs` (lines 550-552): replace the "no outer-page grind scroll" assertion with:
   the document scrolls (`scrollHeight > innerHeight`), the list does not scroll inside at the default 50 per page,
   and after scrolling the last row into view the detail section is still inside the viewport. Update the report text.
5. `docs/guides/ADMIN_PAGE.md`: one sentence on the scrolling layout if the guide describes the layout.

**Do not change:** HTTP routes, `packages/contracts`, `db/migrations`, the student screens, mobile/tablet behaviour
(below `lg`), anything under `.local/`.

**Verify (run and paste the results into the pull request):**

- `npm ci` then `npm run verify:student` and `npm run verify`; both must pass. Do not skip or weaken any test.
- You cannot run the PostgreSQL browser checks (`npm run test:demo:uni:browser`, `npm run test:student-web:public`) in
  your environment; say so in the pull request. A Claude Code session will run them on the owner's PC before merge.

**Finish:**

- Branch `feat/roomier-admin-page`, pull request to `main` titled
  `feat(admin): page scroll about three screens tall with a sticky question detail (WEB-112)`, conventional commits,
  no AI references in commit messages.
- In the same pull request: set the `WEB-112` card status to `IN_PROGRESS` with "GitHub Copilot" and the starting
  commit; tick the finished items in the phase 1 Todo list; rebuild the board with
  `node tools/progress-board/build.mjs . tools/progress-board --no-gh` (the output file is gitignored).
- End the pull request description with:

```text
Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
Summary: one or two sentences
Concerns/Blockers: optional
```
