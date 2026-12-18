// What the Bank is missing, and the plan of the next AI-studio batch (owner request and decision D5, 2026-12-06).
// Pure functions over the admin snapshot: served stock by section, question type and effective level; targets from
// coverage-targets.mjs; deficits after served and pending (written but unpublished) questions; test-shaped passage sets;
// and a batch plan of { type, level } slots that follows the largest deficits within the per-batch limits.
import { loadKnowledgeMap, topicOfSubtopic } from '../knowledge-map.mjs';
import { BATCH_SIZE, LEVEL_SHARES, LEVELS, MATH_MAX_HARD_SHARE, MATH_MIN_LEVEL_SHARE, PASSAGE_MIN_TYPES, PASSAGE_SIZE, QUESTIONS_PER_TEST, TESTS_OF_STOCK,
  TYPE_SHARES, TYPED_TYPES } from './coverage-targets.mjs';

export const COVERAGE_SECTIONS = Object.freeze(['MATH', 'READING', 'SCIENCE']);
const SECTION_NAMES = Object.freeze({ MATH: 'Math', READING: 'Reading', SCIENCE: 'Science' });
/** The Bank stores a typed number as NUMERIC_RESPONSE; the exchange format and the studio call it NUMERIC. */
export const exchangeType = (bankType) => (bankType === 'NUMERIC_RESPONSE' ? 'NUMERIC' : bankType);
const sum = (counts) => Object.values(counts).reduce((total, value) => total + value, 0);
const levelOf = (value) => (LEVELS.includes(value) ? value : null);

/** Apportion `count` by `shares` with the largest remainder, ties in listed order; every key is returned. Pure. */
export function apportion(shares, count) {
  const entries = Object.entries(shares);
  const total = entries.reduce((value, [, share]) => value + Math.max(0, share), 0);
  if (total <= 0 || count <= 0) return Object.fromEntries(entries.map(([key]) => [key, 0]));
  const rows = entries.map(([key, share], index) => {
    const exact = (count * Math.max(0, share)) / total;
    return { key, index, whole: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = count - rows.reduce((value, row) => value + row.whole, 0);
  for (const row of [...rows].sort((a, b) => b.rest - a.rest || a.index - b.index)) { if (left <= 0) break; row.whole += 1; left -= 1; }
  return Object.fromEntries(rows.map((row) => [row.key, row.whole]));
}

const emptyLevels = () => ({ EASY: 0, MEDIUM: 0, HARD: 0 });
const typesOf = (section) => Object.keys(TYPE_SHARES.MIX[section]);

/** Served questions: approved, the eligible version of their question, and in `pool` when one is given. Pure. */
export function servedDetails(snapshot, { pool = null } = {}) {
  return (snapshot?.summaries ?? []).map((summary) => snapshot.detail(summary.versionId))
    .filter((detail) => detail && detail.state === 'APPROVED' && detail.eligible === true && (pool === null || detail.taxonomyVersionId === pool));
}

/**
 * Stock per section. `pending` are questions written but not yet published ({ section, type, level, passage }).
 * Returns { [section]: { served, rated, unrated: {type: n}, cells: {type: {EASY, MEDIUM, HARD}}, pending: {type: {...}},
 * pendingTotal, passages: [{ id, types: {type: n}, levels: {level: n}, unrated, size }] } }. Pure.
 */
export function inventory(snapshot, { pool = null, pending = [] } = {}) {
  const result = {};
  for (const section of COVERAGE_SECTIONS) {
    const cells = Object.fromEntries(typesOf(section).map((type) => [type, emptyLevels()]));
    const pendingCells = Object.fromEntries(typesOf(section).map((type) => [type, emptyLevels()]));
    result[section] = { served: 0, rated: 0, unrated: {}, cells, pending: pendingCells, pendingTotal: 0, pendingUnrated: 0, passages: [], topics: {}, unlabelled: 0 };
  }
  const passages = new Map();
  for (const detail of servedDetails(snapshot, { pool })) {
    const entry = result[detail.section];
    if (!entry) continue;
    const type = exchangeType(detail.interactionType), level = levelOf(detail.effectiveDifficulty?.level ?? null);
    entry.served += 1;
    const topic = topicOfSubtopic(loadKnowledgeMap(), detail.section, detail.topicLabel ?? detail.writerSubtopic);
    if (topic) entry.topics[topic] = (entry.topics[topic] ?? 0) + 1; else entry.unlabelled += 1;
    if (level) { entry.rated += 1; (entry.cells[type] ??= emptyLevels())[level] += 1; } else entry.unrated[type] = (entry.unrated[type] ?? 0) + 1;
    if (detail.stimulusVersionId && PASSAGE_SIZE[detail.section]) {
      if (!passages.has(detail.stimulusVersionId)) passages.set(detail.stimulusVersionId, { section: detail.section, id: detail.stimulusVersionId, types: {}, levels: emptyLevels(), unrated: 0, size: 0 });
      const passage = passages.get(detail.stimulusVersionId);
      passage.size += 1;
      passage.types[type] = (passage.types[type] ?? 0) + 1;
      if (level) passage.levels[level] += 1; else passage.unrated += 1;
    }
  }
  for (const passage of passages.values()) { const { section, ...rest } = passage; result[section].passages.push(rest); }
  for (const question of pending) {
    const entry = result[question?.section];
    if (!entry) continue;
    const level = levelOf(question.level);
    entry.pendingTotal += 1;
    if (level) (entry.pending[question.type] ??= emptyLevels())[level] += 1; else entry.pendingUnrated += 1;
  }
  return result;
}

/** Target per question type and level of one section (stock of TESTS_OF_STOCK tests). Pure. */
export function targets(section) {
  const byType = apportion(TYPE_SHARES.MIX[section], QUESTIONS_PER_TEST[section] * TESTS_OF_STOCK);
  return Object.fromEntries(Object.entries(byType).map(([type, count]) => [type, apportion(LEVEL_SHARES, count)]));
}

/** Target minus served minus pending per type and level, never below zero; unrated stock does not count. Pure. */
export function deficits(section, stock) {
  const goal = targets(section);
  return Object.fromEntries(Object.entries(goal).map(([type, levels]) => [type, Object.fromEntries(LEVELS.map((level) =>
    [level, Math.max(0, levels[level] - (stock?.cells?.[type]?.[level] ?? 0) - (stock?.pending?.[type]?.[level] ?? 0))]))]));
}

/**
 * A passage is test-shaped when it holds at least PASSAGE_MIN_TYPES types, one of them fill-in or drag-and-drop, every
 * question has a level, and each level is within one question of the 4:3:3 share for its size. Pure.
 */
export function isTestShaped({ types, levels, unrated, size }) {
  if (unrated > 0 || size === 0) return false;
  if (Object.values(types).filter((count) => count > 0).length < PASSAGE_MIN_TYPES) return false;
  if (!TYPED_TYPES.some((type) => (types[type] ?? 0) > 0)) return false;
  const wanted = apportion(LEVEL_SHARES, size);
  return LEVELS.every((level) => Math.abs((levels[level] ?? 0) - wanted[level]) <= 1);
}

/** Test-shaped passage sets of a passage section: { have, total, target }, or null for Math. Pure. */
export function passageSets(section, stock) {
  if (!PASSAGE_SIZE[section]) return null;
  const perTest = QUESTIONS_PER_TEST[section] / PASSAGE_SIZE[section];
  return { have: (stock?.passages ?? []).filter(isTestShaped).length, total: (stock?.passages ?? []).length, target: perTest * TESTS_OF_STOCK };
}

function cellNeed(deficit, types) {
  const typeNeed = Object.fromEntries(types.map((type) => [type, LEVELS.reduce((total, level) => total + (deficit?.[type]?.[level] ?? 0), 0)]));
  const levelNeed = Object.fromEntries(LEVELS.map((level) => [level, types.reduce((total, type) => total + (deficit?.[type]?.[level] ?? 0), 0)]));
  return { typeNeed, levelNeed };
}

/**
 * Passage sections: move one question per passage from the least needed type to the most needed one, keeping the shape.
 * `need` is relative (deficit / target), so an empty Bank keeps the fixed shape.
 */
function shiftTypes(base, need, moves) {
  const types = { ...base };
  const order = Object.keys(types).sort((a, b) => need[b] - need[a]);
  for (const to of order.slice(0, moves)) {
    if (need[to] <= 0) break;
    const typed = (counts) => TYPED_TYPES.reduce((total, type) => total + (counts[type] ?? 0), 0);
    const from = Object.keys(types).filter((type) => type !== to && types[type] > 1 && need[type] < need[to]
      && (!TYPED_TYPES.includes(type) || typed(types) > 1)).sort((a, b) => need[a] - need[b] || types[b] - types[a])[0];
    if (!from) break;
    types[from] -= 1; types[to] += 1;
  }
  return types;
}

/** Passage sections: one question per passage moves toward HARD when HARD is the largest relative level deficit. */
function shiftToHard(base, need, moves) {
  const levels = { ...base };
  if (!(need.HARD > 0 && need.HARD >= Math.max(need.EASY, need.MEDIUM) && need.HARD > Math.min(need.EASY, need.MEDIUM))) return levels;
  for (let move = 0; move < moves; move += 1) {
    const from = ['EASY', 'MEDIUM'].filter((level) => levels[level] > 1).sort((a, b) => need[a] - need[b])[0];
    if (!from) break;
    levels[from] -= 1; levels.HARD += 1;
  }
  return levels;
}

/** Pair type counts with level counts, largest remaining cell deficit first. */
function pairSlots(types, levels, deficit) {
  const left = Object.fromEntries(Object.keys(types).map((type) => [type, { ...emptyLevels(), ...(deficit?.[type] ?? {}) }]));
  const typeLeft = { ...types }, levelLeft = { ...levels };
  const slots = [];
  const size = sum(types);
  for (let index = 0; index < size; index += 1) {
    let best = null;
    for (const type of Object.keys(typeLeft)) {
      if (typeLeft[type] <= 0) continue;
      for (const level of LEVELS) {
        if (levelLeft[level] <= 0) continue;
        const score = [left[type][level], levelLeft[level], typeLeft[type]];
        if (!best || score[0] > best.score[0] || (score[0] === best.score[0] && (score[1] > best.score[1] || (score[1] === best.score[1] && score[2] > best.score[2])))) {
          best = { type, level, score };
        }
      }
    }
    slots.push({ type: best.type, level: best.level });
    typeLeft[best.type] -= 1; levelLeft[best.level] -= 1; left[best.type][best.level] -= 1;
  }
  const typeOrder = Object.keys(types);
  return slots.sort((a, b) => typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type) || LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
}

/**
 * The plan of one batch: { section, size, mode, gapFill, passageSize, slots: [{ type, level }], types, levels, gaps }.
 * Without a deficit (or with gap filling off) it is the fixed mix: typeTargets() and 4:3:3. Math follows the deficits
 * with at most MATH_MAX_HARD_SHARE HARD; a passage section keeps the fixed shape and shifts one question per passage
 * toward the largest type deficit and toward HARD. `mode` CHOICE keeps the choice types. Pure.
 */
export function planBatch({ section, size = BATCH_SIZE, deficit = null, mode = 'MIX' }) {
  const shares = TYPE_SHARES[mode]?.[section] ?? TYPE_SHARES.MIX[section];
  const allowed = Object.keys(shares);
  const baseTypes = apportion(shares, size), baseLevels = apportion(LEVEL_SHARES, size);
  const { typeNeed, levelNeed } = cellNeed(deficit, allowed);
  const passageSize = PASSAGE_SIZE[section] ?? null;
  let types = baseTypes, levels = baseLevels;
  if (deficit && sum(levelNeed) > 0) {
    if (passageSize) {
      const moves = Math.max(1, Math.floor(size / passageSize));
      const goal = targets(section);
      const ratio = (need, target) => (target > 0 ? need / target : 0);
      const typeRatio = Object.fromEntries(allowed.map((type) => [type, ratio(typeNeed[type], sum(goal[type] ?? {}))]));
      const levelRatio = Object.fromEntries(LEVELS.map((level) => [level, ratio(levelNeed[level], allowed.reduce((total, type) => total + (goal[type]?.[level] ?? 0), 0))]));
      types = mode === 'MIX' ? shiftTypes(baseTypes, typeRatio, moves) : baseTypes;
      levels = shiftToHard(baseLevels, levelRatio, moves);
    } else {
      types = sum(typeNeed) > 0 ? apportion(typeNeed, size) : baseTypes;
      levels = apportion(levelNeed, size);
      const maxHard = Math.floor(size * MATH_MAX_HARD_SHARE), floor = Math.floor(size * MATH_MIN_LEVEL_SHARE);
      if (levels.HARD > maxHard) {
        const over = levels.HARD - maxHard;
        levels.HARD = maxHard;
        levels[levelNeed.EASY >= levelNeed.MEDIUM ? 'EASY' : 'MEDIUM'] += over;
      }
      // Raise a starved level to the floor, taking from the level with the most slots.
      for (const level of LEVELS) {
        while (levels[level] < floor) {
          const from = LEVELS.filter((other) => other !== level && levels[other] > floor).sort((a, b) => levels[b] - levels[a])[0];
          if (!from) break;
          levels[from] -= 1; levels[level] += 1;
        }
      }
    }
  }
  const gaps = allowed.flatMap((type) => LEVELS.map((level) => ({ type, level, deficit: deficit?.[type]?.[level] ?? 0 })))
    .filter((gap) => gap.deficit > 0).sort((a, b) => b.deficit - a.deficit).slice(0, 6);
  return { section, size, mode, gapFill: Boolean(deficit), passageSize, slots: pairSlots(types, levels, deficit), types, levels, gaps };
}

const listed = (counts) => Object.entries(counts).filter(([, count]) => count > 0).map(([key, count]) => `${key} ${count}`).join(', ');

/** The owner's request that the "Fill the biggest gap" button writes into a new chat. Pure. */
export function planRequestText(plan) {
  const passages = plan.passageSize ? ` in ${Math.max(1, Math.round(plan.size / plan.passageSize))} passage(s) of about ${plan.passageSize} questions` : '';
  return [`Write ${plan.size} new ${SECTION_NAMES[plan.section]} questions${passages} that fill the Bank's largest gaps.`,
    `Follow the batch plan in "This batch": types ${listed(plan.types)}; levels ${listed(plan.levels)}.`].join(' ');
}

/** The coverage of every section for the admin page and the studio. Pure. */
/** Served questions per handbook topic of a section, in the handbook's order (labelled questions only). Pure. */
export function topicCoverage(section, entry) {
  const topics = loadKnowledgeMap().sections.find((item) => item.section === section)?.topics ?? [];
  return topics.map((topic) => ({ code: topic.code, name: topic.name, served: entry?.topics?.[topic.code] ?? 0 }));
}

export function coverageReport(snapshot, { pool = null, pending = [] } = {}) {
  const stock = inventory(snapshot, { pool, pending });
  return COVERAGE_SECTIONS.map((section) => {
    const entry = stock[section], goal = targets(section), deficit = deficits(section, entry);
    const plan = planBatch({ section, deficit });
    return { section, served: entry.served, rated: entry.rated, unrated: entry.unrated, pending: entry.pendingTotal,
      pendingCells: entry.pending, cells: entry.cells, targets: goal, deficits: deficit,
      targetTotal: QUESTIONS_PER_TEST[section] * TESTS_OF_STOCK, testsOfStock: Math.floor(entry.served / QUESTIONS_PER_TEST[section]),
      testsTarget: TESTS_OF_STOCK, passageSets: passageSets(section, entry), plan, request: planRequestText(plan),
      topics: topicCoverage(section, entry), unlabelled: entry.unlabelled };
  });
}
