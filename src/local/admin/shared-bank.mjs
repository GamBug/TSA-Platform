import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { toSummary } from './admin-bank.mjs';
import { parseFigureName } from '../inbox-figures.mjs';

export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const readJson = async (file, fallback) => {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return fallback; }
};
export async function saveJson(file, value) {
  const temp = file + '.' + randomUUID();
  await writeFile(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx', flush: true });
  await rename(temp, file);
}

export function exportSnapshot(snapshot) {
  const details = snapshot.summaries.map(({ versionId }) => snapshot.detail(versionId));
  const images = {};
  for (const detail of details) {
    for (const id of Object.keys(detail.imageCodes)) images[id] = snapshot.image(id);
  }
  return { readAt: snapshot.readAt, counts: snapshot.counts, importTaxonomyId: snapshot.importTaxonomyId, papers: snapshot.papers ?? [],
    fullTests: snapshot.fullTests ?? [], details, images };
}

export function restoreSnapshot({ details, images, ...fields }) {
  const index = new Map(details.map((detail) => [detail.versionId, detail]));
  return { ...fields, total: details.length, summaries: details.map(toSummary),
    detail: (id) => index.get(id) ?? null, image: (id) => Object.hasOwn(images, id) ? images[id] : null };
}

// Include other versions of the same question so a newer publication invalidates an old preview.
export function precondition(snapshot, args) {
  if (args.taxonomyVersionId) return digest([snapshot.importTaxonomyId, snapshot.summaries]);
  const ids = Array.isArray(args.versionIds) ? args.versionIds : (args.versionId ? [args.versionId] : []);
  const questions = new Set(ids.map((id) => snapshot.detail(id)?.questionId));
  return digest(snapshot.summaries.filter((row) => questions.has(row.questionId))
    .map((row) => snapshot.detail(row.versionId)).sort((a, b) => a.versionId.localeCompare(b.versionId)));
}

const conflict = { ok: false, code: 'BANK_CONFLICT', output: 'Kho đề đã thay đổi. Kiểm tra lại trước khi áp dụng.' };
const busy = { ok: false, code: 'JOB_RUNNING', output: 'Kho đề đang cập nhật.' };
export const interactiveOperations = new Set(['change', 'bulkChange', 'publish', 'setupPool', 'paper', 'fullTest']);
const operations = new Set([...interactiveOperations, 'publishVersions', 'checkAndImportOne', 'ensurePool', 'recheck', 'reviews']);
export function createBankAuthority({ directory, jobs, getSnapshot, imageStore, tags, studio, audit, getTrafficSummary = null }) {
  let writing = false;
  async function execute({ op, args, files, expected }) {
    if (expected !== precondition(getSnapshot(), args)) return conflict;
    if (op === 'reviews') {
      if (Object.keys(args.entries).some((id) => !getSnapshot().detail(id))) return conflict;
      await studio.recordReviews(args.entries);
      return { ok: true };
    }
    if (op === 'recheck') {
      if (!getSnapshot().detail(args.versionId)) return conflict;
      await tags.appendTags([{ action: 'RECHECK', versionId: args.versionId, username: 'AdminBao' }]);
      return { ok: true };
    }
    if (op === 'checkAndImportOne') {
      if (!/^(math|reading|science)\/[a-zA-Z0-9_-]+\.json$/.test(args.only)) return conflict;
      const inbox = await mkdtemp(path.join(directory, 'pc-inbox-'));
      try {
        const folder = path.dirname(path.join(inbox, args.only));
        await mkdir(folder);
        for (const [name, bytes] of Object.entries(files)) {
          if (name !== path.basename(name) || (name !== path.basename(args.only) && !parseFigureName(name))) return conflict;
          await writeFile(path.join(folder, name), Buffer.from(bytes, 'base64'), { flag: 'wx', mode: 0o600 });
        }
        return await jobs.checkAndImportOne({ only: args.only, importIt: args.importIt, inbox });
      } finally { await rm(inbox, { recursive: true, force: true }); }
    }
    const input = { ...args, actor: 'AdminBao', fromPC: true };
    if (interactiveOperations.has(op) && input.confirm === 'QUEUE') {
      const preview = await jobs[op]({ ...input, confirm: undefined });
      if (!preview.ok || !preview.confirmation) return { ...preview, ok: false };
      input.confirm = preview.confirmation;
    }
    return jobs[op](input);
  }

  const revisionOf = (entries) => digest([getSnapshot().readAt, entries, studio.reviewRevision()]);
  const handle = async (request) => {
    const { op, id, args } = request;
    if (op === 'snapshot') {
      const entries = await tags.readAll();
      const snapshot = getSnapshot();
      const revision = revisionOf(entries);
      if (revision === request.revision) return { revision };
      const reviews = {};
      for (const row of snapshot.summaries) {
        const record = studio.reviewOf(row.versionId);
        if (record) reviews[row.versionId] = record;
      }
      return { revision, bank: exportSnapshot(snapshot), tags: entries, reviews };
    }
    if (op === 'image') {
      const meta = getSnapshot().image(args.id);
      if (!meta) return { ok: false };
      const object = await imageStore.read(meta);
      return { bytes: Buffer.from(object.bytes).toString('base64') };
    }
    if (op === 'trafficSummary') {
      if (typeof getTrafficSummary !== 'function') {
        return { ok: false, code: 'TRAFFIC_UNAVAILABLE', message: 'Exam traffic summary is not enabled on this host.' };
      }
      try {
        const safeArgs = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
        const summary = await getTrafficSummary({
          from: typeof safeArgs.from === 'string' ? safeArgs.from : undefined,
          to: typeof safeArgs.to === 'string' ? safeArgs.to : undefined,
          day: typeof safeArgs.day === 'string' ? safeArgs.day : undefined,
          section: typeof safeArgs.section === 'string' ? safeArgs.section : undefined,
          practiceMode: typeof safeArgs.practiceMode === 'string' ? safeArgs.practiceMode : undefined,
        });
        return { ok: true, source: 'live', summary };
      } catch (failure) {
        return {
          ok: false,
          code: failure instanceof TypeError || failure instanceof RangeError ? 'INVALID_REQUEST' : 'TRAFFIC_UNAVAILABLE',
          message: failure?.message ?? 'Exam traffic summary could not be computed.',
        };
      }
    }
    if (!operations.has(op) || !/^[a-f0-9-]{36}$/.test(id)) return conflict;
    if (writing || jobs.status().running) return busy;
    writing = true;
    try {
      const preview = (interactiveOperations.has(op) && !args.confirm) || (op === 'checkAndImportOne' && !args.importIt);
      if (preview) return await execute(request);
      const receipts = path.join(directory, 'bank-receipts');
      await mkdir(receipts, { recursive: true, mode: 0o700 });
      const file = path.join(receipts, id + '.json');
      const prior = await readJson(file, null);
      const hash = digest(request);
      if (prior) return prior.hash === hash && prior.result ? prior.result : conflict;
      // A crash during a write must require inspection rather than executing an ambiguous mutation twice.
      await saveJson(file, { hash });
      const result = await execute(request);
      if (result.code === 'JOB_RUNNING') { await rm(file); return busy; }
      await saveJson(file, { hash, result });
      if (result.ok) await audit?.append({ actor: 'AdminBao', role: 'OWNER', action: 'PC_' + op.toUpperCase(),
        targetId: args.versionId ?? id, outcome: 'SUCCESS', ip: 'local', detail: { action: args.action, backup: result.backupName } });
      return result;
    } finally { writing = false; }
  };
  handle.revision = async () => revisionOf(await tags.readAll());
  return handle;
}
