import assert from 'node:assert/strict';
import test from 'node:test';
import { apportion, coverageReport, deficits, inventory, isTestShaped, passageSets, planBatch, planRequestText, targets } from '../../src/local/admin/bank-coverage.mjs';
import { LEVELS, QUESTIONS_PER_TEST, TESTS_OF_STOCK, TYPE_SHARES } from '../../src/local/admin/coverage-targets.mjs';
import { fixedPlan, mixInstructions, mixProblem, typeTargets } from '../../src/local/admin/question-mix.mjs';

let serial = 0;
/** A hand-made snapshot detail; `level` is the effective level (null: unrated). */
function detail({ section = 'MATH', type = 'SINGLE_CHOICE', level = 'MEDIUM', state = 'APPROVED', eligible = true, passage = null, pool = 'test' } = {}) {
  serial += 1;
  return { versionId: `v${serial}`, section, interactionType: type, state, eligible, stimulusVersionId: passage, taxonomyVersionId: pool,
    effectiveDifficulty: { level, source: level ? 'AI' : null, confidence: null } };
}
const snapshotOf = (details) => ({ summaries: details.map((item) => ({ versionId: item.versionId })), detail: (id) => details.find((item) => item.versionId === id) ?? null });
const total = (counts) => Object.values(counts).reduce((sum, value) => sum + value, 0);
const countBy = (slots, key) => slots.reduce((counts, slot) => ({ ...counts, [slot[key]]: (counts[slot[key]] ?? 0) + 1 }), {});

test('targets apportion tests x questions x type share x level share', () => {
  for (const section of ['MATH', 'READING', 'SCIENCE']) {
    const goal = targets(section);
    assert.equal(total(Object.fromEntries(Object.entries(goal).map(([type, levels]) => [type, total(levels)]))), QUESTIONS_PER_TEST[section] * TESTS_OF_STOCK);
    assert.deepEqual(Object.keys(goal), Object.keys(TYPE_SHARES.MIX[section]));
  }
  assert.deepEqual(targets('MATH').NUMERIC, { EASY: 29, MEDIUM: 22, HARD: 21 }, '72 typed numbers at 4:3:3');
  assert.deepEqual(apportion({ a: 1, b: 1 }, 3), { a: 2, b: 1 }, 'ties go to the first listed');
  assert.deepEqual(apportion({ a: 0, b: 0 }, 3), { a: 0, b: 0 });
});

test('inventory counts served stock by effective level, unrated apart, and pending batches reduce the deficit', () => {
  const details = [
    detail({ type: 'NUMERIC_RESPONSE', level: 'HARD' }), detail({ type: 'NUMERIC_RESPONSE', level: 'HARD' }), detail({ type: 'SINGLE_CHOICE', level: null }),
    detail({ type: 'SINGLE_CHOICE', level: 'EASY', state: 'DRAFT' }), detail({ type: 'SINGLE_CHOICE', level: 'EASY', eligible: false }),
    detail({ type: 'SINGLE_CHOICE', level: 'EASY', state: 'QUARANTINED' }), detail({ type: 'SINGLE_CHOICE', level: 'EASY', pool: 'practice' }),
  ];
  const stock = inventory(snapshotOf(details), { pending: [{ section: 'MATH', type: 'NUMERIC', level: 'HARD' }, { section: 'MATH', type: 'CLOZE', level: null }] });
  assert.equal(stock.MATH.served, 4, 'drafts, withheld and non-eligible versions are not served');
  assert.equal(stock.MATH.rated, 3);
  assert.deepEqual(stock.MATH.unrated, { SINGLE_CHOICE: 1 });
  assert.deepEqual(stock.MATH.cells.NUMERIC, { EASY: 0, MEDIUM: 0, HARD: 2 });
  assert.deepEqual(stock.MATH.cells.SINGLE_CHOICE, { EASY: 1, MEDIUM: 0, HARD: 0 });
  assert.equal(stock.MATH.pendingTotal, 2);
  assert.equal(stock.MATH.pending.NUMERIC.HARD, 1);
  assert.equal(inventory(snapshotOf(details), { pool: 'test' }).MATH.served, 3, 'a pool counts only its own versions');
  const deficit = deficits('MATH', stock.MATH);
  assert.equal(deficit.NUMERIC.HARD, targets('MATH').NUMERIC.HARD - 3, 'served and pending both count');
  assert.equal(deficit.SINGLE_CHOICE.EASY, targets('MATH').SINGLE_CHOICE.EASY - 1, 'the unrated question counts toward no level');
  const full = { cells: targets('MATH'), pending: {} };
  full.cells.NUMERIC = { EASY: 99, MEDIUM: 99, HARD: 99 };
  assert.ok(Object.values(deficits('MATH', full)).every((levels) => Object.values(levels).every((value) => value === 0)), 'never below zero');
});

test('test-shaped passages: three types with a typed one, every question rated, levels within one of 4:3:3', () => {
  const shaped = { types: { SINGLE_CHOICE: 5, TRUE_FALSE_GROUP: 3, MATCHING: 2 }, levels: { EASY: 4, MEDIUM: 3, HARD: 3 }, unrated: 0, size: 10 };
  assert.equal(isTestShaped(shaped), true);
  assert.equal(isTestShaped({ ...shaped, levels: { EASY: 5, MEDIUM: 4, HARD: 1 } }), false, 'HARD two below');
  assert.equal(isTestShaped({ ...shaped, types: { SINGLE_CHOICE: 8, TRUE_FALSE_GROUP: 2 } }), false, 'two types');
  assert.equal(isTestShaped({ ...shaped, types: { SINGLE_CHOICE: 6, TRUE_FALSE_GROUP: 2, MULTIPLE_CHOICE: 2 } }), false, 'no typed answer');
  assert.equal(isTestShaped({ ...shaped, unrated: 1 }), false);
  const passage = (id, types, levels) => types.map((type, index) => detail({ section: 'READING', type, level: levels[index], passage: id }));
  const reading = [...passage('p1', ['SINGLE_CHOICE', 'TRUE_FALSE_GROUP', 'CLOZE', 'SINGLE_CHOICE', 'MATCHING'], ['EASY', 'EASY', 'MEDIUM', 'HARD', 'HARD']),
    ...passage('p2', ['SINGLE_CHOICE', 'SINGLE_CHOICE', 'SINGLE_CHOICE', 'SINGLE_CHOICE', 'SINGLE_CHOICE'], ['MEDIUM', 'MEDIUM', 'MEDIUM', 'MEDIUM', 'MEDIUM'])];
  const stock = inventory(snapshotOf(reading));
  assert.deepEqual(passageSets('READING', stock.READING), { have: 1, total: 2, target: 12 });
  assert.equal(passageSets('MATH', stock.MATH), null);
});

test('planBatch sums to the size, follows the largest deficits, keeps the limits and equals the fixed mix without a deficit', () => {
  for (const section of ['MATH', 'READING', 'SCIENCE']) {
    for (const size of [5, 10, 12]) {
      const plan = planBatch({ section, size });
      assert.equal(plan.slots.length, size);
      assert.deepEqual(plan.types, typeTargets(section, 'MIX', size), 'no deficit: today\'s type mix');
      assert.deepEqual(plan.levels, apportion({ EASY: 4, MEDIUM: 3, HARD: 3 }, size));
      assert.deepEqual(countBy(plan.slots, 'type'), Object.fromEntries(Object.entries(plan.types).filter(([, count]) => count > 0)));
    }
  }
  const zero = () => Object.fromEntries(Object.keys(TYPE_SHARES.MIX.MATH).map((type) => [type, { EASY: 0, MEDIUM: 0, HARD: 0 }]));
  assert.deepEqual(planBatch({ section: 'MATH', deficit: zero() }).types, typeTargets('MATH', 'MIX', 10), 'a full Bank plans the fixed mix');

  const math = zero();
  math.NUMERIC.HARD = 40; math.MATCHING.HARD = 20; math.CLOZE.MEDIUM = 10; math.SINGLE_CHOICE.EASY = 2;
  const plan = planBatch({ section: 'MATH', deficit: math });
  assert.equal(plan.slots.length, 10);
  assert.ok(plan.levels.HARD <= 5, 'at most 5 HARD in a Math batch of 10');
  assert.equal(plan.types.NUMERIC, 6, 'the largest deficit gets the most slots');
  assert.ok(plan.types.NUMERIC > plan.types.MATCHING && plan.types.MATCHING > plan.types.SINGLE_CHOICE);
  assert.deepEqual(plan.gaps[0], { type: 'NUMERIC', level: 'HARD', deficit: 40 });
  assert.ok(plan.slots.filter((slot) => slot.type === 'NUMERIC' && slot.level === 'HARD').length >= 3, 'cells are paired by their deficit');
  assert.equal(total(countBy(plan.slots, 'level')), 10);
  const onlyEasy = zero();
  onlyEasy.NUMERIC.EASY = 30; onlyEasy.TRUE_FALSE_GROUP.EASY = 20;
  assert.deepEqual(planBatch({ section: 'MATH', deficit: onlyEasy }).levels, { EASY: 6, MEDIUM: 2, HARD: 2 }, 'a Math batch keeps 2 of each level');

  const readingDeficit = Object.fromEntries(Object.keys(TYPE_SHARES.MIX.READING).map((type) => [type, { EASY: 0, MEDIUM: 1, HARD: 5 }]));
  readingDeficit.MATCHING = { EASY: 3, MEDIUM: 6, HARD: 20 };
  const reading = planBatch({ section: 'READING', deficit: readingDeficit });
  assert.deepEqual(reading.levels, { EASY: 3, MEDIUM: 3, HARD: 4 }, 'one question moves toward HARD');
  assert.equal(reading.types.MATCHING, typeTargets('READING', 'MIX', 10).MATCHING + 1, 'one question moves to the largest type deficit');
  assert.ok(Object.values(reading.types).filter((count) => count > 0).length >= 3, 'the passage keeps its shape');
  assert.ok(reading.types.CLOZE + reading.types.MATCHING >= 1);
  const science = planBatch({ section: 'SCIENCE', size: 10, deficit: Object.fromEntries(Object.keys(TYPE_SHARES.MIX.SCIENCE).map((type) => [type, { EASY: 0, MEDIUM: 0, HARD: 9 }])) });
  assert.equal(science.levels.HARD, 5, 'one move per passage of 5');

  const empty = planBatch({ section: 'READING', deficit: targets('READING') });
  assert.deepEqual([empty.types, empty.levels], [typeTargets('READING', 'MIX', 10), { EASY: 4, MEDIUM: 3, HARD: 3 }], 'an empty Bank keeps the fixed shape');
  const choice = planBatch({ section: 'MATH', deficit: math, mode: 'CHOICE' });
  assert.deepEqual(Object.keys(choice.types), Object.keys(TYPE_SHARES.CHOICE.MATH), 'CHOICE chats keep the choice types');
  assert.match(planRequestText(reading), /^Write 10 new Reading questions in 1 passage\(s\) of about 10 questions/);
});

test('the plan check flags a type or a level off by more than one, scaled to the batch, and names the plan', () => {
  const batch = (rows) => ({ questions: rows.flatMap(([question_type, difficulty, count]) => Array.from({ length: count }, () => ({ question_type, difficulty }))) });
  const plan = fixedPlan('MATH', 'MIX');
  const exact = batch(plan.slots.map((slot) => [slot.type, slot.level, 1]));
  assert.equal(mixProblem(exact, plan), null);
  const noHard = batch(plan.slots.map((slot) => [slot.type, slot.level === 'HARD' ? 'EASY' : slot.level, 1]));
  assert.match(mixProblem(noHard, plan), /^PLAN: a batch of 10 should hold about types .* and levels EASY 4, MEDIUM 3, HARD 3; this one holds .*levels EASY 7, MEDIUM 3/);
  assert.match(mixProblem(batch([['SINGLE_CHOICE', 'EASY', 10]]), fixedPlan('READING', 'MIX')), /PLAN: .*MATCHING 2.*SINGLE_CHOICE 10/);
  assert.equal(mixProblem(batch([['SINGLE_CHOICE', 'EASY', 4]]), plan), null, 'a small batch is a targeted request');
  const eight = batch([['SINGLE_CHOICE', 'EASY', 2], ['TRUE_FALSE_GROUP', 'MEDIUM', 2], ['NUMERIC', 'HARD', 2], ['MATCHING', 'EASY', 1], ['CLOZE', 'MEDIUM', 1]]);
  assert.equal(mixProblem(eight, plan), null, 'the plan scales to the size returned');
  const instructions = mixInstructions('READING', 'MIX', planBatch({ section: 'READING', deficit: Object.fromEntries(Object.keys(TYPE_SHARES.MIX.READING).map((type) => [type, { EASY: 1, MEDIUM: 1, HARD: 9 }])) }));
  assert.match(instructions, /Batch plan: the platform planned these 10 questions from what the Bank is missing/);
  assert.match(instructions, /^1\. SINGLE_CHOICE · (EASY|MEDIUM|HARD)$/m);
  assert.match(instructions, /test-shaped on its own/);
  assert.match(mixInstructions('MATH', 'CHOICE'), /only SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE_GROUP/);
  assert.ok(LEVELS.every((level) => instructions.includes(level)));
});

test('the coverage report gives every section its targets, deficits, passage sets and a ready request', () => {
  const report = coverageReport(snapshotOf([detail({ type: 'NUMERIC_RESPONSE', level: 'HARD' })]));
  assert.deepEqual(report.map((entry) => entry.section), ['MATH', 'READING', 'SCIENCE']);
  const math = report[0];
  assert.equal(math.served, 1); assert.equal(math.targetTotal, 240); assert.equal(math.testsOfStock, 0);
  assert.equal(math.deficits.NUMERIC.HARD, targets('MATH').NUMERIC.HARD - 1);
  assert.equal(math.plan.slots.length, 10);
  assert.match(math.request, /^Write 10 new Math questions that fill the Bank's largest gaps/);
  assert.deepEqual(report[1].passageSets, { have: 0, total: 0, target: 12 });
  assert.deepEqual(report[2].passageSets, { have: 0, total: 0, target: 48 });
});
