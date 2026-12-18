# Phase 6: Admin shell and navigation

Priority P1 · Size M · Depends on Phase 2.

## Goal

An owner workspace with its own compact chrome: one header, one navigation row, the brand present but quiet.

## Files

`screens/AdminScreen.tsx` (toolbar, tabs, system strip, login card), `ui/Shell.tsx` (`Masthead` compact mode), `App.tsx`
(which header the admin page renders), `admin/AdminIcons.tsx`, `admin/admin-i18n.ts`.

## Steps

1. Replace the student masthead on the admin page with an admin header: brand mark with "Quản trị", the section tabs, then on the
   right sync state, "Lưu lượng", "Hệ thống", language and account menu (sign-out inside it). A small "Xem trang học sinh" link
   replaces the student mode buttons. Today two bars use about 92 px before content.
2. Active tab: ink text with a red 2 px underline (the one red element in the chrome); counts as neutral badges; the feedback badge
   stays red because it calls for action.
3. Phones and narrow windows: tabs scroll horizontally in one row with an overflow menu for tools (today the phone shows about
   290 px of navigation in five rows before the first question).
4. Language: complete Vietnamese strings in Vietnamese mode ("Next batch", "Target EASY · not rated", "Looking for AI agents on this
   computer…", "Rehearsal mode: …", "Math chat" appear in the screenshots), keeping the EN toggle.
5. Sign-in card: same sheet and margin style as the student sign-in.

## Validation

`npm run verify:student` (admin helper tests); the admin browser checks in `scripts/verify-uni-demo-browser.mjs` if they cover
the admin page; screenshots at 1440, 1280 and 390 px; keyboard pass through the header; view-only live mode and `SUB_ADMIN`
tab sets unchanged (authorization stays on the server).

## Risks and rollback

Tab visibility depends on role and live mode: change markup only, never the `tabs` conditions.
