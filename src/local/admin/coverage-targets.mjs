// Stock targets of the AI studio's gap planning (owner decision D5, 2026-12-06). A cell target is
// questions per test x tests of stock x type share x level share, apportioned by the largest remainder. Edit the numbers here.

/** Different tests per section the stock should fill without repeating a question. */
export const TESTS_OF_STOCK = 6;
/** Questions of one test, per section (HUST 2026 shape: Reading 2 passages of 10, Science 8 scenarios of 5). */
export const QUESTIONS_PER_TEST = Object.freeze({ MATH: 40, READING: 20, SCIENCE: 40 });
/** Questions of one passage in the passage sections. */
export const PASSAGE_SIZE = Object.freeze({ READING: 10, SCIENCE: 5 });
export const LEVELS = Object.freeze(['EASY', 'MEDIUM', 'HARD']);
/** Level shares M1:M2:M3 = 4:3:3. */
export const LEVEL_SHARES = Object.freeze({ EASY: 4, MEDIUM: 3, HARD: 3 });
/** A Math batch holds at most half HARD questions (5 of 10), so a plan never asks for a batch that is mostly hard. */
export const MATH_MAX_HARD_SHARE = 0.5;
/** Every level keeps at least this share of a Math batch (2 of 10), so a batch stays mixed when one level is full. */
export const MATH_MIN_LEVEL_SHARE = 0.2;
/** Fill-in and drag-and-drop types: a test-shaped passage holds at least one of them. */
export const TYPED_TYPES = Object.freeze(['CLOZE', 'MATCHING', 'NUMERIC']);
/** A test-shaped passage holds at least this many question types. */
export const PASSAGE_MIN_TYPES = 3;
/** The size the studio plans a batch for; the plan check scales it to the size the writer returned. */
export const BATCH_SIZE = 10;

// HUST publishes no type proportions, so these shares are a practice choice informed by the recalled TSA 2026 questions
// and transcribed practice sets held in the Bank: many typed and drag-and-drop answers in Math, mostly choice in Reading.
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
