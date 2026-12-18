# Phase 0: Decisions and baseline

Priority P0 · Size S · No source changes.

## Context

The working tree is an uncommitted revert of `e241c13` (VERIFIED). An implementer cannot start on a tree that holds
someone else's uncommitted work, and the open decisions in [plan.md](plan.md#open-decisions-phase-0) change what Phases 3–5 build.

## Steps

1. Owner confirms the revert and commits it (or asks the implementer to commit it as `revert: restore the notebook exam design`).
   The deleted report `plans/reports/ui-redesign-261216-2103-student-exam-experience.md` stays in Git history.
2. Owner answers decisions 2–6. Record them in `docs/decisions/OPEN_DECISIONS.md` (identity, date, scope, evidence), including
   the brand rule: notebook, red primary and Magic Cards are kept.
3. Capture the baseline: run `npm run test:student-web:browser` (its 37 screenshots land in `tmp/student-web-browser/`) and copy
   them to `tmp/ui-baseline/student/`. Capture admin at 1440, 1280 and 390 px on a disposable rehearsal demo (the method used for
   this plan: rehearsal demo on its own port with `DEMO_ADMIN_PASSWORD` and scratch `TSA_*_DIRECTORY` values; stop it afterwards).
4. Record baseline numbers: arbitrary text sizes (25 today), radius values (14), `text-[11px]` uses (96), sub-11 px uses (9),
   control-edge contrast (2.07:1), continuous animations on the home (3 per card).

## Validation

Clean `git status`; decision entry present; baseline folders exist; `ss -ltnp` shows no leftover demo.

## Risk and rollback

None to code. If the owner prefers to keep `e241c13`, stop: this plan's Phase 3–5 premises change and need replanning.
