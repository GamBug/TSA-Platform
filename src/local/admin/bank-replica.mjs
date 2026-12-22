// PC side. Acknowledged writes are visible only after the canonical snapshot has been installed.
// Unsent work lives separately from the read cache and survives a process restart.
import path from 'node:path';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { FIGURE_EXTENSIONS, imageRequests, parseFigureName } from '../inbox-figures.mjs';
import { interactiveOperations, digest, precondition, readJson, restoreSnapshot, saveJson } from './shared-bank.mjs';
import { requestReadOnlySummary } from './bank-channel.mjs';

const offline = { ok: false, code: 'OFFLINE', output: 'Mất kết nối với kho đề.' };
const queued = { ok: false, code: 'QUEUED', output: 'Đã xếp hàng đồng bộ. Kiểm tra kho đề khi kết nối lại.' };
const conflict = { ok: false, code: 'BANK_CONFLICT', output: 'Kho đề đã thay đổi. Hãy xem lại câu hỏi.' };

async function pack(inboxDirectory, only) {
  if (!/^(math|reading|science)\/[a-zA-Z0-9_-]+\.json$/.test(only)) throw new Error('Invalid studio file');
  const file = path.join(inboxDirectory, only);
  const data = await readFile(file);
  const files = { [path.basename(file)]: data.toString('base64') };
  const names = new Set(await readdir(path.dirname(file)));
  for (const { key } of imageRequests(JSON.parse(data))) {
    const name = FIGURE_EXTENSIONS.map((ext) => key + ext).find((item) => names.has(item) && parseFigureName(item));
    if (name) files[name] = await readFile(path.join(path.dirname(file), name), 'base64');
  }
  return files;
}

export async function createBankReplica({ directory, inboxDirectory, send, initial, interval = 5000 }) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const cacheFile = path.join(directory, 'snapshot.json');
  const queueFile = path.join(directory, 'outbox.json');
  const queue = await readJson(queueFile, { pending: [], conflicts: [] });
  let cache = await readJson(cacheFile, null);
  let snapshot = cache ? restoreSnapshot(cache.bank) : initial;
  let online = false, active = false, closed = false, chain = Promise.resolve();
  const previews = new Map();
  const serial = (work) => {
    const task = chain.then(work);
    chain = task.catch(() => {});
    return task;
  };
  const status = () => ({
    state: queue.conflicts.length ? 'conflict' : online && queue.pending.length ? 'syncing' : online ? 'synced' : 'offline',
    pending: queue.pending.length, conflicts: queue.conflicts.length,
    latestConflict: queue.conflicts.at(-1)?.request.id,
    affected: queue.conflicts.slice(-5).map(({ request }) => request.args.only
      ?? snapshot.detail(request.args.versionId ?? request.args.versionIds?.[0])?.displayId ?? request.op),
    revision: cache?.revision ?? '', lastSync: cache?.at ?? null,
  });
  async function pull() {
    const response = await send({ op: 'snapshot', revision: cache?.revision });
    if (!response.revision) throw new Error('Invalid Bank response');
    if (response.bank) {
      const next = restoreSnapshot(response.bank);
      response.at = new Date().toISOString();
      await saveJson(cacheFile, response);
      snapshot = next;
      cache = response;
    }
    cache.at = new Date().toISOString();
    online = true;
  }

  async function sync(wanted) {
    if (closed) return offline;
    active = true;
    let result;
    try {
      if (!cache || !wanted) await pull();
      while (!closed && queue.pending.length) {
        const request = queue.pending[0];
        const response = await send(request);
        if (response.code === 'JOB_RUNNING') break;
        const rejected = !response.ok || (request.op === 'checkAndImportOne' && !response.imported);
        const next = { pending: queue.pending.slice(1), conflicts: rejected
          ? [...queue.conflicts, { request, response }] : queue.conflicts };
        await saveJson(queueFile, next);
        Object.assign(queue, next);
        if (request.id === wanted) result = response;
        await pull();
      }
    } catch { online = false; }
    finally { active = false; }
    return result ?? queued;
  }
  const refresh = (acknowledge) => serial(async () => {
    const latest = queue.conflicts.at(-1);
    if (latest && latest.request.id === acknowledge) {
      await saveJson(path.join(directory, 'reviewed-' + acknowledge + '.json'), latest);
      const next = { ...queue, conflicts: queue.conflicts.slice(0, -1) };
      await saveJson(queueFile, next);
      Object.assign(queue, next);
    }
    return sync();
  });
  const timer = setInterval(() => { if (!active && !closed) void refresh(); }, interval);
  timer.unref();
  await refresh();

  async function submit(op, args) {
    const request = { id: randomUUID(), op, args, expected: precondition(snapshot, args) };
    const interactive = interactiveOperations.has(op);
    const key = digest([op, { ...args, confirm: undefined }]);
    if (interactive && args.confirm !== undefined) {
      const prior = previews.get(key);
      if (!prior || prior.phrase !== args.confirm || prior.expected !== request.expected) return conflict;
      previews.delete(key);
    }
    if (op === 'checkAndImportOne') request.files = await pack(inboxDirectory, args.only);
    return serial(async () => {
      if (!cache) return offline;
      if ((interactive && args.confirm === undefined) || (op === 'checkAndImportOne' && !args.importIt)) {
        let result;
        try { result = await send(request); }
        catch { online = false; }
        if (!result && !interactive) return offline;
        result ??= { ok: true, confirmation: 'QUEUE', output: queued.output };
        if (interactive && result.ok && result.confirmation) previews.set(key, { expected: request.expected, phrase: result.confirmation });
        return result;
      }
      const sameSubmission = (item) => digest([item.args, item.files, item.expected]);
      const fingerprint = sameSubmission(request);
      if (queue.pending.some((item) => item.op === op && sameSubmission(item) === fingerprint)) return queued;
      const next = { ...queue, pending: [...queue.pending, request] };
      await saveJson(queueFile, next);
      Object.assign(queue, next);
      return sync(request.id);
    });
  }

  return {
    status, refresh, getSnapshot: () => snapshot,
    reviewOf: (id) => cache?.reviews?.[id],
    async getTrafficSummary(args = {}) {
      try {
        const response = await requestReadOnlySummary(send, 'trafficSummary', args);
        if (!response?.ok || !response.summary) {
          return { ok: false, source: 'live', code: response?.code ?? 'TRAFFIC_UNAVAILABLE', message: response?.message ?? 'Live exam traffic summary is unavailable.' };
        }
        return { ok: true, source: 'live', summary: response.summary };
      } catch {
        online = false;
        return { ok: false, source: 'live', code: 'OFFLINE', message: 'Live exam traffic summary is offline.' };
      }
    },
    async close() { closed = true; clearInterval(timer); await chain; },
    jobs: {
      sharedBank: true, available: true, status: () => ({ available: Boolean(cache), running: null }),
      // The legacy multi-file inbox reads host-local paths. Never run it against the retained PC Bank.
      inbox: async () => ({ ok: false, code: 'SHARED_BANK', output: 'Dùng trang quản trị trực tuyến để nhập cả thư mục.' }),
      setupPool: (args) => submit('setupPool', args), publish: (args) => submit('publish', args),
      change: (args) => submit('change', args), bulkChange: (args) => submit('bulkChange', args),
      checkAndImportOne: (args) => submit('checkAndImportOne', args),
      publishVersions: (args) => submit('publishVersions', args), ensurePool: () => submit('ensurePool', {}),
      paper: (args) => submit('paper', args), fullTest: (args) => submit('fullTest', args),
      sendReviews: (entries) => submit('reviews', { entries }),
    },
    tags: {
      readAll: async () => cache?.tags ?? [],
      async appendTags([entry]) { return submit('recheck', { versionId: entry.versionId }); },
    },
    imageStore: {
      async read(meta) {
        const id = Object.keys(cache?.bank.images ?? {}).find((id) => cache.bank.images[id]?.contentHash === meta.contentHash);
        if (!id) throw new Error('Image unavailable');
        const file = path.join(directory, digest(meta) + '.json');
        const saved = await readJson(file, null);
        const data = saved ?? await send({ op: 'image', args: { id } });
        const bytes = Buffer.from(data.bytes, 'base64');
        if (bytes.length !== meta.byteSize || 'sha256:' + createHash('sha256').update(bytes).digest('hex') !== meta.contentHash) throw new Error('Image mismatch');
        if (!saved) await saveJson(file, data);
        return { bytes };
      },
    },
  };
}
