// Difficulty ratings stored with the question (ADR-010, decision D3): an append-only validation record of kind
// DIFFICULTY_RATING bound to the version's content hash. A rating row is always written with outcome PASS, because the
// publication gate refuses any version that has a validation run with another outcome; an undecided rating is never
// written. The latest row of a version wins.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { CONFIDENCES, ENSEMBLE_VERSION, LEVEL_OF_STORED, LEVELS, RATING_KIND, RUBRIC_VERSION } from './admin/difficulty-rating.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const STORED = Object.freeze(Object.keys(LEVEL_OF_STORED));

/** The evidence document of one rating row, checked. Pure. */
export function ratingEvidence({ level, confidence, raters = [], decidedBy, rubricVersion = RUBRIC_VERSION, note = null }) {
  if (!STORED.includes(level)) throw new TypeError('level must be EASY, MEDIUM or HARD');
  if (!['ensemble', 'adjudicator', 'owner'].includes(decidedBy)) throw new TypeError('Unknown difficulty decision source');
  if (decidedBy === 'adjudicator' && (confidence !== 'MEDIUM' || !Array.isArray(raters)
      || !raters.some((rater) => rater.role === 'C' && rater.rater?.trim() && rater.reason?.trim() && rater.level === LEVEL_OF_STORED[level]))) {
    throw new TypeError('AI adjudication requires the deciding model, its matching level, rationale and MEDIUM confidence');
  }
  if (decidedBy === 'ensemble' && !CONFIDENCES.includes(confidence)) throw new TypeError('An ensemble rating needs confidence HIGH or MEDIUM');
  if (decidedBy === 'owner' && confidence !== 'OWNER') throw new TypeError('An owner decision has confidence OWNER');
  if (decidedBy === 'ensemble' && (!Array.isArray(raters) || raters.length < 2)) throw new TypeError('An ensemble rating names at least two raters');
  return { level, confidence, rubricVersion, decidedBy, raters, ...(note ? { note: String(note).slice(0, 500) } : {}) };
}

/** Append one rating row for a version (in the caller's transaction). Resolves the new row id. */
export async function appendDifficultyRating(client, { versionId, contentHash, actor, ...decision }) {
  if (!UUID.test(versionId ?? '')) throw new TypeError('versionId must be a UUID');
  if (typeof actor !== 'string' || !actor.trim()) throw new TypeError('actor is required');
  const evidence = ratingEvidence(decision);
  const id = randomUUID();
  await client.query(`INSERT INTO tsa.validation_runs (id, question_version_id, input_hash, validator_version, kind, outcome, evidence, actor)
    VALUES ($1, $2, $3, $4, $5, 'PASS', $6::jsonb, $7)`, [id, versionId, contentHash, ENSEMBLE_VERSION, RATING_KIND, JSON.stringify(evidence), actor]);
  return id;
}

/**
 * The latest rating of each version (optionally only the listed ones), keyed by version id. Only rows bound to the
 * version's own content hash count, so a corrected question (a new version) starts unrated.
 */
export async function readLatestRatings(client, versionIds = null) {
  const result = await client.query(`SELECT DISTINCT ON (r.question_version_id) r.question_version_id AS id, r.evidence, r.created_at
      FROM tsa.validation_runs r JOIN tsa.question_versions v ON v.id = r.question_version_id AND v.content_hash = r.input_hash
     WHERE r.kind = $1 AND r.validator_version = $2 AND r.outcome = 'PASS' AND ($3::uuid[] IS NULL OR r.question_version_id = ANY($3::uuid[]))
     ORDER BY r.question_version_id, r.created_at DESC, r.id DESC`, [RATING_KIND, ENSEMBLE_VERSION, versionIds]);
  return new Map(result.rows.map((row) => [row.id, Object.freeze({ ...row.evidence,
    at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at) })]));
}

/**
 * Gold questions whose rating the admin page must not show yet: all of them while any gold label is missing, so the
 * owner labels blind (gold.json and gold-labels.csv in the ratings folder). No gold file: nothing is hidden.
 */
export async function goldRatingsToHide(directory) {
  const gold = await readFile(path.join(directory, 'gold.json'), 'utf8').then(JSON.parse, () => null);
  if (!Array.isArray(gold?.items)) return new Set();
  const labels = await readFile(path.join(directory, 'gold-labels.csv'), 'utf8').catch(() => '');
  const labelled = new Set(labels.split(/\r?\n/).slice(1).map((line) => line.split(',').map((cell) => cell.trim()))
    .filter((cells) => LEVELS.includes((cells[3] ?? '').toUpperCase())).map((cells) => cells[0]));
  return gold.items.every((item) => labelled.has(item.gold)) ? new Set() : new Set(gold.items.map((item) => item.versionId));
}
