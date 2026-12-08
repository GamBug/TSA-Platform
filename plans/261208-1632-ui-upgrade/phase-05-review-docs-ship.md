# Phase 5 — Review, visual check, docs, ship

Main session, with read-only reviewer agents (the owner allowed sub-agents for this task on 2026-12-08).

## 1. Independent review

Reviewers with distinct lenses read the whole diff against `main`: correctness and regressions; security and privacy
(the Jev key, the public admin entrance, guest creation on card clicks); UX, accessibility and Vietnamese text on
student pages; test integrity (no weakened assertion). Each finding is checked by an adversarial verifier before it is
fixed. Confirmed findings are fixed and the affected gates rerun.

## 2. Visual check

Headless Chromium screenshots of a disposable demo at 1280×800 and 360×780: home, "Thi từng phần", section test with the
board shown and hidden, full test in progress (no masthead), admin list (first and last page), admin detail, AI studio,
coverage. Look at each picture; fix what looks wrong.

## 3. Records

- `docs/decisions/OPEN_DECISIONS.md`: owner decisions of 2026-12-08 (the UI request and its scope; Jev "rates all,
  breaks ties" as an amendment to ADR-010 part A; the Import & publish screens removed with the routes kept; the admin
  entrance on the public site; push, PR and merge when green).
- `docs/tasks/TASK_BACKLOG.md`: a card for this work, DONE with commits and commands.
- `docs/agents/PROJECT_STATE.md`: verified facts that changed (student home, admin tabs, Jev in the studio).
- Guides: `STUDENT_WEB_APP.md`, `ADMIN_PAGE.md`, `DIFFICULTY_RATINGS.md` (Jev in the studio, `OPENROUTER_API_KEY`),
  `CHATGPT_QUESTION_INBOX.md` (the admin tab is gone; the CLI remains); `docs/architecture/CODEBASE_MAP.md` for new files.
- `docs/agents/LAST_HANDOFF.md` from the template.
- `npm run docs:check` passes.

## 4. Ship

Focused conventional commits (no plan or card ids, no AI trailer), push `feat/ui-upgrade-261208`, open a pull request
with the gate results and screenshots described in text, merge with a merge commit when both CI jobs pass. The live
site changes only when the owner runs `npm run publish:live`.
