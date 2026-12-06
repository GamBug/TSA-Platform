// The question type and level mix of the AI studio (owner requests 2026-11-29 and 2026-12-06). The shares live in
// coverage-targets.mjs; a batch follows a plan (bank-coverage.mjs) of per-type and per-level counts, and the platform
// checks the writer's batch against it the same way for types and levels.
import { apportion, planBatch } from './bank-coverage.mjs';
import { LEVELS, TYPE_SHARES } from './coverage-targets.mjs';

export { TYPE_SHARES } from './coverage-targets.mjs';
/** Types the section tests and the full test can deliver today. */
export const CHOICE_TYPES = Object.freeze(['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE_GROUP']);
export const ALL_TYPES = Object.freeze([...CHOICE_TYPES, 'NUMERIC', 'CLOZE', 'MATCHING']);
export const MIX_MODES = Object.freeze(['MIX', 'CHOICE']);
/** Smaller batches are usually a targeted request, so their mix is not checked. */
export const MIX_CHECK_FROM = 5;

/** How many questions of each type a batch of `count` should hold (largest remainder, ties in listed order). Pure. */
export const typeTargets = (section, mode, count) => apportion(TYPE_SHARES[mode][section], count);

const listed = (counts) => Object.entries(counts).filter(([, count]) => count > 0).map(([key, count]) => `${key} ${count}`).join(', ');

/** The fixed plan (no gap filling): the type shares and 4:3:3. Pure. */
export const fixedPlan = (section, mode, size = 10) => planBatch({ section, size, mode });

/** The type and level rules the writer reads in "This batch": the plan as a numbered slot table. Pure. */
export function mixInstructions(section, mode, plan = fixedPlan(section, mode)) {
  const lines = [
    mode === 'CHOICE' ? `Question types for new questions: only ${CHOICE_TYPES.join(', ')}.`
      : `Question types for new questions: all of ${Object.keys(TYPE_SHARES.MIX[section]).join(', ')}.`,
    plan.gapFill ? `Batch plan: the platform planned these ${plan.size} questions from what the Bank is missing, and checks the batch against it.`
      : `Batch plan: the standard mix of ${plan.size} questions; the platform checks the batch against it.`,
    ...plan.slots.map((slot, index) => `${index + 1}. ${slot.type} · ${slot.level}`),
    `Totals: types ${listed(plan.types)}; levels ${listed(plan.levels)}. A batch of another size keeps these proportions.`,
  ];
  if (plan.gaps?.length) lines.push(`Largest gaps in the Bank (questions still missing): ${plan.gaps.map((gap) => `${gap.type} ${gap.level} ${gap.deficit}`).join(', ')}.`);
  if (plan.passageSize) {
    lines.push(`Each passage of about ${plan.passageSize} questions is test-shaped on its own: at least 3 question types, one of them CLOZE, MATCHING or NUMERIC, and levels close to 4:3:3. Spread the slots over the passages that way.`);
  }
  lines.push('A level is the reasoning a strong grade-12 student needs (EASY one step on one place; HARD several steps, or several places combined), not the length or the wording.',
    'If the owner\'s message names types, levels or counts, follow the owner. A transcription always keeps the type and level of the source.');
  return lines.join('\n');
}

/** Counts of a plan scaled to `count` questions. Pure. */
const scaled = (counts, count) => (Object.values(counts).reduce((total, value) => total + value, 0) === count ? counts : apportion(counts, count));

/**
 * What is off the plan in a new batch, or null: a type or level that should appear is missing, or a count differs from
 * the plan (scaled to the batch's size) by more than one. Pure.
 */
export function mixProblem(document, plan) {
  const questions = document?.questions ?? [];
  if (questions.length < MIX_CHECK_FROM) return null;
  const wantedTypes = scaled(plan.types, questions.length), wantedLevels = scaled(plan.levels, questions.length);
  const foundTypes = {}, foundLevels = {};
  for (const question of questions) {
    foundTypes[question?.question_type] = (foundTypes[question?.question_type] ?? 0) + 1;
    const level = LEVELS.includes(question?.difficulty) ? question.difficulty : 'NONE';
    foundLevels[level] = (foundLevels[level] ?? 0) + 1;
  }
  const off = (wanted, found) => Object.keys({ ...wanted, ...found }).some((key) => {
    const want = wanted[key] ?? 0, have = found[key] ?? 0;
    return (want > 0 && have === 0) || Math.abs(have - want) > 1;
  });
  if (!off(wantedTypes, foundTypes) && !off(wantedLevels, foundLevels)) return null;
  return `PLAN: a batch of ${questions.length} should hold about types ${listed(wantedTypes)} and levels ${listed(wantedLevels)}; `
    + `this one holds types ${listed(foundTypes)} and levels ${listed(foundLevels)}. Replace or rewrite just enough questions to match, on the `
    + 'same passages: change a question\'s type, or change its reasoning demand and then its "difficulty" label (never relabel a question without '
    + 'changing what it asks). If the owner\'s message asks for particular types, levels or counts, keep them and send the batch unchanged.';
}

