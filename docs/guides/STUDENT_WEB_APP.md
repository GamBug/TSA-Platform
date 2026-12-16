# React student app

The student practice experience in React. Since the 2026-12-16 redesign its look is a quiet exam sheet built for
long sessions: white question sheets on a soft neutral page, one ink-blue interaction colour (selection, the main
action, the current question, focus), red only for errors, time-out and wrong answers, green only for correct ones and
amber for flags and low time; Be Vietnam Pro for all text, Fraunces only for page titles off the test, JetBrains Mono
only for clock digits. The tokens live at the top of `src/index.css`; the rationale and the before/after evidence are
in [the redesign report](../../plans/reports/ui-redesign-261216-2103-student-exam-experience.md). It lives in `apps/candidate-web` and talks only to the existing
local APIs; grading, clocks, saving and release rules stay on the server. This is the only student app: the original screens were removed on 2026-12-11, their old `?student=` links
redirect to the matching mode here, and topic practice is paused until it is rebuilt in this app.

## Run it

```sh
npm run setup:student     # once: installs the app's pinned dependencies
npm run build:student     # builds apps/candidate-web into its dist/ folder
npm run demo:uni          # or demo:uni:rehearsal; the summary prints the new app's link
```

Open `http://127.0.0.1:4180/student/`. The demo server serves the build at `/student/` from a flat
allowlist (index plus `assets/` files with known types); without a build it answers with a plain
"not built" message. Rebuilding does not need a server restart.

| Link | Page | API |
|------|------|-----|
| `/student/` | Home: four cards, Toán học, Đọc hiểu, Khoa học and Thi thử đầy đủ | v4 (session) |
| `/student/?mode=practice` | "Thi từng phần": the three mixed section tests at the real length, Math 40 (60 min), Reading 20 (30 min), Science 40 (60 min) | v4 |
| `/student/?mode=simulation` | "Thi thử đầy đủ": the mixed full simulation, 100 questions, three section clocks | v5 |

Owner decision 2026-11-21: students see only the three section tests and the full test. Numeric and cloze/matching
practice are no longer linked; their old `?mode=numeric` and `?mode=interactions` links, like any other `mode` value,
open "Thi từng phần". The server still creates those offerings, so the v2 and v4 APIs keep working for the existing
tests.

Owner request of 2026-12-08 ([decision](../decisions/OPEN_DECISIONS.md#owner-decisions-student-and-admin-ui-upgrade-and-jev-in-the-ai-studio--2026-12-08)):

- Every visitor, new or returning, lands on the four cards. A card click starts the browser's guest when it has none,
  then starts that section test (it opens with its clock running) or opens the full-test page. While a test opens,
  "Đang mở bài thi…" is shown and the cards stay disabled until the test page appears; signing out disables them
  without that line. When the server offers no full test, the full-test card says "Chưa mở" and a new visitor's click
  stays on the home with "Bài thi thử đầy đủ chưa mở. Bạn vẫn có thể thi riêng từng phần." A browser with an
  unfinished test is taken back to it first.
- "Thi từng phần" shows only the three section cards. The full test has its own page: without a guest it shows the
  full-test card, whose button starts the guest.
- During a section test or a full test the site header and footer are hidden; they return on the full-test home, the
  reservation, grading and the result.
- The question board has its own "Ẩn" button. Hidden, wide screens (1024 px and up) give the question the full width
  and keep a slim "Bảng câu hỏi" tab on the right edge; phones keep one row "Bảng câu hỏi · Đã làm n/N" with "Hiện".
  The top bar's "Ẩn bảng câu hỏi" still works on wide screens, and the choice is remembered in the browser. With the
  board hidden a Reading passage and its question sit side by side from 1024 px instead of 1280 px.
- The header has a "Quản trị" button to the admin page wherever the server names one: on the local demo and, view
  only, on the public site.

## Public mode

Behind `DEMO_PUBLIC=true` the server answers only `/student/` and the candidate APIs, and the
synthetic students A and B are not offered: each browser starts as its own guest through
`POST /local-auth/guest` (see the [public demo runbook](PUBLIC_DEMO_RUNBOOK.md)).
The app reads `publicDemo` (public) or `localGuests` (local demo) from `/local/demo-notice`
(`src/api/public.ts`): the guest endpoint and the admin page's address. In public mode the home explains the site in
three lines under the cards, and the first card click calls the guest endpoint (a returning browser keeps its guest).
The 503 "pool used up" and 429 "per-address limit" answers appear as messages above the cards. There is no logout.
The full-test page says "Hiện chưa có bài thi thử đầy đủ nào được mở." when the server offers no full test. The
footer links to the About page (`/student/?page=about`: unofficial, no HUST affiliation, no official score, temporary
guest data). The app routes by query only, so unknown `/student/...` paths stay 404 and unknown `mode` values open
"Thi từng phần". `npm run test:student-web:public` drives this through a throwaway TLS proxy at 1280, 768 and
360 px (screenshots in `.local/public-launch-qa/cp3/`, or in `STUDENT_WEB_PUBLIC_ARTIFACT_DIR` when set).

## Behavior

- On a server without guests (old fixture servers) the synthetic accounts A and B are chosen explicitly; an
  unfinished attempt is resumed first.
- Single-choice and true/false answers save on selection. Numeric, cloze and matching answers save with
  "Lưu câu trả lời"; leaving a question with unsaved changes asks for a second click, and the submit
  dialog warns about them.
- Matching rows accept a dragged card, a tapped card followed by a tapped row, or the row's list. All
  three save the same answer, and each card's remaining uses are enforced. Cloze answers are typed: the
  question format has no word list, so there is nothing to drag.
- Keyboard: A–D chooses a single-choice option, N/P move between questions, F flags a question.
  Flags stay in the browser tab only.
- Results show server-graded correct counts (per section in the simulation) and never an official
  score. Keys and explanations appear only in the released review.
- The unofficial, non-profit and content-source notices come from the same server notice as the old app
  and appear on the home, "Thi từng phần", the sign-in, About and result pages.

## Verify

```sh
npm run test:student-web           # build output: no third-party origins, /student/ base path; admin page helpers
npm run test:student-web:browser   # disposable rehearsal demo; desktop and mobile journeys
```

The browser check starts its own rehearsal demo on port 4182 (`STUDENT_WEB_VERIFY_PORT`), uses
`/snap/bin/chromium` unless `STUDENT_BROWSER` is set, and stops the demo afterwards. It checks the home's four cards
and the three of "Thi từng phần", that a card click creates the guest, answers the whole 40-question Math test with
review, hides and restores the question board with its own buttons and the top bar's, checks that the site header is
gone during a full test and back after it, and runs the full simulation (6/100 with 3/40, 2/20, 1/40) at desktop
width, then the Math test and the simulation again at phone width. Back on the home, the signed-in guest sees the four
cards and the full-test and Reading cards open with the same guest; the signed-in full-test home has 44 px tap targets
and no horizontal scroll; the full-test result is still shown 4 seconds after it appears.

## Design reference

`design/figma-make/` holds the source of the owner's Figma Make export "Define TSA Practice Visual
System" (2026-11-17), the app's first look, replaced by the 2026-12-16 redesign and kept as history: the "notebook and
red pen" tokens and grid-paper styles (`src/data/tokens.ts`,
`src/index.css`) and the five mock screens. It is a standalone mock-up with invented sample data and is
not built, served or tested. The original archive (80,245 bytes, SHA-256
`63d43b02327bdf145653529a21356164eda3afbf914159020047608ce4c3f4da`) is not committed because the
repository does not track archives; Figma Make's run and deploy scripts, lockfile, favicon and its
`vite.config.ts` (Figma hosting plugins and an analytics loader) were left out.
