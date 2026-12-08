# Prompt for Antigravity: readable formulas in the admin list (WEB-104) and in matching questions (WEB-107)

## Recommendation (owner instruction of 2026-10-18)

- **Implementer:** Antigravity (the owner's PRO plan), model **Gemini 4 Hydrogen**, highest reasoning setting offered.
  Reason: two small, contained front-end fixes in one React/TypeScript app with an existing formula renderer to reuse;
  it needs careful reading of the rendering code and the browser suites more than broad design work.
  Availability of Gemini 4 Hydrogen as a coding model in Antigravity is REQUIRES_VERIFICATION; fallback: the strongest
  Gemini model Antigravity offers at high reasoning, else a Claude Code session (Opus, high effort).
- **Reviewer (separate):** a fresh Claude Code session reads the pull request before it merges. This recommendation is
  not a delegation and not a review.

## The prompt (paste everything below into Antigravity)

```text
You work in the repository at /home/wolfleo/Documents/Projects/TSA-Platform (branch from an up-to-date main).
Timezone Asia/Bangkok. Write English in code, comments, commits and your report; every text a student sees must be
Vietnamese.

Start by reading, in this order: AGENTS.md, docs/agents/PROJECT_STATE.md, docs/agents/AGENT_ONBOARDING.md,
docs/architecture/CODEBASE_MAP.md, and the two cards WEB-104 and WEB-107 in docs/tasks/TASK_BACKLOG.md. AGENTS.md's hard
rules apply to you, in particular: never write to .local/track-b (work on a `cp -a` copy in a mode-700 temp folder if
you need real data), never change a question, version or answer key, keep packages/contracts, db/migrations and the
HTTP routes unchanged, make no paid API calls, stop every process you start, and never kill one you did not start.

TASK 1 — WEB-104, readable maths in the admin question list.
The admin page's "All questions" list (apps/candidate-web/src/screens/AdminScreen.tsx, the preview line of each
admin-question-item) shows raw TeX such as `$\vec u=(2;-2;1)$`; the opened question already renders it. Render the
preview's formulas with the existing renderer (TextWithMath in apps/candidate-web/src/content/ContentBlocks.tsx),
keeping the two-line clamp and the list fast with the full Bank (about 1,500 rows, 50 per page). Keep the search on
the plain preview text exactly as it is today (text, question ID, image code, taxonomy). A half-written earlier
attempt is saved as .local/pitch-261207/followups-wip-fix-intake-previews-postgres-ci.patch: read it as a hint only
(it also touches unrelated files); do not apply it wholesale.

TASK 2 — WEB-107, formulas in matching rows and cards on the student pages.
A served Math matching question shows raw TeX in its rows and cards (`$y=\sin x+\sqrt3\cos x$`, `Đồ thị $C_1$`):
apps/candidate-web/src/attempt/Interactions.tsx writes row.label and the card labels as plain text. Render them with
TextWithMath. The drop-down (a native select, one per row) cannot hold rendered maths: give its options a readable
plain form without `$` or backslash commands (for example a small TeX-to-text helper for the common commands, or the
card's number), and keep every row's and card's accessible name readable. Dragging, tapping a card then a row, and the
drop-down must all still answer the question and save it. Check the other interaction types in the same file (fill-in
targets, numeric labels) for the same problem and fix them the same way if they show labels as plain text.
Do NOT repair the questions themselves; the AI studio already refuses TeX in such labels for new batches.

Tests and evidence (a missing test is not a passing test):
- Add unit tests in apps/candidate-web/test/ (they run through `npm --prefix apps/candidate-web test`; load TSX with
  Vite's createServer + ssrLoadModule as apps/candidate-web/test/admin-helpers.test.mjs does) for any new helper, for
  example the TeX-to-text form of the select options.
- Extend the browser suites where the matching question is answered (scripts/verify-student-web-browser.mjs and
  scripts/verify-uni-demo-browser.mjs) and the admin list check in scripts/verify-uni-demo-browser.mjs: no `$` and no
  backslash command in the visible text of the list previews, the matching rows, the cards and the select options.
  Their synthetic Banks may hold no TeX labels: add a fixture or a seeded question if needed, in the suites' own
  disposable data only.
- Count, on a `cp -a` copy of .local/track-b, the served questions whose labels contain TeX, before your change
  (report the number; it does not change, since you fix the rendering).
- Run each alone, never two at once: `npm run verify`, `npm run verify:student`, `npm run test:admin`,
  `npm run test:demo:uni:browser`, `npm run test:student-web:browser`, `npm run test:student-web:public`. Record each
  command and what it printed. `npm run verify` must pass before every commit; never weaken or skip a test.
- Take screenshots at 1280 and 360 px of the admin list and of a matching question before and after, saved under
  .local/ (never committed).

Finish:
- Focused conventional commits (no AI trailer, no card or plan IDs in commit messages or code), on a branch such as
  fix/readable-formulas-261208. Push it and open a pull request into main with the commands and results. Do not merge:
  a separate Claude Code session reviews it first.
- Update the WEB-104 and WEB-107 cards (IN_PROGRESS while you work; DONE with commits and commands when the pull
  request is open), docs/agents/PROJECT_STATE.md if a verified fact changed, and replace docs/agents/LAST_HANDOFF.md
  using docs/agents/HANDOFF_TEMPLATE.md.
- End your report with: Status (DONE, DONE_WITH_CONCERNS, BLOCKED or NEEDS_CONTEXT), a two-sentence summary, and any
  concerns.
```
