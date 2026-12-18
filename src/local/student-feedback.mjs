// Validated, rate-limited student feedback store and HTTP handlers.
// Persists sanitized feedback entries to an append-bounded JSONL file (0600) with zero personal data.
// Question references (attemptId + slotId) are verified and resolved server-side only; students never receive internal IDs or keys.
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createSlidingWindowLimiter } from '../http/guest-rate-limit.mjs';

export const FEEDBACK_PATH = '/local/feedback';
export const FEEDBACK_MAX_BODY_BYTES = 4096;
export const FEEDBACK_MAX_NOTE_LENGTH = 500;
export const FEEDBACK_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const FEEDBACK_MAX_ENTRIES = 10_000;
export const FEEDBACK_RATE_LIMIT_PER_HOUR = 15;

export const FEEDBACK_SCOPES = Object.freeze(['in_exam', 'post_review', 'general']);
export const FEEDBACK_PRIORITIES = Object.freeze(['low', 'medium', 'high']);
export const FEEDBACK_STATUSES = Object.freeze(['NEW', 'REVIEWED', 'RESOLVED']);
const FEEDBACK_SECTIONS = Object.freeze(['MATH', 'READING', 'SCIENCE']);
const ALLOWED_API_VERSIONS = Object.freeze(['v1', 'v2', 'v3', 'v4', 'v5', 'v6']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const QUESTION_FEEDBACK_CHOICES = Object.freeze({
  WRONG_KEY: Object.freeze({ code: 'WRONG_KEY', vi: 'Nghi sai đáp án', en: 'Suspected wrong answer key', defaultPriority: 'high' }),
  BROKEN_FORMULA: Object.freeze({ code: 'BROKEN_FORMULA', vi: 'Lỗi công thức / hình ảnh', en: 'Broken formula or image', defaultPriority: 'high' }),
  UNCLEAR_PROMPT: Object.freeze({ code: 'UNCLEAR_PROMPT', vi: 'Đề thiếu dữ kiện / khó hiểu', en: 'Unclear or missing prompt data', defaultPriority: 'medium' }),
  DISPLAY_BUG: Object.freeze({ code: 'DISPLAY_BUG', vi: 'Lỗi hiển thị', en: 'Display or interaction glitch', defaultPriority: 'medium' }),
});

export const GENERAL_FEEDBACK_CHOICES = Object.freeze({
  SLOW_SPEED: Object.freeze({ code: 'SLOW_SPEED', vi: 'Tốc độ tải trang', en: 'Slow loading speed', defaultPriority: 'medium' }),
  MOBILE_UX: Object.freeze({ code: 'MOBILE_UX', vi: 'Thao tác trên điện thoại', en: 'Mobile usability', defaultPriority: 'medium' }),
  QUESTION_QUALITY: Object.freeze({ code: 'QUESTION_QUALITY', vi: 'Chất lượng đề thi', en: 'Question quality', defaultPriority: 'high' }),
  FEATURE_REQUEST: Object.freeze({ code: 'FEATURE_REQUEST', vi: 'Đề xuất cải thiện', en: 'Feature suggestion', defaultPriority: 'low' }),
  OTHER: Object.freeze({ code: 'OTHER', vi: 'Khác', en: 'Other', defaultPriority: 'low' }),
});

const PRIORITY_RANK = Object.freeze({ low: 1, medium: 2, high: 3 });

const HEADERS = Object.freeze({
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
});

const json = (status, payload, extraHeaders = {}) => new Response(JSON.stringify(payload), {
  status,
  headers: { ...HEADERS, ...extraHeaders },
});

/** Strip HTML tags, control characters, and collapse whitespace for safe plain-text storage. */
export function sanitizeFeedbackNote(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new TypeError('Note must be text');
  const stripped = value
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return null;
  return stripped.slice(0, FEEDBACK_MAX_NOTE_LENGTH);
}

function normalizeSection(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new TypeError('Section must be a string');
  const upper = value.trim().toUpperCase();
  if (!FEEDBACK_SECTIONS.includes(upper)) throw new TypeError('Section must be MATH, READING, or SCIENCE');
  return upper;
}

function inferPriority(choices, catalog) {
  let best = 'low';
  for (const code of choices) {
    const rank = PRIORITY_RANK[catalog[code]?.defaultPriority ?? 'low'] ?? 1;
    if (rank > PRIORITY_RANK[best]) best = catalog[code].defaultPriority;
  }
  return best;
}

/** Validate and normalize a student feedback submission payload. */
export function validateFeedbackSubmission(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Feedback payload must be a JSON object');
  }
  const scope = input.scope;
  if (!FEEDBACK_SCOPES.includes(scope)) {
    throw new TypeError('Feedback scope must be in_exam, post_review, or general');
  }
  const isQuestion = scope === 'in_exam' || scope === 'post_review';
  const catalog = isQuestion ? QUESTION_FEEDBACK_CHOICES : GENERAL_FEEDBACK_CHOICES;
  if (!Array.isArray(input.choices) || input.choices.length < 1 || input.choices.length > 3) {
    throw new TypeError('Select 1 to 3 feedback choices');
  }
  const choices = [];
  for (const raw of input.choices) {
    if (typeof raw !== 'string' || !Object.hasOwn(catalog, raw)) {
      throw new TypeError('Unsupported feedback choice code');
    }
    if (!choices.includes(raw)) choices.push(raw);
  }
  if (choices.length < 1 || choices.length > 3) {
    throw new TypeError('Select 1 to 3 unique feedback choices');
  }
  let priority = inferPriority(choices, catalog);
  if (input.priority !== undefined && input.priority !== null && input.priority !== '') {
    if (!FEEDBACK_PRIORITIES.includes(input.priority)) {
      throw new TypeError('Priority must be low, medium, or high');
    }
    priority = input.priority;
  }
  const note = sanitizeFeedbackNote(input.note);
  const section = normalizeSection(input.section);

  let questionRef = null;
  if (isQuestion) {
    const attemptId = typeof input.attemptId === 'string' ? input.attemptId.trim() : '';
    const slotId = typeof input.slotId === 'string' ? input.slotId.trim() : '';
    const apiVersion = typeof input.apiVersion === 'string' ? input.apiVersion.trim() : '';
    if (!UUID_PATTERN.test(attemptId) || !UUID_PATTERN.test(slotId) || !ALLOWED_API_VERSIONS.includes(apiVersion)) {
      throw new TypeError('Question feedback requires valid attemptId, slotId, and apiVersion');
    }
    questionRef = { attemptId, slotId, apiVersion };
  }

  return { scope, choices, priority, note, section, questionRef };
}

function blocksPlainText(blocks) {
  if (!Array.isArray(blocks)) return '';
  return blocks.map((block) => {
    if (!block || typeof block !== 'object') return '';
    if (block.type === 'text') return block.text ?? '';
    if (block.type === 'math') return block.tex ?? block.accessibleText ?? '';
    if (block.type === 'table') return [block.caption, ...(block.headers ?? []), ...(block.rows ?? []).flat()].filter(Boolean).join(' ');
    if (block.type === 'image') return block.alt ?? '';
    return '';
  }).join(' ').replace(/\s+/g, ' ').trim();
}

/** Match a public student slot object against the in-memory Bank snapshot without exposing internals to students. */
export function matchSnapshotQuestion(snapshot, slot, { section = null, apiVersion = null } = {}) {
  if (!snapshot || !slot) return null;
  const targetSection = normalizeSection(section ?? slot.sectionId ?? null);
  const slotContentJson = JSON.stringify(slot.content ?? []);
  const slotText = blocksPlainText(slot.content);
  const slotType = slot.interaction?.type ?? null;
  const summaries = Array.isArray(snapshot.summaries) ? snapshot.summaries : [];

  const exactMatches = [];
  const textMatches = [];
  for (const summary of summaries) {
    if (targetSection && summary.section !== targetSection) continue;
    if (slotType && summary.interactionType !== slotType) continue;
    const detail = snapshot.detail?.(summary.versionId);
    if (!detail) continue;
    if (JSON.stringify(detail.content ?? []) === slotContentJson) {
      exactMatches.push({ summary, detail });
    } else if (slotText && blocksPlainText(detail.content) === slotText) {
      textMatches.push({ summary, detail });
    }
  }
  const pool = exactMatches.length > 0 ? exactMatches : textMatches;
  if (pool.length === 0) {
    return {
      versionId: null,
      displayId: null,
      section: targetSection,
      preview: slotText.slice(0, 180) || null,
      ordinal: Number.isSafeInteger(slot.ordinal) ? slot.ordinal : null,
      apiVersion,
    };
  }
  pool.sort((a, b) => {
    const score = (item) => (item.summary.eligible ? 4 : 0) + (item.summary.state === 'APPROVED' ? 2 : 0);
    return score(b) - score(a);
  });
  const chosen = pool[0];
  return {
    versionId: chosen.summary.versionId,
    displayId: chosen.summary.displayId,
    section: chosen.summary.section,
    preview: chosen.summary.preview || slotText.slice(0, 180) || null,
    ordinal: Number.isSafeInteger(slot.ordinal) ? slot.ordinal : null,
    apiVersion,
  };
}

/** File-backed bounded JSONL feedback store (mode 0600, atomic rewrites on compaction/status change). */
export function createStudentFeedbackStore({
  filePath = null,
  maxEntries = FEEDBACK_MAX_ENTRIES,
  maxFileBytes = FEEDBACK_MAX_FILE_BYTES,
} = {}) {
  let memoryEntries = [];
  let tail = Promise.resolve();
  const serialize = (task) => {
    const next = tail.then(task, task);
    tail = next.catch(() => {});
    return next;
  };

  async function readAllUnlocked() {
    if (!filePath) return [...memoryEntries];
    try {
      const raw = await readFile(filePath, 'utf8');
      const items = [];
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') items.push(parsed);
        } catch { /* ignore malformed trailing line */ }
      }
      return items;
    } catch (error) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }
  }

  async function writeAllUnlocked(items) {
    if (!filePath) {
      memoryEntries = [...items];
      return;
    }
    const dir = path.dirname(filePath);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const content = items.map((item) => JSON.stringify(item)).join('\n') + (items.length ? '\n' : '');
    const temp = `${filePath}.tmp-${randomUUID()}`;
    await writeFile(temp, content, { mode: 0o600, encoding: 'utf8' });
    await chmod(temp, 0o600).catch(() => {});
    await rename(temp, filePath);
    await chmod(filePath, 0o600).catch(() => {});
  }

  function compactIfNeeded(items) {
    const next = [...items];
    const trimOne = () => {
      const resolvedIdx = next.findIndex((item) => item.status === 'RESOLVED');
      next.splice(resolvedIdx >= 0 ? resolvedIdx : 0, 1);
    };
    while (next.length > maxEntries) trimOne();
    while (next.length > 0 && Buffer.byteLength(next.map((item) => JSON.stringify(item)).join('\n') + '\n', 'utf8') > maxFileBytes) {
      trimOne();
    }
    return next;
  }

  async function append(entry) {
    return serialize(async () => {
      const record = {
        id: entry.id ?? randomUUID(),
        at: entry.at ?? new Date().toISOString(),
        scope: entry.scope,
        choices: entry.choices,
        priority: entry.priority,
        note: entry.note ?? null,
        status: 'NEW',
        section: entry.section ?? null,
        questionRef: entry.questionRef ?? null,
        reviewedBy: null,
        reviewedAt: null,
      };
      if (!filePath) {
        memoryEntries = compactIfNeeded([...memoryEntries, record]);
        return record;
      }
      const line = `${JSON.stringify(record)}\n`;
      const existingSize = await stat(filePath).then((s) => s.size).catch((e) => (e?.code === 'ENOENT' ? 0 : Promise.reject(e)));
      const existing = existingSize > 0 ? await readAllUnlocked() : [];
      if (existing.length + 1 > maxEntries || existingSize + Buffer.byteLength(line, 'utf8') > maxFileBytes) {
        await writeAllUnlocked(compactIfNeeded([...existing, record]));
        return record;
      }
      await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
      await writeFile(filePath, line, { flag: 'a', mode: 0o600, encoding: 'utf8' });
      await chmod(filePath, 0o600).catch(() => {});
      return record;
    });
  }

  async function list({ status = '', priority = '', scope = '' } = {}) {
    return serialize(async () => {
      const all = await readAllUnlocked();
      const counts = { total: all.length, NEW: 0, REVIEWED: 0, RESOLVED: 0 };
      for (const item of all) {
        if (item.status === 'NEW' || item.status === 'REVIEWED' || item.status === 'RESOLVED') counts[item.status] += 1;
      }
      const filtered = all.filter((item) => {
        if (status && item.status !== status) return false;
        if (priority && item.priority !== priority) return false;
        if (scope === 'question' && item.scope !== 'in_exam' && item.scope !== 'post_review') return false;
        if (scope && scope !== 'question' && item.scope !== scope) return false;
        return true;
      });
      filtered.sort((a, b) => Date.parse(b.at ?? '') - Date.parse(a.at ?? ''));
      return { items: filtered, counts };
    });
  }

  async function newCount() {
    return serialize(async () => {
      const all = await readAllUnlocked();
      let count = 0;
      for (const item of all) if (item.status === 'NEW') count += 1;
      return count;
    });
  }

  async function updateStatus({ id, status, actor = null } = {}) {
    if (typeof id !== 'string' || !id.trim()) throw new TypeError('Feedback id is required');
    if (!FEEDBACK_STATUSES.includes(status)) throw new TypeError('Status must be NEW, REVIEWED, or RESOLVED');
    return serialize(async () => {
      const all = await readAllUnlocked();
      const idx = all.findIndex((item) => item.id === id);
      if (idx < 0) return { ok: false, code: 'NOT_FOUND' };
      const updated = {
        ...all[idx],
        status,
        reviewedBy: actor ?? all[idx].reviewedBy ?? null,
        reviewedAt: new Date().toISOString(),
      };
      all[idx] = updated;
      await writeAllUnlocked(all);
      return { ok: true, item: updated };
    });
  }

  return Object.freeze({ append, list, newCount, updateStatus });
}

function sameOriginAllowed(request, trustedOrigin) {
  try {
    const parsedUrl = new URL(request.url);
    if (parsedUrl.origin !== trustedOrigin) return false;
    const expectedHost = new URL(trustedOrigin).host.toLowerCase();
    if (request.headers.get('host')?.toLowerCase() !== expectedHost) return false;
    const originHeader = request.headers.get('origin');
    return originHeader === trustedOrigin;
  } catch {
    return false;
  }
}

async function readFeedbackBody(request) {
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    return { ok: false, status: 400, code: 'INVALID_REQUEST' };
  }
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > FEEDBACK_MAX_BODY_BYTES)) {
    return { ok: false, status: 413, code: 'PAYLOAD_TOO_LARGE' };
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > FEEDBACK_MAX_BODY_BYTES) {
    return { ok: false, status: 413, code: 'PAYLOAD_TOO_LARGE' };
  }
  try {
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return { ok: true, value };
  } catch {
    return { ok: false, status: 400, code: 'INVALID_REQUEST' };
  }
}

/** HTTP handler for POST /local/feedback (accessible to students in local and public modes). */
export function createStudentFeedbackHandler({
  store,
  trustedOrigin,
  resolveQuestionRef = null,
  limiter = createSlidingWindowLimiter({ limit: FEEDBACK_RATE_LIMIT_PER_HOUR, windowMilliseconds: 3_600_000 }),
} = {}) {
  if (!store) throw new TypeError('A student feedback store is required');
  if (typeof trustedOrigin !== 'string' || !trustedOrigin) throw new TypeError('trustedOrigin is required');

  return async function handleFeedback(request, context = {}) {
    if (request.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
    if (!sameOriginAllowed(request, trustedOrigin)) {
      return json(403, { error: 'ORIGIN_REJECTED', message: 'Invalid request origin.' });
    }
    const clientIp = typeof context.clientIp === 'string' && context.clientIp ? context.clientIp : 'unknown';
    const rate = limiter.take(clientIp);
    if (!rate.allowed) {
      return json(
        429,
        { error: 'RATE_LIMITED', message: 'Bạn đã gửi quá nhiều góp ý trong một giờ. Vui lòng thử lại sau.' },
        { 'retry-after': String(rate.retryAfterSeconds) },
      );
    }
    const body = await readFeedbackBody(request);
    if (!body.ok) return json(body.status, { error: body.code });

    let validated;
    try {
      validated = validateFeedbackSubmission(body.value);
    } catch (failure) {
      return json(400, { error: 'INVALID_REQUEST', message: failure.message });
    }

    let resolvedRef = null;
    if (validated.questionRef) {
      if (typeof resolveQuestionRef !== 'function') {
        return json(404, { error: 'NOT_FOUND', message: 'Không tìm thấy câu hỏi thuộc phiên làm bài của bạn.' });
      }
      const outcome = await resolveQuestionRef(request, validated.questionRef, validated.section);
      if (!outcome?.ok) {
        return json(outcome?.status ?? 404, { error: outcome?.code ?? 'NOT_FOUND' });
      }
      resolvedRef = outcome.questionRef;
    }

    const saved = await store.append({
      scope: validated.scope,
      choices: validated.choices,
      priority: validated.priority,
      note: validated.note,
      section: resolvedRef?.section ?? validated.section,
      questionRef: resolvedRef,
    });
    // Return only the receipt ID; never expose internal questionVersionId, displayId, or keys.
    return json(201, { ok: true, id: saved.id });
  };
}
