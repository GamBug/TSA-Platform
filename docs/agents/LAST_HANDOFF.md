# Handoff — Shared agent workflow

Codex, 2026-12-12 +07:00. Started on clean `main` at `4f67518`. Owner request outside the backlog.
The owner approved lighter tracking for small standalone edits across agents. All approval and test gates remain.

- Root `AGENTS.md` routes work by risk. `CLAUDE.md` imports it. Onboarding owns verification, and the
  handoff and orchestration protocols cover transfer. Clients missing the root instructions need an explicit pointer.
- No card, plan, product state, provider settings or application changes. No files reserved after this change.
- Previous open checks remain the deployed OpenRouter Free Studio reply and owner-run local Jev batch.

## Verification evidence

On Node 24.18.0, `npm run docs:check` caught a moved relative link, then passed with zero warnings and
errors after correction. `npm run progress:build` rendered 45 done, zero ready and zero blocked.
See the commit message for final verification. No independent review, browser or PostgreSQL suites for
this documentation change. Token savings across clients have not been measured.

## Continuation

Use the root workflow for the next assignment. No deployment or Bank operation was performed.
