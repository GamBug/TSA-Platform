# Handoff — live admin parity (phase 2, OPS-109)

- Date/time and agent identity/role: 2026-12-11 17:42 +07:00, GitHub Copilot (Muse Ember), implementer in the main session.
- Task ID / status / accountable implementer: `OPS-109` DONE on branch `feat/live-admin-parity` (commit `3901952`,
  plus this tracking commit). `WEB-112` remains IN_PROGRESS on `feat/roomier-admin-page`; this branch builds on it
  (`e3171cf`) because phase 2 follows phase 1. Nothing is merged, pushed or published.
- Scope and exclusions: the phase-2 file only — parity matrix on Bank copies, gap fixes without route/contract
  changes, live-writable browser pass, admin guide table. No server switch-on (phase 7, owner), no real AI call
  (phase 4), no publish notice redesign (phase 3, `WEB-113` READY next).
- Starting repository state: clean `feat/roomier-admin-page` at `e3171cf`.
- Current Git reference: `3901952` (code), tracking commit follows with the same branch name.
- Files changed: `src/local/admin/admin-routes.mjs` (live studio send body limit),
  `apps/candidate-web/src/screens/AiStudio.tsx` (honest live Jev/rating/web settings),
  `apps/candidate-web/src/screens/AdminScreen.tsx` (Jev-off note, drafts gating, 50-row list cap),
  `scripts/verify-uni-demo-browser.mjs` (live-writable pass), `tests/integration/local/uni-demo-public.test.mjs`
  (send-limit check); docs: [parity report](../../plans/reports/live-admin-parity-261211-1741.md),
  `docs/guides/ADMIN_PAGE.md` (PC vs live table), backlog `OPS-109`, phase-2 checkboxes, project state, this handoff.
- Decisions: none new. Deliberate differences stay as the owner decided (Live site tab PC-only, OpenRouter Free
  only on live, no Jev on live) and ADR-011 attachment caps stay. Figure/archive live body limits were left for
  the owner's phase-7 decision (no screen uses those routes).
- Implementation or documentation outcome: the live-writable admin is now proven end to end in a browser on a
  disposable Bank copy — same tabs/actions as PC except the Live site tab, one UI publish (checkbox-gated) and
  one withhold, Update live exams, free-only studio, contributor 403. Three silent live differences were fixed
  (send limit, Jev/rating/web honesty, Jev-off note) and a phase-1 layout bug found by finally running its
  browser check (50-row list inner-scroll) was fixed.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| Temporary API audit script (PC copy vs live copy, fake free key) | Node 24, PG 18.7, 2026-12-11 | PASS 56/56 checks (startup refusals, overviews/tabs, publish/withhold/restore/move, bulk, inline edit, drafts, feedback, catalog, contributor 403s, read-only contrast) | Script was temporary and not committed; committed proofs are the browser pass and public test |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Chromium headless, 2026-12-11 | PASS (`status: PASS`, cleanup orphans/leftovers empty; screenshots `12-live-admin-questions.png`, `13-live-admin-ai-studio.png` in `/tmp/tsa-uni-demo-evidence/`) | TLS proxy stands in for nginx; first runs caught a phase-1 cap bug and two harness races, fixed and rerun |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | same | PASS (42/42) | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | same | PASS (18/18 incl. new send-limit check) | |
| `npm run verify` | Node 24, 2026-12-11 | PASS (docs:check 0 errors) | Rerun after the docs commit as `docs:check` + progress-board test if needed |
| `npm run verify:student` | same | PASS (27/27 units, typecheck, build) | |
| `npm run progress:build` | same | PASS (board rebuilt) | gitignored output |

Tests not executed: `test:real-pool:browser`, `test:corpus:private`, `verify:db` full run (the touched suites
above cover the change; `test:demo:public` and `test:admin` are the PG suites for these files), any real
OpenRouter call (fake key only; phase 4), the live server itself (phase 7, owner).
Independent review: NOT PERFORMED (plan recommends a separate `/code-review` session for PR-A2).

## Continuation

- Known issues / blockers: none for phase 2. Listed for the owner in the parity report: figure/archive live body
  limits, ADR-011 English studio error messages.
- Remaining work: merge `feat/roomier-admin-page` first, then this branch (PR-A2 also carries phase 3 `WEB-113`
  when done). Phases 3–5 follow phase 2; phase 4 needs the owner's free OpenRouter key.
- Recommended next action: phase 3 (`WEB-113`, important publish notice on live). Agent: GitHub Copilot (Muse
  Ember if offered, otherwise Claude Sonnet) or Claude Code, Claude Sonnet 5.5, medium effort. Fallback:
  Antigravity, Gemini 4 Hydrogen, High (availability unverified).
- Ownership transfer: no files reserved.
- State updates: backlog `OPS-109` DONE, phase-2 checkboxes ticked, project state updated, guide table added,
  parity report written, progress board rebuilt — all by GitHub Copilot in this session.
- Recovery notes: all demo writes used disposable copies; the retained Bank was never a writable source.
  Browser/audit leftovers were checked empty (`orphans: []`, `leftovers: []`, nothing listening).
