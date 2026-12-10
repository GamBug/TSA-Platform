# Handoff — `CONTENT-105` Explanation Backfill Campaign Complete (725/825 Applied & Published), `CONTENT-106` Blocked on Owner ADR

- Date/time and agent identity/role: 2026-12-11 01:48 +07:00, Muse Ember (Copilot CLI, `openrouter/meta/muse-ember-1.1:free`), coding agent.
- Task ID / status / accountable implementer: `CONTENT-105` DONE / Phase 8 Track 8A of [post-pitch improvements](../../plans/261209-1005-post-pitch-improvements/plan.md) / Muse Ember.
- Scope and exclusions:
  - Owner-confirmed in chat (2026-12-10): scope all 825 served placeholder questions, apply to the retained Bank after a clean `cp -a` copy rehearsal, then publish live. Owner answers captured via ask_user: "all" (scope), then confirmation of apply + publish.
  - Excluded: `packages/contracts`, HTTP routes, migrations, answer keys, question content/interactions, served stock, the 100 factory-imported Reading passage questions (structurally not revisable through the manual draft path; see CONTENT-106), pushing to GitHub.
- Starting repository state: clean `main` at `a85ab42` (`docs(state): record verified live release demo-261210-rc2`).
- Current Git reference: `main` at `48a467d` plus uncommitted records (this handoff, backlog/plan/project-state updates); local tag `demo-261210-rc3` created by `publish:live` at `48a467d` (not pushed).
- Files changed:
  - Code: `src/local/explanation-backfill.mjs` (`repairJsonEscapes` LaTeX-tolerant JSON parsing, per-batch writer/reviewer failure isolation, in-transaction OPEN exact-twin confirmation for multi-member equivalence groups), `src/local/owner-publication.mjs` (extracted exported `confirmTwinInTransaction` from `ownerConfirmTwin`, behavior unchanged).
  - Tests: `tests/ai/explanation-backfill.test.mjs` (LaTeX repair case), `tests/integration/local/explanation-backfill.test.mjs` (exact-twin multi-member group case; twins imported in sequential inbox runs because the validator rejects identical prompts within one run).
  - Tracking: `docs/tasks/TASK_BACKLOG.md` (`CONTENT-105` DONE, new blocked `CONTENT-106`), `plans/261209-1005-post-pitch-improvements/{plan.md,phase-08-optional-next-wave.md}` (Phase 8 done), `tools/progress-board/board.config.json` (`CONTENT-106` card + dependency), `docs/agents/{PROJECT_STATE.md,LAST_HANDOFF.md}`, rebuilt `tools/progress-board/index.html`.
- Decisions: owner scope/apply/publish confirmations in chat above. No ADR needed or written this session; the remaining 100 need one (CONTENT-106). No paid API calls: writers/reviewers ran only via the owner's `agy`/`claude` subscription CLIs.
- Implementation or documentation outcome: generated and blind-reviewed Vietnamese explanations for all 825 questions (`agy` Gemini 4 Hydrogen Medium writer + `claude` Sonnet reviewer; pass 1: 802 ready/23 rejected, pass 2: +12, pass 3 swapped providers: +11). Copy rehearsal exposed and fixed three scale bugs (LaTeX JSON escapes corrupting/aborting batches; one bad batch aborting a run; auto-created OPEN exact-twin relations blocking approval for all 540 multi-member-group questions). Applied 725 explanations as immutable new versions on a `cp -a` copy, then on `.local/track-b` (auto-backup `.local/track-b-backups/before-start-pvbwWs`), with served stock `{MATH 562, READING 240, SCIENCE 245}` and all 1,047 published answer keys verified 100% unchanged in both preview and apply. Test-pool placeholder coverage is now 0/555. The remaining 100 are factory-imported Reading passage copies in taxonomy `Track B retained corpus Reading 18c8bbf7-...` (outside the pool, drawn by no test): draft revision fails `REFERENCE_NOT_FOUND` because their stimulus references use factory external IDs in `factory/3/...` namespaces while manual revision resolves `manual/1` by `stimulus_version_id`. Their reviewed explanations are preserved as NEEDS_OWNER in `.local/explanation-backfill/state.json` (APPLIED 725 / NEEDS_OWNER 100). Published live release `demo-261210-rc3` at `48a467d` via `npm run publish:live` (dry-run first, then confirmed in a pty).

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| `npm run bank:backfill-explanations -- --status` (on `cp -a` copy) | Node 24.18.0, PG 18.7, 2026-12-10 | 825 missing (MATH 430, READING 200, SCIENCE 195); pool-only 555 | Copy only; retained Bank untouched during measurement |
| Generate pass 1 (per section, batch 5) on copy | agy `gemini-4-hydrogen-medium` + claude `sonnet`, 2026-12-10/11 | 802 READY_TO_APPLY, 23 NEEDS_OWNER, 0 batch failures | Resumable state in `/tmp/tsa-c105/state.json` during campaign |
| Generate pass 2 (same providers) | same | +12 ready (814 total), 11 left | |
| Generate pass 3 (claude writer / agy `gemini-4-neon-medium` reviewer) | same | +11 ready (825/825) | Reviewer family swapped only after two independent rejections |
| Copy apply dry-run + confirm (`EXPLAIN 725 QUESTIONS`) | disposable `cp -a` Bank copy, 2026-12-11 | Applied 725; stock `{562,240,245}` UNCHANGED; 1,047 keys 100% UNCHANGED; copy status: missing 100 (READING outside pool), pool-only 0 | First dry run (285/540) exposed the twin bug; fixed and re-rehearsed |
| `node --test tests/ai/explanation-backfill.test.mjs` | Node 24.18.0, 2026-12-11 | PASS 4/4 (incl. LaTeX repair: `\frac`, `\sqrt`, `\text`, `\times`, `\alpha`, `\Rightarrow`, `\begin{cases}` survive verbatim; valid escapes preserved) | |
| `PG_BIN=/usr/lib/postgresql/18/bin node --test tests/integration/local/explanation-backfill.test.mjs` | PG 18.7, 2026-12-11 | PASS 2/2 (standalone+passage, and exact-twin multi-member group) | Disposable clusters |
| `npm run verify` | Node 24.18.0, 2026-12-11 | PASS (incl. `contracts:check`, `docs:check` 0 errors) | Run twice: before commits and after refactor |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:question-change` | PG 18.7, 2026-12-11 | PASS 4/4 | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:bank` | PG 18.7, 2026-12-11 | PASS 190/190 (before and after the `confirmTwinInTransaction` refactor) | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:local` | PG 18.7, 2026-12-11 | PASS 164/164 (163 baseline + twin case) | |
| Retained apply dry-run + confirm (`EXPLAIN 725 QUESTIONS`) | retained `.local/track-b`, 2026-12-11 | Applied 725; stock and 1,047 keys UNCHANGED; status pool-only missing 0 | Auto-backup in `.local/track-b-backups/before-start-pvbwWs` |
| `npm run publish:live -- --dry-run` | SSH agent + GitHub, 2026-12-11 | PASS: would deploy `demo-261210-rc3` for `48a467d`, counts `{562,240,245}` | |
| `npm run publish:live` (pty-confirmed) + `scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` | live VPS, 2026-12-11 | Published and verified `demo-261210-rc3`; independent re-check: `/healthz` 200, all 17 checks PASS, `p50 156 ms`, `p95 12.5 s`, 0 5xx | Rollback target `demo-261210-rc2` |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db` | PG 18.7, 2026-12-11 | PASS (28/28 suites) | Full-suite regression gate vs the 2026-12-10 baseline |

Tests not executed: Firefox suites, `test:student:*` legacy journeys, browser suites (`test:student-web:browser`, `test:demo:uni:browser`) — no student-facing code changed; live smoke covered the served site instead. No real Jev/OpenRouter call (no paid calls policy).
Independent review: NOT PERFORMED (self-verified via unit/PG suites, copy rehearsal with digest checks, and live smoke). The explanations themselves each passed an independent blind reviewer from a different model family than the writer.

## Continuation

- Known issues / blockers:
  - `CONTENT-106` (BLOCKED on owner): 100 factory-imported Reading passage questions outside the pool keep the placeholder explanation; attaching their preserved reviewed explanations needs an ADR-approved change to manual draft revision (factory stimulus ID translation). Owner alternatives: withhold them or leave as-is.
  - Local tag `demo-261210-rc3` and commits `a2e548b`/`48a467d` are not pushed; push only on owner request.
- Remaining work: `CONTENT-106` decision; otherwise none for `CONTENT-105`.
- Recommended next action: owner decides CONTENT-106 disposition (ADR for factory-stimulus revision vs withhold/ignore the 100 outside-pool copies). Recommended agent: Codex Plus (`GPT-5.6-sol`, High reasoning) for the ADR + bank-core change design, or Antigravity PRO (`Gemini 4 Hydrogen`, High) if the owner prefers; fallback Claude Code (`Sonnet`, Medium-High). Proposed independent reviewer: separate read-only session to verify the ADR impact analysis against `src/modules/bank/questions.mjs` reference resolution before implementation.
- Ownership transfer: no files reserved or locked; working tree contains only the records commit pending.
- State updates: `docs/tasks/TASK_BACKLOG.md` (`CONTENT-105` DONE, `CONTENT-106` BLOCKED), `plans/261209-1005-post-pitch-improvements/{plan.md,phase-08-optional-next-wave.md}` (Phase 8 done), `tools/progress-board/board.config.json` (`CONTENT-106`), `docs/agents/{PROJECT_STATE.md,LAST_HANDOFF.md}`, rebuilt `tools/progress-board/index.html` via `npm run progress:build`.
- Recovery notes: retained Bank pre-apply backup is `.local/track-b-backups/before-start-pvbwWs`; pristine campaign state copies are `.local/explanation-backfill/state.json` (APPLIED 725 / NEEDS_OWNER 100) and `/tmp/tsa-c105/state-pristine-825.json` (all 825 READY, pre-apply). Copy-rehearsal Bank and logs under `/tmp/tsa-c105/` are disposable scratch. Roll back live with release `demo-261210-rc2` per the public demo runbook if needed.
