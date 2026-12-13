import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { serveBank, socketRequest } from '../../src/local/admin/bank-channel.mjs';

test('Bank socket returns the complete response after the request half closes and refuses a second authority', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'bank-channel-'));
  const socket = path.join(root, 'bank.sock');
  const close = await serveBank(socket, async (request) => ({ ...request, response: 'đề'.repeat(50000) }));
  try {
    assert.equal((await stat(socket)).mode & 0o777, 0o600);
    await assert.rejects(serveBank(socket, async () => {}), /active/);
    const result = await socketRequest(socket, { op: 'snapshot' });
    assert.equal(result.op, 'snapshot');
    assert.equal(result.response, 'đề'.repeat(50000));
  } finally { await close(); await rm(root, { recursive: true, force: true }); }
});
