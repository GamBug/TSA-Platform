---
phase: 3
title: "Phase 3: OpenRouter Free API Provider (:free-Only Guard & Live Warning)"
status: done
priority: P1
effort: "6.5h"
dependencies: [1]
---

# Phase 3: OpenRouter Free API Provider (`:free`-Only Guard & Live Warning)

## Context Links

- [Agent provider runner](../../src/local/admin/ai-agents.mjs)
- [Jev OpenRouter rater](../../src/local/admin/jev-rater.mjs)
- [AI studio engine](../../src/local/admin/ai-studio.mjs)
- [AI studio integration tests](../../tests/integration/local/ai-studio.test.mjs)
- [Child environment tests](../../tests/ai/child-environment.test.mjs)

## Overview

Backlog card: `AI-106`.

Build a strictly fail-closed zero-cost OpenRouter Free provider (`openrouter-free`) used by **both `AdminBao` and `SUB_ADMIN` on the live web** (and by `SUB_ADMIN` locally, or optionally by `AdminBao` locally). Enforce zero-cost verification across all OpenRouter pricing fields, block all CLI/Jev escalation paths inside `ai-studio.mjs`, engineer around OpenRouter's free-tier limits (**20 RPM**, **50 RPD** unfunded / **1,000 RPD** funded), and surface a **prominent persistent live-web warning banner** reminding both `AdminBao` and `SUB_ADMIN` that live web runs on a free AI API so every generated question's accuracy, logic, and answer key MUST be verified carefully before publishing.

**Recommended agent assignment:**
- **Implementer:** Codex Plus (GPT-5.3 Codex / Sol 6.1, High reasoning) or Antigravity PRO (Gemini 4 Neon, High) — HTTP client, fail-closed zero-cost validation, live model catalog caching, synchronous quota reservation, persisted circuit breaker, and fake-`fetch` tests. Fallback: Claude Code Sonnet (High).
- **Independent reviewer:** Separate read-only session (Antigravity PRO Gemini 4 Hydrogen High or Claude Code Opus) verifying zero-cost invariants, CLI-isolation defense-in-depth, and live warning visibility. (Verify live model availability before dispatch.)

## Key Insights

1. **Key isolation is mandatory**: `jev-rater.mjs:18-20` reads `OPENROUTER_API_KEY` (`$1` paid balance for Jev). `openrouter-free` MUST use a dedicated **`OPENROUTER_FREE_API_KEY`** (`$0`-limit key). `OPENROUTER_FREE_ALLOW_SHARED_KEY` is ALWAYS `false` on the live public VPS, and `disableJev: true` ensures `createJevRater()` is never instantiated on the VPS.
2. <!-- Red Team RT-01 --> **Three hidden CLI-escalation paths in `ai-studio.mjs` bypass `cleanSettings()`**: `figureAgent()` (`461-466,770-786`), `runReview()` fallback (`953-958`), and `defaults()` (`306-314,1168-1169`). Enforcing `allowedCostTiers` (`['free']` for `SUB_ADMIN` and for ALL users on live public web!) inside `callAgent()` itself AND in `catalog()`, `defaults()`, `cleanSettings()`, `figureAgent()`, `runReview()`, and `rateBatch()` eliminates every escape path.
3. <!-- Red Team RT-09 --> **Fail-closed pricing & quota engineering**:
   - Validate **every** OpenRouter pricing field (`prompt`, `completion`, `request`, `image`, `web_search`, `internal_reasoning`) against `/^0(?:\.0+)?$/` (rejecting `null`, `""`, `false`, or any non-zero value).
   - Fail closed to `'openrouter/free'` only when live catalog is unloaded/stale.
   - Reserve global & per-user daily quota **synchronously BEFORE `fetch()`** + max 1 active turn per user on free tier; persist `circuitTripped: true` to `openrouter-free-usage.json` on any `cost > 0`; return `error.retry = false` so `callAgent()` never amplifies retries.
4. **Owner live-web quality warning requirement**: Free OpenRouter models vary in quality and rotate automatically. Both `AdminBao` and `SUB_ADMIN` on the live URL MUST see an unmistakable, non-dismissible quality notice inside AI Studio (and in the publish confirmation dialog for AI-generated batches): *"Live web uses Free OpenRouter AI — model accuracy varies. Carefully check every formula, explanation, and answer key before publishing."* (localized cleanly alongside admin UI language).
5. <!-- Red Team RT-12 & RT-13 --> Update `tests/integration/local/ai-studio.test.mjs:928` catalog assertion explicitly, and ensure `agentCatalog({ allowedCostTiers: ['free'] })` never spawns `codex`/`agy` or probes `OPENAI_API_KEY`.

## Requirements

### Functional
- [x] Add `src/local/admin/openrouter-free.mjs`:
  - `OPENROUTER_FREE_PROVIDER_ID = 'openrouter-free'` (`label: 'Free AI (OpenRouter)'`, `costTier: 'free'`).
  - `OPENROUTER_FREE_ENV = ['OPENROUTER_FREE_API_KEY', 'OPENROUTER_FREE_DAILY_LIMIT', 'OPENROUTER_FREE_USER_DAILY_LIMIT', 'OPENROUTER_FREE_ALLOW_SHARED_KEY']`.
  - Strict `isZeroPrice` (`/^(?:0(?:\.0+)?)$/`), fail-closed `isAllowedFreeModel(modelId, liveCatalog)`, cached `fetchFreeModels({ fetchImpl, cacheTtlMs })`, atomic persisted `createFreeUsageLedger({ filePath, dailyLimit, perUserDailyLimit, now })` with synchronous `reserve(username)` and persistent `tripCircuit(reason)`.
  - `askOpenRouterFree`: sends `HTTP-Referer: https://tsa.smartnovi.tech` and `X-Title: TSA Practice Studio`, single fallback from pinned `:free` model to `'openrouter/free'` on `404`/`429`/`503` (if a ledger slot remains), always returns `error.retry = false`, and records actual model ID returned (`body.model`) plus a plain non-technical error message on rate limit ("Daily free AI limit reached — try again tomorrow or create questions manually").
- [x] Register `'openrouter-free'` in `src/local/admin/ai-agents.mjs` with `costTier: 'free'` and `abilities: { images: true, files: false, web: false, figures: false }`; tag `'claude'`/`'codex'`/`'agy'` as `'subscription'` and `'openai'` as `'paid'`. Skip CLI spawns and `OPENAI_API_KEY` checks when `allowedCostTiers` is `['free']`.
- [x] Update `src/local/admin/ai-studio.mjs`:
  - Support `allowedCostTiers` (`['free']` for `SUB_ADMIN` everywhere AND for `AdminBao` on public live web) and `disableJev: true` on public live web.
  - Enforce `effectiveCostTiers` across all 6 paths (`catalog`, `defaults`, `cleanSettings`, `figureAgent`, `runReview`, `callAgent`).
  - Add per-user active-turn lock (`max 1` concurrent free turn per user), compact writer prompt (~60% smaller for free-model context limits), `maxRounds = 2` for free providers, and skip `OTHER_SECTION` second-write rerun on free tier.
  - Stamp `generatedViaFreeApi: true` on every batch created with `costTier === 'free'` so the publish confirmation screen can explicitly remind `AdminBao` to verify the answer keys!
  - Surface `openRouterFree` daily quota status (`configured`, `callsToday`, `dailyLimit`, `userCallsToday`, `userDailyLimit`, `circuitTripped`, `liveWarning: true` when public) in `GET /local/admin/overview`.

### Non-Functional
- [x] Zero real HTTP calls in automated tests (all unit & integration tests inject `fetchImpl`).
- [x] Zero paid API calls or host CLI spawns possible under any `SUB_ADMIN` or public-mode request.

## Architecture & Extension Trace

### Provider Flow

```text
ai-studio.mjs (per-user turn lock, compact prompt, maxRounds=2, generatedViaFreeApi=true)
      |
      v
callAgent() [HARD GUARD: provider.costTier ∈ effectiveAllowedCostTiers]
      |
      v
openrouter-free.mjs ::
  1. Resolve OPENROUTER_FREE_API_KEY (never OPENROUTER_API_KEY in public mode)
  2. Fail-closed model guard: 'openrouter/free' OR live-verified $0 across ALL pricing fields
  3. Synchronous ledger.reserve(username) [circuitTripped, dailyLimit, perUserDailyLimit]
  4. POST https://openrouter.ai/api/v1/chat/completions
  5. usage.cost > 0 -> persist circuitTripped = true immediately
  6. 404/429/503 on pinned :free model -> max 1 fallback to 'openrouter/free' (retry = false)
```

### Extension Trace (Required Boundary Check)

- **Boundary created**: capability-aware provider contract in `src/local/admin/ai-agents.mjs` (`costTier: 'free' | 'subscription' | 'paid'`, `agentCatalog({ allowedCostTiers })`, `runAgentTask`).
- **Next credible variant**: adding a second free OpenAI-compatible provider (e.g. Google AI Studio free tier or Groq free tier) if OpenRouter's 50 RPD unfunded limit becomes tight.
- **What stays stable**: `ai-studio.mjs` turn loop and `allowedCostTiers` guard, `admin-routes.mjs` RBAC, `AiStudio.tsx` `AgentPicker`, and daily usage status shape.
- **What changes for the second variant**: add one provider module, add its env var to `secret-env.mjs`, and register it in `agentCatalog` + `runAgentTask` with `costTier: 'free'`.
- **How this plan proves it**: `tests/ai/openrouter-free.test.mjs` and `tests/integration/local/ai-studio.test.mjs` assert role/public filtering via `costTier === 'free'` and prove 0 CLI spawns even with fake `claude`/`codex`/`agy` binaries on `PATH`.

## Related Code Files

- Create: `src/local/admin/openrouter-free.mjs`, `tests/ai/openrouter-free.test.mjs`
- Modify: `src/local/admin/ai-agents.mjs`, `src/local/admin/ai-studio.mjs`, `src/local/admin/admin-routes.mjs`, `src/local/uni-demo.mjs`, `src/local/admin/secret-env.mjs`
- Modify: `tests/ai/child-environment.test.mjs`, `tests/integration/local/ai-studio.test.mjs` (line 928 + fake-CLI negative tests)

## Implementation Steps

1. Implement `src/local/admin/openrouter-free.mjs` (strict `isZeroPrice`, fail-closed `isAllowedFreeModel`, cached `fetchFreeModels`, synchronous `createFreeUsageLedger` with persistent `tripCircuit`, and `askOpenRouterFree` with plain human error messages and `retry: false`).
2. Update `src/local/admin/ai-agents.mjs` (`costTier`, pre-CLI `allowedCostTiers` filter, `openrouter-free` registration).
3. Update `src/local/admin/ai-studio.mjs` (`allowedCostTiers` across all 6 paths, `disableJev`, per-user turn lock, compact prompt, `maxRounds = 2`, `generatedViaFreeApi: true` batch flag).
4. Expose `openRouterFree` status (including `isLiveFreeMode: true` flag) in `overview` and add comprehensive fake-`fetch` + fake-CLI tests in `tests/ai/openrouter-free.test.mjs` and `tests/integration/local/ai-studio.test.mjs`.

## Todo

- [x] Implement `src/local/admin/openrouter-free.mjs` (fail-closed `:free` guard, regex pricing check, synchronous ledger, persisted circuit breaker)
- [x] Add `costTier` & pre-CLI `allowedCostTiers` filtering in `src/local/admin/ai-agents.mjs`
- [x] Enforce fail-closed `allowedCostTiers` across all 6 `ai-studio.mjs` paths, add `disableJev`, per-user turn lock, compact prompt, `maxRounds = 2`, and `generatedViaFreeApi` flag
- [x] Add exhaustive unit tests (`tests/ai/openrouter-free.test.mjs`) and update `tests/integration/local/ai-studio.test.mjs` (line 928 + fake-CLI negative tests)

## Verification & Success Criteria

- `node --test tests/ai/openrouter-free.test.mjs tests/ai/child-environment.test.mjs` — PASS (0 real HTTP calls).
- `npm run test:admin` — PASS (0 CLI spawns on `image_request` or reviewer failure; 0 Jev calls on public/sub-admin turns; `generatedViaFreeApi: true` recorded on free batches).
- `npm run verify` — PASS.

## Risk Assessment & Security

| Risk | Mitigation |
|---|---|
| `figureAgent()` or `runReview()` fallback escalates `SUB_ADMIN` or public user into host CLI shell execution | Hard `allowedCostTiers` check inside `callAgent()`, `figureAgent()`, `runReview()`, and `defaults()`, verified by fake-CLI negative tests. |
| Model has `$0` token pricing but non-zero `pricing.image`/`request`, or catalog fetch fails | Strict `/^0(?:\.0+)?$/` check on all pricing fields; fail closed to `'openrouter/free'` when catalog unavailable; persisted `circuitTripped` on `cost > 0`; `$0`-limit key. |
| Low-quality free-API questions accidentally published unchecked on live web | Prominent non-dismissible Free-API quality warning banner in Studio + extra verification checklist inside Publish confirmation modal whenever `generatedViaFreeApi === true`. |
| Parallel chats exhaust shared 50 RPD free quota | Synchronous pre-fetch ledger reservation + per-user daily cap + max 1 concurrent turn per user + `retry: false` + `maxRounds = 2`. |
