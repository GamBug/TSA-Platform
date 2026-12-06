---
phase: 1
title: "Phase 1: Start: owner decisions and decision record"
status: completed
priority: P1
effort: "1.5h agent, 45 min owner"
dependencies: []
---

# Phase 1: Start: owner decisions and decision record

When: Sunday 2026-12-06, 13:00-15:00.
Agent recommendation: implementer Claude Code (Fable 5.2, the session model) because the decisions need the evidence of
this session; no reviewer needed for a documentation change.

## Overview

Every later phase is gated by an owner decision or an environment fact. This phase collects them once, records them the
way AGENTS.md requires (identity, date, scope, evidence), and prepares the human reference set for the difficulty rater.

## Decisions to answer

Each decision keeps its options so the owner can choose differently from the recommendation.

**D1. One test pool (unblocks CONTENT-102).**
- Original decision (2026-11-20): AI-written originals live in a separate practice pool; the full test draws only real content.
- Concern: the new goal (generated questions feed a TSA-like test with all six types) cannot be met; the full-test pool
  has 0 typed and 0 drag-and-drop questions, and Reading has none anywhere.
- Trade-off: quality of the real tests then depends on the AI review, the difficulty rating and the owner's Publish.
- Options: (a) one pool: re-file served typed questions and send new batches to the test pool (recommended);
  (b) keep the pools apart and hand-pick questions for the full test; (c) only transcribed and corpus questions enter.

**D2. Difficulty rater of record.**
- Owner's wish: a self-hosted ("local") model on a cloud machine, using the GitHub Student Pack.
- Facts checked on 2026-12-06: GitHub Models was retired on 2026-07-30; Copilot Student sign-ups have been paused since
  2026-04-20 (check `github.com/settings/copilot`); the pack still gives cloud credits (amounts REQUIRES_VERIFICATION on
  the pack page). This PC already has Ollama and a 4 GB NVIDIA GPU. A student-credit VM without a GPU runs a small model
  slowly; difficulty judgement on Vietnamese reasoning questions is where small models are weakest (ASSUMPTION until measured).
- Design answer: the rater is provider-neutral. Phase 2 adds one "OpenAI-compatible endpoint" provider, so an Ollama
  model on this PC or on a cloud VM (through an SSH tunnel) plugs in by setting three environment variables.
- Options: (a) Claude Code and Codex as raters of record now, the self-hosted model benchmarked on the same gold set and
  promoted when its agreement matches (recommended); (b) self-hosted only (ratings likely advisory on Wednesday);
  (c) subscriptions only, no self-hosted path.

**D3. Where ratings live.** Approve storing each rating as a `tsa.validation_runs` row of kind `DIFFICULTY_RATING`
(append-only, bound to the question's content hash, travels with the Bank to live, no migration). Alternative: a JSON file
in `.local` (not on live, cannot shape tests).

**D4. Per-test difficulty shaping on live.** Build and rehearse on a copy in phase 5; put it on live for Wednesday only
if checkpoint CP-D is green. Alternative: commit to it regardless (higher risk of a failed test start during the pitch).

**D5. Stock targets.** Recommended: enough stock for 6 different tests per section without repeats; type shares as in
`question-mix.mjs` today; levels 4:3:3. HUST publishes no type proportions, so the shares stay a labelled practice choice.

**D6. Live operation on Tuesday.** The owner runs the publish action between 13:00 and 16:00; a restart clears guest attempts.

**D7. Gold labels.** The owner labels 45 questions (15 per section) M1, M2 or M3 without seeing any AI rating.

## What the owner needs to set up (no MCP server is needed)

- [ ] `sudo apt install socat` (bubblewrap is present; with socat Claude Code can draw figures in its sandbox).
- [ ] Confirm `claude` and `codex` are signed in and note the remaining usage; the plan needs about 300 short rating runs
      and about 25 writing runs. Antigravity stays unused (low quota, owner note of 2026-11-25).
- [ ] Tuesday only: `ssh-add` with the deploy key before the publish action.
- [ ] Optional for D2: `ollama pull` one small model that handles Vietnamese; optional cloud VM from the pack credits.
- [ ] Optional for parallel work: start a prompt with `[SUBAI]`, or run Codex in a separate worktree on phase 6.

## Implementation steps

1. Ask D1-D7 in chat; do not start phase 2 before D2 and D3, phase 5 before D1 and D4, phase 7 before D6.
2. Write **ADR-010** in `docs/decisions/OPEN_DECISIONS.md` with the owner's answers: (A) difficulty ratings as validation
   records and the definition of effective difficulty (latest rating, else the author's target); (B) per-test shaping as a
   selection preference with no blueprint or migration change; (C) one test pool, superseding the 2026-11-20 separation;
   (D) new loopback-only admin routes (coverage, ratings, publish); (E) the AI budget rule extended to a self-hosted
   endpoint on the owner's own resources (no paid API). Include impact and rollback for each part.
3. Add backlog cards with new ids in `docs/tasks/TASK_BACKLOG.md`: AI-102 (difficulty engine), AI-103 (gap-compensating
   generation), AI-104 (thinking-demand quality), EXAM-102 (difficulty-shaped tests), OPS-104 (one-action publish);
   unblock CONTENT-102 and OPS-102 according to D1 and D6; set AI-102 to IN_PROGRESS.
4. Export the gold candidates: 45 served questions, 15 per section, spread over types and current labels, rendered as
   text with key and explanation into `.local/difficulty-gold/gold-candidates.md` (ignored by Git: it holds corpus
   content). The owner writes `.local/difficulty-gold/gold-labels.json` as `{ "<versionId>": "M1" | "M2" | "M3" }`.
5. Update the memory note and commit the documentation.

## Todo

- [x] D1-D7 answered and quoted in ADR-010 (all approved as recommended, 2026-12-06)
- [x] Backlog cards added, CONTENT-102 and OPS-102 updated
- [x] GitHub milestone, issues 2 to 9 and the [execution guide](./execution-guide.md) created

Moved, with the reason: the gold candidate export needs the export command of phase 2 and is the first deliverable
of GitHub issue 2; the environment checklist is the owner's and lives on GitHub issue 8.

## Success criteria

ADR-010 exists with the owner's identity, date, scope and evidence for each part; `npm run docs:check` and
`npm run verify` pass. (The gold candidate file moved to phase 2.)

## Risks

- A decision arrives late: phases 2 (with D2 and D3) and 6 (no decision needed for the dry run) start first.
- The gold set is labelled after seeing AI ratings and becomes biased: the export shows no rating and phase 2 hides
  ratings on the admin page for these 45 until the labels file exists.
