# Phase 5: Magic Cards and entry pages

Priority P1 · Size M · Depends on Phase 2 (independent of Phases 3–4).

## Goal

Keep the cards "cool" (owner request, 2026-12-08) but make them one family, calmer at rest and led by the brand red.

## Files

`components/MagicCards.tsx`, `index.css` (Magic cards block), `screens/HomeScreen.tsx`, `screens/CatalogScreen.tsx`,
`screens/FullTestGate.tsx`, `screens/AboutScreen.tsx`, `screens/LoginScreen.tsx`, `ui/Shell.tsx` (masthead, footer),
`ui/SupportContact.tsx`, `test/admin-helpers.test.mjs` (its card colour assertions change with the approved palette).

## Steps

1. One ink family: Toán = blue ink, Đọc hiểu = green ink, Khoa học = purple ink ("mực tím"), tuned in OKLCH to the same lightness
   and chroma so no card shouts; Thi thử đầy đủ = dark ink face with a teacher-red foil and a small gold accent (decision 5) and the
   only red CTA on the home.
2. Faces: keep the ô ly face but lighter, and fade it out behind the title and text; keep the printed inner frame and glyph art.
3. Motion: entrance rise once; foil turns and the sheen shows only on hover or keyboard focus (decision 4); the glyph stops floating
   and the glow stops pulsing; tilt stays for fine pointers; reduced motion keeps cards still (as today).
4. Hierarchy on the home: the hero keeps the red-pen underline; the four cards follow; the "Về trang luyện tập này", notice and
   support panels become one quieter information band.
5. Masthead: brand mark with a small red margin rule; mode links as text tabs with an ink underline for the current page instead of
   boxed buttons; one row on phones (the "Quản trị" link moves into a compact menu below 640 px).
6. Footer: keyboard shortcuts in prose with `<kbd>` keys, not a mono sentence.
7. About, sign-in, catalog and gate use the same sheet and margin layout.

## Validation

Browser suite (cards, "Đang mở bài thi…", closed "Chưa mở" state, 44 px targets at 360 px); reduced-motion screenshot;
`document.getAnimations()` at rest returns no running infinite animation; updated card colour unit test.

## Risks and rollback

Card colour tests encode the old hues; update them to the approved values in the same commit (a changed design, not a weakened test).
