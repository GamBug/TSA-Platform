# Phase 7: Admin data views

Priority P2 · Size L · Depends on Phase 6.

## Goal

Dense, scannable, calm data screens. Colour only where it means something.

## Files

`screens/AdminScreen.tsx` (Bank list and detail), `screens/CoveragePanel.tsx`, `screens/TrafficPanel.tsx`,
`screens/FeedbackPanel.tsx`, `admin/HistoryView.tsx`, `screens/AiStudio.tsx`, `screens/AccountsPanel.tsx`,
`screens/PublishLivePanel.tsx`, `admin/BatchQuestionEditor.tsx`, `admin/GeoExportModal.tsx`, `admin/Pagination.tsx`, related unit tests.

## Steps

1. Density: a compact (32 px rows) and comfortable (40 px) table density; Bank list rows keep their two-line preview.
2. Bank: filters in one row with consistent widths; the list and the pinned detail keep their layout; state, section and difficulty
   badges from Phase 2.
3. Coverage: replace the coloured column washes and "0 / 22 -22" cells with a progress cell ("0/22" with a thin bar) and a separate
   muted "thiếu 22"; highlight only gaps; the "Bù phần thiếu nhiều nhất" action stays the panel's one primary button.
4. Traffic: KPI numbers in ink (no coloured zeros); notices merged into one collapsible "Cách đọc số liệu"; data-quality state as a
   badge; dates shown dd/mm/yyyy in Vietnamese mode next to the native inputs (headless Chromium showed mm/dd/yyyy; check the
   owner's browser, REQUIRES_VERIFICATION).
5. Feedback and history: counters as neutral badges with the number in tabular digits; prose in Be Vietnam Pro; filter widths fixed
   (the "Người thực hiện" placeholder is clipped today).
6. AI studio: keep the chat layout; align its panels, chips and composer with the primitives; empty settings pane gets a short
   instruction.
7. Mono only for IDs, counts and timestamps.

## Validation

Unit tests (`history-view`, `traffic-panel`, `publish-live-panel`, `admin-helpers`); screenshots of every tab at 1440 and
1280 px; keyboard and screen-reader names unchanged; CSV exports unchanged.

## Risks and rollback

Largest diff; split one commit per panel. Coverage and traffic numbers must not change, only their presentation.
