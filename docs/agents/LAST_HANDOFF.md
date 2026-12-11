# Handoff — important publish notice on the live admin (phase 3, WEB-113)

- Date/time and agent identity/role: 2026-12-11 18:25 +07:00, Claude Code (Claude Opus 5.5, then Claude Sonnet 5.5),
  implementer in the main session.
- Task ID / status / accountable implementer: `WEB-113` DONE on branch `feat/live-admin-parity` (commit `a617b18`, plus
  tracking commits). The branch also holds `OPS-109` (`3901952`). Pushed with the owner's approval as pull request 35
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
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Chromium headless, 2026-12-11 | PASS, no orphans or leftovers; screenshot `12b-live-publish-notice.png` viewed | **Publish again** and **Publish passed passages** are not clicked by the check |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | same | PASS (42/42) | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | same | PASS (18/18) | |
| `npm run verify` | same | PASS | |
| `npm run verify:student` | same | PASS (27/27) | |

Tests not executed: `test:student-web:public`, `test:real-pool:browser`, `test:corpus:private`.
Independent review: NOT PERFORMED (the plan asks for a separate `/code-review` session for this pull request).

## Continuation

- Known issues / blockers: backlog `WEB-112` still says IN_PROGRESS although pull request 34 is merged.
- Remaining work: review pull request 35 and merge it when the owner asks; then phases 4–6.
- Recommended next action: in a new session, run `/code-review` on pull request 35. Agent: Claude Code, Claude Opus 5.5,
  high effort (live-write safety). Fallback: Antigravity, Gemini 4 Neon, High (availability unverified).
- Ownership transfer: no files reserved.
- State updates: backlog, plan, project state and handoff updated; progress board rebuilt.
- Recovery notes: all demo writes used disposable copies; the retained Bank was not written.
