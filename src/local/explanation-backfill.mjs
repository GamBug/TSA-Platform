// Resumable AI explanation backfill pipeline (CONTENT-105, Phase 8 Track 8A).
// Generates and blind-reviews Vietnamese explanations for served questions missing an explanation, then applies
// reviewed batches as immutable new versions (including whole-passage re-bundling and difficulty-rating carry-over)
// while proving served stock and every published answer key remain 100% unchanged.
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRevisionDraft, loadCorrectionTarget } from './bank-correction.mjs';
import { backupLocalDatabase } from './database-backup.mjs';
import { appendDifficultyRating, readLatestRatings } from './difficulty-store.mjs';
import { approveInTransaction, confirmSingletonInTransaction, confirmTwinInTransaction, listOpenTwins, OWNER_REVIEWER_ID, OWNER_SECTIONS } from './owner-publication.mjs';
import { startPersistentPostgres } from './postgres.mjs';
import { readStock } from './uni-demo-seed.mjs';
import { runAgentTask } from './admin/ai-agents.mjs';
import { withTransaction } from '../modules/database/pool.mjs';
import { appendWorkflowAudit, assertSingletonAllowed, loadWorkflowTarget } from '../modules/bank/publication-gates.mjs';
import { createDraftRevision } from '../modules/bank/questions.mjs';
import { submitDraftForReview } from '../modules/bank/publication.mjs';
import { LOCAL_SYNTHETIC_ACTORS, LOCAL_SYNTHETIC_ISSUER } from '../modules/identity/local-synthetic.mjs';
import { openImageStore } from '../../scripts/image-library.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ALLOWED_PROVIDERS = Object.freeze(['agy', 'claude', 'openrouter-free']);
const PLACEHOLDER_RE = /no explanation retained|owner review required|chưa có lời giải|placeholder/i;
const META_OR_CONTRADICTION_RE = /(?:\b(?:as an ai|language model|openai|anthropic|gemini|answer key is wrong)\b|đáp án (?:bị )?sai|đề bài sai)/i;
const VIETNAMESE_CHAR_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const BACKFILL_ACTOR = 'owner-command:backfill-explanations';
const BACKFILL_NOTE = 'Added reviewed Vietnamese explanation (CONTENT-105); question, interaction, and published answer key unchanged.';

export function explainConfirmationPhrase(count) {
  return `EXPLAIN ${count} QUESTIONS`;
}

/** True when a stored explanation is empty or still holds the source-capture placeholder. Pure. */
export function isMissingExplanation(explanation) {
  if (!Array.isArray(explanation) || explanation.length === 0) return true;
  const combined = explanation
    .map((block) => (typeof block?.text === 'string' ? block.text : typeof block?.latex === 'string' ? block.latex : ''))
    .join(' ')
    .trim();
  if (!combined) return true;
  return PLACEHOLDER_RE.test(combined);
}

/** Normalize and deterministically validate candidate Vietnamese explanation blocks. Pure. */
export function validateExplanationBlocks(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return { ok: false, reason: 'Explanation must be a non-empty array of content blocks' };
  }
  const normalized = [];
  for (const block of blocks) {
    if (!block || typeof block !== 'object' || Array.isArray(block)) {
      return { ok: false, reason: 'Each explanation block must be an object' };
    }
    if (block.type === 'text') {
      const text = typeof block.text === 'string' ? block.text.trim() : '';
      if (!text) return { ok: false, reason: 'Text explanation block cannot be empty' };
      normalized.push({ type: 'text', text });
    } else if (block.type === 'math') {
      const latex = typeof block.latex === 'string' ? block.latex.trim() : '';
      if (!latex) return { ok: false, reason: 'Math explanation block cannot be empty' };
      normalized.push({ type: 'math', latex, display: block.display === true });
    } else {
      return { ok: false, reason: `Unsupported explanation block type: ${String(block.type)}` };
    }
  }
  const textOnly = normalized.map((b) => (b.type === 'text' ? b.text : b.latex)).join(' ').trim();
  if (textOnly.length < 30) return { ok: false, reason: 'Explanation is too short (< 30 chars)' };
  if (textOnly.length > 4000) return { ok: false, reason: 'Explanation exceeds 4000 chars' };
  if (PLACEHOLDER_RE.test(textOnly)) return { ok: false, reason: 'Explanation still contains placeholder wording' };
  if (META_OR_CONTRADICTION_RE.test(textOnly)) return { ok: false, reason: 'Explanation contains AI meta text or contradicts the published key' };
  if (!VIETNAMESE_CHAR_RE.test(textOnly)) return { ok: false, reason: 'Explanation must be written in Vietnamese' };
  return { ok: true, blocks: normalized };
}

// LaTeX commands whose first letter is a valid JSON escape letter (b, f, n, r, t, u): a model that writes them
// unescaped inside a JSON string would silently corrupt the text (e.g. \frac -> form-feed + "rac") or break parsing.
const LATEX_ESCAPE_COLLISION_COMMANDS = new Set([
  'bar', 'beta', 'begin', 'big', 'Big', 'bigg', 'Bigg', 'binom', 'boldsymbol', 'boxed', 'bmod', 'bot', 'bowtie',
  'frac', 'forall', 'phi', 'varphi', 'flat', 'fbox',
  'nu', 'ne', 'neq', 'nabla', 'neg', 'nmid', 'not', 'notin',
  'rho', 'sqrt', 'right', 'Rightarrow', 'rightarrow', 'rangle', 'rvert', 'rgroup',
  'text', 'textbf', 'textit', 'textrm', 'textsf', 'texttt', 'textnormal', 'times', 'theta', 'Theta', 'tau', 'tan', 'tanh',
  'to', 'top', 'triangle', 'tfrac',
  'underline', 'upsilon', 'Upsilon', 'uparrow', 'Uparrow', 'underbrace',
]);

/**
 * Repair JSON string literals that contain raw LaTeX backslashes or literal control characters.
 * The JSON is scanned string-aware and math-aware ($...$ / $$...$$): inside math, a backslash starting a known
 * LaTeX command (or any invalid JSON escape) is doubled so it parses back to a literal backslash, while valid
 * JSON escapes (\\, \", \n, \uXXXX, ...) keep their meaning. Pure and idempotent on already-valid JSON.
 */
export function repairJsonEscapes(raw) {
  const text = String(raw);
  let out = '';
  let inString = false;
  let inMath = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (!inString) {
      out += ch;
      if (ch === '"') inString = true;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = false;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '$') {
      if (text[i + 1] === '$') {
        inMath = !inMath;
        out += '$$';
        i += 2;
      } else {
        inMath = !inMath;
        out += ch;
        i += 1;
      }
      continue;
    }
    if (ch === '\\') {
      const next = text[i + 1];
      if (next === undefined) {
        out += '\\\\';
        i += 1;
        continue;
      }
      let end = i + 1;
      while (end < text.length && /[A-Za-z]/.test(text[end])) end += 1;
      const command = text.slice(i + 1, end);
      if (inMath && LATEX_ESCAPE_COLLISION_COMMANDS.has(command)) {
        out += `\\\\${command}`;
        i = end;
        continue;
      }
      if ('"/\\bfnrt'.includes(next)) {
        out += `\\${next}`;
        i += 2;
        continue;
      }
      if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
        out += text.slice(i, i + 6);
        i += 6;
        continue;
      }
      if (next === '$') {
        out += '\\\\$';
        i += 2;
        continue;
      }
      // Invalid JSON escape (raw LaTeX such as \alpha or \Rightarrow): keep a literal backslash and
      // reprocess the following character as ordinary string content.
      out += '\\\\';
      i += 1;
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code < 0x20) {
      out += ch === '\n' ? '\\n' : ch === '\r' ? '\\r' : ch === '\t' ? '\\t'
        : `\\u${code.toString(16).padStart(4, '0')}`;
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/** Extract the first JSON object from an LLM reply (supports raw JSON or fenced ```json blocks). Pure. */
export function extractJsonObject(text) {
  const raw = String(text ?? '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) throw new Error('Model reply did not contain a JSON object');
  const jsonText = candidate.slice(start, end + 1);
  try {
    return JSON.parse(repairJsonEscapes(jsonText));
  } catch {
    return JSON.parse(jsonText);
  }
}

/** Load resumable state file from `stateFile`. */
export async function loadBackfillState(stateFile) {
  try {
    const parsed = JSON.parse(await readFile(stateFile, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.items && typeof parsed.items === 'object') return parsed;
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return { version: 1, updatedAt: null, items: {} };
}

/** Save resumable state file atomically-enough with mode 0600 (contains answer-key-adjacent review metadata). */
export async function saveBackfillState(stateFile, state) {
  await mkdir(path.dirname(stateFile), { recursive: true, mode: 0o700 });
  const next = { ...state, updatedAt: new Date().toISOString() };
  await writeFile(stateFile, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  return next;
}

/** Digest of every served question's published answer key, used to prove zero answer-key mutations. */
export async function servedAnswerKeyDigest(client) {
  const rows = (await client.query(`
    SELECT q.id AS question_id, s.answer_key
    FROM tsa.questions q
    JOIN tsa.question_versions v ON v.id = q.eligible_version_id
    JOIN tsa.question_workflow w ON w.question_version_id = v.id AND w.state = 'APPROVED'
    JOIN tsa_private.question_secrets s ON s.question_version_id = v.id
    ORDER BY q.id
  `)).rows;
  const hash = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  return { count: rows.length, hash: `sha256:${hash}` };
}

async function servedStockCounts(client) {
  const { versions } = await readStock(client);
  const counts = { MATH: 0, READING: 0, SCIENCE: 0 };
  for (const version of versions) counts[version.section] += 1;
  return counts;
}

async function versionHasImages(client, versionId) {
  return (await client.query(`SELECT EXISTS(SELECT 1 FROM tsa.question_assets WHERE question_version_id=$1)
    OR EXISTS(SELECT 1 FROM tsa.question_versions v JOIN tsa.stimulus_assets sa ON sa.stimulus_version_id=v.stimulus_version_id WHERE v.id=$1) AS images`,
  [versionId])).rows[0].images;
}

/**
 * Query served latest questions that are missing explanations, including stimulus text for shared passages.
 */
export async function listMissingExplanations(client, { section = null, poolOnly = false, limit = null } = {}) {
  if (section !== null && !OWNER_SECTIONS.includes(section)) {
    throw new TypeError('--section must be MATH, READING or SCIENCE');
  }
  const rows = (await client.query(`
    SELECT v.id AS version_id, v.question_id, v.content_hash, v.section::text AS section,
           v.schema_version, v.content, v.interaction, v.stimulus_version_id,
           sv.content AS stimulus_content, s.answer_key, s.explanation,
           t.name AS taxonomy_name
    FROM tsa.questions q
    JOIN tsa.question_versions v ON v.id = q.eligible_version_id
    JOIN tsa.question_workflow w ON w.question_version_id = v.id AND w.state = 'APPROVED'
    JOIN tsa_private.question_secrets s ON s.question_version_id = v.id
    JOIN tsa.taxonomy_versions t ON t.id = v.taxonomy_version_id
    LEFT JOIN tsa.stimulus_versions sv ON sv.id = v.stimulus_version_id
    WHERE NOT EXISTS (SELECT 1 FROM tsa.question_versions n WHERE n.question_id = v.question_id AND n.version_no > v.version_no)
      AND ($1::text IS NULL OR v.section::text = $1)
      AND ($2::boolean = false OR t.name = 'TSA simulation taxonomy v1')
    ORDER BY v.section, v.stimulus_version_id NULLS FIRST, v.id
  `, [section, poolOnly])).rows;

  const missing = rows.filter((row) => isMissingExplanation(row.explanation));
  return Number.isSafeInteger(limit) && limit > 0 ? missing.slice(0, limit) : missing;
}

function buildWriterPrompt(batch) {
  const payload = batch.map((item) => ({
    versionId: item.version_id,
    section: item.section,
    stimulus: item.stimulus_content ?? null,
    content: item.content,
    interaction: item.interaction,
    publishedAnswerKey: item.answer_key,
  }));
  return [
    'Bạn là giáo viên luyện thi Đánh giá Tư duy (TSA - Đại học Bách khoa Hà Nội).',
    'Hãy viết lời giải chi tiết bằng tiếng Việt cho từng câu hỏi dưới đây.',
    'Quy tắc bắt buộc:',
    '1. TUYỆT ĐỐI giữ nguyên và giải thích nhất quán với đáp án đã xuất bản (`publishedAnswerKey`); không thay đổi đáp án.',
    '2. Viết ngắn gọn, rõ ràng từng bước bằng tiếng Việt cho học sinh THPT; công thức toán học đặt trong `$...$`.',
    '3. Không nhắc tới AI, hệ thống, hay nhận xét meta bằng tiếng Anh.',
    '4. Trả về DUY NHẤT một đối tượng JSON theo mẫu:',
    '{"items":[{"versionId":"<uuid>","explanation":[{"type":"text","text":"..."}]}]}',
    '',
    'Dữ liệu câu hỏi:',
    JSON.stringify(payload),
  ].join('\n');
}

function buildReviewerPrompt(batchWithDrafts) {
  const payload = batchWithDrafts.map(({ item, explanation }) => ({
    versionId: item.version_id,
    section: item.section,
    stimulus: item.stimulus_content ?? null,
    content: item.content,
    interaction: item.interaction,
    publishedAnswerKey: item.answer_key,
    candidateExplanation: explanation,
  }));
  return [
    'You are an independent QA reviewer for Vietnamese HUST TSA practice questions.',
    'Check each candidate Vietnamese explanation against the question and the UNCHANGED `publishedAnswerKey`.',
    'Mark `verdict: "PASS"` and `agreesWithKey: true` ONLY if the explanation is accurate Vietnamese, explains why the published key is correct, and does not contradict the key.',
    'Otherwise mark `verdict: "REJECT"` with a short English `reason`.',
    'Return ONLY a JSON object:',
    '{"reviews":[{"versionId":"<uuid>","verdict":"PASS|REJECT","agreesWithKey":true,"reason":"short note"}]}',
    '',
    'Items:',
    JSON.stringify(payload),
  ].join('\n');
}

async function runModelJson({ provider, model = null, effort = null, prompt, env, runAgent = runAgentTask }) {
  if (!ALLOWED_PROVIDERS.includes(provider)) {
    throw new TypeError(`Provider must be one of ${ALLOWED_PROVIDERS.join(', ')} (paid APIs are disabled)`);
  }
  const workDir = await mkdtemp(path.join(os.tmpdir(), 'tsa-explain-agent-'));
  try {
    const res = await runAgent({
      provider,
      model,
      effort,
      prompt,
      directory: workDir,
      web: false,
      figures: false,
      env,
      allowedCostTiers: ['subscription', 'free'],
    });
    if (!res.ok) throw new Error(res.error?.message ?? `${provider} failed`);
    return extractJsonObject(res.text);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/**
 * Generate and blind-review Vietnamese explanations in resumable batches. Never writes to the Bank.
 */
export async function generateExplanationDrafts({
  dataDirectory,
  stateFile,
  section = null,
  poolOnly = false,
  limit = 10,
  batchSize = 5,
  writer = { provider: 'agy', model: 'gemini-4-hydrogen-medium', effort: 'medium' },
  reviewer = { provider: 'claude', model: 'sonnet', effort: 'medium' },
  env = process.env,
  pgBin,
  runAgent = runAgentTask,
  log = (line) => process.stdout.write(`${line}\n`),
}) {
  const state = await loadBackfillState(stateFile);
  let missing;
  const database = await startPersistentPostgres(dataDirectory, { pgBin });
  try {
    missing = await withTransaction(database.ownerPool, (client) => listMissingExplanations(client, { section, poolOnly }));
  } finally {
    await database.stop();
  }

  const pending = missing.filter((row) => {
    const existing = state.items[row.version_id];
    return !existing || existing.contentHash !== row.content_hash || !['READY_TO_APPLY', 'APPLIED'].includes(existing.status);
  });
  const selected = Number.isSafeInteger(limit) && limit > 0 ? pending.slice(0, limit) : pending;
  log(`Missing explanations: ${missing.length} total; ${pending.length} pending; processing ${selected.length} in batches of ${batchSize}.`);

  let ready = 0;
  let rejected = 0;
  for (let offset = 0; offset < selected.length; offset += batchSize) {
    const batch = selected.slice(offset, offset + batchSize);
    log(`Batch ${Math.floor(offset / batchSize) + 1}: generating ${batch.length} explanation(s) via ${writer.provider}...`);
    let written;
    try {
      written = await runModelJson({
        provider: writer.provider,
        model: writer.model ?? null,
        effort: writer.effort ?? null,
        prompt: buildWriterPrompt(batch),
        env,
        runAgent,
      });
    } catch (error) {
      // Isolate batch failures: mark every item retryable and keep the campaign moving.
      rejected += batch.length;
      for (const item of batch) {
        state.items[item.version_id] = {
          versionId: item.version_id,
          questionId: item.question_id,
          contentHash: item.content_hash,
          section: item.section,
          status: 'NEEDS_OWNER',
          reason: `Writer batch failed: ${String(error.message).slice(0, 300)}`,
          writer: writer.provider,
          updatedAt: new Date().toISOString(),
        };
      }
      await saveBackfillState(stateFile, state);
      log(`Batch ${Math.floor(offset / batchSize) + 1}: writer failed (${error.message}); items marked for retry.`);
      continue;
    }
    const byId = new Map((Array.isArray(written?.items) ? written.items : []).map((entry) => [entry.versionId, entry.explanation]));

    const validForReview = [];
    for (const item of batch) {
      const candidate = byId.get(item.version_id);
      const checked = validateExplanationBlocks(candidate);
      if (!checked.ok) {
        rejected += 1;
        state.items[item.version_id] = {
          versionId: item.version_id,
          questionId: item.question_id,
          contentHash: item.content_hash,
          section: item.section,
          status: 'NEEDS_OWNER',
          reason: checked.reason,
          writer: writer.provider,
          updatedAt: new Date().toISOString(),
        };
        continue;
      }
      validForReview.push({ item, explanation: checked.blocks });
    }

    if (validForReview.length > 0) {
      log(`Batch ${Math.floor(offset / batchSize) + 1}: blind-reviewing ${validForReview.length} draft(s) via ${reviewer.provider}...`);
      let reviewed;
      try {
        reviewed = await runModelJson({
          provider: reviewer.provider,
          model: reviewer.model ?? null,
          effort: reviewer.effort ?? null,
          prompt: buildReviewerPrompt(validForReview),
          env,
          runAgent,
        });
      } catch (error) {
        // Keep the drafts but leave them retryable: the next run regenerates and re-reviews them.
        rejected += validForReview.length;
        for (const { item, explanation } of validForReview) {
          state.items[item.version_id] = {
            versionId: item.version_id,
            questionId: item.question_id,
            contentHash: item.content_hash,
            section: item.section,
            status: 'NEEDS_OWNER',
            explanation,
            writer: writer.provider,
            reviewer: reviewer.provider,
            reason: `Reviewer batch failed: ${String(error.message).slice(0, 300)}`,
            updatedAt: new Date().toISOString(),
          };
        }
        await saveBackfillState(stateFile, state);
        log(`Batch ${Math.floor(offset / batchSize) + 1}: blind review failed (${error.message}); items marked for retry.`);
        continue;
      }
      const reviewById = new Map((Array.isArray(reviewed?.reviews) ? reviewed.reviews : []).map((entry) => [entry.versionId, entry]));
      for (const { item, explanation } of validForReview) {
        const verdict = reviewById.get(item.version_id);
        if (verdict?.verdict === 'PASS' && verdict?.agreesWithKey === true) {
          ready += 1;
          state.items[item.version_id] = {
            versionId: item.version_id,
            questionId: item.question_id,
            contentHash: item.content_hash,
            section: item.section,
            status: 'READY_TO_APPLY',
            explanation,
            writer: writer.provider,
            reviewer: reviewer.provider,
            reviewReason: String(verdict.reason ?? 'PASS').slice(0, 300),
            updatedAt: new Date().toISOString(),
          };
        } else {
          rejected += 1;
          state.items[item.version_id] = {
            versionId: item.version_id,
            questionId: item.question_id,
            contentHash: item.content_hash,
            section: item.section,
            status: 'NEEDS_OWNER',
            explanation,
            writer: writer.provider,
            reviewer: reviewer.provider,
            reason: String(verdict?.reason ?? 'Blind reviewer rejected or omitted verdict').slice(0, 300),
            updatedAt: new Date().toISOString(),
          };
        }
      }
    }
    await saveBackfillState(stateFile, state);
  }

  return { totalMissing: missing.length, processed: selected.length, ready, rejected, stateFile };
}

class BackfillPreview extends Error {
  constructor(summary) {
    super('Roll back explanation backfill preview');
    this.summary = summary;
  }
}

/**
 * Apply READY_TO_APPLY explanations from `stateFile` to `dataDirectory` as immutable new versions.
 * Re-bundles shared passages cleanly, carries parent difficulty ratings, backs up first, and aborts if
 * served stock or ANY published answer key changes. Dry-run when `confirm` is omitted.
 */
export async function applyExplanationBackfill({
  dataDirectory,
  stateFile,
  imageStoreDirectory = process.env.TSA_IMAGE_STORE_DIRECTORY ?? path.join(ROOT, '.local', 'track-b-images'),
  confirm,
  pgBin,
  log = (line) => process.stdout.write(`${line}\n`),
}) {
  const state = await loadBackfillState(stateFile);
  const readyMap = new Map();
  for (const entry of Object.values(state.items)) {
    if (entry?.status !== 'READY_TO_APPLY') continue;
    const checked = validateExplanationBlocks(entry.explanation);
    if (checked.ok) readyMap.set(entry.versionId, { ...entry, explanation: checked.blocks });
  }
  if (readyMap.size === 0) {
    log('No READY_TO_APPLY explanations found in state file.');
    return { ok: true, applied: 0, phrase: null, skipped: [] };
  }

  const database = await startPersistentPostgres(dataDirectory, { pgBin });
  try {
    const runPass = (preview) => withTransaction(database.ownerPool, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(1414742321, 1)');
      await client.query('SELECT id FROM tsa.bank_state WHERE id=1 FOR UPDATE');

      const beforeStock = await servedStockCounts(client);
      const beforeKeys = await servedAnswerKeyDigest(client);

      const served = (await client.query(`
        SELECT v.id, v.question_id, v.content_hash, v.section::text AS section, v.stimulus_version_id
        FROM tsa.questions q
        JOIN tsa.question_versions v ON v.id = q.eligible_version_id
        JOIN tsa.question_workflow w ON w.question_version_id = v.id AND w.state = 'APPROVED'
        WHERE NOT EXISTS (SELECT 1 FROM tsa.question_versions n WHERE n.question_id = v.question_id AND n.version_no > v.version_no)
        ORDER BY v.section, v.id
      `)).rows;
      const servedById = new Map(served.map((row) => [row.id, row]));

      const skipped = [];
      const standaloneTargets = [];
      const passageGroups = new Map();

      for (const [versionId, draft] of readyMap) {
        const row = servedById.get(versionId);
        if (!row) {
          skipped.push({ versionId, reason: 'not the current served latest version' });
          continue;
        }
        if (row.content_hash !== draft.contentHash) {
          skipped.push({ versionId, reason: 'content hash changed since draft generation' });
          continue;
        }
        if (row.stimulus_version_id) {
          if (!passageGroups.has(row.stimulus_version_id)) passageGroups.set(row.stimulus_version_id, new Map());
          passageGroups.get(row.stimulus_version_id).set(versionId, draft);
        } else {
          standaloneTargets.push({ row, draft });
        }
      }

      const { id: userId, subject } = LOCAL_SYNTHETIC_ACTORS.author;
      const author = await client.query(`SELECT 1 FROM tsa.users u JOIN tsa.user_roles r ON r.user_id=u.id
        WHERE u.id=$1 AND u.issuer=$2 AND u.subject=$3 AND u.disabled_at IS NULL AND r.role='AUTHOR'`, [userId, LOCAL_SYNTHETIC_ISSUER, subject]);
      if (author.rowCount !== 1) throw new Error('The local author account must be active');
      const principal = { userId };

      let imageStore = null;
      const getImages = async (versionId) => {
        if (!imageStore && await versionHasImages(client, versionId)) {
          await access(imageStoreDirectory);
          imageStore = await openImageStore(imageStoreDirectory);
        }
        return imageStore;
      };

      const reviseOne = async (rowId, explanationOrNull, keepPassage) => {
        const parent = await loadCorrectionTarget(client, rowId);
        // Determine whether this question is a singleton or already belongs to a confirmed multi-member equivalence group.
        const existingGroup = (await client.query(`
          SELECT g.id, (SELECT count(*)::integer FROM tsa.duplicate_group_members om WHERE om.group_id = g.id) AS members
          FROM tsa.duplicate_group_members m JOIN tsa.duplicate_groups g ON g.id = m.group_id
          WHERE m.question_id = $1 AND g.merged_into_id IS NULL
        `, [parent.version.question_id])).rows[0];
        const isMultiMemberGroup = Boolean(existingGroup && existingGroup.members > 1);
        if (!isMultiMemberGroup) {
          await assertSingletonAllowed(client, { question_id: parent.version.question_id });
        }
        const changes = explanationOrNull ? { explanation: explanationOrNull } : {};
        const draft = buildRevisionDraft(parent, {
          changes,
          keepPassage,
          transformation: explanationOrNull ? BACKFILL_NOTE : 'Passage companion version created during CONTENT-105 explanation backfill; content, key, and explanation unchanged.',
        });
        const options = {
          enableNumericQuestions: parent.version.schema_version === 'question/2',
          enableClozeMatching: parent.version.schema_version === 'question/3',
        };
        const store = await getImages(rowId);
        await client.query('SET LOCAL ROLE tsa_bank');
        await client.query("SELECT set_config('tsa.bank_actor_id', $1, true)", [userId]);
        const { versionId: newVersionId, contentHash: newContentHash } = await createDraftRevision(
          client, principal, parent.version.question_id, { parentVersionId: rowId, draft }, options,
        );
        await submitDraftForReview(client, principal, newVersionId, 1, store, options);
        await client.query('RESET ROLE');
        if (isMultiMemberGroup) {
          // Draft creation auto-creates OPEN EXACT relations against every fingerprint twin version;
          // confirm them in this transaction (ownerConfirmTwin would open its own) so approval can pass
          // the open-flag gate. Each confirmation also records BANK_EQUIVALENCE_CONFIRMED for the new version.
          let confirmedTwins = 0;
          for (const twin of await listOpenTwins(client, [newVersionId])) {
            await confirmTwinInTransaction(client, twin.id, {
              reason: 'Explanation-only revision inherits its question’s confirmed canonical equivalence group (CONTENT-105).',
            });
            confirmedTwins += 1;
          }
          if (confirmedTwins === 0) {
            const target = await loadWorkflowTarget(client, newVersionId);
            await appendWorkflowAudit(
              client,
              { userId: OWNER_REVIEWER_ID },
              target,
              'BANK_EQUIVALENCE_CONFIRMED',
              target.revision,
              'Explanation-only revision inherits its question’s confirmed canonical equivalence group (CONTENT-105).',
            );
          }
        } else {
          await confirmSingletonInTransaction(client, newVersionId, { recordExisting: true });
        }
        await approveInTransaction(client, newVersionId, {
          reason: `${BACKFILL_NOTE} Approved via CONTENT-105 backfill.`,
          imageStore: store,
        });
        const parentRatings = await readLatestRatings(client, [rowId]);
        const parentRating = parentRatings.get(rowId);
        if (parentRating) {
          await appendDifficultyRating(client, {
            versionId: newVersionId,
            contentHash: newContentHash,
            actor: BACKFILL_ACTOR,
            level: parentRating.level,
            confidence: parentRating.confidence,
            raters: parentRating.raters ?? [],
            decidedBy: parentRating.decidedBy,
            rubricVersion: parentRating.rubricVersion,
            note: `Carried over from version ${rowId}: explanation backfill kept content and answer key unchanged.`,
          });
        }
        return { oldVersionId: rowId, newVersionId };
      };

      const applied = [];

      // 1. Standalone questions
      for (const { row, draft } of standaloneTargets) {
        await client.query('SAVEPOINT explain_unit');
        try {
          const revised = await reviseOne(row.id, draft.explanation, false);
          await client.query('RELEASE SAVEPOINT explain_unit');
          applied.push({ ...revised, section: row.section, passage: false });
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT explain_unit');
          skipped.push({ versionId: row.id, reason: error.message });
        }
      }

      // 2. Shared-passage bundles (revise whole bundle atomically and re-create tsa.bundles + tsa.bundle_members)
      for (const [stimulusVersionId, draftsById] of passageGroups) {
        const passageMembers = served.filter((row) => row.stimulus_version_id === stimulusVersionId);
        const ids = passageMembers.map((row) => row.id);
        const bundle = (await client.query(`
          SELECT b.id, array_agg(bm.question_version_id ORDER BY bm.ordinal) AS members
          FROM tsa.bundles b JOIN tsa.bundle_members bm ON bm.bundle_id = b.id
          WHERE b.stimulus_version_id = $1
          GROUP BY b.id
          HAVING bool_and(bm.question_version_id = ANY($2::uuid[]))
        `, [stimulusVersionId, ids])).rows[0];
        if (!bundle || bundle.members.length !== ids.length) {
          for (const versionId of draftsById.keys()) skipped.push({ versionId, reason: 'passage bundle is not served whole' });
          continue;
        }
        await client.query('SAVEPOINT explain_passage');
        try {
          const created = [];
          const updatedInBundle = [];
          for (const memberId of bundle.members) {
            const draft = draftsById.get(memberId);
            const revised = await reviseOne(memberId, draft ? draft.explanation : null, true);
            created.push(revised.newVersionId);
            if (draft) updatedInBundle.push({ ...revised, section: passageMembers[0].section, passage: true });
          }
          const bundleId = randomUUID();
          await client.query('INSERT INTO tsa.bundles(id,stimulus_version_id,content_hash) VALUES($1,$2,$3)', [
            bundleId,
            stimulusVersionId,
            `sha256:${createHash('sha256').update(JSON.stringify(created)).digest('hex')}`,
          ]);
          for (const [ordinal, newId] of created.entries()) {
            await client.query('INSERT INTO tsa.bundle_members(bundle_id,question_version_id,ordinal) VALUES($1,$2,$3)', [bundleId, newId, ordinal]);
          }
          await client.query('RELEASE SAVEPOINT explain_passage');
          applied.push(...updatedInBundle);
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT explain_passage');
          for (const versionId of draftsById.keys()) skipped.push({ versionId, reason: error.message });
        }
      }

      const afterStock = await servedStockCounts(client);
      const afterKeys = await servedAnswerKeyDigest(client);
      const stockKept = JSON.stringify(beforeStock) === JSON.stringify(afterStock);
      const keysKept = beforeKeys.count === afterKeys.count && beforeKeys.hash === afterKeys.hash;
      const summary = { beforeStock, afterStock, beforeKeys, afterKeys, stockKept, keysKept, applied, skipped };
      if (preview) throw new BackfillPreview(summary);
      if (!stockKept) throw new Error(`Served stock changed (${JSON.stringify(beforeStock)} -> ${JSON.stringify(afterStock)}); rolled back`);
      if (!keysKept) throw new Error('Published answer key digest changed; rolled back');
      return summary;
    });

    let previewSummary;
    try {
      await runPass(true);
    } catch (error) {
      if (!(error instanceof BackfillPreview)) throw error;
      previewSummary = error.summary;
    }

    const count = previewSummary.applied.length;
    log(`Explanation backfill plan: ${count} question(s) ready to update (${previewSummary.applied.filter((a) => a.passage).length} in shared passages), ${previewSummary.skipped.length} skipped.`);
    for (const s of previewSummary.skipped.slice(0, 20)) log(`  Skipped ${s.versionId}: ${s.reason}`);
    if (previewSummary.skipped.length > 20) log(`  ...and ${previewSummary.skipped.length - 20} more skipped.`);
    log(`Served stock check: before ${JSON.stringify(previewSummary.beforeStock)}, after ${JSON.stringify(previewSummary.afterStock)} (${previewSummary.stockKept ? 'UNCHANGED' : 'CHANGED'}).`);
    log(`Published answer-key digest check: ${previewSummary.keysKept ? '100% UNCHANGED' : 'MISMATCH'} (${previewSummary.beforeKeys.count} keys).`);
    if (count === 0 || !previewSummary.stockKept || !previewSummary.keysKept) {
      return { ok: count > 0 && previewSummary.stockKept && previewSummary.keysKept, applied: 0, phrase: null, summary: previewSummary };
    }
    const phrase = explainConfirmationPhrase(count);
    if (confirm === undefined) {
      log(`Dry run only. To apply, run again with --confirm "${phrase}".`);
      return { ok: true, applied: 0, phrase, summary: previewSummary };
    }
    if (confirm !== phrase) throw new Error(`Confirmation does not match. Expected exactly: "${phrase}"`);

    await backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${dataDirectory}-backups`, pgBin });
    const result = await runPass(false);
    for (const item of result.applied) {
      if (state.items[item.oldVersionId]) {
        state.items[item.oldVersionId].status = 'APPLIED';
        state.items[item.oldVersionId].appliedVersionId = item.newVersionId;
        state.items[item.oldVersionId].appliedAt = new Date().toISOString();
      }
    }
    await saveBackfillState(stateFile, state);
    log(`Applied ${result.applied.length} Vietnamese explanation(s). Served stock & all ${result.afterKeys.count} answer keys verified unchanged.`);
    return { ok: true, applied: result.applied.length, phrase, summary: result };
  } finally {
    await database.stop();
  }
}
