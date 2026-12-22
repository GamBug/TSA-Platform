// Original papers (ADR-017): definitions of the owner's whole example papers, their slots resolved against a Bank, and the
// append-only registry writes. Pure helpers first; the database helpers run in the caller's transaction.
import { createHash, randomUUID } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export const SECTION_LENGTH = Object.freeze({ MATH: 40, READING: 20, SCIENCE: 40 });
const CODE = /^[A-Z0-9][A-Z0-9-]{2,63}$/;
const EXCHANGE_PREFIX = /^[A-Z][A-Z0-9]{1,11}(-[A-Z0-9]{2,12}){1,4}-$/;
const BATCH = /^[A-Z][A-Z0-9-]{3,80}$/;

// A short fingerprint of a full test's name and papers: the confirmation phrase then covers all four.
const digestOf = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 8).toUpperCase();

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

/**
 * The registry writes that bring a Bank in line with the definitions (in the caller's transaction). A substitute the owner
 * filled into a gap stays while the definitions still yield no usable question there; it counts as filled in the summary.
 */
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
    const current = new Map((await client.query(`SELECT section, ordinal, source_number, question_version_id, content_hash, gap_reason, substitute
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
      const row = current.get(`${slot.section}:${slot.ordinal}`);
      const keptSubstitute = Boolean(next.gapReason && row?.substitute && row.source_number === slot.sourceNumber);
      const count = (counts[slot.section] ??= { filled: 0, substitutes: 0, gaps: [] });
      if (keptSubstitute) { count.filled += 1; count.substitutes += 1; } else if (next.gapReason) count.gaps.push(`${slot.sourceNumber} ${next.gapReason}`); else count.filled += 1;
      if (keptSubstitute || (row && row.source_number === slot.sourceNumber && row.question_version_id === next.versionId
        && row.content_hash === next.contentHash && row.gap_reason === next.gapReason)) { plan.unchanged += 1; continue; }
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

const SECTIONS = Object.freeze(Object.keys(SECTION_LENGTH));
const ACTIONS = Object.freeze(['fill', 'publish', 'withdraw']);

/**
 * Every registered paper section (or one paper's): the ordinals still without a usable question, the substitutes
 * written for gaps, filled slots whose version can no longer be served, and the publication students currently see.
 */
export async function readPaperStatus(client, code = null) {
  const { rows } = await client.query(`
    SELECT p.code, p.name, s.section, s.question_count AS "questionCount",
           (SELECT COALESCE(jsonb_agg(n ORDER BY n), '[]'::jsonb) FROM generate_series(1, s.question_count) AS n
             WHERE NOT EXISTS (SELECT 1 FROM tsa.original_paper_current_slots c
                                WHERE c.paper_id = p.id AND c.section = s.section AND c.ordinal = n
                                  AND c.question_version_id IS NOT NULL AND c.gap_reason IS NULL)) AS gaps,
           (SELECT count(*)::int FROM tsa.original_paper_current_slots c
             WHERE c.paper_id = p.id AND c.section = s.section AND c.substitute) AS substitutes,
           (SELECT COALESCE(jsonb_agg(c.ordinal ORDER BY c.ordinal), '[]'::jsonb) FROM tsa.original_paper_current_slots c
             WHERE c.paper_id = p.id AND c.section = s.section AND c.question_version_id IS NOT NULL AND c.gap_reason IS NULL
               AND NOT tsa_private.original_paper_version_ready(c.question_version_id)) AS unusable,
           o.id AS "offeringId", o.published_at AS "publishedAt"
      FROM tsa.original_papers p
      JOIN tsa.original_paper_sections s ON s.paper_id = p.id
      LEFT JOIN tsa.original_paper_current_offerings o ON o.paper_id = p.id AND o.section = s.section
     WHERE $1::text IS NULL OR p.code = $1
     ORDER BY p.code, array_position(ARRAY['MATH','READING','SCIENCE'], s.section)`, [code]);
  return rows.map((row) => ({ ...row, publishedAt: row.publishedAt ? new Date(row.publishedAt).toISOString() : null }));
}

/** Check an owner action on one paper section: fill a gap, publish the section, or withdraw its publication. */
export function parsePaperAction({ kind, code, section, ordinal = null, versionId = null, reason = null, actor } = {}) {
  if (!ACTIONS.includes(kind)) throw new Error(`Unknown paper action ${kind}`);
  if (typeof code !== 'string' || !/^[A-Z0-9][A-Z0-9-]{2,63}$/.test(code)) throw new Error('--paper must be a paper code');
  if (!SECTIONS.includes(section)) throw new Error('--section must be MATH, READING or SCIENCE');
  if (typeof actor !== 'string' || !actor.trim()) throw new Error('An actor is required');
  if (kind === 'fill') {
    const at = Number(ordinal);
    if (!Number.isSafeInteger(at) || at < 1 || at > SECTION_LENGTH[section]) throw new Error(`--ordinal must be 1 through ${SECTION_LENGTH[section]}`);
    if (typeof versionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(versionId)) {
      throw new Error('--version must be a question version id');
    }
    return Object.freeze({ kind, code, section, ordinal: at, versionId, actor });
  }
  if (kind === 'withdraw' && (typeof reason !== 'string' || reason.trim().length < 3)) throw new Error('--reason is required to withdraw');
  return Object.freeze({ kind, code, section, ...(kind === 'withdraw' ? { reason: reason.trim() } : {}), actor });
}

export const paperActionConfirmation = (action) =>
  [action.kind.toUpperCase(), action.code, action.section, ...(action.kind === 'fill' ? [String(action.ordinal)] : [])].join(' ');

const FULL_TEST_ACTIONS = Object.freeze(['full-add', 'full-remove']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * The open hand-picked full tests (ADR-019), each with its paper per section. `missing` names the sections whose paper is
 * not published at the moment; students do not see the full test until it is.
 */
export async function readFullTests(client) {
  const { rows } = await client.query(`
    SELECT t.id, t.name, t.created_at AS "createdAt",
           jsonb_object_agg(x.section, jsonb_build_object('code', p.code, 'name', p.name)) AS papers,
           COALESCE(jsonb_agg(x.section ORDER BY x.ord) FILTER (WHERE o.id IS NULL), '[]'::jsonb) AS missing
      FROM tsa.original_paper_current_full_tests t
      CROSS JOIN LATERAL (VALUES (1, 'MATH', t.math_paper_id), (2, 'READING', t.reading_paper_id),
                                 (3, 'SCIENCE', t.science_paper_id)) AS x(ord, section, paper_id)
      JOIN tsa.original_papers p ON p.id = x.paper_id
      LEFT JOIN tsa.original_paper_current_offerings o ON o.paper_id = x.paper_id AND o.section = x.section
     GROUP BY t.id, t.name, t.created_at
     ORDER BY t.name, t.id`);
  return rows.map((row) => ({ ...row, createdAt: new Date(row.createdAt).toISOString() }));
}

/** Check an owner action on the hand-picked full tests: add one from three papers, or withdraw one. */
export function parseFullTestAction({ kind, name = null, math = null, reading = null, science = null, id = null, reason = null, actor } = {}) {
  if (!FULL_TEST_ACTIONS.includes(kind)) throw new Error(`Unknown full-test action ${kind}`);
  if (typeof actor !== 'string' || !actor.trim()) throw new Error('An actor is required');
  if (kind === 'full-remove') {
    if (typeof id !== 'string' || !UUID.test(id)) throw new Error('--test must be a full test id');
    if (typeof reason !== 'string' || reason.trim().length < 3) throw new Error('--reason is required to withdraw');
    return Object.freeze({ kind, id, reason: reason.trim(), actor });
  }
  const clean = text(name, 3, 200, '--name');
  for (const [option, code] of [['--math', math], ['--reading', reading], ['--science', science]]) {
    if (typeof code !== 'string' || !CODE.test(code)) throw new Error(`${option} must be a paper code`);
  }
  return Object.freeze({ kind, name: clean, math, reading, science, actor });
}

export const fullTestConfirmation = (action) => action.kind === 'full-add'
  ? `FULL-ADD ${digestOf([action.name, action.math, action.reading, action.science])}` : `FULL-REMOVE ${action.id}`;

/** Run a checked full-test action through the database functions, which refuse unpublished papers and repeats. */
export async function runFullTestAction(client, action) {
  if (action.kind === 'full-remove') {
    await client.query('SELECT tsa_private.original_paper_full_test_withdraw($1, $2, $3)', [action.id, action.reason, action.actor]);
    return { fullTestId: action.id };
  }
  const ids = [];
  for (const code of [action.math, action.reading, action.science]) {
    const paper = (await client.query('SELECT id FROM tsa.original_papers WHERE code = $1', [code])).rows[0];
    if (!paper) throw new Error(`No paper ${code} is registered`);
    ids.push(paper.id);
  }
  const { rows } = await client.query('SELECT tsa_private.original_paper_full_test_add($1, $2, $3, $4, $5) AS id', [action.name, ...ids, action.actor]);
  return { fullTestId: rows[0].id };
}

/** Run a checked action through the database functions, which refuse unready versions, gaps and repeated questions. */
export async function runPaperAction(client, action) {
  const paper = (await client.query('SELECT id FROM tsa.original_papers WHERE code = $1', [action.code])).rows[0];
  if (!paper) throw new Error(`No paper ${action.code} is registered`);
  if (action.kind === 'fill') {
    await client.query('SELECT tsa_private.original_paper_fill($1, $2, $3, $4, $5)',
      [paper.id, action.section, action.ordinal, action.versionId, action.actor]);
    return { paperId: paper.id };
  }
  if (action.kind === 'publish') {
    const offeringId = (await client.query('SELECT tsa_private.original_paper_publish($1, $2, $3) AS id',
      [paper.id, action.section, action.actor])).rows[0].id;
    return { paperId: paper.id, offeringId };
  }
  const current = (await client.query('SELECT id FROM tsa.original_paper_current_offerings WHERE paper_id = $1 AND section = $2',
    [paper.id, action.section])).rows[0];
  if (!current) throw new Error(`${action.code} ${action.section} is not published`);
  await client.query('SELECT tsa_private.original_paper_withdraw($1, $2, $3)', [current.id, action.reason, action.actor]);
  return { paperId: paper.id, offeringId: current.id };
}
