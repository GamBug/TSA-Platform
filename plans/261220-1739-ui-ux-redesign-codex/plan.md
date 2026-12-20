---
title: "Student web UI/UX redesign: professional, calm, still TSA-Platform"
status: done
priority: P1
branch: feat/ui-redesign-261220
created: 2026-12-20
---

# Student web UI/UX redesign (Codex brief)

Owner request, 2026-12-20 (Vietnamese, paraphrased): have Codex GPT 6.3 Astra (effort low) redo the UI/UX. **Do not
publish to the VPS; the owner checks it first.** Keep the Magic Cards, red as the main colour and the pixel cat. The web
must not look like AI slop, the layout must not be cluttered or hard to read. Take references from professional websites
of large education organisations; the TSA exam interface stays the main inspiration.

Recommended implementer: Codex CLI, model `gpt-6.3-astra`, reasoning effort `low` (the owner's choice). Reviewer: Claude
Code (read-only review, then the owner's visual check). This is one implementer; no parallel workers.

## Where you work

- Worktree `/home/wolfleo/Documents/Projects/TSA-Platform-ui-redesign-261220`, branch `feat/ui-redesign-261220`, base `main` at 731ab40. Dependencies are installed.
- Read the root `AGENTS.md` first and follow its hard rules.
- Main code: `apps/candidate-web/src` (`index.css`, `ui/`, `components/`, `screens/`, `attempt/`, `App.tsx`).
- Background reading (do not redo it): `plans/reports/ui-ux-audit-261216-2152-student-and-admin.md` (audit and design
  references) and `plans/261216-2152-ui-ux-identity-refinement/visual-direction.html`.

## Scope

In scope, every student-facing screen and state: site header and footer (`ui/Shell.tsx`), home with the four Magic Cards,
"Thi từng phần" catalog, full-test gate, pre-made paper list, the exam workspace (section and full test), submit and
grading states, results and review, the about page, sign-in, feedback widgets, empty, error and loading states, on
desktop (1440 and 1280 wide) and phone (390 wide).

Out of scope: admin layouts (the admin screens must keep working and simply inherit shared tokens; do not restructure
them), new features, new routes, backend, `packages/contracts`, `db/migrations`, the question Bank, content and
answer keys, and anything on the VPS.

## Must keep (owner decisions)

1. **Magic Cards**: the four cards (Toán học, Đọc hiểu, Khoa học, Thi thử đầy đủ) with their art, foil and tilt. You may
   refine size, spacing, typography and how they sit on the page; they stay the centrepiece of the home page.
2. **Red as the primary brand colour** (`--pen-red` family): brand mark, the one primary action per screen, the teacher's
   marks (wrong answers, deadlines, destructive actions). A student's own selection stays student-ink blue, never red.
3. **The pixel cat** (`components/PixelCat.tsx`, `pixel-cat-frames.json`) on every waiting state, with
   `prefers-reduced-motion` showing a still frame. You may place it better; do not remove or redraw it.
4. The notebook identity was an owner decision on 2026-12-16. Keep it as a restrained hint (for example the red margin
   line, paper tone around the sheet), never as a grid behind text. Tone it down where it adds clutter.

## Design direction

The TSA computer-based test (Đại học Bách khoa Hà Nội) is the main inspiration: a plain, official exam screen with one
clock, a numbered question palette, one clear question area and nothing decorative inside the exam. Do not copy its
logo or claim any HUST affiliation.

Learn from (study the pattern, never copy assets or wording):

- College Board Bluebook (digital SAT): one timer, "mark for review", a navigator whose states differ by shape and fill.
- Khan Academy: calm white space, semantic colour tokens with one job per colour, strong left-aligned headings.
- Coursera and edX: catalog cards with a clear title, one line of meta, one action; consistent grid and rhythm.
- Cambridge English and British Council: institutional typography, restrained colour, trustworthy information pages.
- Duolingo: a mascot used sparingly at moments of waiting or success, never everywhere (this is the cat's role).

Concrete rules:

- One visual hierarchy per screen: page title, one short lead sentence, the content, one primary action. Left-aligned.
- A consistent spacing scale (multiples of 4/8 px), one content max-width, one card radius, one shadow level at most.
- Typography: at most two families on a screen; student body text at least 16 px, question stems 18 px with a measure of
  at most 70 characters; meta text never below 13 px.
- Exam workspace: one question number, one clock, the palette on the left as today, nothing animated, high contrast.
- Contrast WCAG 2.2 AA (text 4.5:1, control edges 3:1), visible focus, targets at least 24 px (44 px for exam controls).
- No looping animation outside loading states; `prefers-reduced-motion` stops card motion.

Avoid "AI slop": no gradient-heavy hero, no purple or neon, no glassmorphism, no emoji used as icons, no sparkle or
rocket decoration, no rows of three identical feature boxes with icons, no pill buttons everywhere, no stacked
shadows, no made-up statistics, testimonials or marketing slogans ("Mở khóa tiềm năng…"), no centred walls of text, no
filler copy. Student text is short, plain, correct Vietnamese.

## Constraints

- Every student-facing string is Vietnamese. Do not claim HUST affiliation or official scoring equivalence.
- Keep behaviour, timing, saving, grading, routes, authorization and every `data-testid` used by
  `scripts/verify-student-web-browser.mjs`, `scripts/verify-student-web-public.mjs` and `scripts/verify-uni-demo-browser.mjs`.
  Never weaken or delete a test to make it pass; you may update a test only where it pins a purely visual detail you
  intentionally changed, and say so.
- No new runtime dependencies. Fonts stay bundled locally (no font CDN, no third-party requests).
- Never touch `.local/track-b`, never run `npm run publish:live`, never ssh, push, merge or deploy.
- Stop every server or browser you start.

## Steps

1. Baseline: run `npm run test:student-web:browser` and copy `tmp/student-web-browser/*.png` to
   `tmp/ui-redesign-261220/before/`.
2. Write `plans/261220-1739-ui-ux-redesign-codex/design-notes.md` (at most 80 lines): the tokens, type scale, layout grid
   and per-screen decisions, each tied to a reference above.
3. Implement, tokens and shared primitives first, then screens. Do not commit (the sandbox cannot write Git metadata);
   leave the changes in the worktree and list suggested focused conventional commits in your report. The reviewer commits.
4. Verify: `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:student-web:public`,
   `npm run test:demo:uni:browser` and `npm run verify`. Copy the new screenshots to `tmp/ui-redesign-261220/after/`
   and look at them yourself; fix anything cluttered, overflowing or misaligned.
5. Finish with a short report: commits, commands and their results, what changed per screen, anything not done.
   If the sandbox blocks the browser suites, say so plainly; the reviewer will run them.

## Result (2026-12-20)

Codex (`gpt-6.3-astra`, effort low) implemented the redesign; Claude Code reviewed the diff and screenshots and re-ran
every check in the worktree: `npm run verify:student` (60/60 pass), `npm run test:student-web:browser`,
`npm run test:student-web:public`, `npm run test:demo:uni:browser` and `npm run verify`, all PASS. Two tests changed
only in visual pins: the Science card colours (plum to copper) and the phone scroll target for the Math card (the
assertion that the page scrolls stays). Before/after screenshots: `tmp/ui-redesign-261220/before/` and `after/` in the
worktree (ignored, not committed).

Round 2 (owner feedback, side-stripe removal, full-test card on the signed-in page): [round-2-owner-feedback.md](round-2-owner-feedback.md).

Owner approved the previews on 2026-12-20 ("Ok duyệt, đưa lên live đi"). Merged as PR #47 and live as `demo-261220-rc1`
([rollout report](../reports/live-rollout-261220-1952-student-web-redesign.md)).

## Acceptance criteria

1. All five commands in step 4 pass on the final commit.
2. Magic Cards, pen red as the primary colour and the pixel cat are all present and working.
3. Before/after screenshots exist for desktop and phone; no horizontal page scroll; no text under 13 px for students.
4. None of the "AI slop" patterns above appears; each screen has one clear primary action.
5. Nothing pushed, merged, deployed or published. The owner gives visual acceptance.
