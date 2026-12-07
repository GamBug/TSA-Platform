import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  confusion, decide, effectiveDifficulty, levelFromFeatures, parseRatings, planRuns, raterPrompt, selectGold, weightedKappa,
} from '../../src/local/admin/difficulty-rating.mjs';
import { ratingEvidence } from '../../src/local/difficulty-store.mjs';

const FEATURES = {
  M1: { steps: 1, sources: 1, transformation: 'NONE', familiarity: 'ROUTINE' },
  M2: { steps: 2, sources: 1, transformation: 'INFERENCE', familiarity: 'VARIATION' },
  M3: { steps: 4, sources: 2, transformation: 'SYNTHESIS', familiarity: 'NON_ROUTINE' },
};
/** A rating whose features follow the rule for `level`. */
const features = (level, extra = {}) => ({ ...FEATURES[level], lures: 1, seconds: 60, reason: 'r', level, ...extra });

test('the feature rule follows the rubric table', () => {
  assert.equal(levelFromFeatures({ steps: 1, sources: 1, transformation: 'PARAPHRASE', familiarity: 'ROUTINE' }), 'M1');
  assert.equal(levelFromFeatures({ steps: 0, sources: 0, transformation: 'NONE', familiarity: 'ROUTINE' }), 'M1');
  // One feature beyond M1 makes it M2.
  assert.equal(levelFromFeatures({ steps: 1, sources: 1, transformation: 'INFERENCE', familiarity: 'ROUTINE' }), 'M2');
  assert.equal(levelFromFeatures({ steps: 1, sources: 1, transformation: 'NONE', familiarity: 'VARIATION' }), 'M2');
  assert.equal(levelFromFeatures({ steps: 2, sources: 1, transformation: 'NONE', familiarity: 'ROUTINE' }), 'M2');
  assert.equal(levelFromFeatures({ steps: 3, sources: 3, transformation: 'INFERENCE', familiarity: 'VARIATION' }), 'M2');
  // Each M3 clause on its own.
  assert.equal(levelFromFeatures({ steps: 4, sources: 0, transformation: 'NONE', familiarity: 'ROUTINE' }), 'M3');
  assert.equal(levelFromFeatures({ steps: 2, sources: 2, transformation: 'SYNTHESIS', familiarity: 'ROUTINE' }), 'M3');
  assert.equal(levelFromFeatures({ steps: 2, sources: 2, transformation: 'EVALUATION', familiarity: 'ROUTINE' }), 'M3');
  assert.equal(levelFromFeatures({ steps: 2, sources: 1, transformation: 'EVALUATION', familiarity: 'ROUTINE' }), 'M2');
  assert.equal(levelFromFeatures({ steps: 3, sources: 1, transformation: 'NONE', familiarity: 'NON_ROUTINE' }), 'M3');
  assert.equal(levelFromFeatures({ steps: 2, sources: 1, transformation: 'NONE', familiarity: 'NON_ROUTINE' }), 'M2');
});

test('the parser keeps valid entries and never guesses a missing or malformed one', () => {
  const reply = 'Here you go:\n```json\n' + JSON.stringify({ ratings: [
    { id: 'Q1', ...features('M2') },
    { id: 'Q2', ...features('M1'), level: 'M4' },
    { id: 'Q3', ...features('M3'), steps: -1 },
    { id: 'Q9', ...features('M1') },
    { id: 'Q4', ...features('M1') }, { id: 'Q4', ...features('M3') },
  ] }) + '\n```';
  const parsed = parseRatings(reply, ['Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
  assert.deepEqual([...parsed.ratings.keys()], ['Q1']);
  assert.equal(parsed.ratings.get('Q1').level, 'M2');
  assert.deepEqual(parsed.invalid.sort(), ['Q2', 'Q3', 'Q4']);
  assert.deepEqual(parsed.missing, ['Q5']);
  // A bare array without a fence, and plain garbage.
  assert.equal(parseRatings(JSON.stringify([{ id: 'Q1', ...features('M3') }]), ['Q1']).ratings.get('Q1').level, 'M3');
  const garbage = parseRatings('I cannot rate these.', ['Q1']);
  assert.equal(garbage.ratings.size, 0);
  assert.deepEqual(garbage.missing, ['Q1']);
  assert.equal(parseRatings('{"ratings": [{"id": "Q1", "level": "M2"}]}', ['Q1']).ratings.size, 0, 'features are required');
});

test('the decision table: every row', () => {
  // Same level, both follow the feature rule: HIGH.
  assert.deepEqual(decide([features('M2'), features('M2')]), { status: 'DECIDED', level: 'M2', confidence: 'HIGH' });
  // Same level, but a rater's own level differs from its features: MEDIUM.
  assert.deepEqual(decide([features('M3'), { ...features('M2'), level: 'M3' }]), { status: 'DECIDED', level: 'M3', confidence: 'MEDIUM' });
  // A figure caps the confidence.
  assert.deepEqual(decide([features('M1'), features('M1')], { figure: true }), { status: 'DECIDED', level: 'M1', confidence: 'MEDIUM' });
  // Adjacent levels need a third rating; its majority wins with MEDIUM.
  assert.deepEqual(decide([features('M1'), features('M2')]), { status: 'NEEDS_THIRD' });
  assert.deepEqual(decide([features('M1'), features('M2'), features('M2')]), { status: 'DECIDED', level: 'M2', confidence: 'MEDIUM' });
  assert.deepEqual(decide([features('M3'), features('M2'), features('M3')]), { status: 'DECIDED', level: 'M3', confidence: 'MEDIUM' });
  // No majority after the third rating, or EASY against HARD: the owner decides.
  assert.deepEqual(decide([features('M1'), features('M2'), features('M3')]), { status: 'NEEDS_OWNER', why: 'NO_MAJORITY' });
  assert.deepEqual(decide([features('M1'), features('M3')]), { status: 'NEEDS_OWNER', why: 'EASY_AGAINST_HARD' });
  assert.deepEqual(decide([features('M3'), features('M1'), features('M1')]), { status: 'NEEDS_OWNER', why: 'EASY_AGAINST_HARD' });
  // Fewer than two ratings decide nothing.
  assert.deepEqual(decide([features('M2')]), { status: 'PENDING' });
  assert.deepEqual(decide([]), { status: 'PENDING' });
});

test('weighted kappa and the confusion matrix on known matrices', () => {
  const perfect = [['M1', 'M1'], ['M2', 'M2'], ['M3', 'M3']];
  assert.equal(weightedKappa(perfect), 1);
  assert.deepEqual(confusion(perfect), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  // Hand-computed: observed weighted disagreement 0.25/6 + 0.25/6 + 1/6 = 0.25; expected 0.4583...; kappa = 0.4545...
  const pairs = [['M1', 'M1'], ['M1', 'M2'], ['M2', 'M2'], ['M2', 'M3'], ['M3', 'M3'], ['M3', 'M1']];
  assert.deepEqual(confusion(pairs), [[1, 1, 0], [0, 1, 1], [1, 0, 1]]);
  const rows = [2, 2, 2], cols = [2, 2, 2], w = (i, j) => ((i - j) ** 2) / 4;
  let expected = 0;
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) expected += w(i, j) * rows[i] * cols[j] / 36;
  assert.ok(Math.abs(weightedKappa(pairs) - (1 - 0.25 / expected)) < 1e-12);
  // Total disagreement in reverse order is negative; no spread at all is undefined.
  assert.ok(weightedKappa([['M1', 'M3'], ['M3', 'M1']]) < 0);
  assert.equal(weightedKappa([['M2', 'M2'], ['M2', 'M2']]), null);
  assert.equal(weightedKappa([]), null);
  assert.throws(() => confusion([['M1', 'HARD']]), /M1, M2 or M3/);
});

test('effective difficulty: latest rating, else the author target, else unrated', () => {
  assert.deepEqual(effectiveDifficulty({ level: 'HARD', confidence: 'HIGH', decidedBy: 'ensemble' }, 'MEDIUM'), { level: 'HARD', source: 'AI', confidence: 'HIGH' });
  assert.deepEqual(effectiveDifficulty({ level: 'EASY', confidence: 'OWNER', decidedBy: 'owner' }, 'HARD'), { level: 'EASY', source: 'OWNER', confidence: 'OWNER' });
  assert.deepEqual(effectiveDifficulty(null, 'MEDIUM'), { level: 'MEDIUM', source: 'AUTHOR', confidence: null });
  assert.deepEqual(effectiveDifficulty(undefined, null), { level: null, source: null, confidence: null });
});

test('gold selection is stable, proportional by type, one per passage and prefers text-complete questions', () => {
  const questions = [];
  for (let i = 0; i < 40; i += 1) questions.push({ versionId: `m-${i}`, section: 'MATH', type: i < 30 ? 'SINGLE_CHOICE' : 'TRUE_FALSE_GROUP', target: i % 2 ? 'EASY' : null, stimulusVersionId: null, figure: i % 5 === 0 });
  for (let i = 0; i < 40; i += 1) questions.push({ versionId: `r-${i}`, section: 'READING', type: 'SINGLE_CHOICE', target: 'MEDIUM', stimulusVersionId: `p-${i % 20}`, figure: false });
  const first = selectGold(questions, { perSection: 10 });
  assert.deepEqual(first.map((item) => item.versionId), selectGold([...questions].reverse(), { perSection: 10 }).map((item) => item.versionId));
  const math = first.filter((item) => item.section === 'MATH');
  assert.equal(math.length, 10);
  assert.ok(math.every((item) => !item.figure));
  assert.ok(math.filter((item) => item.type === 'TRUE_FALSE_GROUP').length >= 1);
  assert.ok(math.filter((item) => item.type === 'SINGLE_CHOICE').length >= 6);
  const reading = first.filter((item) => item.section === 'READING');
  assert.equal(new Set(reading.map((item) => item.stimulusVersionId)).size, reading.length);
});

test('runs: one per passage, standalone questions fifteen at a time per section', () => {
  const standalone = Array.from({ length: 32 }, (_, i) => ({ versionId: `s${i}`, section: 'MATH', stimulusVersionId: null }));
  const passage = Array.from({ length: 5 }, (_, i) => ({ versionId: `p${i}`, section: 'READING', stimulusVersionId: 'P1' }));
  const runs = planRuns([...standalone, ...passage]);
  assert.deepEqual(runs.map((run) => [run.key, run.questions.length]), [['passage:P1', 5], ['MATH:0', 15], ['MATH:1', 15], ['MATH:2', 2]]);
});

test('the rater prompt carries the instructions, the passage once and the earlier reasons only on a third rating', () => {
  const prompt = raterPrompt({ instructions: 'RATE', items: [{ id: 'Q1', prompt: 'Câu hỏi', key: { optionId: 'a' } }], passage: 'Đoạn văn' });
  assert.match(prompt, /^RATE/);
  assert.equal(prompt.split('Đoạn văn').length, 2);
  assert.doesNotMatch(prompt, /earlierRatings/);
  const third = raterPrompt({ instructions: 'RATE', items: [{ id: 'Q1', prompt: 'x' }], peers: new Map([['Q1', [{ level: 'M1', reason: 'easy' }]]]) });
  assert.match(third, /earlierRatings/);
});

test('an AI adjudication keeps its provenance: the deciding model, its matching level and its rationale', () => {
  const raters = [{ role: 'A', rater: 'claude-sonnet', level: 'M3' }, { role: 'C', rater: 'claude-opus', level: 'M2', reason: 'Two steps, one source.' }];
  const evidence = ratingEvidence({ level: 'MEDIUM', confidence: 'MEDIUM', decidedBy: 'adjudicator', raters });
  assert.equal(evidence.decidedBy, 'adjudicator');
  assert.deepEqual(effectiveDifficulty(evidence, 'HARD'), { level: 'MEDIUM', source: 'AI', confidence: 'MEDIUM' });
  const refused = /deciding model, its matching level, rationale and MEDIUM confidence/;
  assert.throws(() => ratingEvidence({ level: 'MEDIUM', confidence: 'HIGH', decidedBy: 'adjudicator', raters }), refused);
  assert.throws(() => ratingEvidence({ level: 'HARD', confidence: 'MEDIUM', decidedBy: 'adjudicator', raters }), refused);
  assert.throws(() => ratingEvidence({ level: 'MEDIUM', confidence: 'MEDIUM', decidedBy: 'adjudicator', raters: [{ ...raters[1], reason: ' ' }] }), refused);
  assert.throws(() => ratingEvidence({ level: 'MEDIUM', confidence: 'MEDIUM', decidedBy: 'adjudicator', raters: [raters[0]] }), refused);
  assert.throws(() => ratingEvidence({ level: 'MEDIUM', confidence: 'OWNER', decidedBy: 'reviewer', raters }), /Unknown difficulty decision source/);
});
