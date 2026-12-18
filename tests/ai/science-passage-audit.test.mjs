import assert from 'node:assert/strict';
import test from 'node:test';
import { needsSciencePassage, sciencePassageWithholdSpec, servedScienceWithoutPassage, SCIENCE_PASSAGE_REQUIRED } from '../../src/local/science-passage.mjs';
import { parseCorrectionSpec } from '../../src/local/bank-correction.mjs';
import { localProblems } from '../../src/local/admin/ai-studio.mjs';
import { auditSnapshot } from '../../scripts/science-passage-audit.mjs';

const detail = (overrides) => ({ versionId: '00000000-0000-4000-8000-000000000001', displayId: 'Q-1', section: 'SCIENCE', eligible: true,
  stimulusVersionId: null, sources: ['Corpus biology captures'], interactionType: 'SINGLE_CHOICE', ...overrides });

test('a Science question needs a passage reference; other sections do not', () => {
  assert.equal(needsSciencePassage({ subject: 'SCIENCE', passage_ref: null }), true);
  assert.equal(needsSciencePassage({ subject: 'SCIENCE' }), true);
  assert.equal(needsSciencePassage({ subject: 'SCIENCE', passage_ref: '  ' }), true);
  assert.equal(needsSciencePassage({ subject: 'SCIENCE', passage_ref: 'P1' }), false);
  assert.equal(needsSciencePassage({ subject: 'MATH', passage_ref: null }), false);
});

test('the audit lists only served Science versions without a stimulus and writes a valid WITHHOLD spec', () => {
  const details = [
    detail({ displayId: 'Q-B', versionId: '00000000-0000-4000-8000-00000000000b' }),
    detail({ displayId: 'Q-A', versionId: '00000000-0000-4000-8000-00000000000a' }),
    detail({ displayId: 'Q-C', stimulusVersionId: '00000000-0000-4000-8000-0000000000cc' }),
    detail({ displayId: 'Q-D', eligible: false }),
    detail({ displayId: 'Q-E', section: 'MATH' }),
  ];
  assert.deepEqual(servedScienceWithoutPassage(details).map((row) => row.displayId), ['Q-A', 'Q-B']);
  const audit = auditSnapshot({ bank: { details } });
  assert.deepEqual([audit.servedScience, audit.withoutPassage], [3, 2]);
  const spec = parseCorrectionSpec(audit.spec);
  assert.deepEqual(spec.items.map((item) => [item.action, item.classification]), [['WITHHOLD', 'MISSING_PASSAGE'], ['WITHHOLD', 'MISSING_PASSAGE']]);
  assert.equal(sciencePassageWithholdSpec([]), null);
});

test('the AI studio reports a standalone Science question so the writer adds a passage', () => {
  const question = (id, passageRef) => ({ question_id: id, subject: 'SCIENCE', question_type: 'SINGLE_CHOICE', difficulty: 'EASY',
    topic: 'SCIENCE_REASONING', ...(passageRef ? { passage_ref: passageRef } : {}), content_blocks: [{ type: 'text', content: 'Câu hỏi?' }],
    response_config: { options: [{ option_id: 'A', content_blocks: [{ type: 'text', content: 'Một' }] }, { option_id: 'B', content_blocks: [{ type: 'text', content: 'Hai' }] }] },
    answer: { option_ids: ['A'] }, answer_validation: { match: 'EXACT_OPTION_SET' }, explanation: [{ type: 'text', content: 'Vì vậy.' }], tags: ['ai-original'] });
  const document = { format: 'tsa-question-set/1', batch_id: 'SCI-T', passages: [{ passage_id: 'P1', title: 'Thí nghiệm', content_blocks: [{ type: 'text', content: 'Một thí nghiệm.' }] }],
    questions: [question('SCI-T-000001', 'P1'), question('SCI-T-000002', null)] };
  const flagged = localProblems(document, new Set()).problems.filter((problem) => problem.code === SCIENCE_PASSAGE_REQUIRED);
  assert.deepEqual(flagged.map((problem) => problem.questionId), ['SCI-T-000002']);
});
