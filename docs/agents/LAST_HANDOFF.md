# Handoff: AI-102 gold labels by Claude Fable and the agreement report (2026-12-06)

- Date/time and agent identity/role: 2026-12-06, 22:03-22:20 Asia/Bangkok, Claude Code (Opus 5.5), single agent, implementer.
- Task ID / status / accountable implementer: AI-102 (GitHub issue 2), still IN_PROGRESS; this session filled the gold
  labels and wrote the agreement report.
- Scope and exclusions: the owner replaced D7 (owner labels the gold set) with Claude Fable 5.2 labels
  ([record](../decisions/OPEN_DECISIONS.md#owner-decision-claude-fable-labels-the-gold-set--2026-12-06)). No code, contract
  or migration change; the retained Bank was not opened.
- Starting repository state: `main` at `30aba73`, clean; open draft pull request 15 (`feat/publish-live`) untouched.
- Current Git reference: branch `docs/fable-gold-labels`.
- Files changed: `plans/reports/difficulty-agreement-261206-2203-fable-gold.md` (new), `docs/decisions/OPEN_DECISIONS.md`,
  `docs/question-bank/DIFFICULTY_RUBRIC.md`, `docs/agents/PROJECT_STATE.md`, `docs/tasks/TASK_BACKLOG.md`, this handoff.
  Private, not committed: `.local/difficulty-ratings/gold-labels.csv` (filled; the blank original is
  `gold-labels.blank-backup.csv`) and `gold-labels-fable-reasons.md`.
- Decisions: owner decision of 2026-12-06 "Claude Fable labels the gold set".
- Outcome: 45 of 45 gold questions labelled (M1 17, M2 21, M3 7). Ensemble against the labels: kappa 0.73 on 43
  decided questions, 79% exact, 0 EASY-HARD; rater A (Sonnet) 0.77, rater B (Codex) 0.62, Jev 0.70.

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `claude -p --model claude-fable-5-2 --effort high --tools WebSearch,WebFetch`, one call per section | Claude Code 2.1.337, 2026-12-06 | exit 0 three times, 45 labels parsed, 0 web searches | prompts and outputs were in the session scratchpad only |
| `npm run bank:rate-difficulty -- agreement --report plans/reports/difficulty-agreement-261206-2203-fable-gold.md` | Node.js 24.18.0 | 45 of 45 labelled; NO VERDICT YET (2 not yet decided) | numbers in the report |
| `npm run verify` | Node.js 24.18.0 | exit 0 (docs check: 0 errors) | |

Tests not executed: `verify:db` and browser suites (documentation-only change).
Independent review: NOT PERFORMED.

## Continuation

- Known issues / blockers: G05 and G08 (Math) have no decided rating, so the formal verdict is open; Codex, the command's
  default rater B, is no longer used. The reference is a model of the same family as raters A and C, which can inflate
  their agreement.
- Remaining work: decide G05 and G08 (owner `set`, or a run with another rater B), then rerun `agreement`; the owner's
  `set` for the 4 NEEDS_OWNER questions.
- Recommended next action: the overnight content campaign (phase 7, part 1), then issue 5 (CONTENT-102 and EXAM-102).
- Ownership transfer: no files reserved.
- State updates: backlog AI-102, project state and decisions updated by this session.
- Recovery notes: to relabel, restore `gold-labels.blank-backup.csv` over `gold-labels.csv`; the gold set itself is never regenerated.
