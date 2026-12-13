import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  askOpenRouterFree,
  createFreeUsageLedger,
  fetchFreeModels,
  isAllowedFreeModel,
  isZeroPrice,
  isZeroPricing,
  OPENROUTER_FREE_PROVIDER_ID,
  OPENROUTER_FREE_RATE_LIMIT_MESSAGE,
  OPENROUTER_FREE_ROUTER_MODEL,
  OPENROUTER_FREE_URL,
  REQUIRED_PRICING_FIELDS,
  resetFreeModelsCache,
  resolveOpenRouterFreeKey,
} from '../../src/local/admin/openrouter-free.mjs';
import { agentCatalog, runAgentTask } from '../../src/local/admin/ai-agents.mjs';

const zeroPricing = (overrides = {}) => ({
  ...Object.fromEntries(REQUIRED_PRICING_FIELDS.map((field) => [field, '0'])),
  ...overrides,
});

test('isZeroPrice and isZeroPricing reject null, empty, boolean, negative, missing, and non-zero pricing fields', () => {
  for (const good of ['0', '0.0', '0.000000', ' 0.00 ', 0]) {
    assert.equal(isZeroPrice(good), true, `${JSON.stringify(good)} should be zero`);
  }
  for (const bad of [null, undefined, '', '   ', false, true, -0, '-0', '0.0001', 0.0001, '1e-7', NaN, Infinity, {}, []]) {
    assert.equal(isZeroPrice(bad), false, `${JSON.stringify(bad)} must be rejected`);
  }

  assert.equal(isZeroPricing(zeroPricing()), true);
  assert.equal(isZeroPricing(null), false);
  assert.equal(isZeroPricing([]), false);
  for (const field of REQUIRED_PRICING_FIELDS) {
    const missing = zeroPricing();
    delete missing[field];
    assert.equal(isZeroPricing(missing), false, `missing ${field} fails closed`);
    assert.equal(isZeroPricing(zeroPricing({ [field]: null })), false, `null ${field} fails closed`);
    assert.equal(isZeroPricing(zeroPricing({ [field]: false })), false, `false ${field} fails closed`);
    assert.equal(isZeroPricing(zeroPricing({ [field]: '' })), false, `empty ${field} fails closed`);
    assert.equal(isZeroPricing(zeroPricing({ [field]: '0.00001' })), false, `non-zero ${field} fails closed`);
  }
  // Extra unknown pricing fields with non-zero prices also fail closed.
  assert.equal(isZeroPricing(zeroPricing({ input_cache_read: '0.0001' })), false);
  assert.equal(isZeroPricing(zeroPricing({ input_cache_read: '0' })), true);
});

test('the catalog shape OpenRouter really sends, with only prompt and completion prices, counts as free', async () => {
  // Recorded from GET /api/v1/models on 2026-12-11.
  const pricing = { prompt: '0', completion: '0' };
  const catalog = await fetchFreeModels({
    cache: null,
    fetchImpl: async () => new Response(JSON.stringify({
      data: [
        { id: 'google/gemma-4-31b-it:free', name: 'Google: Gemma 4 31B (free)', context_length: 262144, pricing },
        { id: 'meta/muse-ember-1.1:free', name: 'Meta: Muse Ember 1.1 (free)', context_length: 1048576, pricing },
        { id: 'openrouter/free', name: 'Free Models Router', context_length: 200000, pricing },
      ],
    }), { status: 200 }),
  });
  assert.deepEqual(catalog.models.map((m) => m.id),
    ['openrouter/free', 'google/gemma-4-31b-it:free', 'meta/muse-ember-1.1:free']);
  assert.equal(isAllowedFreeModel('google/gemma-4-31b-it:free', catalog), true);
  assert.equal(isZeroPricing({ ...pricing, web_search: '0.005' }), false);
});

test('resolveOpenRouterFreeKey enforces strict key isolation on public mode', () => {
  assert.deepEqual(resolveOpenRouterFreeKey({ OPENROUTER_API_KEY: 'sk-paid' }), { configured: false, key: null, usingSharedKey: false });
  assert.deepEqual(
    resolveOpenRouterFreeKey({ OPENROUTER_API_KEY: 'sk-paid', OPENROUTER_FREE_ALLOW_SHARED_KEY: 'true' }, { isPublic: true }),
    { configured: false, key: null, usingSharedKey: false },
    'public mode never uses OPENROUTER_API_KEY even when ALLOW_SHARED_KEY=true',
  );
  assert.deepEqual(
    resolveOpenRouterFreeKey({ OPENROUTER_API_KEY: 'sk-paid', OPENROUTER_FREE_ALLOW_SHARED_KEY: 'true' }, { isPublic: false }),
    { configured: true, key: 'sk-paid', usingSharedKey: true },
  );
  assert.deepEqual(
    resolveOpenRouterFreeKey({ OPENROUTER_FREE_API_KEY: ' sk-free ', OPENROUTER_API_KEY: 'sk-paid', OPENROUTER_FREE_ALLOW_SHARED_KEY: 'true' }, { isPublic: true }),
    { configured: true, key: 'sk-free', usingSharedKey: false },
  );
});

test('fetchFreeModels filters strictly to $0 :free models, caches, and fails closed to openrouter/free', async () => {
  resetFreeModelsCache();
  let calls = 0;
  let nowMs = 1_000_000;
  const fetchImpl = async () => {
    calls += 1;
    return new Response(JSON.stringify({
      data: [
        { id: 'google/gemma-3-27b-it:free', name: 'Gemma 3 27B Free', context_length: 96000, pricing: zeroPricing() },
        { id: 'perplexity/pplx-decider-v1.3:free', pricing: zeroPricing() },
        { id: 'meta/llama-free-image-cost:free', name: 'Trap Image Cost', pricing: zeroPricing({ image: '0.002' }) },
        { id: 'meta/llama-free-null-request:free', name: 'Trap Null Request', pricing: zeroPricing({ request: null }) },
        { id: 'openai/gpt-4o', name: 'Paid GPT-4o', pricing: zeroPricing() },
        { id: 'openrouter/free', name: 'OpenRouter Free Router', pricing: zeroPricing() },
      ],
    }), { status: 200 });
  };

  const first = await fetchFreeModels({ fetchImpl, now: () => nowMs, cacheTtlMs: 60_000 });
  assert.equal(first.verified, true);
  assert.equal(first.stale, false);
  assert.equal(first.fromCache, false);
  assert.deepEqual(first.models.map((m) => m.id), ['openrouter/free', 'google/gemma-3-27b-it:free']);
  assert.equal(isAllowedFreeModel('google/gemma-3-27b-it:free', first), true);
  assert.equal(isAllowedFreeModel('meta/llama-free-image-cost:free', first), false);
  assert.equal(isAllowedFreeModel('openai/gpt-4o', first), false);

  nowMs += 10_000;
  const cached = await fetchFreeModels({ fetchImpl, now: () => nowMs, cacheTtlMs: 60_000 });
  assert.equal(cached.fromCache, true);
  assert.equal(calls, 1);

  nowMs += 100_000;
  const failed = await fetchFreeModels({
    fetchImpl: async () => new Response('down', { status: 503 }),
    now: () => nowMs,
    cacheTtlMs: 60_000,
  });
  assert.equal(failed.verified, false);
  assert.equal(failed.stale, true);
  assert.deepEqual(failed.models.map((m) => m.id), ['openrouter/free']);
  assert.equal(isAllowedFreeModel('google/gemma-3-27b-it:free', failed), false, 'stale catalog refuses pinned models');
  assert.equal(isAllowedFreeModel('openrouter/free', failed), true, 'auto-router remains allowed');
});

test('createFreeUsageLedger reserves quota synchronously before fetch, rolls over day, and persists circuit breaker', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-free-ledger-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const filePath = path.join(root, 'openrouter-free-usage.json');
  let currentDay = '2026-12-10T10:00:00.000Z';
  const ledger = createFreeUsageLedger({
    filePath,
    dailyLimit: 3,
    perUserDailyLimit: 2,
    now: () => new Date(currentDay),
  });

  // Concurrent burst of 6 reservations for user A (perUserDailyLimit = 2): only 2 may succeed.
  const burstA = await Promise.all(Array.from({ length: 6 }, () => ledger.reserve('usera')));
  assert.equal(burstA.filter((r) => r.ok).length, 2);
  assert.equal(burstA.filter((r) => !r.ok && r.reason === 'USER_DAILY_LIMIT').length, 4);

  // User B can take the remaining 1 global slot, then hits global DAILY_LIMIT.
  const b1 = await ledger.reserve('userb');
  assert.equal(b1.ok, true);
  const b2 = await ledger.reserve('userb');
  assert.deepEqual(b2, { ok: false, reason: 'DAILY_LIMIT', message: OPENROUTER_FREE_RATE_LIMIT_MESSAGE });

  assert.equal((await ledger.reserve()).reason, 'DAILY_LIMIT');
  for (let i = 0; i < 4; i++) assert.equal((await ledger.reserve('AdminBao')).ok, true);
  assert.equal((await ledger.status('adminbao')).userCallsToday, 4);
  assert.equal((await ledger.reserve('userb')).reason, 'DAILY_LIMIT');

  // File exists with 0600 permissions.
  const mode = (await stat(filePath)).mode & 0o777;
  assert.equal(mode, 0o600);

  // Day rollover resets counts, then tripping circuit persists across day rollover and restarts.
  currentDay = '2026-12-11T01:00:00.000Z';
  assert.equal((await ledger.reserve('usera')).ok, true);
  await ledger.tripCircuit('Cost $0.001 reported');
  currentDay = '2026-12-12T01:00:00.000Z';
  const afterRestart = createFreeUsageLedger({ filePath, dailyLimit: 10, perUserDailyLimit: 10, now: () => new Date(currentDay) });
  assert.equal((await afterRestart.reserve('adminbao')).reason, 'CIRCUIT_TRIPPED');
  const tripped = await afterRestart.reserve('usera');
  assert.equal(tripped.ok, false);
  assert.equal(tripped.reason, 'CIRCUIT_TRIPPED');
  assert.equal((await afterRestart.status('usera')).callsToday, 0, 'counts rolled over on new day');
  assert.equal((await afterRestart.status('usera')).circuitTripped, true, 'circuit stays tripped across day rollover');

  // Corrupt ledger fails closed and invalid env limit fails closed to 0.
  const corruptPath = path.join(root, 'corrupt.json');
  await writeFile(corruptPath, '{bad json', 'utf8');
  const corrupt = createFreeUsageLedger({ filePath: corruptPath });
  assert.equal((await corrupt.reserve('adminbao')).reason, 'LEDGER_ERROR');
  assert.equal(await readFile(corruptPath, 'utf8'), '{bad json', 'corrupt ledger is not overwritten');

  const badEnv = createFreeUsageLedger({ env: { OPENROUTER_FREE_DAILY_LIMIT: '-5' } });
  assert.equal((await badEnv.reserve('adminbao')).reason, 'LEDGER_ERROR');
});

test('askOpenRouterFree enforces pricing, headers, single fallback, non-retry errors, and cost circuit breaker', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-free-ask-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const ledger = createFreeUsageLedger({ filePath: path.join(root, 'usage.json'), dailyLimit: 5, perUserDailyLimit: 5 });
  const verifiedCatalog = {
    verified: true,
    stale: false,
    models: [
      { id: OPENROUTER_FREE_ROUTER_MODEL, label: 'Auto', pricing: zeroPricing() },
      { id: 'google/gemma-3-27b-it:free', label: 'Gemma', pricing: zeroPricing() },
    ],
  };

  // Rejects paid model and non-zero catalog model before fetch.
  let fetchCalls = 0;
  const failFetch = async () => { fetchCalls += 1; return new Response('{}', { status: 200 }); };
  const paidAttempt = await askOpenRouterFree({
    prompt: 'hi',
    model: 'openai/gpt-4o',
    env: { OPENROUTER_FREE_API_KEY: 'sk-or-free-test' },
    fetchImpl: failFetch,
    ledger,
    catalog: verifiedCatalog,
  });
  assert.equal(paidAttempt.ok, false);
  assert.equal(paidAttempt.error.retry, false);
  assert.equal(fetchCalls, 0);

  const unverifiedAttempt = await askOpenRouterFree({
    prompt: 'hi',
    model: 'sneaky/non-zero:free',
    env: { OPENROUTER_FREE_API_KEY: 'sk-or-free-test' },
    fetchImpl: failFetch,
    ledger,
    catalog: verifiedCatalog,
  });
  assert.equal(unverifiedAttempt.ok, false);
  assert.equal(unverifiedAttempt.error.retry, false);
  assert.equal(fetchCalls, 0);

  // Pinned :free returns 429 -> single fallback to openrouter/free succeeds and sends expected headers.
  const sentRequests = [];
  const fallbackFetch = async (url, init) => {
    sentRequests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    if (sentRequests.length === 1) return new Response(JSON.stringify({ error: { message: 'rate limit' } }), { status: 429 });
    return new Response(JSON.stringify({
      model: 'meta-llama/llama-3.3-70b-instruct:free',
      usage: { cost: 0 },
      choices: [{ message: { content: 'OK free answer' } }],
    }), { status: 200 });
  };
  const okRes = await askOpenRouterFree({
    prompt: 'Write 1 question',
    model: 'google/gemma-3-27b-it:free',
    env: { OPENROUTER_FREE_API_KEY: 'sk-or-free-test' },
    fetchImpl: fallbackFetch,
    ledger,
    username: 'SubAdmin1',
    catalog: verifiedCatalog,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.modelUsed, 'meta-llama/llama-3.3-70b-instruct:free');
  assert.equal(sentRequests.length, 2);
  assert.equal(sentRequests[0].url, OPENROUTER_FREE_URL);
  assert.equal(sentRequests[0].headers.authorization, 'Bearer sk-or-free-test');
  assert.equal(sentRequests[0].headers['http-referer'], 'https://tsa.smartnovi.tech');
  assert.equal(sentRequests[0].headers['x-title'], 'TSA Practice Studio');
  assert.equal(sentRequests[0].body.model, 'google/gemma-3-27b-it:free');
  assert.equal(sentRequests[1].body.model, 'openrouter/free');
  assert.equal((await ledger.status('subadmin1')).callsToday, 2);
  assert.equal((await ledger.status()).costToday, 0);

  // If OpenRouter returns usage.cost > 0, circuit trips immediately and blocks next call.
  const costRes = await askOpenRouterFree({
    prompt: 'hi',
    env: { OPENROUTER_FREE_API_KEY: 'sk-or-free-test' },
    fetchImpl: async () => new Response(JSON.stringify({
      model: 'unexpected-paid',
      usage: { cost: 0.002 },
      choices: [{ message: { content: 'hi' } }],
    }), { status: 200 }),
    ledger,
    username: 'subadmin1',
    catalog: verifiedCatalog,
  });
  assert.equal(costRes.ok, false);
  assert.equal(costRes.error.retry, false);
  assert.equal((await ledger.status()).circuitTripped, true);
  assert.equal((await ledger.status()).costToday, 0.002);
  assert.equal(JSON.parse(await readFile(path.join(root, 'usage.json'), 'utf8')).costToday, 0.002);

  const blockedAfterTrip = await askOpenRouterFree({
    prompt: 'hi',
    env: { OPENROUTER_FREE_API_KEY: 'sk-or-free-test' },
    fetchImpl: failFetch,
    ledger,
    username: 'subadmin1',
    catalog: verifiedCatalog,
  });
  assert.equal(blockedAfterTrip.ok, false);
  assert.equal(fetchCalls, 0);
});

test('agentCatalog and runAgentTask block CLI spawns and paid APIs when allowedCostTiers is [free]', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-free-catalog-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const runCalls = [];
  const run = async (exe, args) => {
    runCalls.push({ exe, args });
    return { exitCode: 0, stdout: '', stderr: '' };
  };
  // Even with fake binaries or PATH entries, allowedCostTiers: ['free'] must not spawn codex/agy or expose openai/claude.
  const binDir = path.join(root, 'bin');
  await writeFile(path.join(root, 'dummy'), '');
  const catalog = await agentCatalog(
    { PATH: binDir, OPENAI_API_KEY: 'sk-paid', OPENROUTER_FREE_API_KEY: 'sk-free' },
    {
      run,
      allowedCostTiers: ['free'],
      isPublic: true,
      freeCatalog: { verified: true, stale: false, models: [{ id: OPENROUTER_FREE_ROUTER_MODEL, label: 'Auto', efforts: [] }] },
    },
  );
  assert.deepEqual(catalog.map((p) => [p.id, p.costTier, p.available]), [[OPENROUTER_FREE_PROVIDER_ID, 'free', true]]);
  assert.equal(runCalls.length, 0);

  const blocked = await runAgentTask({
    provider: 'claude',
    prompt: 'test',
    directory: root,
    allowedCostTiers: ['free'],
    run,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.kind, 'FORBIDDEN');
  assert.equal(blocked.error.retry, false);
  assert.equal(runCalls.length, 0);
});

test('live decision ratings reject unverified endpoints, paid credentials, invalid scores and non-zero costs', async (t) => {
  const { DECIDER_MODEL, DECIDER_CATALOG, rateWithDecider } = await import('../../src/local/admin/free-decider.mjs');
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-free-decisions-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const ledger = createFreeUsageLedger({ filePath: path.join(root, 'usage.json'), perUserDailyLimit: 1 });
  const items = [{ id: 'Q1', input: { section: 'MATH', view: {} } }];
  let price = '1', cost = 0, score = 4, requests = 0;
  const env = { OPENROUTER_API_KEY: 'paid', OPENROUTER_FREE_ALLOW_SHARED_KEY: 'true' };
  const fetchImpl = async (url) => {
    if (url === DECIDER_CATALOG) return Response.json({ data: { id: DECIDER_MODEL, endpoints: [
      { model_id: DECIDER_MODEL, pricing: { prompt: '0', completion: '0', request: price } },
    ] } });
    requests++;
    return Response.json({ model: 'perplexity/pplx-decider-v1.3-20261112', usage: { cost },
      answers: { level: { type: 'score', score } } });
  };
  const rate = (username = 'adminbao') => rateWithDecider(items, { env, ledger, username, fetchImpl });
  price = '0';
  assert.equal((await rate()).size, 0);
  env.OPENROUTER_FREE_API_KEY = 'free';
  price = '1';
  assert.equal((await rate()).size, 0);
  assert.equal(requests, 0);
  price = '0';
  assert.equal((await rate('writer')).size, 0);
  score = 1;
  assert.equal((await rate('writer')).size, 0);
  assert.equal(requests, 1);
  assert.equal((await rate()).get('Q1').level, 'MEDIUM');
  cost = 0.01;
  assert.equal((await rate()).size, 0);
  assert.equal((await ledger.status()).circuitTripped, true);
  assert.equal((await ledger.reserve('AdminBao')).reason, 'CIRCUIT_TRIPPED');
});
