# React student app

The student practice experience rebuilt in React from the owner's Figma Make design ("notebook and
red pen"): paper surfaces, a plain exam sheet for questions, one teacher-red accent, Fraunces headings and
JetBrains Mono for clocks and counts. It lives in `apps/candidate-web` and talks only to the existing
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
| `/student/?mode=simulation` | "Thi thử đầy đủ": the mixed full simulation, 100 questions, three section clocks | v5 (v6 with pre-made tests on) |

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
  full-test card, whose button starts the guest; with a guest it shows the same card with the reserve buttons.
- During a section test or a full test the site header and footer are hidden; they return on the full-test home, the
  reservation, grading and the result.
- The question board sits on the left from 1024 px, so the eye meets it before the question (owner request of
  2026-12-18). It has its own "Ẩn" button. Hidden, wide screens give the question the full width and keep a slim
  "Bảng câu hỏi" tab on the left edge; phones keep one row "Bảng câu hỏi · Đã làm n/N" with "Hiện". Phones under
  640 px start with the board hidden until the student opens it. The top bar's "Ẩn bảng câu hỏi" still works on wide
  screens, and the choice is remembered in the browser. With the board hidden a Reading passage and its question sit
  side by side from 1024 px instead of 1280 px.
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
360 px (screenshots in `.local/public-launch-qa/cp3/`, or in `STUDENT_WEB_PUBLIC_ARTIFACT_DIR` when set), and checks
that the static waiting room draws its cat. The waiting room sends its own Content-Security-Policy, which allows only
its own inline script by hash, because the public policy (`script-src 'self'`) would otherwise block its countdown and
retry.

## Pre-made tests

Behind `DEMO_PAPERS_ENABLED=true` (default `false`; [ADR-017](../decisions/OPEN_DECISIONS.md#adr-017--original-papers-as-pre-made-tests-approved-2026-12-18)) every card offers two buttons side by side:
"Đề soạn sẵn" and "Đề ngẫu nhiên". "Đề ngẫu nhiên" is the random test, unchanged. On a section card "Đề soạn sẵn" lists the
published section papers ("Phần N: …"): the paper's name and source, "20 câu · 30 phút", the substitutes it contains and
how often the student took it. "Làm đề này" ("Làm lại đề này" after a first attempt) starts it at once, in the original
paper's order and with the section's clock (60/30/60 minutes). Without a published paper the list says so and offers the
random test. On the full-test card, and on the signed-in full-test page as "Chọn đề soạn sẵn", "Đề soạn sẵn" lists the full
tests the owner put together ([ADR-019](../decisions/OPEN_DECISIONS.md#adr-019--hand-picked-full-tests-approved-2026-12-22)): the name, its Math,
Reading and Science papers, "100 câu · 150 phút", substitutes and attempts. The chosen one is reserved and opens on the full-test page; its history row starts
with "Đề soạn sẵn · ". The app learns the switch from `papers.enabled` in `/local/demo-notice` and then reads the full
test through `/api/v6` (the v5 routes plus fixed forms); section papers use the v4 section-test views. A student with
another test open is taken back to it first.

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
  score: the count is written in ink inside a red-pen circle. Keys and explanations appear only in the released review,
  which shows every question type side by side ("Bạn chọn" and "Đáp án đúng"; tables for true/false, fill-in and
  drag-and-drop) and marks each question correct, wrong or "Bỏ trống". It opens on the wrong answers when there are any.
- Waiting has company: an original pixel cat (drawn for the project, 32×20) walks while a page or the cards load, studies
  while a test is prepared or graded, and sleeps on the static waiting room. Reduced-motion settings get a still cat.
- A returning guest does not meet questions from their last three tests when stock allows, and a test spreads over
  the handbook topics instead of piling up one kind ([ADR-016](../decisions/OPEN_DECISIONS.md#adr-016--topic-labels-topic-spread-selection-a-three-attempt-reuse-window-and-long-lived-guest-sessions-approved-2026-12-18)).
  The guest is the browser's cookie and lasts 30 days.
- The unofficial and content-source notices come from the same server notice as the old app
  and appear on the home, "Thi từng phần", the sign-in, About and result pages.
- The home shows "Góc học tập" with the label "Sắp có" below the cards; it opens nothing yet.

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
and no horizontal scroll; the full-test result is still shown 4 seconds after it appears. It then restarts the demo with
`DEMO_PAPERS_ENABLED=true` and a rehearsal paper ("Đề diễn tập A", one gap filled by a substitute) and, at desktop width
and at 360 px, checks that every card shows both buttons on one line each with 44 px targets, takes the 20-question Reading
paper (0/20), sees "đã làm 1 lần" and "Làm lại đề này", and takes the full test "Full đề diễn tập 01" from its list (0/100) with its history row.
`STUDENT_WEB_PAPERS_ONLY=true` runs only these paper journeys.

## Design reference

`design/figma-make/` holds the source of the owner's Figma Make export "Define TSA Practice Visual
System" (2026-11-17): the "notebook and red pen" tokens and grid-paper styles (`src/data/tokens.ts`,
`src/index.css`) and the five mock screens. It is a standalone mock-up with invented sample data and is
not built, served or tested. The original archive (80,245 bytes, SHA-256
`63d43b02327bdf145653529a21356164eda3afbf914159020047608ce4c3f4da`) is not committed because the
repository does not track archives; Figma Make's run and deploy scripts, lockfile, favicon and its
`vite.config.ts` (Figma hosting plugins and an analytics loader) were left out.
