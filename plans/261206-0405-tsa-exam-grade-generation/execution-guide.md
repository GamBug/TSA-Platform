# Execution guide: who runs what, and how to keep the agents working

Written 2026-12-06 after the owner approved decisions D1-D7
([record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06)). It tells the
owner what to start and when, and tells every agent how to work, where to publish and when to stop. The
[plan](./plan.md) says what is built; the GitHub issues carry the acceptance lists.

## 1. The board on GitHub

| What | Where |
|---|---|
| Tracking issue (pinned, checkpoints as comments) | issue 9 |
| Work | issue 2 difficulty engine, 3 gap-compensating generation, 4 thinking-demand quality, 5 test composition, 6 publish to live, 7 campaign, release and pitch |
| Owner checklist | issue 8 |
| Milestone | "Lecturer pitch 2026-12-09" |
| Labels | `pitch-plan`, `must`, `should`, `owner-action` |

The backlog (`docs/tasks/TASK_BACKLOG.md`) stays the status authority; the issues are its public view. An agent that
changes a card's status updates the matching issue in the same session.

## 2. Who does what (spreading the AI usage)

| Role | Tool and model | Reason | Fallback |
|---|---|---|---|
| Orchestrator and implementer of issues 2, 3, 4, 5, 7 | Claude Code, Opus 5.5; high effort for 2, 4 and 5, medium for 3 and 7 | One session holds the plan, the Bank rules and the test suites | Codex at high reasoning |
| Parallel implementer of issue 6 | Codex CLI (ChatGPT Plus), high reasoning, separate worktree | Self-contained and shell-heavy; a different subscription, so Claude usage stays on the main line | Claude Code after issue 4 |
| Read-only reviewer of issues 2 and 5 | Codex (`codex review`) | A different model family than the implementer | The owner reads the pull request |
| Writer inside the AI studio | Claude, Opus at high effort | Passage and question quality depends on the writer most | Codex |
| Reviewer inside the AI studio | Codex | Independent of the writer | Claude Sonnet |
| Difficulty raters | Claude Sonnet at medium effort and Codex at medium reasoning; a third rating only when the two disagree | Short runs, two model families, about 300 runs | Third rating by Claude Opus |
| Third rater and figures | Antigravity | Keeps the other two subscriptions for the main line | Skip; never on the critical path |

Model availability: Opus and Sonnet are in the studio's model list (`src/local/admin/ai-agents.mjs`). The Antigravity
quota is REQUIRES_VERIFICATION (it was low on 2026-11-25; the owner reported a Google subscription on 2026-12-06).

Usage rules:

1. The coding session and the studio's Claude runs draw on the same Claude subscription. Long jobs (the rating backfill,
   the content campaign) run when no coding session is working: Sunday night and Monday night.
2. Before a long job, look at the remaining usage in each tool (`/usage` in Claude Code, `/status` in Codex; see the
   tool's `/help` if a name differs). A job that hits a limit stops cleanly and resumes later; nothing is lost.
3. Rating never uses the strongest model; writing never uses a weak one.
4. One coding session at a time on Claude. The parallel coding session is the Codex one.
5. No paid LLM API and no paid cloud resource is started by an agent (AGENTS.md).

## 3. GitHub flow for every agent

1. Start from an up-to-date `main`. If the pull request of the previous issue is not merged yet, branch from that
   issue's branch and write "Stacked on" with its number in the new pull request.
2. One issue, one branch, one pull request:

   | Issue | Branch |
   |---|---|
   | 2 | `feat/difficulty-engine` |
   | 3 | `feat/gap-generation` |
   | 4 | `feat/thinking-quality` |
   | 5 | `feat/test-composition` |
   | 6 | `feat/publish-live` |
   | 7 | `docs/pitch-pack` |

3. Focused conventional commits; `npm run verify` passes before each commit; push after each commit group so the work
   is visible, and open the pull request as a draft early.
4. The pull request body holds: `Closes #N`; what changed; every command run with its result (CI runs only the offline
   gate and the student app, so the database and browser suites are pasted from the local run); what was cut and why.
5. The agent merges its own pull request with a merge commit (`gh pr merge <number> --merge`) once both CI jobs are
   green and the database and browser suites named on the issue passed locally (owner's standing authority of
   2026-12-06). If a check is red or a suite was not run, the pull request stays open and the checkpoint says why. Never
   force-push or rewrite `main`; never squash a phase into one commit.
6. Never commit `.local/`, corpus or question text, labels of the gold set, secrets, or key file names. Reports under
   `plans/reports/` hold numbers only.
7. At every stop, post a checkpoint comment on issue 9:

   ```md
   **Checkpoint <name>, <date and time>, <agent and model>**
   - Done: <acceptance items closed, pull request number>
   - Evidence: <commands and results, measured numbers>
   - Cut or moved: <item and reason, or none>
   - Owner must: <decision or action, or nothing>
   - Next prompt: <which prompt of the execution guide>
   ```

## 4. When an agent stops

It keeps working inside its block until the acceptance list of the issue is closed. It does not stop for routine
confirmations, for a choice between equivalent implementations, or for a failing test it can repair.

The owner's rule of 2026-12-06: full authority inside the plan, except for what is especially serious. It stops and
reports when:

- the block is done (pull requests merged or left open with the reason, checkpoint posted);
- the next step is one of the serious acts listed in the
  [decisions record](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06):
  the live server or anything students see, publication of AI-written questions, a published answer key, deleting or
  withholding questions, an unrehearsed Bank write or a rehearsal that differed from the expectation, a contract,
  migration or student-route change, anything paid, cutting a Must item, rewriting `main`;
- a checkpoint criterion of the plan fails after the one budgeted iteration;
- a subscription limit is reached (it records where the job stopped and how to resume).

## 5. Blocks and prompts

One block is one day. The owner starts a block by pasting its prompt; the agent works through the block's issues in
order without waiting between them and stops at the end of the block.

| Block | Day | Issues | Session |
|---|---|---|---|
| Day 1 | Sunday 12-06 | 2 | Claude Code, Opus 5.5 |
| Day 2 | Monday 12-07 | 3, then 4 | Claude Code, Opus 5.5 |
| Day 2, parallel | Monday 12-07 | 6 | Codex in its own worktree |
| Day 3 morning | Tuesday 12-08 | 5 | Claude Code, Opus 5.5 |
| Day 3 afternoon | Tuesday 12-08 | 7 | Claude Code, Opus 5.5, with the owner present |

Start a Claude Code session from the repository root:

```bash
claude --model opus --effort high --permission-mode auto
```

One optional switch belongs to the owner: `[SUBAI]` as the very first characters of a prompt allows sub-agents;
without it the session works alone. The writes to the retained Bank that the plan needs are covered by the owner's
standing authority; each prompt repeats the condition (rehearsal on a copy first, the command's backup).

### Prompt 1: Day 1, difficulty engine (issue 2)

Recommended agent: Claude Code, Opus 5.5, high effort (the rubric, the decision rule and the Bank storage must agree).
Fallback: Codex at high reasoning. Proposed reviewer, read-only: Codex on the decision rule and the publication-gate test.

```text
Read AGENTS.md, then plans/261206-0405-tsa-exam-grade-generation/execution-guide.md, plan.md and
phase-02-difficulty-decision-engine.md. Decisions D1-D7 are approved (docs/decisions/OPEN_DECISIONS.md, 2026-12-06).

Block: GitHub issue 2 (backlog card AI-102). Close every item of its acceptance list, or cut an item with its reason.
Export the 45 gold candidates early and tell me when the file is ready, so I can label while you continue.
Follow the GitHub flow and the stop rules of the execution guide: branch feat/difficulty-engine, focused commits,
npm run verify before each commit, push, pull request with "Closes #2" and the pasted local results, merge it when the
merge conditions of the guide hold, checkpoint comment on issue 9.

When the rehearsal on a cp -a copy has passed, run the rating export on the retained Bank, start the rating backfill
tonight (full-test pool first, raters as in the execution guide), and apply the decided ratings to the retained Bank
with the command's backup.

Stop when the checkpoint is posted, or earlier only for a serious act of the guide's stop list.
```

### Prompt 2: Day 2, gap-compensating generation and thinking quality (issues 3 and 4)

Recommended agent: Claude Code, Opus 5.5; medium effort is enough for issue 3 (pure logic with exact tests), high for
issue 4 (instruction design in Vietnamese exam terms). Fallback: Codex at high reasoning. Reviewer for issue 4: the
owner, by reading two real batches.

```text
Read AGENTS.md, then plans/261206-0405-tsa-exam-grade-generation/execution-guide.md, the last checkpoint on GitHub
issue 9, and phase-03-gap-compensating-generation.md and phase-04-thinking-demand-quality.md.

Block: GitHub issue 3 (card AI-103), then issue 4 (card AI-104), without waiting between them. For each: its own branch
(feat/gap-generation, feat/thinking-quality), npm run verify before each commit, push, pull request with "Closes #N" and
the pasted local results, merge it when the merge conditions of the guide hold, checkpoint comment on issue 9. Real
batches run on a cp -a copy of the Bank only. If checkpoint CP-C is met by 20:00, tell me exactly how to start the
overnight content campaign with auto-publish off.

Stop when both checkpoints are posted, or earlier only for a serious act of the guide's stop list.
```

### Prompt 3: Day 2 in parallel, publish to live (issue 6, Codex)

Recommended agent: Codex CLI on ChatGPT Plus, high reasoning, in its own worktree (self-contained and shell-heavy, and
it spends a different subscription). Fallback: Claude Code after issue 4. Proposed reviewer, read-only: Claude Code on
shell argument handling and the public-mode test.

```bash
git fetch origin
git worktree add ../TSA-Platform-publish -b feat/publish-live origin/main
cd ../TSA-Platform-publish && npm ci && npm run setup:student
codex
```

```text
Read AGENTS.md, then plans/261206-0405-tsa-exam-grade-generation/execution-guide.md and
phase-06-one-action-publish-to-live.md.

Block: GitHub issue 6 (card OPS-104) on branch feat/publish-live in this worktree. The command npm run publish:live is
the must; the admin button is cut first if time runs out. You have no server access: build and test with injected
runners, and prove the snapshot on a cp -a copy of the Bank from the main checkout (TRACK_B_DATA_DIRECTORY). Never run a
real publish. npm run verify before each commit; push; pull request with "Closes #6" and the pasted local results;
checkpoint comment on issue 9. Leave the merge to the Claude Code session, which reviews this pull request first. If
your sandbox blocks git push or gh, say so and stop there.

Stop when the pull request is open and the checkpoint is posted.
```

This worktree has no `.local` folder; that is intended. Remove it after the merge with
`git worktree remove ../TSA-Platform-publish`. Precaution: do not run `npm run verify:db` in two worktrees at the same
time (it is heavy on a laptop).

### Prompt 4: Day 3 morning, test composition (issue 5)

Recommended agent: Claude Code, Opus 5.5, high effort (it touches the Bank and the allocation path). Fallback: none
recommended for part A; cut part B instead. Proposed reviewer, read-only: Codex on part B.

```text
Read AGENTS.md, then plans/261206-0405-tsa-exam-grade-generation/execution-guide.md, the last checkpoint on GitHub
issue 9, and phase-05-real-tsa-test-composition.md.

Block: GitHub issue 5 (cards CONTENT-102 and EXAM-102) on branch feat/test-composition. Part A is the must: finish it
and rehearse it on a cp -a copy before part B. Write the go or no-go for per-test shaping on the issue by 12:00.
npm run verify and npm run verify:db before the pull request; push; pull request with "Closes #5" and the pasted local
results; merge it when the merge conditions of the guide hold; checkpoint comment on issue 9. Review and merge the
pull request of issue 6 first if it is still open.

When the rehearsal on a copy shows a full test with all six question types and unchanged served stock per section,
apply the question move to the retained Bank with the command's backup. If the rehearsal shows anything else, stop.

Stop when the checkpoint is posted, or earlier only for a serious act of the guide's stop list.
```

### Prompt 5: Day 3 afternoon, release and pitch pack (issue 7)

Recommended agent: Claude Code, Opus 5.5, medium effort, with the owner at the keyboard (the live operation and the
publication of questions are the owner's acts). No fallback needed.

```text
Read AGENTS.md, then plans/261206-0405-tsa-exam-grade-generation/execution-guide.md, the last checkpoint on GitHub
issue 9, and phase-07-content-campaign-release-and-pitch.md.

Block: GitHub issue 7 (card OPS-102). Run the release gate at the release commit and the copy rehearsal, then guide me
through my publish run step by step; you run only the dry run. After my run passes, write the run of show and the
evidence page (numbers only), update the backlog, the project state and the handoff, push, open the pull request with
"Closes #7", merge it when the merge conditions of the guide hold, and post the checkpoint on issue 9. Nothing is
deployed after 18:00.

Stop when the checkpoint is posted.
```

### Continuing after a stop

```text
Read the last checkpoint on GitHub issue 9 and continue the same block from where it stopped. My answer to what you
asked: <answer>.
```

## 6. What the owner does, in order

1. Now: run `sudo apt install socat`; start a Claude Code session and paste prompt 1.
2. Sunday: label the 45 gold questions when the agent says the file is ready (about 30 minutes, before looking at any
   AI rating).
3. Each morning: read the newest checkpoint on issue 9 and paste the next prompt. Monday also: start the Codex session
   with prompt 3.
4. Monday evening: load the deploy key with `ssh-add`, run `npm run publish:live -- --dry-run`, start the campaign.
5. Tuesday: review and publish batches 08:00-10:00, paste prompt 4, then prompt 5 at 13:00 and run the publish action,
   rehearse 19:00-21:00.

The full checklist with boxes is issue 8.

## 7. Self-hosted model on a cloud GPU (stretch, never on the critical path)

The owner's laptop does not run models (owner, 2026-12-06). What was checked on 2026-12-06:

- No cloud command-line tool or cloud account is set up on this PC, so an agent cannot reach a cloud GPU by itself, and
  agents do not create accounts or start anything paid. An agent can operate a machine the owner hands over.
- Student Pack (web search, REQUIRES_VERIFICATION on the owner's own account): Azure for Students reportedly gives no
  GPU machine families and no quota increase; the DigitalOcean student credit reportedly ended in 2026 and never covered
  GPU machines.
- A free route reported by several sources is a Kaggle notebook with a GPU (about 30 hours a week, the figure floats).
  It needs the owner's own login and a tunnel; it suits a one-hour benchmark, not a service.
- A rented GPU by the hour is the dependable route; it is paid, so the owner creates it and destroys it.

How it plugs in once a machine exists (issue 2 builds the provider):

1. The owner gives an SSH host alias for the machine (or an HTTPS URL of an OpenAI-compatible endpoint).
2. The agent installs the model server there, pulls one open model that handles Vietnamese, and opens an SSH tunnel to it.
3. The agent sets `AI_ENDPOINT_URL`, `AI_ENDPOINT_MODEL` and, if the endpoint has one, `AI_ENDPOINT_KEY`, then rates
   the gold set only and adds the model's row to the agreement report.
4. The owner destroys the machine. The model is promoted to rater of record only if its agreement with the gold labels
   matches the subscriptions'.

For Wednesday the honest statement is: the rater is provider-neutral, the subscriptions are the raters of record, and
a self-hosted model is measured against the same human labels before it is trusted.
