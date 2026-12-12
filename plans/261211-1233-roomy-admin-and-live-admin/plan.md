---
title: "Roomier admin page and the live admin made equal to the local one"
description: "Give the admin page room to read (page scroll about three screens tall with a pinned question detail), switch the live-site admin from view-only to the same workbench as on the PC (OpenRouter Free AI), with an important notice before live publishing, live-publish tags for a local recheck, a live health strip and a change history with undo."
status: completed
priority: P1
effort: "about 26h (Phases 1-6) + the owner's server switch-on (Phase 7)"
branch: "main"
tags: [feature, frontend, admin, ai, ops]
blockedBy: []
blocks: []
created: 2026-12-11
---

# Roomier admin page and the live admin made equal to the local one

## Outcome

The owner asked on 2026-12-11 at 12:33 (with a screenshot of the live admin page at 1853 x 878):

1. "Admin has too small space to read; let them scroll about 3 times the full screen."
2. "Quickly make the Admin panel on the live URL totally the same, just different that the live URL uses free AI API
   from OpenRouter, and has an important notice when they want to publish."
3. "And many more you could think." Plan only in this step; the tasks must show on the
   [progress board](https://gambug.github.io/TSA-Platform/).

Owner answers of 2026-12-11 ([record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11)):

| # | Question | Owner answer |
|---|---|---|
| Q1 | Layout of the roomier page | Page scrolls; the question list grows to about three screens tall and the question detail stays pinned beside it |
| Q2 | Which Bank is master once the live site can edit | Both; every question published on the live site is tagged so the PC can recheck it later |
| Q3 | Strength of the publish notice | An important notice plus one checkbox (today's behaviour, made more visible, on every live publish) |
| Q4 | Extras | A live health strip, and a change history with undo. Not chosen: required 2FA, a new live-admin CI browser job |

## What exists already (scouted 2026-12-11)

- The writable live admin is built (`WEB-110`, `AUTH-101`, `AI-106`, ADR-011) and ships in the live release
  `demo-261210-rc3`, but it is off: the server runs with `DEMO_LIVE_ADMIN_ENABLED=false` and no
  `OPENROUTER_FREE_API_KEY`, so the live page is view-only and shows only the question list (the screenshot).
- `OpenRouter Free` was only tested with a fake `fetch`; no real free call has been made.
- The publish confirm modal already shows one Free-AI checkbox (`requireFreeApiCheck`), only when a free-AI question
  is published or live admin is on; its text is small and ochre.
- The admin page is viewport-locked on desktop since `WEB-108` (owner request of 2026-12-08); the browser check in
  `scripts/verify-uni-demo-browser.mjs:550` asserts there is no outer page scroll. Q1 reverses that on purpose.
- Live-vs-PC divergence is guarded by `bank-generation.json` (`src/local/admin/live-sync.mjs`) and
  `npm run bank:pull-live`; an append-only admin audit log exists (`src/local/admin/admin-audit.mjs`); rolling
  backups keep the last 20 and 7 days.

## Constraints and non-goals

- No change to `packages/contracts`, `db/migrations` or the student routes `/api/v1`-`/api/v5`. If the live-publish
  tag or undo cannot be built without a schema change, stop and write an ADR for the owner first.
- Questions and versions stay immutable; undo works through state changes (withhold, restore, move back) or the
  backup taken right before the change, never by editing a published version.
- Every student-facing text stays Vietnamese; the admin keeps its VI default with the EN toggle.
- Live AI uses only `OpenRouter Free` (`$0` models); no CLI, no paid Jev on the server. No paid API calls in tests.
- Every server action (env flags, passwords, keys, nginx, `publish:live`) is the owner's; agents prepare the steps.
- Not in scope: required 2FA, a new CI job for the live-admin browser run, student app changes.

## Phases

| # | Phase | Card | Priority | Effort | Depends on | Status |
|---|---|---|---|---|---|---|
| 1 | [Roomier admin page: page scroll with a pinned detail](./phase-01-roomier-admin-page.md) | `WEB-112` | P1 | 4h | none | Completed |
| 2 | [Live admin parity audit and gap fixes](./phase-02-live-admin-parity.md) | `OPS-109` | P1 | 5h | none | Completed |
| 3 | [Important notice before every live publish](./phase-03-live-publish-notice.md) | `WEB-113` | P1 | 2h | 2 | Completed |
| 4 | [OpenRouter Free in the live AI studio, checked for real](./phase-04-openrouter-free-real-check.md) | `AI-107` | P1 | 3h | 2 | Completed |
| 5 | [Live-publish tags and the PC recheck queue](./phase-05-live-publish-tags.md) | `CONTENT-107` | P1 | 5h | 2 | Completed |
| 6 | [Live health strip and change history with undo](./phase-06-health-strip-and-history.md) | `OPS-110`, `OPS-111` | P2 | 7h | 2, 5 | Completed |
| 7 | [Owner switches the live admin on and checks it](./phase-07-live-switch-on.md) | `OPS-112` | P1 | 1h owner + 1h agent | 1-6 | Completed 2026-12-12 |

Phases 1 and 2 can run in parallel (disjoint files except `AdminScreen.tsx`: phase 1 owns the layout classes, phase 2
only the tab and permission logic; merge phase 1 first). Phases 3, 4 and 5 follow phase 2.

## Planned pull requests

| PR | Phase | Branch | Cards | Gate |
|---|---|---|---|---|
| PR-A1 | 1 | `feat/roomier-admin-page` | `WEB-112` | `npm run verify:student`, `npm run verify`, `npm run test:demo:uni:browser`, `npm run test:student-web:public` |
| PR-A2 | 2, 3 | `feat/live-admin-parity` | `OPS-109`, `WEB-113` | `npm run verify`, `npm run test:admin`, `npm run test:demo:public`, `npm run test:demo:uni:browser` |
| PR-A3 | 4 | `feat/openrouter-free-live-check` | `AI-107` | `node --test tests/ai/openrouter-free.test.mjs`, `npm run test:admin`, `npm run verify` |
| PR-A4 | 5 | `feat/live-publish-tags` | `CONTENT-107` | `npm run test:admin`, `npm run verify:db`, `npm run verify` |
| PR-A5 | 6 | `feat/live-health-and-history` | `OPS-110`, `OPS-111` | `npm run test:admin`, `npm run test:demo:public`, `npm run verify` |
| (owner) | 7 | none | `OPS-112` | owner's server steps, then `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` |

## Recommended agents

- Phases 1, 3: GitHub Copilot (Muse Ember if offered, otherwise Claude Sonnet; owner decision of 2026-12-11) or Claude
  Code, Claude Sonnet 5.5, medium effort (focused React layout and copy work). Fallback: Antigravity, Gemini 4
  Hydrogen, High. Phase 1 prompt: [Copilot prompt](./copilot-prompt-phase-01.md).
- Phases 2, 5, 6: Claude Code, Claude Opus 5.5, high effort (live-write safety, sync and undo semantics). Fallback:
  Antigravity, Gemini 4 Neon, High (availability unverified).
- Phase 4: Claude Code, Claude Sonnet 5.5, medium; it needs the owner's free OpenRouter key on the PC.
- Reviewer for PR-A2, PR-A4 and PR-A5: a separate Claude Code session running `/code-review` (not the implementer).

## Success criteria

- At 1280 x 720 and 1920 x 1080 the admin question list shows 50 rows without an inner scrollbar, the page scrolls to
  about three viewport heights, and the question detail stays visible while scrolling.
- With `DEMO_PUBLIC=true DEMO_LIVE_ADMIN_ENABLED=true` and a fake free AI, `AdminBao` sees the same tabs and actions
  as on the PC except the PC-only **Live site** tab; the AI studio offers only `OpenRouter Free`.
- Every publish on the live site shows the red important notice and needs its one checkbox.
- A question published on the live site carries a live-publish tag that survives `npm run bank:pull-live` and shows
  in a PC filter until the owner marks it rechecked.
- The live health strip and the change history (with undo of the latest change) work on the live-writable demo.
- After the owner's switch-on, `verify-public-live.mjs` passes and the owner confirms the live page by eye.
