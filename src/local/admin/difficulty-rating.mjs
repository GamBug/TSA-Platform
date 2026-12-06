// Difficulty decision engine (rubric difficulty-rubric/1, decision difficulty-ensemble/1). Pure functions only: the
// rater prompt, the tolerant reply parser, the feature rule, the two-rater decision table, gold-set selection and the
// agreement statistics. Nothing here reads the Bank, runs an agent or writes a file.
import { createHash } from 'node:crypto';

export const RUBRIC_VERSION = 'difficulty-rubric/1';
export const ENSEMBLE_VERSION = 'difficulty-ensemble/1';
export const RATING_KIND = 'DIFFICULTY_RATING';
export const LEVELS = Object.freeze(['M1', 'M2', 'M3']);
/** How each level is stored with a question (the Bank's difficulty words). */
export const STORED_LEVEL = Object.freeze({ M1: 'EASY', M2: 'MEDIUM', M3: 'HARD' });
export const LEVEL_OF_STORED = Object.freeze({ EASY: 'M1', MEDIUM: 'M2', HARD: 'M3' });
export const TRANSFORMATIONS = Object.freeze(['NONE', 'PARAPHRASE', 'INFERENCE', 'SYNTHESIS', 'EVALUATION']);
export const FAMILIARITY = Object.freeze(['ROUTINE', 'VARIATION', 'NON_ROUTINE']);
export const CONFIDENCES = Object.freeze(['HIGH', 'MEDIUM']);
/** Standalone questions rated together in one run; a passage set is always one run. */
export const STANDALONE_PER_RUN = 15;

const index = (level) => LEVELS.indexOf(level);

/**
 * The level the observable features give (this project's operational definition, not HUST's):
 * M1 when steps <= 1, sources <= 1, transformation NONE or PARAPHRASE and familiarity ROUTINE;
 * M3 when steps >= 4, or SYNTHESIS/EVALUATION with sources >= 2, or NON_ROUTINE with steps >= 3; else M2.
 */
export function levelFromFeatures({ steps, sources, transformation, familiarity }) {
  if (steps >= 4 || (['SYNTHESIS', 'EVALUATION'].includes(transformation) && sources >= 2)
      || (familiarity === 'NON_ROUTINE' && steps >= 3)) return 'M3';
  if (steps <= 1 && sources <= 1 && ['NONE', 'PARAPHRASE'].includes(transformation) && familiarity === 'ROUTINE') return 'M1';
  return 'M2';
}

const isInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

/** One rater entry, checked field by field; null when any field is missing or out of range (never guessed). */
export function checkRating(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const { steps, sources, transformation, familiarity, lures, seconds, reason, level } = entry;
  if (!isInt(steps, 0, 30) || !isInt(sources, 0, 20) || !TRANSFORMATIONS.includes(transformation) || !FAMILIARITY.includes(familiarity)
      || !isInt(lures, 0, 10) || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 1 || seconds > 3600
      || typeof reason !== 'string' || !reason.trim() || !LEVELS.includes(level)) return null;
  return { steps, sources, transformation, familiarity, lures, seconds: Math.round(seconds), reason: reason.trim().slice(0, 600), level };
}

function jsonCandidates(text) {
  const found = [];
  for (const match of String(text).matchAll(/```(?:json)?\s*([\s\S]*?)```/g)) found.push(match[1]);
  const source = String(text);
  for (const [open, close] of [['{', '}'], ['[', ']']]) {
    const start = source.indexOf(open), end = source.lastIndexOf(close);
    if (start !== -1 && end > start) found.push(source.slice(start, end + 1));
  }
  return found;
}

/**
 * Read a rater's reply. Returns { ratings: Map(id -> rating), missing: [ids], invalid: [ids] }. An entry that is absent,
 * malformed, repeated or names an unknown id is never turned into a rating: a missing entry means "no rating".
 */
export function parseRatings(text, expectedIds) {
  const expected = new Set(expectedIds);
  let entries = null;
  for (const candidate of jsonCandidates(text)) {
    try {
      const value = JSON.parse(candidate);
      const list = Array.isArray(value) ? value : Array.isArray(value?.ratings) ? value.ratings : null;
      if (list) { entries = list; break; }
    } catch { /* try the next candidate */ }
  }
  const ratings = new Map(), invalid = new Set(), seen = new Set();
  for (const entry of entries ?? []) {
    const id = typeof entry?.id === 'string' ? entry.id.trim() : null;
    if (!id || !expected.has(id)) continue;
    if (seen.has(id)) { ratings.delete(id); invalid.add(id); continue; }
    seen.add(id);
    const rating = checkRating(entry);
    if (rating) ratings.set(id, rating); else invalid.add(id);
  }
  const missing = [...expected].filter((id) => !ratings.has(id) && !invalid.has(id));
  return { ratings, missing, invalid: [...invalid] };
}

/**
 * The prompt for one rating run. `items` are rater views ({ id, section, type, prompt, options?, ..., key, explanation });
 * `passage` is the shared text of a passage set; `peers` (third rating only) maps an item id to the two earlier ratings with their reasons.
 */
export function raterPrompt({ instructions, items, passage = null, peers = null }) {
  const parts = [instructions.trim(), '', `Rubric version: ${RUBRIC_VERSION}. Rate every item below; return one entry per id.`];
  if (passage) parts.push('', '## Shared passage (every item below belongs to it)', '', passage);
  if (peers) {
    parts.push('', 'Two earlier raters disagreed by one level on these items. Their features and reasons are shown under "earlierRatings".',
      'Judge the question yourself; do not average them.');
  }
  const shown = items.map((item) => (peers?.get(item.id) ? { ...item, earlierRatings: peers.get(item.id) } : item));
  parts.push('', '## Items (JSON)', '', JSON.stringify(shown, null, 1));
  return parts.join('\n');
}

/**
 * Decide one question from its ratings ({ level, steps, sources, transformation, familiarity, ... } in rating order:
 * rater A, rater B, then an optional third). Returns one of
 *   { status: 'PENDING' }                         fewer than two ratings
 *   { status: 'NEEDS_THIRD' }                     adjacent levels, no third rating yet
 *   { status: 'NEEDS_OWNER', why }                EASY against HARD, or no majority after the third rating
 *   { status: 'DECIDED', level, confidence }     level M1-M3, confidence HIGH or MEDIUM
 * A question that depends on a figure was rated from text only, so its confidence is capped at MEDIUM.
 */
export function decide(ratings, { figure = false } = {}) {
  if (!Array.isArray(ratings) || ratings.length < 2) return { status: 'PENDING' };
  const [a, b, c] = ratings;
  const cap = (confidence) => (figure ? 'MEDIUM' : confidence);
  const gap = Math.abs(index(a.level) - index(b.level));
  if (gap === 0) {
    const followsRule = [a, b].every((rating) => levelFromFeatures(rating) === rating.level);
    return { status: 'DECIDED', level: a.level, confidence: cap(followsRule ? 'HIGH' : 'MEDIUM') };
  }
  if (gap === 2) return { status: 'NEEDS_OWNER', why: 'EASY_AGAINST_HARD' };
  if (!c) return { status: 'NEEDS_THIRD' };
  if (c.level === a.level || c.level === b.level) return { status: 'DECIDED', level: c.level, confidence: 'MEDIUM' };
  return { status: 'NEEDS_OWNER', why: 'NO_MAJORITY' };
}

/** What a rater reads about one new studio question (exchange format): text, options or fields, key, explanation. Pure. */
export function exchangeRaterView(question, section, render) {
  const config = question?.response_config ?? {};
  const view = { section, type: question?.question_type, prompt: render(question?.content_blocks ?? []) };
  if (Array.isArray(question?.options)) view.options = question.options.map((option) => ({ id: option.option_id, text: render(option.content_blocks ?? []) }));
  if (Array.isArray(config.statements)) view.statements = config.statements.map((statement) => ({ id: statement.statement_id, text: render(statement.content_blocks ?? []) }));
  if (config.label) view.label = config.label;
  if (Array.isArray(config.fields)) view.fields = config.fields.map((field) => ({ id: field.field_id, label: field.label }));
  if (Array.isArray(config.rows)) view.rows = config.rows.map((row) => ({ id: row.row_id, label: row.label }));
  if (Array.isArray(config.targets)) view.targets = config.targets.map((target) => ({ id: target.target_id, label: target.label }));
  view.key = question?.answer ?? null;
  view.explanation = render(question?.explanation ?? []);
  return view;
}

/** Effective difficulty: the latest rating, else the author's target, else unrated. Pure. */
export function effectiveDifficulty(rating, target) {
  if (rating?.level) return { level: rating.level, source: rating.decidedBy === 'owner' ? 'OWNER' : 'AI', confidence: rating.confidence ?? null };
  if (target) return { level: target, source: 'AUTHOR', confidence: null };
  return { level: null, source: null, confidence: null };
}

/** 3x3 counts, rows = reference level, columns = compared level. Pairs are [reference, compared] in M1-M3. */
export function confusion(pairs) {
  const matrix = LEVELS.map(() => LEVELS.map(() => 0));
  for (const [reference, compared] of pairs) {
    if (index(reference) < 0 || index(compared) < 0) throw new TypeError('Levels must be M1, M2 or M3');
    matrix[index(reference)][index(compared)] += 1;
  }
  return matrix;
}

/** Quadratic-weighted Cohen's kappa over [reference, compared] pairs; null when it is undefined (no spread). */
export function weightedKappa(pairs) {
  const k = LEVELS.length, n = pairs.length;
  if (!n) return null;
  const observed = confusion(pairs);
  const rows = observed.map((row) => row.reduce((sum, value) => sum + value, 0));
  const columns = LEVELS.map((_, j) => observed.reduce((sum, row) => sum + row[j], 0));
  let disagreement = 0, chance = 0;
  for (let i = 0; i < k; i += 1) {
    for (let j = 0; j < k; j += 1) {
      const weight = ((i - j) ** 2) / ((k - 1) ** 2);
      disagreement += weight * observed[i][j] / n;
      chance += weight * (rows[i] * columns[j]) / (n * n);
    }
  }
  return chance === 0 ? null : 1 - disagreement / chance;
}

const rank = (salt, id) => createHash('sha256').update(`${salt}|${id}`).digest('hex');

/**
 * Pick gold candidates: `perSection` per section in a stable hashed order. Each question type gets a share in
 * proportion to its stock (at least one when it exists); inside a type the author's targets take turns; at most one
 * question per passage; questions that need a figure are used only when text-complete ones run out (raters and the
 * owner's sheet show text only). Questions are { versionId, section, type, target, stimulusVersionId, figure }.
 */
export function selectGold(questions, { perSection = 15, salt = 'difficulty-gold/1' } = {}) {
  const chosen = [];
  const ordered = (list) => [...list].sort((x, y) => rank(salt, x.versionId).localeCompare(rank(salt, y.versionId)));
  for (const section of [...new Set(questions.map((question) => question.section))].sort()) {
    const all = questions.filter((item) => item.section === section);
    const textOnly = all.filter((item) => !item.figure);
    const pool = textOnly.length >= perSection ? textOnly : all;
    const types = [...new Set(pool.map((item) => item.type))].sort();
    const total = Math.min(perSection, pool.length);
    // Largest-remainder shares with a floor of one per type.
    const shares = new Map(types.map((type) => [type, Math.min(1, total)]));
    let left = total - [...shares.values()].reduce((sum, value) => sum + value, 0);
    const exact = types.map((type) => ({ type, value: left * pool.filter((item) => item.type === type).length / pool.length }));
    for (const { type, value } of exact) shares.set(type, shares.get(type) + Math.floor(value));
    left = total - [...shares.values()].reduce((sum, value) => sum + value, 0);
    for (const { type } of [...exact].sort((x, y) => (y.value % 1) - (x.value % 1) || x.type.localeCompare(y.type)).slice(0, Math.max(0, left))) shares.set(type, shares.get(type) + 1);
    const passages = new Set(), picked = [];
    const take = (question) => {
      if (picked.includes(question) || (question.stimulusVersionId && passages.has(question.stimulusVersionId))) return false;
      if (question.stimulusVersionId) passages.add(question.stimulusVersionId);
      picked.push(question);
      return true;
    };
    for (const type of types) {
      const byTarget = new Map();
      for (const question of ordered(pool.filter((item) => item.type === type))) {
        const key = question.target ?? 'NONE';
        if (!byTarget.has(key)) byTarget.set(key, []);
        byTarget.get(key).push(question);
      }
      const queues = [...byTarget.keys()].sort().map((key) => byTarget.get(key));
      let taken = 0;
      while (taken < shares.get(type) && queues.some((queue) => queue.length)) {
        for (const queue of queues) {
          if (taken >= shares.get(type)) break;
          while (queue.length) { if (take(queue.shift())) { taken += 1; break; } }
        }
      }
    }
    // A type that ran short (passage limit) leaves room that any remaining question fills, text-complete ones first.
    for (const question of [...ordered(textOnly), ...ordered(all)]) { if (picked.length >= total) break; take(question); }
    chosen.push(...picked);
  }
  return chosen;
}

/**
 * Group exported questions into rating runs: one run per passage, standalone questions `perRun` at a time, each
 * section on its own. Returns [{ key, questions }]; the key is stable for the same questions.
 */
export function planRuns(questions, { perRun = STANDALONE_PER_RUN } = {}) {
  const runs = [], passages = new Map(), standalone = new Map();
  for (const question of questions) {
    if (question.stimulusVersionId) {
      if (!passages.has(question.stimulusVersionId)) passages.set(question.stimulusVersionId, []);
      passages.get(question.stimulusVersionId).push(question);
    } else {
      if (!standalone.has(question.section)) standalone.set(question.section, []);
      standalone.get(question.section).push(question);
    }
  }
  for (const [stimulus, group] of passages) runs.push({ key: `passage:${stimulus}`, questions: group });
  for (const [section, group] of standalone) {
    for (let start = 0; start < group.length; start += perRun) runs.push({ key: `${section}:${start / perRun}`, questions: group.slice(start, start + perRun) });
  }
  return runs;
}
