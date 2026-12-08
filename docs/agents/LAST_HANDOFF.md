# Handoff — run of show for the lecturer pitch

- Date/time and agent identity/role: 2026-12-08, 15:37-16:00 Asia/Bangkok. Claude Code, model Opus 5.5; task 8 of the
  plan's Tuesday schedule, in the session after task 7. Main session only, no subagent.
- Task ID / status / accountable implementer: `OPS-105` IN_PROGRESS (evidence page and run of show written; review,
  recording, rehearsals, Wednesday check and records after the pitch remain).
- Scope and exclusions: `docs/guides/LECTURER_PITCH_RUN_OF_SHOW.md` and its README link, as phase 6 step 2 says.
  Excluded: writes to `.local/track-b`, every server and SSH command, runtime code, the evidence page itself.
- Starting repository state: `main` at `ad1141f` with the untracked `plans/reports/lecturer-qa-drill-261208-1358.md`
  (task 5, Antigravity); branch `docs/pitch-pack-261208` at `be94328` (evidence page) in the worktree
  `../TSA-Platform-pitch-pack-261208`, with no pull request yet.
- Current Git reference: `origin/main` merged into `docs/pitch-pack-261208` (`74f509c`), then one documentation
  commit; one pull request for the pitch pack (evidence page and run of show), not merged: it waits for the
  independent review (task 10).
- Files changed: `docs/guides/LECTURER_PITCH_RUN_OF_SHOW.md` (new), `README.md` (link under "Start here"),
  `docs/tasks/TASK_BACKLOG.md` (OPS-105 status), phase 6 todo, this handoff.
- Decisions: none new. The owner named the batch shown on the admin page in this session: `GPT-SCIENCE-261207-A`.
- Implementation or documentation outcome:
  - The run of show gives the ten minutes minute by minute (claim, guest full test on the phone with typed, fill-in and
    drag-and-drop answers, Coverage tab and the batch card of `GPT-SCIENCE-261207-A` with its review and ratings,
    the evidence page, the ask), each with what is on screen, the Vietnamese sentence and what to do on failure; the
    morning check 08:00-08:30, the warm start, the tabs and `npm run demo:uni`; 15 expected questions with
    Vietnamese answers built from the Q&A drill and checked against the evidence page; the laptop-only branch with
    `serve.mjs` on a Bank copy and the recording.
  - Corrections to the drill: the formula fix is live as `demo-261208-rc2`; the 70 campaign questions all carry an
    explanation; no unmeasured batch time is said.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| Batch card data of `GPT-SCIENCE-261207-A` read from `.local/ai-studio/sessions/ec281c24…/session.json` (read only) | 2026-12-08 | PUBLISHED, 10/10 review PASS (reviewer Antigravity gemini-4-hydrogen-high), lint 0, 1 fix round, rated EASY 2 / MEDIUM 2 / HARD 6 against plan 4 / 1 / 5, six types | studio files, not the Bank |
| Explanations of the 70 campaign questions, counted in the seven batch files under `.local/ai-studio` (read only) | 2026-12-08 | 70 of 70 non-empty | not counted in the Bank |
| Student app code: section test result offers "Xem lại đáp án và lời giải"; the full-test result shows counts only | 2026-12-08, `apps/candidate-web/src/screens` | as read | not run in a browser in this session; the run of show asks the owner to check it at the rehearsal |
| `npm run verify` | Node.js 24.18.0, 2026-12-08, on `docs/pitch-pack-261208` | see the pull request body | offline, contract and documentation suites only |

Tests not executed: database and browser suites (documentation only). The laptop-only branch's admin page on port 4467
was not started in this session; the run of show asks the owner to start it once on Tuesday evening.
Independent review: NOT PERFORMED (task 10, Antigravity, Gemini 4 Hydrogen, High, read-only).

## Continuation

- Known issues / blockers: the evidence page still names `demo-261208-rc1` as the release and says the owner's phone and
  laptop check was "not yet reported"; both changed later on 2026-12-08 (project state). The ask of the lecturers names
  one request from the plan (review the levels of the 45-question sample) and one proposal (read one batch of 10) that
  the owner keeps or cuts at rehearsal 1. The drill file stays untracked in the main checkout.
- Remaining work: tasks 9 to 18 of the Tuesday schedule.
- Recommended next action: task 10, the independent review of the pitch pack pull request. Recommended agent:
  Antigravity, Gemini 4 Hydrogen, High, read-only, because it is a different model family from the writer and checks
  every Vietnamese sentence and number against the evidence page. Fallback: Claude Code, Sonnet 5.5, high, in a new
  session. Then task 11 (apply the review and merge): Claude Code, Opus 5.5, medium.
- Ownership transfer: nothing reserved. The admin page may be opened.
- State updates: backlog (OPS-105), phase 6 todo, this handoff, by this session. Project state unchanged.
- Recovery notes: the worktree `../TSA-Platform-pitch-pack-261208` holds the branch; remove it after the merge. The
  laptop fallback `.local/pitch-261207/lecturer-rehearsal/serve.mjs` is unchanged; its `bank`, `images`,
  `ai-studio` and `inbox` copies do not exist yet.
