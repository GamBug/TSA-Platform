# Handoff — WEB-114 chat-app layout for the AI studio and a slimmer admin header; WEB-115 remove two admin tabs

- Date/time and agent identity/role: 2026-12-12 00:25 +07:00, Claude Code (Opus 5.5): implementer.
- Task ID / status / accountable implementer: `WEB-114` and `WEB-115` DONE on branch `feat/ai-studio-chat-layout`.
- Scope and exclusions: admin page layout in `apps/candidate-web` only. No route, contract, migration or Bank change;
  no server step. The other admin tabs keep the `WEB-112` page scroll.
- Starting repository state: branch created from `feat/live-health-and-history` at `91653bb` (clean worktree).
- Files changed: `apps/candidate-web/src/App.tsx` (admin root fits the screen when the studio is open),
  `ui/Shell.tsx` (compact masthead), `screens/AdminScreen.tsx` (two-line header block, slimmer tabs and live
  banner, free-AI banner not repeated on the studio tab), `screens/AiStudio.tsx` (chat-app layout),
  `admin/AdminIcons.tsx` (panel, sliders, arrow icons), `scripts/verify-uni-demo-browser.mjs` (studio fit
  assertion), `docs/guides/ADMIN_PAGE.md`, backlog, board config, this handoff.
- Decisions: none new. The owner asked on 2026-12-12 for a studio laid out like modern AI chat sites (Qwen shown) and a
  smaller header; this replaces the studio part of `WEB-112` (thread at least 70dvh in a growing page).
- Implementation outcome: from 1024 px the studio fills the screen under the header: chat list (fold-away) on the left,
  a centred 860 px conversation with soft user bubbles and box-free AI replies, a rounded composer pinned at the bottom
  (centred with request ideas on an empty chat), and fold-away chat settings on the right (Settings button in the chat
  header); panel choices are remembered in localStorage; narrower screens open the panels over the conversation. The
  site bar is about 46 px and the admin header is one compact block.
- `WEB-115` (owner decision of 2026-12-12 00:28): the **Tạo câu hỏi** and **Bản nháp của tôi** tabs are gone
  (`CreateQuestionPanel.tsx` deleted, `loadDrafts` client removed, "Manual composer" permission toggle removed from
  Accounts). Server draft routes are unchanged; the studio's contributor save still uses `drafts/submit`.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run test:demo:uni:browser` | Chromium, rehearsal demo, 2026-12-12 | PASS; new assertion: no page scroll and composer in view at 1280 x 900 and 1920 x 900 | Screens below 1024 px checked by eye only |
| `npm run verify:student` | Node, 2026-12-12 | exit 0, 29 tests pass | — |
| `npm run test:student-web:public` | Chromium, 2026-12-12 | exit 0 | — |
| `npm run verify` | 2026-12-12 | exit 0 | — |
| After `WEB-115`: `verify:student`, `test:student-web:public`, `verify`, `test:admin`, `progress:build` | 2026-12-12 | all exit 0 | — |
| After `WEB-115`: `npm run test:demo:uni:browser`, three runs | Chromium, 2026-12-12 | run 1 FAIL in the live-admin pass (after screenshot 12b; the error text was cut from the output), runs 2 and 3 PASS | Intermittent; cause not found |

Tests not executed: none of the card's list.
Independent review: NOT PERFORMED.

## Continuation

- Known issues / blockers: the live-admin pass of the uni-demo browser check failed once in three runs (cause not
  captured); rerun with the output in a file if it fails again.
- Remaining work: the owner's look at the new studio; the live site changes only with `npm run publish:live`.
- Recommended next action: the owner reviews the studio at 1853 px and on a phone, then merges.
- Ownership transfer: no files reserved.
- State updates: backlog card `WEB-114`, board dependency, admin guide and this handoff by Claude Code;
  `tools/progress-board/index.html` rebuilt.
- Recovery notes: revert the branch's commits; nothing outside the web app and its browser check changed.
