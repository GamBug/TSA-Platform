// Original papers (ADR-017): definitions of the owner's whole example papers, their slots resolved against a Bank, and the
// append-only registry writes. Pure helpers first; the database helpers run in the caller's transaction.
import { randomUUID } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export const SECTION_LENGTH = Object.freeze({ MATH: 40, READING: 20, SCIENCE: 40 });
const CODE = /^[A-Z0-9][A-Z0-9-]{2,63}$/;
const EXCHANGE_PREFIX = /^[A-Z][A-Z0-9]{1,11}(-[A-Z0-9]{2,12}){1,4}-$/;
const BATCH = /^[A-Z][A-Z0-9-]{3,80}$/;

const text = (value, min, max, what) => {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) throw new Error(`${what} must be ${min}-${max} characters`);
  return value.trim();
};

/** Validate the definitions document (`original-papers/1`). Pure; throws on the first problem. */
export function parsePaperDefinitions(document) {
  if (document?.schemaVersion !== 'original-papers/1' || !Array.isArray(document.papers)) throw new Error('Expected an original-papers/1 document');
  const codes = new Set();
  return document.papers.map((paper, index) => {
    const where = `paper ${index + 1}`;
    if (!CODE.test(paper?.code ?? '')) throw new Error(`${where}: invalid code`);
    if (codes.has(paper.code)) throw new Error(`${where}: duplicate code ${paper.code}`);
    codes.add(paper.code);
    const sections = Object.entries(paper.sections ?? {});
    if (sections.length === 0) throw new Error(`${paper.code}: no sections`);
    return {
      code: paper.code,
      name: text(paper.name, 3, 200, `${paper.code} name`),
      source: text(paper.source, 3, 500, `${paper.code} source`),
      sections: sections.map(([section, rule]) => {
        if (!Object.hasOwn(SECTION_LENGTH, section)) throw new Error(`${paper.code}: unknown section ${section}`);
        if (rule?.prefix !== undefined) {
          if (!EXCHANGE_PREFIX.test(rule.prefix) || !Number.isSafeInteger(rule.first) || rule.first < 1 || rule.first > 960) {
            throw new Error(`${paper.code} ${section}: a numbered rule needs an exchange id prefix and a first number`);
          }
          return { section, kind: 'numbered', prefix: rule.prefix, first: rule.first };
        }
        if (rule?.batch !== undefined) {
          if (!BATCH.test(rule.batch) || !Number.isSafeInteger(rule.kip) || rule.kip < 1 || rule.kip > 9) {
            throw new Error(`${paper.code} ${section}: a tagged rule needs a batch and a shift (kip) number`);
          }
          return { section, kind: 'tagged', batch: rule.batch, kip: rule.kip };
        }
        throw new Error(`${paper.code} ${section}: unknown slot rule`);
      }),
    };
  });
}

/** Read the inbox exchange files (imported ones only) into `batch prefix -> [{ id, tags }]`. */
export async function readInboxIndex(inboxDirectory) {
  const index = new Map();
  async function walk(directory) {
    for (const name of await readdir(directory).catch(() => [])) {
      const file = path.join(directory, name);
      if ((await stat(file)).isDirectory()) { await walk(file); continue; }
      if (!name.endsWith('.json') || !file.includes(`${path.sep}imported${path.sep}`)) continue;
      let document;
      try { document = JSON.parse(await readFile(file, 'utf8')); } catch { continue; }
      if (typeof document?.batch_id !== 'string' || !Array.isArray(document.questions)) continue;
      const list = index.get(document.batch_id) ?? [];
      for (const question of document.questions) list.push({ id: question.question_id, tags: Array.isArray(question.tags) ? question.tags : [] });
      index.set(document.batch_id, list);
    }
  }
  await walk(inboxDirectory);
  return index;
}

/** Every slot of a parsed paper: section, ordinal, number in the source and exchange question id (or null). Pure. */
export function paperSlots(paper, inboxIndex = new Map()) {
  const slots = [];
  for (const rule of paper.sections) {
    const length = SECTION_LENGTH[rule.section];
    if (rule.kind === 'numbered') {
      for (let ordinal = 1; ordinal <= length; ordinal += 1) {
        const number = rule.first + ordinal - 1;
        slots.push({ section: rule.section, ordinal, sourceNumber: number, exchangeId: `${rule.prefix}${String(number).padStart(6, '0')}` });
      }
      continue;
    }
    const byNumber = new Map();
    for (const [batch, questions] of inboxIndex) {
      if (batch !== rule.batch && !batch.startsWith(`${rule.batch}-`)) continue;
      for (const question of questions) {
        if (!question.tags.includes(`kip-${rule.kip}`)) continue;
        const cau = question.tags.find((tag) => /^cau-\d{1,3}$/.test(tag));
        if (cau && !byNumber.has(Number(cau.slice(4)))) byNumber.set(Number(cau.slice(4)), question.id);
      }
    }
    for (let ordinal = 1; ordinal <= length; ordinal += 1) {
      slots.push({ section: rule.section, ordinal, sourceNumber: ordinal, exchangeId: byNumber.get(ordinal) ?? null });
    }
  }
  return slots;
}

const RESOLVE_SQL = `
  WITH wanted AS (SELECT DISTINCT unnest($1::text[]) AS exchange_id),
  receipt AS (
    SELECT DISTINCT ON (r.exchange_question_id) r.exchange_question_id, r.question_id
      FROM tsa_private.exchange_import_receipts r JOIN wanted ON wanted.exchange_id = r.exchange_question_id
     ORDER BY r.exchange_question_id, r.content_version DESC)
  SELECT receipt.exchange_question_id AS exchange_id, receipt.question_id,
         chosen.id AS version_id, chosen.section::text AS section, chosen.content_hash, chosen.state, chosen.eligible
    FROM receipt
    JOIN tsa.questions q ON q.id = receipt.question_id
    CROSS JOIN LATERAL (
      SELECT v.id, v.section, v.content_hash, COALESCE(w.state::text, 'DRAFT') AS state, (q.eligible_version_id = v.id) AS eligible
        FROM tsa.question_versions v LEFT JOIN tsa.question_workflow w ON w.question_version_id = v.id
       WHERE v.question_id = q.id
       ORDER BY (q.eligible_version_id = v.id) DESC, (COALESCE(w.state::text, 'DRAFT') = 'APPROVED') DESC, v.version_no DESC
       LIMIT 1) chosen`;

/** The registry writes that bring a Bank in line with the definitions (in the caller's transaction). */
export async function planPaperWrites(client, papers, inboxIndex = new Map()) {
  const plan = { papers: [], slots: [], unchanged: 0, problems: [], summary: [] };
  const all = papers.map((paper) => ({ paper, slots: paperSlots(paper, inboxIndex) }));
  const ids = all.flatMap(({ slots }) => slots.map((slot) => slot.exchangeId).filter(Boolean));
  const resolved = new Map((await client.query(RESOLVE_SQL, [ids])).rows.map((row) => [row.exchange_id, row]));
  const existing = new Map((await client.query('SELECT id, code, name, source_label FROM tsa.original_papers WHERE code = ANY($1::text[])',
    [papers.map((paper) => paper.code)])).rows.map((row) => [row.code, row]));
  for (const { paper, slots } of all) {
    const prior = existing.get(paper.code);
    if (prior && (prior.name !== paper.name || prior.source_label !== paper.source)) {
      plan.problems.push(`${paper.code}: the registered name or source differs; papers are immutable, add a new code`);
      continue;
    }
    const paperId = prior?.id ?? randomUUID();
    const sections = prior ? new Set((await client.query('SELECT section FROM tsa.original_paper_sections WHERE paper_id = $1', [paperId])).rows.map((row) => row.section)) : new Set();
    const newSections = paper.sections.map((rule) => rule.section).filter((section) => !sections.has(section));
    if (!prior || newSections.length) plan.papers.push({ id: paperId, code: paper.code, name: paper.name, source: paper.source, isNew: !prior, sections: newSections });
    const current = new Map((await client.query(`SELECT section, ordinal, source_number, question_version_id, content_hash, gap_reason
      FROM tsa.original_paper_current_slots WHERE paper_id = $1`, [paperId])).rows.map((row) => [`${row.section}:${row.ordinal}`, row]));
    const seen = new Set();
    const counts = {};
    for (const slot of slots) {
      const hit = slot.exchangeId ? resolved.get(slot.exchangeId) : null;
      let next;
      if (!hit) next = { versionId: null, contentHash: null, gapReason: 'MISSING' };
      else if (hit.section !== slot.section) { plan.problems.push(`${paper.code} ${slot.section} ${slot.sourceNumber}: ${slot.exchangeId} is a ${hit.section} question`); next = { versionId: null, contentHash: null, gapReason: 'MISSING' }; }
      else if (seen.has(hit.question_id)) next = { versionId: hit.version_id, contentHash: hit.content_hash, gapReason: 'DUPLICATE' };
      else next = { versionId: hit.version_id, contentHash: hit.content_hash,
        gapReason: hit.state === 'APPROVED' ? null : hit.state === 'QUARANTINED' ? 'QUARANTINED' : 'NOT_APPROVED' };
      if (hit) seen.add(hit.question_id);
      const key = `${slot.section}:${slot.ordinal}`;
      counts[slot.section] ??= { filled: 0, gaps: [] };
      if (next.gapReason) counts[slot.section].gaps.push(`${slot.sourceNumber} ${next.gapReason}`); else counts[slot.section].filled += 1;
      const row = current.get(key);
      if (row && row.source_number === slot.sourceNumber && row.question_version_id === next.versionId
        && row.content_hash === next.contentHash && row.gap_reason === next.gapReason) { plan.unchanged += 1; continue; }
      plan.slots.push({ paperId, code: paper.code, section: slot.section, ordinal: slot.ordinal, sourceNumber: slot.sourceNumber, ...next });
    }
    plan.summary.push({ code: paper.code, sections: counts });
  }
  return plan;
}

/** Append the planned rows (in the caller's transaction). */
export async function writePapers(client, plan, recordedBy) {
  for (const paper of plan.papers) {
    if (paper.isNew) {
      await client.query('INSERT INTO tsa.original_papers (id, code, name, source_label, created_by) VALUES ($1, $2, $3, $4, $5)',
        [paper.id, paper.code, paper.name, paper.source, recordedBy]);
    }
    for (const section of paper.sections) {
      await client.query('INSERT INTO tsa.original_paper_sections (paper_id, section, question_count) VALUES ($1, $2, $3)',
        [paper.id, section, SECTION_LENGTH[section]]);
    }
  }
  for (const slot of plan.slots) {
    await client.query(`INSERT INTO tsa.original_paper_slots (id, paper_id, section, ordinal, source_number, question_version_id,
      content_hash, gap_reason, recorded_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [randomUUID(), slot.paperId, slot.section, slot.ordinal, slot.sourceNumber, slot.versionId, slot.contentHash, slot.gapReason, recordedBy]);
  }
  return plan.slots.length;
}

/** The confirmation phrase of an apply. Pure. */
export const paperConfirmation = (plan) => `PAPERS ${plan.papers.length} SLOTS ${plan.slots.length}`;
