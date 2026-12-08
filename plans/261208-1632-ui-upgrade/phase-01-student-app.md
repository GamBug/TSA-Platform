# Phase 1 — Student app: magic-card home, exam focus, board hide, admin entrance

React app `apps/candidate-web` (Vite, Tailwind 4, React 19). Every student-facing word is Vietnamese.

## Files this phase owns

`apps/candidate-web/src/App.tsx`, `src/ui/Shell.tsx`, `src/screens/LoginScreen.tsx`, `src/screens/CatalogScreen.tsx`,
new `src/screens/HomeScreen.tsx` and/or `src/components/MagicCards.tsx`, `src/screens/SimulationScreen.tsx`,
`src/screens/AttemptScreen.tsx`, `src/screens/AboutScreen.tsx`, `src/attempt/progress.ts`, `src/api/mode.ts`,
`src/api/public.ts`, `src/components/Icons.tsx`, `src/index.css`.

Not yours (another agent edits them at the same time): `src/screens/AdminScreen.tsx`, `AiStudio.tsx`,
`CoveragePanel.tsx`, `PublishLivePanel.tsx`, `src/api/admin.ts`, anything under `src/admin/`. Typecheck errors in those
files are not yours to fix. Do not edit browser suites under `scripts/` (phase 4 does).

## S1 — Exam focus: no site header during a test

- Section tests already hide the masthead (`view.name !== 'attempt'` in `App.tsx`); keep it.
- Full test: the masthead (and footer) disappears while the simulation is `IN_PROGRESS`; it shows on the full-test
  home, the reservation screen (`CREATED`), grading and the result. Suggested: `SimulationScreen` gets
  `onFocusChange?: (focused: boolean) => void`, called from an effect on `view?.state === 'IN_PROGRESS'`; `App` keeps a
  `focused` flag and skips `<Masthead>`.
- The exam bar keeps its own title ("Thi thử đầy đủ"); no mode links during the exam.

## S2 — Home with four magic cards; "Thi từng phần" shows three

Routing (`src/api/mode.ts`):

- `/student/` (no `mode`) is the home: four cards for every visitor, new or returning.
- `/student/?mode=practice` ("Thi từng phần"): the three section cards only. Any other non-empty `mode` value (retired
  numeric/cloze links) also opens it.
- `/student/?mode=simulation`: the full test as today.
- `modeHref('practice')` becomes `/student/?mode=practice`; the brand links to `/student/`.

Cards:

| Card | Title / subtitle | Meta | CTA |
|---|---|---|---|
| Math | "Toán học" / "Tư duy Toán học" | 40 câu · 60 phút | Bắt đầu |
| Reading | "Đọc hiểu" / "Tư duy Đọc hiểu" | 20 câu · 30 phút | Bắt đầu |
| Science | "Khoa học" / "Tư duy Khoa học" | 40 câu · 60 phút | Bắt đầu |
| Full test | "Thi thử đầy đủ" / "Toán · Đọc hiểu · Khoa học" | 100 câu · 150 phút · 3 đồng hồ | Vào thi thử |

When signed in, take counts and minutes from the catalog profiles (`api.loadCatalog()`); before sign-in use the table
above. One short Vietnamese line per card describes it (for example "Hàm số, xác suất, hình học — đúng số câu và thời
gian như bài thật.").

Behaviour:

- Section card click: if there is no session, start the guest session (`startGuest(guestPath)` from `api/public.ts`,
  as the old "Bắt đầu luyện tập" button did); then load the catalog, find the profile of that domain and run the same
  `start(profile)` flow as today (reserve, then the attempt screen with "Bắt đầu làm bài"). Keep today's handling of
  `CONCURRENT_ATTEMPT_EXISTS`, auth errors and guest errors (`GUEST_RATE_LIMITED`, `GUEST_POOL_EXHAUSTED`) with their
  Vietnamese messages. An unavailable profile shows "Phần thi này chưa mở." and stays on the page.
- Full-test card click: start the guest session when needed, then open `/student/?mode=simulation`.
- `/student/?mode=simulation` without a session: a full-test gate (the full-test card large, with the three-clock
  description) whose CTA starts the guest session and shows the simulation. Do not start a guest on page load.
- While a click is working: cards disabled, `role="status"` line "Đang mở bài thi…".
- Returning visitor with an open attempt: resume it as today (`restore()`).
- No guest path (old fixture servers): keep the old A/B sign-in (`LoginScreen`).
- Keep the unofficial/non-profit/source notice (`DemoNoticePanel`) below the cards, and the local-vs-public intro text
  (`data-testid="landing-intro"`, the public bullet list stays).

Test ids (phase 4 relies on them): home container `home`; section cards `catalog-item` with CTA `start-MATH`,
`start-READING`, `start-SCIENCE`; full-test card `full-test-card` with CTA `full-test-start`; the practice page
container `catalog`. Remove the old "NÊN THỬ TRƯỚC" full-test card from the practice page.

### Art direction ("it gotta be cool")

Keep the brand (warm paper, fountain-pen ink, teacher's red, bundled fonts Fraunces / Be Vietnam Pro / JetBrains Mono,
no external assets) and make the cards feel like collectible trading cards:

- Portrait cards (about 3:4 on desktop, 4 in a row from 1280 px, 2 from 640 px, 1 below; below 640 px a compact
  horizontal layout: glyph left, text right), rounded 14 px, layered shadow.
- Animated foil border: 1.5-2 px ring from a rotating `conic-gradient` (card hue → gold → card hue), via
  `@property --magic-angle` and a slow 8 s rotation; masked so only the ring shows.
- Face: the card's wash colour with a faint 4 mm grid (the `question-oly-surface` idea) and a soft radial glow behind a
  large stroke-drawn inline SVG glyph: Math a curve on axes with π/Σ marks, Reading an open book with lines and a
  ribbon, Science a flask with bubbles and an orbit, Full test a stopwatch over three stacked cards or a laurel round
  "100". The glyph floats gently (6 s ease-in-out).
- Mono index "01 / 04" top left, meta chip top right, display-font title, subtitle, tabular meta, CTA with an arrow that
  slides on hover.
- Hover/focus (fine pointers only): lift 6 px, 3D tilt toward the pointer (max 8°, CSS variables set on
  `pointermove`, reset on leave), a holographic sheen that follows the pointer (radial + diagonal gradient,
  `mix-blend-mode: soft-light` or `overlay`). Press: scale 0.98. Keyboard focus shows the same lift plus the focus ring.
- Entrance: staggered rise-in, 60 ms apart.
- Colours: Math deep ink blue `#2E4A7D` on `#E8EDF6`; Reading ink green `#2F6B4F` on `#E6F0EB`; Science teal
  `#1E6B73` on `#E2F0F1`; Full test the "legendary" card: ink face `#1B2230`, gold foil (`#C9A04A` → `#F3D98B`), red
  glow, light text. Text contrast AA.
- `prefers-reduced-motion: reduce`: no rotation, float, tilt or entrance animation.
- Hero above the cards: kicker "Vở luyện tập đánh giá tư duy THPT", h1 "Luyện tập TSA, không cần đăng ký", then
  "Chọn một thẻ để bắt đầu." No layout shift; no console errors; works at 360, 768, 1280 and 1920 px.

## S3 — Admin entrance ("Quản trị")

- `loadPublicDemo()` also reads `publicDemo.adminPath` in public mode (phase 3 adds it to `/local/demo-notice`), with
  the same check as the local one (starts with `/student/`).
- Masthead, right side, on every non-exam page: a visible outlined button with a key or shield icon and the label
  "Quản trị", `data-testid="admin-link"`, linking to `adminPath`; shown only when `adminPath` is known (local and public
  demo). On the admin page it is marked current. Remove the old underlined "Quản trị (Admin)" link from the landing.
- Noticeable but not louder than the students' cards: ink outline, icon, hover fill.

## S4 — Question board hide and show (section tests and full test)

- On the board itself: a header row "Bảng câu hỏi" with a button "Ẩn" (icon) `data-testid="panel-hide"`.
- Hidden on wide screens (lg+): the question takes the full width; a slim tab fixed to the right edge, vertical text
  "Bảng câu hỏi" and a chevron, `data-testid="panel-show"`, reopens it.
- Narrow screens (< lg): the board sits below the question as now; hiding collapses it to one row
  "Bảng câu hỏi · Đã làm n/N" with a "Hiện" button (`panel-show`).
- Keep the top-bar toggle `data-testid="panel-toggle"` (wide screens) with "Ẩn bảng câu hỏi" / "Hiện bảng câu hỏi";
  all three controls share `useQuestionPanel()` (localStorage) so the choice persists.
- Hidden board never hides the timer of a section test: the timer chip in the top bar stays.

## Checks for this phase

- `npm --prefix apps/candidate-web run typecheck` (errors only in your files count).
- `node --test apps/candidate-web/test/math-notation.test.mjs apps/candidate-web/test/table-math.test.mjs` (the third
  test file reads the last build output, so it proves nothing until phase 4 builds).
- Do not run `npm run build:student`, `verify:student` or any browser suite (phase 4 runs them once all phases are in).
