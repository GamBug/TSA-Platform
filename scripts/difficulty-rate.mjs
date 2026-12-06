// Owner command: AI difficulty ratings for the served questions (rubric difficulty-rubric/1, ADR-010).
//   npm run bank:rate-difficulty -- export [--gold]           served questions (with key and explanation) into the out folder;
//                                                              --gold also writes the 45 gold candidates for the owner to label
//   npm run bank:rate-difficulty -- rate [--section MATH] [--limit 30] [--gold] [--raters claude:sonnet:medium,codex::medium]
//                                         [--third claude:opus:medium]   runs the raters; no Bank; resumable
//   npm run bank:rate-difficulty -- agreement                 gold labels against each rater and the ensemble (numbers only)
//   npm run bank:rate-difficulty -- apply [--confirm "APPLY N RATINGS"]   dry run, or backup then insert the decided ratings
//   npm run bank:rate-difficulty -- set --version <uuid> --level M1|M2|M3 [--confirm "SET M2 1a2b3c4d"]   owner decision
// The Bank is TRACK_B_DATA_DIRECTORY or .local/track-b; it is opened only by export, apply and set, and closed at once.
// The out folder (--out-dir, default .local/difficulty-ratings) is private: it holds question text and keys.
import { appendFile, chmod, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { backupLocalDatabase } from '../src/local/database-backup.mjs';
import { startPersistentPostgres } from '../src/local/postgres.mjs';
import { findPracticePool } from '../src/local/practice-pool.mjs';
import { planDemoOfferings, readStock } from '../src/local/uni-demo-seed.mjs';
import { appendDifficultyRating, readLatestRatings } from '../src/local/difficulty-store.mjs';
import { imageIds } from '../src/local/admin/admin-bank.mjs';
import { explainFailure, runAgentTask } from '../src/local/admin/ai-agents.mjs';
import {
  confusion, decide, LEVEL_OF_STORED, LEVELS, levelFromFeatures, parseRatings, planRuns, raterPrompt, RUBRIC_VERSION,
  selectGold, STORED_LEVEL, weightedKappa,
} from '../src/local/admin/difficulty-rating.mjs';
import { withTransaction } from '../src/modules/database/pool.mjs';
import { render } from '../tools/answer-verification/verification-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_RATERS = 'claude:sonnet:medium,codex::medium';
export const DEFAULT_THIRD = 'claude:opus:medium';
const RUN_TIMEOUT_MS = 10 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const say = (line) => process.stdout.write(`${line}\n`);

const files = (outDir) => ({
  questions: path.join(outDir, 'questions.jsonl'), ratings: path.join(outDir, 'ratings.jsonl'), gold: path.join(outDir, 'gold.json'),
  goldSheet: path.join(outDir, 'gold-candidates.md'), labels: path.join(outDir, 'gold-labels.csv'), unresolved: path.join(outDir, 'unresolved.txt'),
});

const readJsonl = async (file) => (await readFile(file, 'utf8').catch((error) => (error.code === 'ENOENT' ? '' : Promise.reject(error))))
  .split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));

async function privateWrite(file, text) {
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, text, { mode: 0o600 });
  await rename(temporary, file);
  await chmod(file, 0o600);
}

/** Parse "provider:model:effort" (model and effort may be empty). Pure. */
export function parseRater(spec) {
  const [provider, model = '', effort = ''] = String(spec).split(':');
  // Subscription CLIs and the owner's own endpoint only: the paid OpenAI API is never a rater (no paid LLM calls).
  if (!['claude', 'codex', 'agy', 'endpoint'].includes(provider)) throw new TypeError(`Unknown rater ${spec}: use claude, codex, agy or endpoint`);
  return { spec: String(spec), provider, model: model || null, effort: effort || null };
}

// ------------------------------------------------------------------ export

/** What a rater reads about one question: text, options and response shape, key and explanation. Pure. */
export function raterView(row) {
  const interaction = row.interaction ?? {};
  const view = { section: row.section, type: interaction.type, prompt: render(row.content) };
  switch (interaction.type) {
    case 'SINGLE_CHOICE': case 'MULTIPLE_CHOICE':
      view.options = interaction.options.map((option) => ({ id: option.id, text: render(option.content) })); break;
    case 'TRUE_FALSE_GROUP':
      view.statements = interaction.statements.map((statement) => ({ id: statement.id, text: render(statement.content) })); break;
    case 'NUMERIC_RESPONSE': view.label = interaction.label ?? null; break;
    case 'CLOZE': view.fields = interaction.fields.map((field) => ({ id: field.id, label: field.label })); break;
    case 'MATCHING':
      view.rows = interaction.rows.map((item) => ({ id: item.id, label: item.label }));
      view.targets = interaction.targets.map((item) => ({ id: item.id, label: item.label })); break;
    default: break;
  }
  const { type: _type, ...key } = row.answer_key ?? {};
  view.key = key;
  view.explanation = render(row.explanation);
  return view;
}

/** One exported question. Pure. */
export function exportRecord(row, fullTestTaxonomyId) {
  const figure = imageIds(row.content, row.interaction, row.passage, row.explanation).length > 0;
  return {
    versionId: row.id, contentHash: row.content_hash, section: row.section, type: row.interaction?.type ?? 'UNKNOWN',
    schemaVersion: row.schema_version, target: row.difficulty?.target ?? null, taxonomyVersionId: row.taxonomy_version_id,
    stimulusVersionId: row.stimulus_version_id ?? null, passage: row.passage ? render(row.passage) : null, figure,
    fullTestPool: fullTestTaxonomyId !== null && row.taxonomy_version_id === fullTestTaxonomyId, view: raterView(row),
  };
}

async function readServed(pool) {
  return withTransaction(pool, async (client) => {
    await client.query("SELECT set_config('tsa.enable_numeric_practice','true',true), set_config('tsa.enable_cloze_matching','true',true)");
    const { versions, bundles } = await readStock(client);
    const practice = await findPracticePool(client);
    const plan = planDemoOfferings({ versions, bundles, practicePoolTaxonomyIds: practice ? [practice] : [] });
    const rows = (await client.query(`SELECT v.id, v.content_hash, v.section::text AS section, v.schema_version, v.interaction, v.content,
        v.difficulty, v.taxonomy_version_id, v.stimulus_version_id, s.answer_key, s.explanation, sv.content AS passage
        FROM tsa.question_versions v JOIN tsa.questions q ON q.eligible_version_id = v.id
        JOIN tsa_private.question_secrets s ON s.question_version_id = v.id
        LEFT JOIN tsa.stimulus_versions sv ON sv.id = v.stimulus_version_id
       WHERE tsa.bank_question_selection_allowed(v.id) ORDER BY v.section, v.id`)).rows;
    return { rows, fullTestTaxonomyId: plan.fullSimulation.taxonomyVersionId ?? null };
  });
}

function keyText(view) {
  const key = view.key ?? {};
  if (key.optionId) return key.optionId;
  if (key.optionIds) return key.optionIds.join(', ');
  if (key.values && view.type === 'TRUE_FALSE_GROUP') return Object.entries(key.values).map(([id, value]) => `${id}: ${value ? "Đúng" : "Sai"}`).join('; ');
  if (key.value !== undefined) return String(key.value);
  if (key.acceptedValues) return Object.entries(key.acceptedValues).map(([id, values]) => `${id}: ${values.join(" / ")}`).join('; ');
  if (key.answers) return Object.entries(key.answers).map(([row, target]) => `${row} → ${target}`).join('; ');
  return JSON.stringify(key);
}

/** The owner's labelling sheet (Markdown, private). Pure. */
export function goldSheet(gold, byId) {
  const lines = ['# Gold set: label each question M1, M2 or M3', '',
    'Write your label in gold-labels.csv (column "label") before you look at any AI rating. About 30 minutes.', '',
    'Judge how hard the question is for a strong grade-12 student under exam time, using the levels below.', '',
    '| Level | Meaning |', '|---|---|',
    '| M1 | One step, one place in the text or data, the answer is stated or only reworded, a routine task |',
    '| M3 | Four or more steps; or two or more places combined into a conclusion none of them states, or judged against a criterion (best fit, strongest argument, flaw); or an unfamiliar task of three or more steps |',
    '| M2 | Everything in between |', ''];
  for (const entry of gold) {
    const record = byId.get(entry.versionId), view = record.view;
    lines.push(`## ${entry.gold} · ${record.section} · ${record.type}${record.figure ? " · has a figure" : ""}`, '');
    if (record.passage) lines.push('**Passage**', '', record.passage, '');
    lines.push('**Question**', '', view.prompt, '');
    for (const option of view.options ?? []) lines.push(`- (${option.id}) ${option.text}`);
    for (const statement of view.statements ?? []) lines.push(`- [${statement.id}] ${statement.text}`);
    for (const field of view.fields ?? []) lines.push(`- field ${field.id}: ${field.label}`);
    if (view.rows) lines.push(`- rows: ${view.rows.map((row) => `${row.id} ${row.label}`).join("; ")}`, `- targets: ${view.targets.map((target) => `${target.id} ${target.label}`).join("; ")}`);
    lines.push('', `**Key:** ${keyText(view)}`, '', `**Explanation:** ${view.explanation || "(none)"}`, '', '---', '');
  }
  return lines.join('\n');
}

export async function runExport({ dataDirectory, outDir, gold = false, log = say }) {
  await mkdir(outDir, { recursive: true, mode: 0o700 });
  const database = await startPersistentPostgres(dataDirectory);
  let served;
  try { served = await readServed(database.ownerPool); } finally { await database.stop(); }
  const records = served.rows.map((row) => exportRecord(row, served.fullTestTaxonomyId));
  const target = files(outDir);
  await privateWrite(target.questions, records.map((record) => JSON.stringify(record)).join('\n') + '\n');
  const pool = records.filter((record) => record.fullTestPool).length;
  log(`Exported ${records.length} served question(s) to ${target.questions} (full-test pool ${pool}). The Bank is closed again.`);
  if (gold) {
    const existing = await readFile(target.gold, 'utf8').catch(() => null);
    if (existing) { log(`Gold candidates already exist (${target.gold}); left unchanged so labels stay valid.`); return { records }; }
    const picked = selectGold(records, { perSection: 15 }).map((record, position) => ({
      gold: `G${String(position + 1).padStart(2, "0")}`, versionId: record.versionId, contentHash: record.contentHash, section: record.section, type: record.type }));
    const byId = new Map(records.map((record) => [record.versionId, record]));
    await privateWrite(target.gold, JSON.stringify({ format: 'difficulty-gold/1', createdAt: new Date().toISOString(), items: picked }, null, 2) + '\n');
    await privateWrite(target.goldSheet, goldSheet(picked, byId));
    await privateWrite(target.labels, ['gold,section,type,label', ...picked.map((entry) => `${entry.gold},${entry.section},${entry.type},`)].join('\n') + '\n');
    log(`Wrote ${picked.length} gold candidates: read ${target.goldSheet}, label in ${target.labels}.`);
  }
  return { records };
}

// ------------------------------------------------------------------ rate

/** Ratings by version, content hash and role (the latest line wins). Pure. */
export function indexRatings(lines) {
  const byVersion = new Map();
  for (const line of lines) {
    const key = `${line.versionId}|${line.contentHash}`;
    if (!byVersion.has(key)) byVersion.set(key, {});
    byVersion.get(key)[line.role] = line;
  }
  return byVersion;
}

/** The decision for one exported question from its rating lines. Pure. */
export function decisionFor(record, indexed) {
  const roles = indexed.get(`${record.versionId}|${record.contentHash}`) ?? {};
  const ordered = ['A', 'B', 'C'].map((role) => roles[role]).filter(Boolean);
  return { roles, decision: ordered.length >= 2 && roles.A && roles.B ? decide(ordered, { figure: record.figure }) : { status: 'PENDING' } };
}

async function oneRun({ rater, run, instructions, peers, env, runAgent }) {
  const ids = run.questions.map((_, position) => `Q${position + 1}`);
  const items = run.questions.map((record, position) => ({ id: ids[position], ...record.view,
    ...(record.figure ? { figureNote: 'This question shows a figure that you cannot see; rate from the text.' } : {}) }));
  const peerMap = peers ? new Map(run.questions.map((record, position) => [ids[position], peers.get(record.versionId)])) : null;
  const prompt = raterPrompt({ instructions, items, passage: run.questions[0].passage, peers: peerMap });
  const directory = await mkdtemp(path.join(os.tmpdir(), 'tsa-difficulty-rater-'));
  try {
    const answer = await runAgent({ provider: rater.provider, model: rater.model, effort: rater.effort, prompt, directory, web: false,
      figures: false, env, timeoutMs: RUN_TIMEOUT_MS });
    if (!answer.ok) return { error: answer.error };
    const parsed = parseRatings(answer.text, ids);
    return { parsed, ids };
  } finally { await rm(directory, { recursive: true, force: true }); }
}

/**
 * Rate the exported questions. Raters A and B rate every question; a third rater rates only adjacent disagreements.
 * Two runs at a time; each finished run is appended to ratings.jsonl, so a stopped job resumes where it stopped.
 */
export async function runRate({ outDir, section = null, limit = null, gold = false, raters = DEFAULT_RATERS, third = DEFAULT_THIRD,
  concurrency = 2, env = process.env, runAgent = runAgentTask, log = say }) {
  const target = files(outDir);
  const [first, second] = raters.split(',').map(parseRater);
  if (!first || !second) throw new TypeError('--raters needs two raters');
  // Agreement counts as evidence only between independent model families.
  if (first.provider === second.provider) throw new TypeError('--raters needs two different providers (independent model families)');
  const thirdRater = parseRater(third);
  const instructions = await readFile(path.join(ROOT, 'docs', 'guides', 'ai-studio', 'RATER.md'), 'utf8');
  let records = await readJsonl(target.questions);
  if (!records.length) throw new Error('No export found: run the export first.');
  if (gold) {
    const goldIds = new Set(JSON.parse(await readFile(target.gold, 'utf8')).items.map((item) => item.versionId));
    records = records.filter((record) => goldIds.has(record.versionId));
  }
  if (section) records = records.filter((record) => record.section === section);
  // The full-test pool first, then the rest; within each, the export order.
  records = [...records.filter((record) => record.fullTestPool), ...records.filter((record) => !record.fullTestPool)];
  if (limit !== null) records = records.slice(0, limit);
  const lines = await readJsonl(target.ratings);
  // A ratings file belongs to one rater configuration: resuming with other raters would mix their results.
  const configured = { A: first.spec, B: second.spec, C: thirdRater.spec };
  for (const line of lines) {
    if (line.rater !== configured[line.role] || line.rubricVersion !== RUBRIC_VERSION) {
      throw new Error(`${target.ratings} holds ${line.role} ratings by ${line.rater} (${line.rubricVersion}); this run uses ${configured[line.role]} (${RUBRIC_VERSION}). Use the same raters, or a fresh --out-dir.`);
    }
  }
  const stopped = new Set();
  const counts = { runs: 0, rated: 0, missing: 0, failed: 0 };

  const append = async (record, role, rater, rating) => {
    const line = { versionId: record.versionId, contentHash: record.contentHash, role, rater: rater.spec, rubricVersion: RUBRIC_VERSION,
      ...rating, featureLevel: levelFromFeatures(rating), at: new Date().toISOString() };
    lines.push(line);
    await appendFile(target.ratings, JSON.stringify(line) + '\n', { mode: 0o600 });
  };

  async function pass(role, rater, runs, peers = null, workers = concurrency) {
    const queue = [...runs];
    const worker = async () => {
      while (queue.length && !stopped.has(rater.spec)) {
        const run = queue.shift();
        const result = await oneRun({ rater, run, instructions, peers, env, runAgent });
        counts.runs += 1;
        if (result.error) {
          counts.failed += 1;
          log(`${role} ${rater.spec} ${run.key}: ${result.error.message}`);
          if (['LIMIT', 'SIGNED_OUT', 'NOT_INSTALLED'].includes(result.error.kind)) stopped.add(rater.spec);
          continue;
        }
        for (const [position, record] of run.questions.entries()) {
          const rating = result.parsed.ratings.get(result.ids[position]);
          if (rating) { await append(record, role, rater, rating); counts.rated += 1; } else counts.missing += 1;
        }
        log(`${role} ${rater.spec} ${run.key}: ${result.parsed.ratings.size}/${run.questions.length} rated`);
      }
    };
    await Promise.all(Array.from({ length: workers }, worker));
  }

  const missingFor = (role) => {
    const indexed = indexRatings(lines);
    return records.filter((record) => !indexed.get(`${record.versionId}|${record.contentHash}`)?.[role]);
  };
  // Raters A and B work side by side (one run each at a time), so both progress even if one reaches its limit.
  const share = Math.max(1, Math.floor(concurrency / 2));
  await Promise.all([pass('A', first, tieredRuns(missingFor('A')), null, share), pass('B', second, tieredRuns(missingFor('B')), null, share)]);
  const indexed = indexRatings(lines);
  const needThird = records.filter((record) => decisionFor(record, indexed).decision.status === 'NEEDS_THIRD');
  if (needThird.length) {
    // An independent third provider rates blind; when the third rater is one of the first two providers it sees both reasons.
    const showReasons = [first.provider, second.provider].includes(thirdRater.provider);
    const peers = showReasons ? new Map(needThird.map((record) => {
      const roles = indexed.get(`${record.versionId}|${record.contentHash}`);
      return [record.versionId, ['A', 'B'].map((role) => ({ level: roles[role].level, steps: roles[role].steps, sources: roles[role].sources,
        transformation: roles[role].transformation, familiarity: roles[role].familiarity, reason: roles[role].reason }))];
    })) : null;
    await pass('C', thirdRater, tieredRuns(needThird), peers);
  }
  const summary = summarize(records, indexRatings(lines));
  log(`Runs ${counts.runs} (failed ${counts.failed}); ratings written ${counts.rated}; entries missing ${counts.missing}.`);
  log(`Questions ${records.length}: decided ${summary.DECIDED}, needs third ${summary.NEEDS_THIRD}, needs owner ${summary.NEEDS_OWNER}, pending ${summary.PENDING}.`);
  if (stopped.size) log(`Stopped raters: ${[...stopped].join(", ")}. Run the same command again later to resume.`);
  return { counts, summary, stopped: [...stopped] };
}

/** Runs for the full-test pool first (passages and standalone questions), then runs for the rest. Pure. */
export function tieredRuns(records) {
  return [...planRuns(records.filter((record) => record.fullTestPool)), ...planRuns(records.filter((record) => !record.fullTestPool))];
}

/** Counts of decision states over records. Pure. */
export function summarize(records, indexed) {
  const summary = { DECIDED: 0, NEEDS_THIRD: 0, NEEDS_OWNER: 0, PENDING: 0 };
  for (const record of records) summary[decisionFor(record, indexed).decision.status] += 1;
  return summary;
}

// ------------------------------------------------------------------ agreement

/** Read gold-labels.csv: gold id to M1-M3; blank or unknown labels are left out. Pure. */
export function parseLabels(text) {
  const labels = new Map();
  for (const line of String(text).split(/\r?\n/).slice(1)) {
    const cells = line.split(',').map((cell) => cell.trim());
    const label = (cells[3] ?? '').toUpperCase();
    if (cells[0] && LEVELS.includes(label)) labels.set(cells[0], label);
  }
  return labels;
}

const fmt = (value) => (value === null ? 'undefined' : value.toFixed(2));

/** The agreement report (numbers only, no question text). Pure. */
export function agreementReport({ gold, labels, records, indexed, raters }) {
  const byId = new Map(records.map((record) => [record.versionId, record]));
  const labelled = gold.filter((entry) => labels.has(entry.gold) && byId.has(entry.versionId));
  const rows = [];
  const series = { A: [], B: [], C: [], ensemble: [] };
  let needsOwner = 0, pending = 0;
  for (const entry of labelled) {
    const record = byId.get(entry.versionId), reference = labels.get(entry.gold);
    const { roles, decision } = decisionFor(record, indexed);
    for (const role of ['A', 'B', 'C']) if (roles[role]) series[role].push([reference, roles[role].level]);
    if (decision.status === 'DECIDED') series.ensemble.push([reference, decision.level]);
    else if (decision.status === 'NEEDS_OWNER') needsOwner += 1; else pending += 1;
  }
  const perSection = {};
  for (const entry of labelled) perSection[entry.section] = (perSection[entry.section] ?? 0) + 1;
  const line = (name, pairs) => {
    const easyHard = pairs.filter(([x, y]) => Math.abs(LEVELS.indexOf(x) - LEVELS.indexOf(y)) === 2).length;
    const exact = pairs.filter(([x, y]) => x === y).length;
    return `| ${name} | ${pairs.length} | ${fmt(weightedKappa(pairs))} | ${pairs.length ? Math.round(100 * exact / pairs.length) : 0}% | ${easyHard} (${pairs.length ? (100 * easyHard / pairs.length).toFixed(1) : "0.0"}%) |`;
  };
  const matrix = (pairs) => confusion(pairs).map((row, i) => `| gold ${LEVELS[i]} | ${row.join(" | ")} |`).join('\n');
  rows.push(`Gold questions labelled: ${labelled.length} of ${gold.length} (${Object.entries(perSection).map(([s, n]) => `${s} ${n}`).join(", ")}).`, '',
    `Raters: A ${raters.A ?? "?"}, B ${raters.B ?? "?"}, third ${raters.C ?? "none used"}. Rubric ${RUBRIC_VERSION}.`, '',
    '| Compared with gold | Questions | Quadratic-weighted kappa | Exact agreement | EASY-HARD confusions |', '|---|---|---|---|---|',
    line('Rater A', series.A), line('Rater B', series.B), line('Third rater (disagreements only)', series.C), line('Ensemble (decided only)', series.ensemble), '',
    `Ensemble outcome on the gold set: decided ${series.ensemble.length}, needs owner ${needsOwner}, not yet decided ${pending}.`, '',
    'Ensemble confusion matrix (rows gold, columns ensemble):', '', '| | M1 | M2 | M3 |', '|---|---|---|---|', matrix(series.ensemble), '');
  const kappa = weightedKappa(series.ensemble);
  const easyHard = series.ensemble.filter(([x, y]) => Math.abs(LEVELS.indexOf(x) - LEVELS.indexOf(y)) === 2).length;
  // A verdict needs the whole gold set: every question labelled, and each one decided or left to the owner.
  const complete = labelled.length === gold.length && pending === 0;
  const met = complete && kappa !== null && kappa >= 0.6 && series.ensemble.length > 0 && easyHard / series.ensemble.length < 0.05;
  const verdict = complete ? (met ? 'MET' : 'NOT MET') : `NO VERDICT YET (${gold.length - labelled.length} unlabelled, ${pending} not yet decided)`;
  rows.push(`Target (kappa at least 0.60 and under 5% EASY-HARD confusions for the ensemble): ${verdict}.`);
  return { text: rows.join('\n'), kappa, met, complete, labelled: labelled.length, series };
}

export async function runAgreement({ outDir, report = null, log = say }) {
  const target = files(outDir);
  const gold = JSON.parse(await readFile(target.gold, 'utf8')).items;
  const labels = parseLabels(await readFile(target.labels, 'utf8'));
  const records = await readJsonl(target.questions);
  const lines = await readJsonl(target.ratings);
  const raters = {};
  for (const line of lines) raters[line.role] ??= line.rater;
  const result = agreementReport({ gold, labels, records, indexed: indexRatings(lines), raters });
  log(result.text);
  if (report) {
    await mkdir(path.dirname(report), { recursive: true });
    await writeFile(report, `# Difficulty rating agreement with the gold labels

Generated ${new Date().toISOString()} by npm run bank:rate-difficulty -- agreement. Numbers only.

${result.text}
`);
    log(`Report written to ${report}`);
  }
  return result;
}

// ------------------------------------------------------------------ apply and set

const raterEvidence = (roles) => ['A', 'B', 'C'].filter((role) => roles[role]).map((role) => {
  const { rater, level, steps, sources, transformation, familiarity, lures, seconds, reason } = roles[role];
  return { role, rater, level, steps, sources, transformation, familiarity, lures, seconds, reason };
});

/** What apply would write: one row per decided question not already stored with the same level and confidence. Pure. */
export function planApply(records, indexed, stored) {
  const writes = [], counts = { DECIDED: 0, NEEDS_THIRD: 0, NEEDS_OWNER: 0, PENDING: 0, unchanged: 0 };
  const levels = { EASY: 0, MEDIUM: 0, HARD: 0 };
  const needsOwner = [], unresolved = [];
  for (const record of records) {
    const { roles, decision } = decisionFor(record, indexed);
    counts[decision.status] += 1;
    if (decision.status === 'NEEDS_OWNER') needsOwner.push({ versionId: record.versionId, section: record.section, why: decision.why });
    if (['PENDING', 'NEEDS_THIRD'].includes(decision.status)) unresolved.push({ versionId: record.versionId, section: record.section, status: decision.status });
    if (decision.status !== 'DECIDED') continue;
    const level = STORED_LEVEL[decision.level];
    const current = stored.get(record.versionId);
    if (current && current.decidedBy === 'owner') { counts.unchanged += 1; continue; }
    if (current && current.level === level && current.confidence === decision.confidence) { counts.unchanged += 1; continue; }
    levels[level] += 1;
    writes.push({ versionId: record.versionId, contentHash: record.contentHash, level, confidence: decision.confidence,
      raters: raterEvidence(roles), decidedBy: 'ensemble', rubricVersion: RUBRIC_VERSION });
  }
  return { writes, counts, levels, needsOwner, unresolved };
}

export const applyPhrase = (count) => `APPLY ${count} RATINGS`;

async function backup(database, dataDirectory) {
  return backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${path.resolve(dataDirectory)}-backups` });
}

export async function runApply({ dataDirectory, outDir, confirm, log = say }) {
  const target = files(outDir);
  const records = await readJsonl(target.questions);
  const indexed = indexRatings(await readJsonl(target.ratings));
  const database = await startPersistentPostgres(dataDirectory);
  try {
    const current = await database.ownerPool.query('SELECT id, content_hash FROM tsa.question_versions WHERE id = ANY($1::uuid[])', [records.map((record) => record.versionId)]);
    const hashes = new Map(current.rows.map((row) => [row.id, row.content_hash]));
    const live = records.filter((record) => hashes.get(record.versionId) === record.contentHash);
    const stored = await readLatestRatings(database.ownerPool, live.map((record) => record.versionId));
    const plan = planApply(live, indexed, stored);
    const phrase = applyPhrase(plan.writes.length);
    log(`Questions ${records.length} (${records.length - live.length} no longer match the Bank and are skipped).`);
    log(`Decided ${plan.counts.DECIDED} (unchanged ${plan.counts.unchanged}), needs third ${plan.counts.NEEDS_THIRD}, needs owner ${plan.counts.NEEDS_OWNER}, pending ${plan.counts.PENDING}.`);
    log(`To write: ${plan.writes.length} (EASY ${plan.levels.EASY}, MEDIUM ${plan.levels.MEDIUM}, HARD ${plan.levels.HARD}).`);
    for (const item of plan.needsOwner) log(`NEEDS_OWNER ${item.versionId} ${item.section} ${item.why}`);
    // Questions no rating run settled yet (a rater left them out, or the third rating is missing): listed in a file to rerun or decide.
    await privateWrite(target.unresolved, plan.unresolved.map((item) => `${item.status} ${item.versionId} ${item.section}`).join('\n') + (plan.unresolved.length ? '\n' : ''));
    if (plan.unresolved.length) log(`Not yet decided: ${plan.unresolved.length}, listed in ${target.unresolved} (run rate again, or decide with set).`);
    if (confirm === undefined) { log(plan.writes.length ? `Dry run only. To apply, run again with --confirm "${phrase}".` : 'Dry run only. Nothing to write.'); return { applied: 0, phrase, plan }; }
    if (confirm !== phrase) throw new Error(`Confirmation does not match. Expected exactly: "${phrase}"`);
    if (!plan.writes.length) { log('Nothing to write.'); return { applied: 0, phrase, plan }; }
    const saved = await backup(database, dataDirectory);
    log(`Backup written to ${saved.directory}`);
    await withTransaction(database.ownerPool, async (client) => {
      for (const write of plan.writes) await appendDifficultyRating(client, { ...write, actor: 'owner-command:bank-rate-difficulty' });
    });
    log(`Applied ${plan.writes.length} rating(s).`);
    return { applied: plan.writes.length, phrase, plan, backup: saved.directory };
  } finally { await database.stop(); }
}

export const setPhrase = (level, versionId) => `SET ${level} ${versionId.slice(0, 8)}`;

export async function runSet({ dataDirectory, outDir, versionId, level, confirm, note = null, log = say }) {
  if (!UUID.test(versionId ?? '')) throw new TypeError('--version must be a question version UUID');
  if (!LEVELS.includes(level)) throw new TypeError('--level must be M1, M2 or M3');
  const indexed = indexRatings(await readJsonl(files(outDir).ratings).catch(() => []));
  const database = await startPersistentPostgres(dataDirectory);
  try {
    const found = await database.ownerPool.query('SELECT content_hash, section::text AS section FROM tsa.question_versions WHERE id = $1', [versionId]);
    if (found.rowCount !== 1) throw new Error('No such question version in the Bank');
    const contentHash = found.rows[0].content_hash;
    const roles = indexed.get(`${versionId}|${contentHash}`) ?? {};
    const current = (await readLatestRatings(database.ownerPool, [versionId])).get(versionId);
    const phrase = setPhrase(level, versionId);
    log(`${versionId} (${found.rows[0].section}): now ${current ? `${LEVEL_OF_STORED[current.level]} by ${current.decidedBy}` : "unrated"}; AI ratings on file ${Object.keys(roles).length}.`);
    if (confirm === undefined) { log(`Dry run only. To record your decision, run again with --confirm "${phrase}".`); return { applied: 0, phrase }; }
    if (confirm !== phrase) throw new Error(`Confirmation does not match. Expected exactly: "${phrase}"`);
    const saved = await backup(database, dataDirectory);
    log(`Backup written to ${saved.directory}`);
    await withTransaction(database.ownerPool, (client) => appendDifficultyRating(client, { versionId, contentHash, level: STORED_LEVEL[level],
      confidence: 'OWNER', decidedBy: 'owner', raters: raterEvidence(roles), note, actor: 'owner-command:bank-rate-difficulty' }));
    log(`Recorded ${STORED_LEVEL[level]} for ${versionId} (decided by the owner).`);
    return { applied: 1, phrase, backup: saved.directory };
  } finally { await database.stop(); }
}

// ------------------------------------------------------------------ command line

export function parseArgs(args) {
  const [command, ...rest] = args;
  const options = {};
  const flags = new Set(['gold']);
  for (let position = 0; position < rest.length; position += 1) {
    const name = rest[position];
    if (!name.startsWith('--')) throw new TypeError(`Unexpected argument ${name}`);
    if (flags.has(name.slice(2))) { options[name.slice(2)] = true; continue; }
    if (rest[position + 1] === undefined) throw new TypeError(`${name} needs a value`);
    options[name.slice(2)] = rest[position + 1];
    position += 1;
  }
  return { command, options };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { command, options } = parseArgs(process.argv.slice(2));
    const dataDirectory = process.env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b');
    const outDir = path.resolve(options['out-dir'] ?? process.env.TSA_DIFFICULTY_DIRECTORY ?? path.join(ROOT, '.local', 'difficulty-ratings'));
    const limit = options.limit === undefined ? null : Number(options.limit);
    if (limit !== null && (!Number.isInteger(limit) || limit < 1)) throw new TypeError('--limit must be a positive integer');
    if (options.section && !['MATH', 'READING', 'SCIENCE'].includes(options.section)) throw new TypeError('--section must be MATH, READING or SCIENCE');
    if (command === 'export') await runExport({ dataDirectory, outDir, gold: options.gold === true });
    else if (command === 'rate') await runRate({ outDir, section: options.section ?? null, limit, gold: options.gold === true,
      raters: options.raters ?? DEFAULT_RATERS, third: options.third ?? DEFAULT_THIRD });
    else if (command === 'agreement') await runAgreement({ outDir, report: options.report ? path.resolve(options.report) : null });
    else if (command === 'apply') await runApply({ dataDirectory, outDir, confirm: options.confirm });
    else if (command === 'set') await runSet({ dataDirectory, outDir, versionId: options.version, level: options.level, confirm: options.confirm, note: options.note ?? null });
    else throw new TypeError('Usage: npm run bank:rate-difficulty -- <export|rate|agreement|apply|set> [options]');
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
