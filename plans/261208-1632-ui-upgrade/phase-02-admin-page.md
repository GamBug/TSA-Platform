# Phase 2 — Admin page: tabs, difficulty colours, pagination, AI studio layout

The owner's admin page in `apps/candidate-web` (`/student/?page=admin`). It is owner-facing and stays in English;
question text stays as written. On the public site it is view-only (`overview.readOnly`).

## Files this phase owns

`apps/candidate-web/src/screens/AdminScreen.tsx`, `src/screens/AiStudio.tsx`, `src/screens/CoveragePanel.tsx`,
`src/screens/PublishLivePanel.tsx`, `src/api/admin.ts`, new files under `src/admin/` (for example
`DifficultyBadge.tsx`, `Pagination.tsx`, `StateBadge.tsx`).

Not yours (edited at the same time by another agent): `App.tsx`, `src/ui/Shell.tsx`, `src/index.css`,
`src/components/Icons.tsx`, the student screens. Use Tailwind classes and inline SVG; do not add CSS to `index.css`
(you may import helpers from `Shell.tsx` and `Icons.tsx` as they are). Typecheck errors in files you do not own are not
yours. Do not edit browser suites under `scripts/` (phase 4 does).

## Server payloads (phase 3 implements them; code defensively, a field may be absent)

```ts
// GET /local/admin/questions -> items: QuestionSummary[]
difficulty?: { level: 'EASY' | 'MEDIUM' | 'HARD' | null; source: 'AI' | 'OWNER' | 'AUTHOR' | null; confidence: string | null }
// GET /local/admin/question -> QuestionDetail (also has difficulty/rating as today)
studioRating?: { level: Level; decidedBy: 'ensemble' | 'jev'; raters: StudioRater[]; at: string; batchId: string } | null
// GET /local/admin/overview
jev?: { configured: boolean; spentUsd: number; budgetUsd: number; model: string }   // absent on the public site
// AI studio batch question rows (StudioBatch.questions[i].rating)
rating?: { status: 'DECIDED' | 'NEEDS_THIRD' | 'NEEDS_OWNER' | 'PENDING'; level: Level | null; confidence: string | null;
  decidedBy?: 'ensemble' | 'jev'; raters: StudioRater[]; jev?: { level: Level; confidence: number; probabilities: Record<Level, number> } | null }
type StudioRater = { rater: string; level: Level; reason: string; role?: 'A' | 'B' | 'C' | 'J'; confidence?: number | null }
// StudioBatch
jevNote?: string | null
// AI studio session messages: a notice (role 'notice', tone 'info') announces an automatic section switch; the
// session's settings.section changes at the same time.
```

## A1 — Tabs: remove Import & publish

- Remove the "Import & publish" tab and everything only it uses: `InboxTab`, `InboxFiles`, `FigureSlots`,
  `RejectedFile`, the ChatGPT-file upload, and the old non-studio "AI questions" fallback (`AiTab`, `ChatGptSteps`),
  whose output only went to that inbox. Remove client functions in `api/admin.ts` that nothing calls any more (server
  routes stay).
- Tabs: All questions · Coverage · AI studio · Live site (only when `overview.livePublish`). Public site (readOnly): All
  questions only. When `overview.studio` is false on a writable page, the AI studio tab shows a short notice ("The AI
  studio is not available in this demo.").
- `PublishLivePanel` moves unchanged in function to the Live site tab.
- "Re-read the Bank" (`refreshBank`, shown when `overview.canRefresh`) moves to the header as a small secondary button.
- Keep test ids: `admin-workspace`, `admin-overview`, `admin-counts`, `admin-tab-questions`, `admin-tab-coverage`,
  `admin-tab-ai`, new `admin-tab-live`, `admin-logout`, and every id the questions tab and studio already use.

## A2 — All questions

- Difficulty badge on each row and in the detail: EASY green (`text-ink-green bg-ink-green-wash border-ink-green`),
  MEDIUM amber (`text-ochre bg-ochre-wash border-ochre`), HARD red (`text-pen-red bg-pen-red-wash border-pen-red`),
  unrated a grey outline "—". Level from `summary.difficulty.level`; `title` says the source ("AI-rated, high
  confidence", "owner-set", "author's label"). `data-testid="admin-difficulty"` with `data-level`.
- Difficulty filter (`data-testid="admin-filter-difficulty"`): All levels, EASY, MEDIUM, HARD, Unrated.
- State as coloured chips (APPROVED green, DRAFT amber, QUARANTINED red; "superseded" stays readable).
- Pagination (`src/admin/Pagination.tsx`): First, Previous, numbered pages with ellipses around the current page
  (`1 … 4 5 [6] 7 8 … 31`), Next, Last, a "Go to page" number input that jumps on Enter or a Go button, a page-size
  select (25 / 50 / 100, default 50), and "Showing 51–100 of 1,526". Test ids: `admin-first-page`, `admin-prev-page`,
  `admin-page-<n>`, `admin-next-page` (keep), `admin-last-page`, `admin-page-jump`, `admin-page-size`. The current page
  has `aria-current="page"`. Changing page scrolls the list to its top. Filters reset to page 1 (as today).
- The detail panel shows the difficulty badge, the existing rating details and, when present, `studioRating`: "Rated in
  the AI studio: HARD · Claude Sonnet MEDIUM · Gemini 4 Hydrogen HARD · Jev HARD 81%" (coloured levels).

## A3 — Difficulty colours elsewhere

- Coverage panel: the EASY / MEDIUM / HARD column headers and counts use the three colours.
- AI studio batch card: each question row shows the decided level badge (with "rated" when decided) and, when present,
  a Jev badge "Jev HARD 81%"; when the writer's label differs from the decided level, show the label struck through.
  A summary line "Levels: EASY 2 · MEDIUM 5 · HARD 3" in colour. The expanded row lists every rater (role, model,
  level badge, reason). `batch.jevNote` shows as an info line.

## A4 — AI studio layout and polish (the overlap in image 15)

- Cause: the 280 px sidebar holds selects whose intrinsic width is their longest option, inside grid items with
  `min-width: auto`, so the sidebar paints under the chat panel. Fix: `min-w-0` on every sidebar child, `w-full
  min-w-0` selects and inputs, truncation for long labels; nothing may overflow its column at 1024-1920 px.
- Layout: lg+ two columns `[300px_minmax(0,1fr)]` (chats and settings | conversation); 2xl (1536 px+) three columns
  (chats | conversation | settings, the settings column sticky). The conversation fills the viewport height
  (about `calc(100dvh - 15rem)`, at least 420 px) with the composer under it.
- Conversation header: the chat title and a section chip in the section's colour ("Math chat") so a wrong section is
  visible at a glance; it updates when the server switches the section.
- Settings grouped: "Agents" (writer, reviewer), "Quality" (Rate the difficulty, Fill the Bank's gaps), "Sources"
  (Web research, Learn from the Bank), "Publishing" (Auto-publish). New hint for Rate the difficulty: "Claude Sonnet and
  Gemini 4 Hydrogen rate each new question. Jev (OpenRouter) rates it too, decides a one-level split and decides alone
  when the raters cannot run. A question below its slot gets one 'make it harder' round." Under it, the Jev status from
  `overview.jev`: "Jev: on · $0.0012 of $0.90 spent" or "Jev: off — start the demo with OPENROUTER_API_KEY set".
- Keep every `studio-*` test id.

## A5 — Header and counts

- Compact stat cards per section (Math, Reading, Science) with coloured state chips; keep `data-testid="admin-counts"`.
- The overview line keeps `data-testid="admin-overview"` and its text.

## A6 — Sign-in page

- A centred card with the brand, "Admin sign-in", the note that the public site is view-only; keep `admin-login`,
  `admin-username`, `admin-password`, `admin-submit`, `admin-login-message`.

## Checks for this phase

- `npm --prefix apps/candidate-web run typecheck` (errors only in your files count).
- Do not run `npm run build:student`, `verify:student` or any browser suite (phase 4 runs them).
