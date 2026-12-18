# Phase 1: Design tokens and type scale

Priority P0 · Size M · Depends on Phase 0.

## Goal

Replace one-off values with a small role-based system so every later phase uses the same colours, sizes and spacing.
Screens change only where the token fixes a defect (control contrast, sub-minimum text, mono prose).

## Files

- `apps/candidate-web/src/index.css` (`:root` primitives, semantic roles, `@theme` mapping, motion rules)
- `apps/candidate-web/index.html` (`theme-color` only if the paper value changes)
- `apps/candidate-web/test/`: new `design-tokens.test.mjs` (static checks)

## Steps

1. Two token layers. Primitives: paper (4 steps), ink (4 steps), teacher red (5 steps: wash, tint, border, base, hover), student
   ink blue (5 steps), green (4), highlighter amber (4), card inks for Reading and Science. Semantic roles on top:
   `--surface-page`, `--surface-sheet`, `--surface-raised`, `--text`, `--text-secondary`, `--border`, `--border-control`,
   `--action-primary` (red), `--selection` (student ink), `--focus`, `--correct`, `--wrong` (red), `--flag` (highlighter),
   `--warning`, `--danger`. Keep the old names as aliases during migration so nothing breaks; remove them in Phase 8.
2. Fix control edges: `--border-control` reaches at least 3:1 on the sheet (today `#B9AE99` on `#FBF8F1` is 2.07:1; `#D9D0BF`
   is 1.44:1). Decorative dividers may stay lighter.
3. Type scale. Student: 13 (meta only), 14, 16 (UI), 18 (stems and passages, weight 400, line-height 1.65), 20, 24, 32, 44 (display,
   Fraunces). Admin: 12, 13 (tables), 14 (body), 16, 20, 24. Fonts: Be Vietnam Pro for all prose; Fraunces for page titles and card
   titles only; JetBrains Mono only for digits (clock, counts, IDs), never for Vietnamese sentences.
4. Spacing on a 4 px base (4, 8, 12, 16, 24, 32, 48, 64); radius 4 (controls), 8 (sheets, panels), 14 (Magic Cards), full (pills);
   three elevation levels; motion 120–200 ms for state changes, no infinite animation except loading.
5. Focus ring: a 3 px ring in `--focus` (student ink blue, or a red-and-paper double ring if the owner keeps red focus) with offset 2 px.
6. Notebook utilities, refined: `.notebook-desk` (the ô ly grid for page backgrounds, contrast lowered), `.notebook-sheet` (plain
   paper), `.notebook-margin` (one red margin line with the double-line detail kept at a lower opacity).
7. Static tests: no `text-[9px|10px|11px]`, no `animation: … infinite` outside the loading allowlist, required semantic tokens defined,
   control border token contrast at least 3:1 (computed in the test).

## Validation

`npm run verify:student`; `npm run test:student-web:browser`; screenshot diff against the baseline shows only control edges and text-size fixes.

## Risks and rollback

Admin and student share `index.css`, so a token change touches both: compare admin screenshots too. Aliases make the phase revertible as one commit.
