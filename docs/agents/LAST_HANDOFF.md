# Handoff — important publish notice on the live admin (phase 3, WEB-113)

- Date/time and agent identity/role: 2026-12-11 18:25 +07:00, Claude Code (Claude Opus 5.5, then Claude Sonnet 5.5),
  implementer in the main session.
- Task ID / status / accountable implementer: `WEB-113` DONE on branch `feat/live-admin-parity` (commit `a617b18`, plus
  tracking commits), with review fixes in `16d67a5`. The branch also holds `OPS-109` (`3901952`). Pushed with the owner's approval as pull request 35
  into `main`; not merged or published.
- Scope and exclusions: the phase-3 file only. No route, contract, migration or student-app change; no server switch-on.
- Starting repository state: clean `feat/live-admin-parity` at `672d16c`.
- Files changed: `apps/candidate-web/src/admin/ConfirmModal.tsx` (new, moved out of `AdminScreen.tsx`),
  `screens/AdminScreen.tsx`, `screens/AiStudio.tsx`, `admin/admin-i18n.ts`, `scripts/verify-uni-demo-browser.mjs`;
  docs: `docs/guides/ADMIN_PAGE.md`, backlog, phase-3 and plan status, project state, this handoff.
- Decisions: none new.
- Outcome: on the live site every publish and **Update live exams** shows a red Vietnamese notice (English under the EN
  toggle) and waits for one checkbox. The studio's **Publish again** and **Publish passed passages** buttons had no
  confirmation; on the live site they now use the same dialog. The PC is unchanged.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Chromium headless, 2026-12-11, after the review fixes | PASS, no orphans or leftovers; covers every live publish button and the admin layout at 1280 x 720 and 1920 x 1080 | |
| Same script with its proxy port held by another process | same | Failed with `EADDRINUSE` and left no process, folder or port behind | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:public` | same | PASS | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | same | PASS (42/42) | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | same | PASS (18/18) | |
| `npm run verify` | same | PASS | |
| `npm run verify:student` | same | PASS (27/27) | |

`test:admin` and `test:demo:public` ran before the review fixes; those fixes touch no server code, and CI reruns them.
Tests not executed: `test:real-pool:browser`, `test:corpus:private`.
Independent review: `/code-review 35` ran as a separate agent started by the owner in the implementer's session; seven
minor findings, all fixed. The fixes have not been reviewed again.

## Continuation

- Known issues / blockers: arrow-key and Prev/Next row visibility (`WEB-112`) has no automated check.
- Remaining work: merge pull request 35 when the owner asks; then phases 4–6.
- Recommended next action: after the merge, phase 4 (`AI-107`), which needs the owner's free OpenRouter key on the PC.
  Agent: Claude Code, Claude Sonnet 5.5, medium effort. Fallback: Antigravity, Gemini 4 Hydrogen, High (availability
  unverified).
- Ownership transfer: no files reserved.
- State updates: backlog, plan, project state and handoff updated; progress board rebuilt.
- Recovery notes: all demo writes used disposable copies; the retained Bank was not written.
