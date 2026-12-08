---
title: "UI fix and upgrade: magic-card home, exam focus, admin page, Jev in the studio"
description: "Owner's UI overhaul of 2026-12-08: student home and exam screens, admin page and AI studio, Jev difficulty rating and section auto-correct."
status: done
priority: P1
branch: feat/ui-upgrade-261208
tags: [feature, frontend, admin, ai]
created: 2026-12-08
---

# UI fix and upgrade

## Outcome

The owner asked on 2026-12-08 at 16:32 (seven screenshots) for a full UI fix and upgrade. At 16:5x the owner said the
pitch no longer matters: this task is the focus. Owner answers of 2026-12-08 (recorded in
[decisions](../../docs/decisions/OPEN_DECISIONS.md) during phase 5):

1. Jev's role: **"Rates all, breaks ties"**. Jev rates every new studio question. Claude Sonnet and Gemini 4 Hydrogen
   still decide. Jev's vote decides a one-level split instead of a Claude Opus run, and Jev's level stands alone when
   the raters cannot run.
2. Shipping: **push, open a pull request, merge when both CI jobs pass**. The live site changes only when the owner
   runs `npm run publish:live`.

## Requests and where they are handled

| # | Owner request (screenshot) | Phase |
|---|---|---|
| 1 | Hide the site header during an exam (images 10, 11) | 1 (S1) |
| 2 | Admin login button on the live site too; the local one is boring and hard to notice (image 12) | 1 (S3), 3 (B5) |
| 3 | The full test must not appear on the "Thi từng phần" page, let alone above the three section tests (image 13) | 1 (S2) |
| 4 | Four "magic cards" on first open: Math, Reading, Science, Full test; "it gotta be cool" | 1 (S2) |
| 5 | The question board needs a hide option (image 14) | 1 (S4) |
| 6 | Admin panel polish (broken AI studio layout, image 15); remove Import & publish | 2 (A1, A4) |
| 7 | Bank list pagination is only Previous/Next over 31 pages (image 16) | 2 (A2) |
| 8 | Jev auto-assesses difficulty of new questions | 3 (B1, B2, B7) |
| 9 | The AI auto-corrects the section (Math ordered in a Reading chat) | 3 (B3) |
| 10 | Colour for difficulty in the admin page | 2 (A2, A3), 3 (B4) |

## Constraints

- Student-facing text is Vietnamese; the admin page stays English (AGENTS.md).
- No change to `packages/contracts`, `db/migrations` or the student routes `/api/v1`-`/api/v5`. Admin HTTP routes are not
  removed (that needs an ADR): the Import & publish screens go, the server routes stay for the CLI and tests.
  Additive payload fields only: `publicDemo.adminPath` in `/local/demo-notice`, `difficulty` in admin question
  summaries, `jev` in the admin overview, `studioRating` in the admin question detail.
- No write to `.local/track-b`; tests use their own disposable clusters. A local demo the owner started (port 4180)
  is not ours: never stop it.
- Paid calls only to Jev, only through `OPENROUTER_API_KEY` from the environment, never written to a file or log, never
  passed to child processes. Tests use a fake `fetch`; no test makes a network call.
- Never weaken a test. Browser suites are updated to the new flows and gain assertions for the new behaviour.
- Never two builds or two PostgreSQL suites at the same time (they collide); implementers only typecheck and run unit
  tests while others edit.

## Phases

| # | Phase | Owner | Status |
|---|---|---|---|
| 1 | [Student app: home cards, exam focus, board hide, admin entrance](phase-01-student-app.md) | student-ui agent | done |
| 2 | [Admin page: tabs, difficulty colours, pagination, AI studio layout](phase-02-admin-page.md) | admin-ui agent | done |
| 3 | [Studio backend: Jev rater, section auto-correct, summaries, public admin path](phase-03-studio-backend.md) | backend agent | done |
| 4 | [Integration: browser suites and gates](phase-04-integration-and-verification.md) | integrator agent | done |
| 5 | [Review, visual check, docs, ship](phase-05-review-docs-ship.md) | main session + reviewers | done |

## Result (2026-12-08, 21:00)

Phases 1-4 were implemented by five sub-agents on disjoint files (the owner allowed sub-agents for this task). An
independent review with seven lenses and a skeptic per finding confirmed 29 of 30 findings
([report](../reports/review-261208-1846-ui-upgrade-findings.md)); the highest was a race that could replace the
full-test result page with the full-test home. Five more sub-agents fixed all 29 and the queued known issues (amber
text contrast, the writer's struck-through level, keys removed from PostgreSQL and Git children, the harder-round
wording, a stricter section-request rule, the chat title, unit tests for the admin helpers). Every gate below passed
locally on the final tree; the backlog cards WEB-106 and AI-105 record the commands and results. Pull request 27
passed both CI jobs (runs 48075897862 and 48075951425) and merged into `main` as `b8ebad4` on 2026-12-08 at 20:59.

Phases 1-3 run in parallel with disjoint files (each phase file lists the files it owns). Phase 4 starts when all three
are done and owns every file from then on.

## Acceptance criteria

- [x] `/student/` shows four magic cards (Math, Reading, Science, Full test) to new and returning visitors; a card
      click starts a guest session when needed and opens that test.
- [x] `/student/?mode=practice` ("Thi từng phần") shows the three section cards and no full-test card.
- [x] No site header while a full test or a section test is in progress.
- [x] The question board has a hide control on the board itself and a show control when hidden, on wide and narrow
      screens; the choice persists per browser.
- [x] A visible "Quản trị" button on the local demo and on the public site leads to the admin sign-in.
- [x] Admin: no Import & publish tab; Live site tab when the live publish is available; difficulty shown as coloured
      badges (list, detail, studio, coverage); difficulty filter; numbered pagination with first/last and a page jump.
- [x] AI studio: no overlapping columns at 1280-1920 px; settings readable; the chat's section is visible.
- [x] Jev rates every new studio question when `OPENROUTER_API_KEY` is set; it breaks one-level splits and decides
      alone when the raters cannot run; its level and confidence show in the batch; spend is capped by a ledger.
- [x] A Math request in a Reading chat switches the chat to Math (with a notice) before writing; a batch that still
      belongs to another section switches the chat and is rewritten once.
- [x] `npm run verify`, `verify:student`, `test:admin`, `test:demo:uni`, `test:demo:public`, `test:demo:uni:browser`,
      `test:student-web:browser`, `test:student-web:public` and `verify:db` pass; CI green.
- [x] Decisions, backlog, project state, guides and handoff updated; pull request merged.
