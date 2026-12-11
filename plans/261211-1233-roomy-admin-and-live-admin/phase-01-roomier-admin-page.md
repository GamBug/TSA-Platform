---
phase: 1
title: "Phase 1: Roomier admin page — page scroll with a pinned detail"
status: completed
priority: P1
effort: "4h"
dependencies: []
---

# Phase 1: Roomier admin page — page scroll with a pinned detail

## Context Links

- [Owner decisions 2026-12-11](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11) (Q1)
- [Admin screen](../../apps/candidate-web/src/screens/AdminScreen.tsx) (`QuestionsTab` around line 724, workspace `main` line 305)
- [App shell](../../apps/candidate-web/src/App.tsx) (line 266: `lg:h-dvh lg:overflow-hidden`)
- [AI studio](../../apps/candidate-web/src/screens/AiStudio.tsx)
- [Admin browser check](../../scripts/verify-uni-demo-browser.mjs) (line 550 asserts no outer scroll)
- Superseded acceptance: `WEB-108` in the [backlog](../../docs/tasks/TASK_BACKLOG.md)

## Overview

Backlog card: `WEB-112`. On a 1853 x 878 screen the list shows about two and a half questions and the detail pane is
mostly empty (owner screenshot). Replace the viewport lock on the **Kho câu hỏi** tab with normal page scroll: the list
renders its whole page of rows (up to 100) in the page flow, capped near three viewport heights, and the detail pane is
`sticky` so it stays beside the list while the admin scrolls.

## Requirements

- Desktop (`lg`+): the page scrolls; the question list has no inner scrollbar for 50 rows at 1280 x 720 and
  1920 x 1080; with 100 rows per page the list may scroll inside a box of `max-h: 300dvh`.
- The detail pane is `lg:sticky lg:top-2` with `max-h: calc(100dvh - 1rem)` and its own scroll, so long questions
  still read fully.
- Search, filters and the section strip stay at the top of the list; pagination sits under the list and also as a
  compact copy at the top so a page change never needs a long scroll.
- Arrow-key stepping and Prev/Next keep the selected row visible (`scrollIntoView({block: 'nearest'})` on the window).
- AI studio, Coverage, Feedback, Accounts and the other tabs: drop the forced `h-dvh` lock too, so long content grows
  the page instead of squeezing; the AI studio chat thread keeps its pinned composer with a tall minimum height.
- Mobile and tablet layouts unchanged in behaviour.

## Implementation Steps

1. `App.tsx`: remove `lg:h-dvh lg:overflow-hidden` from the admin shell.
2. `AdminScreen.tsx`: remove `lg:min-h-0`/`lg:overflow-y-auto` wrappers per tab; in `QuestionsTab` make the list
   section flow (`lg:max-h-[300dvh]`, inner scroll only beyond that) and the detail section sticky; add the top
   pagination copy; switch row focus scrolling to the window.
3. `AiStudio.tsx`: give the thread a tall minimum (`min-h-[70dvh]`) instead of filling a locked viewport.
4. Update the browser check at `verify-uni-demo-browser.mjs:550` to the new acceptance (page scroll present, 50 rows
   without inner scroll at 1280 x 720, detail pane in view after scrolling to the last row).
5. Update the comment at the top of `AdminScreen.tsx` and the admin guide line about the layout.

## Todo

- [x] Remove the viewport lock from the admin shell and tabs
- [x] Flowing question list with a 300dvh cap and a sticky detail pane
- [x] Top pagination copy and window-based row stepping
- [x] AI studio thread minimum height
- [x] Browser check rewritten for the new acceptance; screenshots at 1280 x 720 and 1920 x 1080 taken by the check (kept locally, not attached to merged pull request 34)

## Verification & Success Criteria

- `npm run verify:student`, `npm run verify`, `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser`,
  `npm run test:student-web:public` pass.
- Screenshot shows 50 rows readable by scrolling the page, the detail pane visible at the bottom row.

## Risk Assessment

| Risk | Mitigation |
|---|---|
| Reverses the owner's 2026-12-08 "no outer-page grind scroll" | The owner asked for it on 2026-12-11 (Q1); the `WEB-108` card gets a note that `WEB-112` supersedes its layout acceptance |
| Long page re-renders when changing pages | Rows are already memoized (`QuestionListRow`); measure page switch time as in `WEB-104` (under 250 ms) |
