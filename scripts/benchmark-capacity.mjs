// Stepped concurrency capacity benchmark for TSA-Platform (/api/v4 & /api/v5).
// Never modifies the source Bank: local mode works on a temporary cp -a copy via startUniDemo.
// Usage:
//   PG_BIN=/usr/lib/postgresql/18/bin node scripts/benchmark-capacity.mjs [--local-copy .local/track-b] [--levels 5,10,20,35,50]
//   PG_BIN=/usr/lib/postgresql/18/bin node scripts/benchmark-capacity.mjs --rehearsal [--levels 5,10,20]
//   node scripts/benchmark-capacity.mjs --origin https://tsa.smartnovi.tech [--levels 5,10,20,35]
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startUniDemo } from '../src/local/uni-demo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flagValue = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};
const hasFlag = (name) => args.includes(name);

const remoteOrigin = flagValue('--origin', null);
const rehearsal = hasFlag('--rehearsal');
const sourceCopy = path.resolve(ROOT, flagValue('--local-copy', '.local/track-b'));
const levels = flagValue('--levels', '5,10,20,35,50')
  .split(',')
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isSafeInteger(n) && n > 0);
const fullShare = Math.min(1, Math.max(0, Number(flagValue('--full-share', '0.3'))));
const reportFile = flagValue('--report', null);
const BENCHMARK_HOST = 'benchmark.local';
const BENCHMARK_ORIGIN = `https://${BENCHMARK_HOST}`;

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

function answerFor(slot) {
  const it = slot.interaction;
  if (it.type === 'SINGLE_CHOICE') return { type: it.type, optionId: it.options[0].id };
  if (it.type === 'MULTIPLE_CHOICE') {
    const count = Math.max(1, it.minSelections ?? 1);
    return { type: it.type, optionIds: it.options.slice(0, count).map((o) => o.id) };
  }
  if (it.type === 'TRUE_FALSE_GROUP') {
    return { type: it.type, values: Object.fromEntries(it.statements.map(({ id }) => [id, true])) };
  }
  if (it.type === 'NUMERIC_RESPONSE') return { type: it.type, value: '1' };
  if (it.type === 'CLOZE') return { type: it.type, values: Object.fromEntries(it.fields.map(({ id }) => [id, 'a'])) };
  if (it.type === 'MATCHING') {
    const uses = new Map();
    const assignments = {};
    for (const row of it.rows) {
      const target = it.targets.find((t) => (uses.get(t.id) ?? 0) < (t.maxUses ?? 1));
      assignments[row.id] = target ? target.id : null;
      if (target) uses.set(target.id, (uses.get(target.id) ?? 0) + 1);
    }
    return { type: it.type, assignments };
  }
  return null;
}

function makeClient({ localPort }) {
  const cookies = new Map();
  let csrf = '';
  const origin = remoteOrigin ?? BENCHMARK_ORIGIN;
  const hostHeader = remoteOrigin ? new URL(remoteOrigin).host : BENCHMARK_HOST;

  async function call(method, reqPath, body) {
    const headers = {
      accept: 'application/json',
      host: hostHeader,
      cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '),
    };
    if (method !== 'GET') {
      headers.origin = origin;
      headers['x-csrf-token'] = csrf;
      headers['content-type'] = 'application/json';
      headers['idempotency-key'] = randomUUID();
      headers['x-tsa-traffic-origin'] = 'benchmark';
      if (process.env.DEMO_TRAFFIC_EXCLUDE_SECRET) headers['x-tsa-traffic-token'] = process.env.DEMO_TRAFFIC_EXCLUDE_SECRET;
    }
    const started = performance.now();
    if (remoteOrigin) {
      const res = await fetch(remoteOrigin + reqPath, {
        method,
        headers,
        body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
        signal: AbortSignal.timeout(120_000),
      });
      const text = await res.text();
      const elapsed = performance.now() - started;
      for (const cookie of res.headers.getSetCookie()) {
        const [pair] = cookie.split(';');
        const at = pair.indexOf('=');
        cookies.set(pair.slice(0, at), pair.slice(at + 1));
        if (pair.startsWith('tsa_local_csrf=')) csrf = pair.slice('tsa_local_csrf='.length);
      }
      let json = null;
      try { json = JSON.parse(text); } catch { /* ignore */ }
      return { status: res.status, json, text, elapsed };
    }
    return new Promise((resolve, reject) => {
      const req = httpRequest({
        host: '127.0.0.1',
        port: localPort,
        path: reqPath,
        method,
        headers,
        timeout: 120_000,
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const elapsed = performance.now() - started;
          const text = Buffer.concat(chunks).toString('utf8');
          for (const cookie of res.headers['set-cookie'] ?? []) {
            const [pair] = cookie.split(';');
            const at = pair.indexOf('=');
            cookies.set(pair.slice(0, at), pair.slice(at + 1));
            if (pair.startsWith('tsa_local_csrf=')) csrf = pair.slice('tsa_local_csrf='.length);
          }
          let json = null;
          try { json = JSON.parse(text); } catch { /* ignore */ }
          resolve({ status: res.statusCode, json, text, elapsed });
        });
      });
      req.on('timeout', () => { req.destroy(new Error('Request timeout')); });
      req.on('error', reject);
      if (method !== 'GET') req.end(JSON.stringify(body ?? {}));
      else req.end();
    });
  }

  return { call };
}

async function runVirtualDevice({ localPort, isFull }) {
  const client = makeClient({ localPort });
  const latencies = [];
  let createMs = 0;

  const guest = await client.call('POST', '/local-auth/guest', {});
  latencies.push(guest.elapsed);
  if (guest.status !== 201) throw new Error(`guest ${guest.status}`);

  const apiRoot = isFull ? '/api/v5' : '/api/v4';
  const cat = await client.call('GET', `${apiRoot}/catalog?limit=100`);
  latencies.push(cat.elapsed);
  if (cat.status !== 200 || !cat.json?.items?.length) throw new Error(`catalog ${cat.status}`);

  const offer = isFull
    ? cat.json.items[0]
    : (cat.json.items.find((i) => i.domain === 'MATH') ?? cat.json.items[0]);
  const created = await client.call('POST', `${apiRoot}/attempts`, { blueprintVersionId: offer.blueprintVersionId });
  createMs = created.elapsed;
  latencies.push(created.elapsed);
  if (created.status !== 201) throw new Error(`create ${created.status} ${created.text.slice(0, 120)}`);

  const base = `${apiRoot}/attempts/${created.json.attemptId}`;
  const started = await client.call('POST', `${base}/start`, {});
  latencies.push(started.elapsed);
  if (started.status >= 300) throw new Error(`start ${started.status}`);

  const view = await client.call('GET', base);
  latencies.push(view.elapsed);
  if (view.status !== 200 || !Array.isArray(view.json?.slots)) throw new Error(`view ${view.status}`);

  const revisions = new Map((view.json.answers ?? []).map((a) => [a.slotId, a.revision]));
  let saved = 0;
  for (const slot of view.json.slots.slice(0, 5)) {
    const val = answerFor(slot);
    if (!val) continue;
    const put = await client.call('PUT', `${base}/answers/${slot.slotId}`, {
      expectedRevision: revisions.get(slot.slotId) ?? 0,
      value: val,
    });
    latencies.push(put.elapsed);
    if (put.status >= 300) throw new Error(`save ${put.status}`);
    saved += 1;
  }

  return { isFull, createMs, latencies, saved };
}

function totalProcessGroupRssMb(rootPid) {
  const res = spawnSync('ps', ['-e', '-o', 'pid=,ppid=,rss='], { encoding: 'utf8' });
  if (res.status !== 0) return null;
  const rows = res.stdout.trim().split('\n').map((line) => line.trim().split(/\s+/).map(Number));
  const tree = new Set([rootPid]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [pid, ppid] of rows) {
      if (tree.has(ppid) && !tree.has(pid)) { tree.add(pid); grew = true; }
    }
  }
  let totalKb = 0;
  for (const [pid, , rss] of rows) if (tree.has(pid)) totalKb += rss;
  return Math.round(totalKb / 1024);
}

let tmpRoot = null;
let demo = null;

try {
  if (!remoteOrigin) {
    if (rehearsal) {
      const { buildRehearsalSource } = await import('./uni-demo-rehearsal-source.mjs');
      const source = await buildRehearsalSource();
      try {
        demo = await startUniDemo({
          mode: 'REHEARSAL',
          port: 0,
          sourceArchive: source,
          publicOrigin: BENCHMARK_ORIGIN,
          guestPool: 2000,
          guestsPerHour: 10000,
        });
      } finally {
        await source.close();
      }
    } else {
      tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'tsa-bench-'));
      const copyDir = path.join(tmpRoot, 'track-b');
      execFileSync('cp', ['-a', '--', sourceCopy, copyDir]);
      demo = await startUniDemo({
        mode: 'PUBLISHED',
        port: 0,
        sourceDataDirectory: copyDir,
        sourceCredit: 'Benchmark local copy',
        publicOrigin: BENCHMARK_ORIGIN,
        guestPool: 2000,
        guestsPerHour: 10000,
      });
    }
  }

  const stepResults = [];
  for (const n of levels) {
    const t0 = performance.now();
    const tasks = Array.from({ length: n }, (_, i) => {
      const isFull = i < Math.max(1, Math.round(n * fullShare));
      return runVirtualDevice({ localPort: demo?.port ?? null, isFull });
    });
    const settled = await Promise.allSettled(tasks);
    const wallMs = Math.round(performance.now() - t0);
    const ok = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
    const errors = settled.filter((s) => s.status === 'rejected').map((s) => String(s.reason?.message ?? s.reason));
    const allLatencies = ok.flatMap((r) => r.latencies);
    const createLatencies = ok.map((r) => r.createMs);
    const step = {
      concurrency: n,
      succeeded: ok.length,
      failed: errors.length,
      errorRate: Number((errors.length / n).toFixed(4)),
      wallMs,
      createP50Ms: Math.round(percentile(createLatencies, 0.5)),
      createP95Ms: Math.round(percentile(createLatencies, 0.95)),
      createMaxMs: Math.round(createLatencies.length ? Math.max(...createLatencies) : 0),
      overallP50Ms: Math.round(percentile(allLatencies, 0.5)),
      overallP95Ms: Math.round(percentile(allLatencies, 0.95)),
      overallMaxMs: Math.round(allLatencies.length ? Math.max(...allLatencies) : 0),
      rssMb: remoteOrigin ? null : totalProcessGroupRssMb(process.pid),
      sampleErrors: errors.slice(0, 3),
    };
    stepResults.push(step);
    console.log(JSON.stringify(step));
    if (remoteOrigin && step.errorRate > 0.5) {
      console.error('Stopping remote ramp early because errorRate > 50%');
      break;
    }
  }

  const safeSteps = stepResults.filter((s) => s.errorRate === 0 && s.createP95Ms < 3000);
  const maxZeroErrorUnder3s = safeSteps.length ? Math.max(...safeSteps.map((s) => s.concurrency)) : 0;
  const zeroErrorSteps = stepResults.filter((s) => s.errorRate === 0);
  const maxZeroError = zeroErrorSteps.length ? Math.max(...zeroErrorSteps.map((s) => s.concurrency)) : 0;
  const recommendedMaxActiveDevices = maxZeroErrorUnder3s > 0
    ? Math.max(1, Math.floor(0.65 * maxZeroErrorUnder3s))
    : Math.max(1, Math.floor(0.65 * maxZeroError));

  const summary = {
    target: remoteOrigin ?? (rehearsal ? 'local-rehearsal' : 'local-bank-copy'),
    fullShare,
    steps: stepResults,
    maxZeroErrorUnder3s,
    maxZeroError,
    recommendedMaxActiveDevices,
  };
  console.log('\nSUMMARY:', JSON.stringify(summary, null, 2));
  if (reportFile) {
    await writeFile(path.resolve(ROOT, reportFile), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  }
} finally {
  if (demo) await demo.close().catch(() => {});
  if (tmpRoot) await rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
}
