import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { agentEnv, endpointChatUrl, runAgentTask } from '../../src/local/admin/ai-agents.mjs';

test('the endpoint provider calls any OpenAI-compatible chat URL, with the key only when one is set', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'tsa-endpoint-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  assert.equal(endpointChatUrl('http://127.0.0.1:11434/v1'), 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(endpointChatUrl('https://gpu.example/v1/chat/completions'), 'https://gpu.example/v1/chat/completions');
  assert.equal(endpointChatUrl('file:///etc/passwd'), null);
  assert.equal(endpointChatUrl('not a url'), null);
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ratings": []}' } }] }), { status: 200 });
  };
  const keyless = await runAgentTask({ provider: 'endpoint', prompt: 'rate', directory, env: { AI_ENDPOINT_URL: 'http://127.0.0.1:11434/v1', AI_ENDPOINT_MODEL: 'qwen-test' }, fetchImpl });
  assert.deepEqual(keyless, { ok: true, text: '{"ratings": []}', figures: [] });
  assert.equal(seen[0].url, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(seen[0].body.model, 'qwen-test');
  assert.deepEqual(seen[0].body.messages, [{ role: 'user', content: [{ type: 'text', text: 'rate' }] }]);
  assert.equal(seen[0].headers.authorization, undefined);
  await runAgentTask({ provider: 'endpoint', model: 'other', prompt: 'rate', directory, env: { AI_ENDPOINT_URL: 'https://gpu.example/v1', AI_ENDPOINT_MODEL: 'x', AI_ENDPOINT_KEY: ' k-1 ' }, fetchImpl });
  assert.equal(seen[1].headers.authorization, 'Bearer k-1');
  assert.equal(seen[1].body.model, 'other');
  const missing = await runAgentTask({ provider: 'endpoint', prompt: 'rate', directory, env: { AI_ENDPOINT_MODEL: 'x' }, fetchImpl });
  assert.equal(missing.error.kind, 'NOT_INSTALLED');
  const refused = await runAgentTask({ provider: 'endpoint', prompt: 'rate', directory, env: { AI_ENDPOINT_URL: 'http://127.0.0.1:1/v1', AI_ENDPOINT_MODEL: 'x' },
    fetchImpl: async () => new Response('{}', { status: 401 }) });
  assert.equal(refused.error.kind, 'SIGNED_OUT');
  const down = await runAgentTask({ provider: 'endpoint', prompt: 'rate', directory, env: { AI_ENDPOINT_URL: 'http://127.0.0.1:1/v1', AI_ENDPOINT_MODEL: 'x' },
    fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  assert.equal(down.error.kind, 'BUSY');
  assert.equal(agentEnv({ AI_ENDPOINT_KEY: 'secret', PATH: '/bin' }).AI_ENDPOINT_KEY, undefined, 'agent CLIs never see the endpoint key');
});
