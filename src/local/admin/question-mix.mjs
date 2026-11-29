// The question type mix of the AI studio (owner request 2026-11-29). HUST publishes no proportions, so these shares
// are a practice choice informed by the recalled TSA 2026 questions and transcribed practice sets held in the Bank:
// many typed and drag-and-drop answers in Math, mostly choice in Reading. Edit the numbers here.

/** Types the section tests and the full test can deliver today. */
export const CHOICE_TYPES = Object.freeze(['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE_GROUP']);
export const ALL_TYPES = Object.freeze([...CHOICE_TYPES, 'NUMERIC', 'CLOZE', 'MATCHING']);
export const MIX_MODES = Object.freeze(['MIX', 'CHOICE']);
/** Smaller batches are usually a targeted request, so their mix is not checked. */
export const MIX_CHECK_FROM = 5;

const CHOICE_SHARES = Object.freeze({ SINGLE_CHOICE: 6, TRUE_FALSE_GROUP: 3, MULTIPLE_CHOICE: 1 });
/** Questions of each type in a batch of 10. */
export const TYPE_SHARES = Object.freeze({
  MIX: Object.freeze({
    MATH: Object.freeze({ SINGLE_CHOICE: 3, TRUE_FALSE_GROUP: 2, NUMERIC: 3, MATCHING: 1, CLOZE: 1 }),
    READING: Object.freeze({ SINGLE_CHOICE: 4, TRUE_FALSE_GROUP: 2, MATCHING: 2, MULTIPLE_CHOICE: 1, CLOZE: 1 }),
    SCIENCE: Object.freeze({ SINGLE_CHOICE: 3, TRUE_FALSE_GROUP: 2, NUMERIC: 2, MATCHING: 1, MULTIPLE_CHOICE: 1, CLOZE: 1 }),
  }),
  CHOICE: Object.freeze({ MATH: CHOICE_SHARES, READING: CHOICE_SHARES, SCIENCE: CHOICE_SHARES }),
});

/** How many questions of each type a batch of `count` should hold (largest remainder, ties in listed order). Pure. */
export function typeTargets(section, mode, count) {
  const shares = Object.entries(TYPE_SHARES[mode][section]);
  const total = shares.reduce((sum, [, share]) => sum + share, 0);
  const rows = shares.map(([type, share], index) => {
    const exact = (count * share) / total;
    return { type, index, whole: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = count - rows.reduce((sum, row) => sum + row.whole, 0);
  for (const row of [...rows].sort((a, b) => b.rest - a.rest || a.index - b.index)) { if (left <= 0) break; row.whole += 1; left -= 1; }
  return Object.fromEntries(rows.map((row) => [row.type, row.whole]));
}

const listed = (counts) => Object.entries(counts).filter(([, count]) => count > 0).map(([type, count]) => `${type} ${count}`).join(', ');

/** The type rules the writer reads in "This batch". Pure. */
export function mixInstructions(section, mode) {
  return [
    mode === 'CHOICE' ? `Question types for new questions: only ${CHOICE_TYPES.join(', ')}.`
      : `Question types for new questions: all of ${Object.keys(TYPE_SHARES.MIX[section]).join(', ')}.`,
    `Type mix: a batch of 10 holds ${listed(typeTargets(section, mode, 10))}; a batch of 5 holds ${listed(typeTargets(section, mode, 5))}; keep the same proportions for other sizes.`,
    'If the owner\'s message names types or counts, follow the owner. A transcription always keeps the type of the source.',
  ].join('\n');
}

/**
 * What is unbalanced in a new batch, or null: a type that should appear is missing, or a type exceeds its target by more
 * than one. Pure.
 */
export function mixProblem(document, section, mode) {
  const questions = document?.questions ?? [];
  if (questions.length < MIX_CHECK_FROM) return null;
  const targets = typeTargets(section, mode, questions.length);
  const actual = {};
  for (const question of questions) actual[question?.question_type] = (actual[question?.question_type] ?? 0) + 1;
  const off = Object.keys({ ...targets, ...actual }).some((type) => {
    const wanted = targets[type] ?? 0, found = actual[type] ?? 0;
    return (wanted > 0 && found === 0) || found > wanted + 1;
  });
  return off ? `TYPE_MIX: a batch of ${questions.length} should hold about ${listed(targets)}; this one holds ${listed(actual)}. `
    + 'Replace or rewrite just enough questions to match, on the same passages and level. If the owner\'s message asks for '
    + 'particular types or counts, keep them and send the batch unchanged.' : null;
}
