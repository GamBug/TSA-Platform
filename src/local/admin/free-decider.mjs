// Live difficulty uses the same score rubric as local Jev, with separate credentials and accounting.
import { JEV_ENDPOINT, jevRequest, parseJevAnswer, jevRaterEntry } from './jev-rater.mjs';
import { isZeroPricing, resolveOpenRouterFreeKey, OPENROUTER_FREE_MODELS_URL } from './openrouter-free.mjs';

export const DECIDER_MODEL = 'perplexity/pplx-decider-v1.3:free';
// OpenRouter can return a dated canonical ID instead of the requested free slug.
const deciderResponse = /^perplexity\/pplx-decider-v1\.3(?:-\d{8})?(?::free)?$/;
export const DECIDER_CATALOG = `${OPENROUTER_FREE_MODELS_URL}/${DECIDER_MODEL}/endpoints`;

export async function rateWithDecider(items, { env, ledger, username, fetchImpl, signal }) {
  const results = new Map();
  const { key } = resolveOpenRouterFreeKey(env, { isPublic: true });
  if (!key || !items.length || signal?.aborted) return results;
  const timeout = (ms) => signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);
  try {
    const catalog = await fetchImpl(DECIDER_CATALOG, { signal: timeout(8000) });
    if (!catalog.ok) return results;
    const { data } = await catalog.json();
    if (data?.id !== DECIDER_MODEL || !Array.isArray(data.endpoints) || !data.endpoints.length
      || !data.endpoints.every((item) => item.model_id === DECIDER_MODEL && isZeroPricing(item.pricing))) return results;

    for (const { id, input } of items) {
      if (signal?.aborted || !(await ledger.reserve(username)).ok) break;
      const response = await fetchImpl(JEV_ENDPOINT, {
        method: 'POST', signal: timeout(20000), redirect: 'error',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ...jevRequest(input), model: DECIDER_MODEL }),
      });
      const body = await response.json();
      const cost = body?.usage?.cost;
      if (Number(cost) > 0) {
        await ledger.tripCircuit('Free Decider reported a non-zero cost.');
        await ledger.recordCost(Number(cost));
        break;
      }
      if (!response.ok || cost !== 0 || !deciderResponse.test(body.model)) break;
      const answer = parseJevAnswer(body);
      if (!answer || (answer.score !== null && (answer.score < 0 || answer.score > 2))) continue;
      if (body.answers.level.score != null && answer.score === null) continue;
      if (body.answers.level.probabilities != null && !answer.probabilities) continue;
      if (answer.probabilities && Math.abs(Object.values(answer.probabilities).reduce((a, b) => a + b, 0) - 1) > 0.01) continue;
      results.set(id, { ...jevRaterEntry(answer), role: 'D', rater: 'Perplexity Decider V1.3 Free' });
    }
  } catch {
    // Keep completed ratings. The studio explicitly reports missing ratings and keeps the writer's labels.
  }
  return results;
}
