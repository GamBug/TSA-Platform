# Phase 2: Shared UI primitives

Priority P1 · Size M · Depends on Phase 1.

## Goal

One component vocabulary for both interfaces. Today there are three button systems (`buttonClass` in `ui/Shell.tsx`, the admin
`toolButton` string in `AdminScreen.tsx`, the Magic Card CTA), 14 radius values and per-screen badge styles.

## Files

- New, in `apps/candidate-web/src/ui/` (PascalCase like the rest of the app): `Button.tsx`, `Badge.tsx`, `Field.tsx`
  (input, select, checkbox), `Tabs.tsx` (tabs and segmented filters), `Panel.tsx` (sheet, card, panel)
- Moved: `Notice` and `buttonClass` from `ui/Shell.tsx` (re-exported so imports keep working)
- Adopted by: `admin/StateBadge.tsx`, `admin/DifficultyBadge.tsx`, `admin/SectionChip.tsx`, `admin/Pagination.tsx`,
  `admin/ConfirmModal.tsx`, `components/FeedbackWidgets.tsx`

## Steps

1. Button: `primary` (teacher red; one per screen), `ink` (strong neutral), `secondary` (outlined), `quiet` (text), `danger`
   (red outline plus icon and label, so it is never confused with primary). Sizes: `exam` 44 px, `default` 40 px, `compact` 32 px (admin).
2. Badge: neutral, info, success, warning, danger, plus an ordinal variant for difficulty (filled dots 1–3 in ink) so difficulty
   no longer borrows green/amber/red meanings.
3. Field and select keep the native elements (`.admin-select` chevron moves here) and use `--border-control`.
4. Tabs and segmented control share one active style: ink text with a 2 px underline (tabs) or ink fill (segments); red is not used for selection.
5. Panel: sheet (exam paper), card, panel (admin), with the radius and elevation tokens.
6. Migrate call sites mechanically; no layout change in this phase.

## Validation

`npm run verify:student` (typecheck and 45+ unit tests), browser suite, admin screenshots at 1440 px compared with Phase 1.

## Risks and rollback

Wide but shallow diff; keep every `data-testid` and accessible name. One commit per primitive makes rollback granular.
