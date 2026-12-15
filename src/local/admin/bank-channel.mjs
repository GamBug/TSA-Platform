// One length-bounded gzip request per private Unix connection. SSH supplies authentication and encryption.
// No Bank endpoint is registered with the public HTTP router.
import net from 'node:net';
import { chmod, lstat, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { livePublishEnv } from './secret-env.mjs';

const limit = 128 * 1024 * 1024;
const compress = promisify(gzip);
const decompress = promisify(gunzip);
const encode = (value) => compress(JSON.stringify(value));
async function receive(stream) {
  let size = 0;
  const parts = [];
  stream.on('data', (part) => {
    size += part.length;
    if (size > limit) return stream.destroy(new Error('Bank message too large'));
    parts.push(part);
  });
  await once(stream, 'end');
  return JSON.parse(await decompress(Buffer.concat(parts), { maxOutputLength: limit }));
}

export async function serveBank(socketPath, handle) {
  const old = await lstat(socketPath).catch((e) => { if (e.code !== 'ENOENT') throw e; });
  if (old) {
    if (!old.isSocket()) throw new Error('Unexpected Bank socket path');
    const probe = net.connect(socketPath);
    try {
      await once(probe, 'connect');
      throw new Error('Another Bank service is active');
    } catch (e) {
      if (e.code !== 'ECONNREFUSED') throw e;
      await unlink(socketPath);
    } finally { probe.destroy(); }
  }
  const pending = new Set();
  const server = net.createServer({ allowHalfOpen: true }, (socket) => {
    socket.on('error', () => {});
    socket.setTimeout(180000, () => socket.destroy(new Error('Bank timeout')));
    const job = receive(socket).then(handle).then(encode).then((bytes) => socket.end(bytes))
      .catch(() => socket.destroy()).finally(() => pending.delete(job));
    pending.add(job);
  });
  server.listen(socketPath);
  await once(server, 'listening');
  await chmod(socketPath, 0o600);
  return async () => {
    await new Promise((resolve) => server.close(resolve));
    await Promise.allSettled(pending);
  };
}

export async function socketRequest(socketPath, message) {
  const bytes = await encode(message);
  const socket = net.connect(socketPath);
  try {
    await once(socket, 'connect');
    socket.end(bytes);
    return await receive(socket);
  } finally { socket.destroy(); }
}

export const READ_ONLY_SUMMARY_OPS = Object.freeze(['snapshot', 'image', 'trafficSummary']);

/**
 * Execute an authenticated read-only summary operation over an existing Bank transport (`send` function
 * or Unix socket path). Refuses any mutation operation.
 */
export async function requestReadOnlySummary(transport, op, args = {}) {
  if (!READ_ONLY_SUMMARY_OPS.includes(op)) {
    throw new TypeError(`Refusing non-read-only Bank channel summary op: ${String(op)}`);
  }
  const safeArgs = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  const payload = { op, args: safeArgs };
  if (typeof transport === 'function') return transport(payload);
  if (typeof transport === 'string' && transport) return socketRequest(transport, payload);
  throw new TypeError('A Bank transport function or socket path is required');
}

export function sshBank(env) {
  const target = env.SSH_TARGET || 'vps';
  if (!/^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(target)) throw new Error('Invalid SSH_TARGET');
  return async (message) => {
    const bytes = await encode(message);
    const child = spawn('ssh', ['-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
      '-o', 'ConnectTimeout=5', target, 'sudo -n -u tsa /opt/node/bin/node /opt/tsa-platform/current/scripts/bank-relay.mjs'],
    { env: livePublishEnv(env), stdio: ['pipe', 'pipe', 'ignore'], timeout: 180000 });
    child.stdin.on('error', () => {});
    const closed = once(child, 'close');
    child.stdin.end(bytes);
    try {
      const [result, [code]] = await Promise.all([receive(child.stdout), closed]);
      if (code !== 0) throw new Error('Bank channel unavailable');
      return result;
    } finally { if (child.exitCode === null) child.kill(); }
  };
}
