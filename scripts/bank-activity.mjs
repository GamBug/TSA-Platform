#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { socketRequest } from '../src/local/admin/bank-channel.mjs';

const DEFAULT_SOCKET = '/var/lib/tsa/maintenance.sock';
const DEFAULT_RPC_TIMEOUT_MS = 10_000;
const DEFAULT_DRAIN_TIMEOUT_MS = 120_000;
const DEFAULT_POLL_MS = 250;

function parseFlagInt(value, fallback, min = 1, max = 86_400_000) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new RangeError(`Expected integer in [${min}, ${max}], got ${value}`);
  }
  return parsed;
}

function parseArgs(argv) {
  const args = [...argv];
  const command = args[0] && !args[0].startsWith('--') ? args.shift() : 'activity';
  const flags = {};
  while (args.length > 0) {
    const flag = args.shift();
    if (!flag.startsWith('--')) throw new TypeError(`Unexpected argument: ${flag}`);
    const key = flag.slice(2);
    if (key === 'force') {
      flags.force = true;
    } else {
      const val = args.shift();
      if (val === undefined) throw new TypeError(`Missing value for --${key}`);
      flags[key] = val;
    }
  }
  return { command, flags };
}

async function callSocket(sockPath, message, timeoutMs) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Maintenance socket request timed out.')), timeoutMs);
    timer.unref?.();
  });
  try {
    return await Promise.race([socketRequest(sockPath, message), timeout]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export async function runBankActivityCli({
  argv = process.argv.slice(2),
  env = process.env,
  call = callSocket,
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
} = {}) {
  const sockPath = env.TSA_MAINTENANCE_SOCK || DEFAULT_SOCKET;
  const rpcTimeoutMs = parseFlagInt(env.TSA_MAINTENANCE_RPC_TIMEOUT_MS, DEFAULT_RPC_TIMEOUT_MS, 50, 120_000);
  const { command, flags } = parseArgs(argv);

  const unreachable = (error) => ({
    ok: false,
    available: false,
    code: 'MAINTENANCE_UNREACHABLE',
    reason: error?.message || 'Live student activity counts are unavailable from the target.',
    measuredAt: new Date(now()).toISOString(),
  });

  if (command === 'activity' || command === 'status') {
    try {
      const response = await call(sockPath, { op: 'activity' }, rpcTimeoutMs);
      return { exitCode: response?.available === true ? 0 : 1, payload: response };
    } catch (error) {
      return { exitCode: 1, payload: unreachable(error) };
    }
  }

  if (command === 'begin') {
    const timeoutMs = parseFlagInt(flags['timeout-ms'], DEFAULT_DRAIN_TIMEOUT_MS);
    try {
      const response = await call(sockPath, {
        op: 'begin',
        owner: flags.owner || 'cli',
        reason: flags.reason || 'planned-restart',
        timeoutMs,
      }, rpcTimeoutMs);
      return { exitCode: response?.ok === true ? 0 : 1, payload: response };
    } catch (error) {
      return { exitCode: 1, payload: unreachable(error) };
    }
  }

  if (command === 'lock') {
    const lockToken = flags.token;
    if (!lockToken) throw new TypeError('--token is required for lock');
    const holdMs = flags['hold-ms'] ? parseFlagInt(flags['hold-ms'], 120_000) : undefined;
    try {
      const response = await call(sockPath, { op: 'lock', lockToken, ...(holdMs ? { holdMs } : {}) }, rpcTimeoutMs);
      return { exitCode: response?.ok === true ? 0 : 1, payload: response };
    } catch (error) {
      return { exitCode: 1, payload: unreachable(error) };
    }
  }

  if (command === 'cancel') {
    try {
      const response = await call(sockPath, {
        op: 'cancel',
        lockToken: flags.token || null,
        force: flags.force === true,
        reason: flags.reason || 'cli-cancelled',
      }, rpcTimeoutMs);
      return { exitCode: response?.ok === true ? 0 : 1, payload: response };
    } catch (error) {
      return { exitCode: 1, payload: unreachable(error) };
    }
  }

  if (command === 'drain') {
    const lockToken = flags.token;
    if (!lockToken) throw new TypeError('--token is required for drain');
    const timeoutMs = parseFlagInt(flags['timeout-ms'], DEFAULT_DRAIN_TIMEOUT_MS);
    const pollMs = parseFlagInt(flags['poll-ms'], DEFAULT_POLL_MS, 10, 60_000);
    const holdMs = flags['hold-ms'] ? parseFlagInt(flags['hold-ms'], 120_000) : undefined;
    const deadline = now() + timeoutMs;
    let lastPayload = null;
    while (true) {
      let peek;
      try {
        peek = await call(sockPath, { op: 'activity' }, rpcTimeoutMs);
      } catch (error) {
        await call(sockPath, { op: 'cancel', lockToken, reason: 'drain-rpc-error' }, rpcTimeoutMs).catch(() => {});
        return { exitCode: 1, payload: unreachable(error) };
      }
      if (peek?.available !== true) {
        await call(sockPath, { op: 'cancel', lockToken, reason: 'ACTIVITY_UNAVAILABLE' }, rpcTimeoutMs).catch(() => {});
        return { exitCode: 1, payload: { ok: false, available: false, code: 'ACTIVITY_UNAVAILABLE', message: peek?.reason || 'Activity unavailable.', activity: peek ?? null } };
      }
      if (peek.maintenanceState === 'open') {
        return { exitCode: 1, payload: { ok: false, available: true, code: 'MAINTENANCE_CANCELLED', message: 'Maintenance window was cancelled while draining.', activity: peek } };
      }
      if (peek.totalActive > 0) {
        lastPayload = { ok: false, code: 'ACTIVE_WORK', activity: peek };
        const remaining = deadline - now();
        if (remaining <= 0) break;
        await pause(Math.min(pollMs, remaining));
        continue;
      }
      let response;
      try {
        response = await call(sockPath, { op: 'lock', lockToken, ...(holdMs ? { holdMs } : {}) }, rpcTimeoutMs);
      } catch (error) {
        await call(sockPath, { op: 'cancel', lockToken, reason: 'drain-rpc-error' }, rpcTimeoutMs).catch(() => {});
        return { exitCode: 1, payload: unreachable(error) };
      }
      if (response?.ok === true) return { exitCode: 0, payload: response };
      lastPayload = response;
      if (response?.code !== 'ACTIVE_WORK') {
        if (response?.code !== 'MAINTENANCE_CANCELLED' && response?.code !== 'LOCK_MISMATCH') {
          await call(sockPath, { op: 'cancel', lockToken, reason: response?.code || 'drain-aborted' }, rpcTimeoutMs).catch(() => {});
        }
        return { exitCode: 1, payload: response };
      }
      const remaining = deadline - now();
      if (remaining <= 0) break;
      await pause(Math.min(pollMs, remaining));
    }
    await call(sockPath, { op: 'cancel', lockToken, reason: 'drain-timeout' }, rpcTimeoutMs).catch(() => {});
    return {
      exitCode: 1,
      payload: {
        ok: false,
        available: lastPayload?.activity?.available ?? true,
        code: 'DRAIN_TIMEOUT',
        message: 'Maintenance drain timed out before active student work finished.',
        activity: lastPayload?.activity ?? null,
      },
    };
  }

  throw new TypeError(`Unknown bank-activity command: ${command}`);
}

if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const { exitCode, payload } = await runBankActivityCli();
    process.stdout.write(`${JSON.stringify(payload)}\n`);
    process.exitCode = exitCode;
  } catch (error) {
    process.stdout.write(`${JSON.stringify({
      ok: false,
      available: false,
      code: 'INVALID_USAGE',
      reason: error?.message || 'Invalid maintenance command.',
      measuredAt: new Date().toISOString(),
    })}\n`);
    process.exitCode = 1;
  }
}
