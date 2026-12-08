import assert from 'node:assert/strict';
import test from 'node:test';
import { assignBlueprints, BLUEPRINTS, blueprintInstructions, firstSentenceCounts, harderMessage, paragraphProblem, paragraphRefs, thinkingProblems } from '../../src/local/admin/thinking-lint.mjs';

const text = (content) => [{ type: 'text', content }];
const passage = (id, wordCount) => ({ passage_id: id, title: 'Bài đọc', content_blocks: text(Array.from({ length: wordCount }, (_, index) => `từ${index % 50}`).join(' ')), asset_refs: [] });
const question = (index, { stem = `Câu hỏi số ${index} về toàn bài?`, skill = 'inference', difficulty = 'MEDIUM', explanation = 'Đoạn 2 nêu ý này.', passageRef = 'P1' } = {}) => ({
  question_id: `READ-T-${String(index).padStart(6, '0')}`, question_type: 'SINGLE_CHOICE', difficulty, passage_ref: passageRef,
  tags: skill ? [`skill-${skill}`] : [], content_blocks: text(stem), explanation: text(explanation),
});
const codes = (problems) => problems.map((problem) => `${problem.code}:${problem.questionId ?? '-'}`);

/** The shape of the stored AI Reading batch GPT-READING-261125-B, rebuilt without its text: 8 of 10 stems name the
 * paragraph, 6 of 10 are detail questions, no HARD question, a short passage. */
function weakBatch() {
  const skills = ['detail', 'detail', 'detail', 'detail', 'detail', 'detail', 'main-idea', 'inference', 'vocabulary', 'author-view'];
  return { passages: [passage('P1', 520)], questions: skills.map((skill, index) => question(index + 1, { skill,
    stem: index < 8 ? `Theo đoạn ${(index % 5) + 1}, điều nào sau đây đúng?` : 'Ý nào phù hợp với cả bài?', difficulty: index < 6 ? 'EASY' : 'MEDIUM' })) };
}

/** A hand-made passing passage: 900 words, the skill counts, three HARD questions that name two paragraphs each. */
function goodBatch() {
  const rows = [['main-idea', 'HARD', 'Đoạn 1 và đoạn 6 cho thấy …'], ['detail', 'EASY', 'Đoạn 2 nêu rõ …'], ['detail', 'EASY', 'Đoạn 3 nêu rõ …'],
    ['inference', 'MEDIUM', 'Suy ra từ đoạn 4.'], ['inference', 'HARD', 'Kết hợp đoạn 2 với đoạn 5 …'], ['evaluation', 'HARD', 'Đoạn thứ ba và đoạn cuối …'],
    ['evaluation', 'MEDIUM', 'Đoạn 5.'], ['structure', 'EASY', 'Đoạn 4.'], ['author-view', 'MEDIUM', 'Đoạn 6.'], ['vocabulary', 'EASY', 'Đoạn 1.']];
  return { passages: [passage('P1', 900)], questions: rows.map(([skill, difficulty, explanation], index) => question(index + 1, { skill, difficulty, explanation,
    stem: index === 1 ? 'Theo đoạn 2, số liệu nào được nêu?' : `Câu ${index + 1}: ý nào đúng với lập luận của tác giả?` })) };
}

test('paragraph references are read from Vietnamese stems and explanations', () => {
  assert.deepEqual([...paragraphRefs('Theo đoạn 4, tác giả cho rằng')], ['4']);
  assert.deepEqual([...paragraphRefs('Kết hợp đoạn 2 và 5; đoạn thứ ba; đoạn cuối')].sort(), ['2', '3', '5', 'last']);
  assert.deepEqual([...paragraphRefs('Đoạn (3) cho biết; đoạn văn số 6')].sort(), ['3', '6']);
  assert.equal(paragraphRefs('Ý chính của toàn bài là gì?').size, 0);
  assert.equal(paragraphRefs('Đoạn văn trên nói về').size, 0, '"đoạn văn" alone names no paragraph');
});

test('the stored weak Reading shape fails every rule, a hand-made passage passes', () => {
  const weak = thinkingProblems(weakBatch(), { section: 'READING' });
  const found = new Set(weak.map((problem) => problem.code));
  assert.deepEqual([...found].sort(), ['PASSAGE_LENGTH', 'SKILL_MIX', 'STEM_CITES_PARAGRAPH']);
  assert.ok(weak.some((problem) => problem.code === 'STEM_CITES_PARAGRAPH' && problem.questionId === null && /8 stems name a paragraph/.test(problem.message)));
  assert.ok(weak.some((problem) => problem.code === 'STEM_CITES_PARAGRAPH' && problem.questionId === 'READ-T-000007'), 'a MEDIUM stem names a paragraph');
  assert.match(weak.find((problem) => problem.code === 'SKILL_MIX').message, /detail 6.*detail at most 2.*inference at least 2/);
  assert.match(weak.find((problem) => problem.code === 'PASSAGE_LENGTH').message, /520 words.*800-1000/);
  assert.deepEqual(thinkingProblems(goodBatch(), { section: 'READING' }), []);
});

test('HARD needs two places, every Reading question needs one skill tag, Math is not linted', () => {
  const batch = goodBatch();
  batch.questions[4].explanation = text('Đoạn 5 nêu rõ điều này.');
  batch.questions[7].tags = ['skill-structure', 'skill-detail'];
  assert.deepEqual(codes(thinkingProblems(batch, { section: 'READING' })), ['SKILL_MIX:READ-T-000008', 'HARD_SINGLE_SPAN:READ-T-000005']);
  const science = { passages: [passage('S1', 200)], questions: [question(1, { stem: 'Theo đoạn 2, nhiệt độ', difficulty: 'HARD', skill: null, passageRef: 'S1' })] };
  assert.deepEqual(codes(thinkingProblems(science, { section: 'SCIENCE' })), ['STEM_CITES_PARAGRAPH:READ-T-000001'], 'Science gets only the stem rule');
  assert.deepEqual(thinkingProblems({ questions: [question(1, { stem: 'Theo đoạn 1', passageRef: null })] }, { section: 'MATH' }), []);
  const short = { passages: [passage('P1', 300)], questions: [question(1, { skill: 'detail' }), question(2, { skill: 'detail' }), question(3, { skill: 'detail' })] };
  assert.deepEqual(thinkingProblems(short, { section: 'READING' }), [], 'a short passage keeps no skill counts and no length rule');
});

test('the paragraph audit, blueprints and the harder message', () => {
  const document = { passages: [{ passage_id: 'P1' }, { passage_id: 'P2' }] };
  const audit = [1, 2, 3, 4, 5].map((paragraph) => ({ passage_id: 'P1', paragraph, main_idea: paragraph <= 3 ? 'FIRST' : 'LAST' }))
    .concat([1, 2].map((paragraph) => ({ passage_id: 'P2', paragraph, main_idea: 'first' })));
  assert.deepEqual(firstSentenceCounts(audit), { P1: 3, P2: 2 });
  assert.match(paragraphProblem(audit, document), /^FIX · PARAGRAPHS[\s\S]*- P1: paragraphs 1, 2, 3/);
  assert.doesNotMatch(paragraphProblem(audit, document), /- P2/);
  assert.equal(paragraphProblem(audit.filter((entry) => entry.passage_id === 'P2'), document), null);
  assert.equal(paragraphProblem([{ passage_id: 'OTHER', paragraph: 1, main_idea: 'FIRST' }], document), null);

  assert.deepEqual(assignBlueprints({}, 2), ['delayed-thesis', 'problem-solutions']);
  assert.deepEqual(assignBlueprints({ 'delayed-thesis': 2, 'problem-solutions': 1, 'two-viewpoints': 1, 'revised-explanation': 1, 'limited-finding': 1 }, 1), ['implied-comparison']);
  assert.match(blueprintInstructions(['two-viewpoints']), /^Passage 1 blueprint: two-viewpoints: .*Tag every question of the passage blueprint-two-viewpoints/);
  assert.equal(Object.keys(BLUEPRINTS).length, 6);
  assert.match(harderMessage([{ id: 'Q-1', slot: 'HARD', rated: 'MEDIUM', reasons: ['one inference'] }]), /^FIX · HARDER[\s\S]*- Q-1: slot HARD, rated MEDIUM\. Raters: one inference/);
  // Jev can decide a level alone, so the message does not promise two independent raters.
  assert.match(harderMessage([]), /^FIX · HARDER: the difficulty raters rated these questions below the level of their slot\. /);
  assert.doesNotMatch(harderMessage([]), /two independent/);
});
