# Handoff — OpenRouter Free checked for real (phase 4, AI-107)

- Date/time and agent identity/role: 2026-12-11 20:30 +07:00, Claude Code (Claude Sonnet 5.5), implementer in the main
  session.
- Task ID / status / accountable implementer: `AI-107` DONE on branch `feat/openrouter-free-live-check`, pull request 36; not merged.
- Scope and exclusions: the phase-4 file. No route, contract, migration or student-app change; no server step.
- Starting repository state: clean; branch cut from `origin/main` after pull request 35 was merged.
- Current Git reference: `4e20998` (code) plus one tracking commit.
- Files changed: `src/local/admin/{openrouter-free,ai-studio}.mjs`, `apps/candidate-web/src/{api/admin.ts,screens/AiStudio.tsx}`,
  their tests and the uni demo browser check; docs, report, plan and backlog.
- Decisions: none new. The price check now requires `prompt` and `completion` and zero for every listed price, which
  still meets ADR-011 part C (`$0` across every pricing field).
- Outcome: real batches work at cost 0. The real API showed three failures (price check, wrong format note, trailing
  zeros), all fixed. See the [report](../../plans/reports/openrouter-free-real-261211-2022.md).

## Verification evidence

| Executed command/check | Environment and date | Observed result | Limitations |
|---|---|---|---|
| Three real batch runs on Bank copies (free key, live-writable demo) | 2026-12-11 | 26 requests answered at cost 0, 1 refused with 429 | The trailing-zero line was added after the last run |
| `npm run verify` | same | PASS | |
| `npm run verify:student` | same | PASS | |
| `node --test tests/ai/openrouter-free.test.mjs tests/ai/child-environment.test.mjs` | same | PASS | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | same | PASS (42/42) | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | same | PASS (18/18) | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | Chromium headless | PASS | |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:student-web:public` | same | PASS | |

Tests not executed: `verify:db` (no database change), `test:real-pool:browser`, `test:corpus:private`.
Independent review: NOT PERFORMED.

## Continuation

- Known issues: OpenRouter's own daily free limit per account can run out before the site's allowance; the studio
  header does not know that number.
- Remaining work: merge pull requests 36 and 37 (phase 5, GitHub Copilot) when the owner asks; the second one needs this
  handoff, the project state and the plan table resolved. Then phase 6 and the owner's phase 7.
- Recommended next action: merge, then phase 6 (`OPS-110`, `OPS-111`). Agent: Claude Code, Claude Opus 5.5, high effort. Fallback:
  Antigravity, Gemini 4 Neon, High (availability unverified).
- Ownership transfer: no files reserved.
- State updates: backlog, plan, project state and handoff updated; progress board rebuilt.
- Recovery notes: all runs used disposable Bank copies; the retained Bank was not written.
