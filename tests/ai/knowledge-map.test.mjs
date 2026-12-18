import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { localProblems } from '../../src/local/admin/ai-studio.mjs';
import { FIXED_TOPICS, knowledgePrompt, loadKnowledgeMap, rankTopics, renderKnowledgeMapMarkdown, subtopicIndex, topicOfSubtopic,
  validateKnowledgeMap } from '../../src/local/knowledge-map.mjs';

const map = loadKnowledgeMap();

test('the committed handbook map is valid, has the fixed topics, and its generated doc is current', async () => {
  assert.deepEqual(validateKnowledgeMap(map), []);
  for (const section of map.sections) assert.deepEqual(section.topics.map((topic) => topic.code), [...FIXED_TOPICS[section.section]]);
  const index = subtopicIndex(map);
  assert.ok(index.size >= 60, 'every topic has its subtopics');
  for (const [code, entry] of index) assert.ok(code.startsWith(`${entry.topic}.`), code);
  const doc = await readFile(new URL('../../docs/question-bank/TSA_KNOWLEDGE_MAP.md', import.meta.url), 'utf8');
  assert.equal(doc, renderKnowledgeMapMarkdown(map), 'run npm run knowledge:doc');
});

test('validation names broken codes, missing topics and duplicates', () => {
  const broken = structuredClone(map);
  broken.sections[0].topics[0].subtopics[0].code = 'MATH.NUM.WRONG_PARENT';
  broken.sections[1].topics.pop();
  broken.sections[2].skills.push(structuredClone(broken.sections[2].skills[0]));
  broken.sections[2].topics[0].summary = 'too short';
  const errors = validateKnowledgeMap(broken).join('\n');
  assert.match(errors, /MATH\.NUM\.WRONG_PARENT: code must be MATH\.ALG\./);
  assert.match(errors, /READING: topics must be READING\.PRESS, READING\.SCITECH, READING\.SOCSCI, READING\.LIT/);
  assert.match(errors, /duplicate code SCIENCE\.SKILL\./);
  assert.match(errors, /SCIENCE\.PHYS: name, summary/);
});

test('subtopic codes resolve to their topic only within their section', () => {
  assert.equal(topicOfSubtopic(map, 'MATH', 'MATH.CALC.DERIVATIVES'), 'MATH.CALC');
  assert.equal(topicOfSubtopic(map, 'SCIENCE', 'SCIENCE.BIO.HEREDITY_POPULATION'), 'SCIENCE.BIO');
  assert.equal(topicOfSubtopic(map, 'READING', 'MATH.CALC.DERIVATIVES'), null);
  assert.equal(topicOfSubtopic(map, 'MATH', 'Classical probability'), null);
  assert.equal(topicOfSubtopic(map, 'MATH', undefined), null);
});

test('the writer prompt puts the least covered topics first and forbids copying the handbook', () => {
  const ranked = rankTopics(map, 'MATH', { 'MATH.ALG': 30, 'MATH.NUM': 2, 'MATH.CALC': 9 });
  assert.deepEqual(ranked.map((topic) => topic.code), ['MATH.GEO', 'MATH.STAT', 'MATH.NUM', 'MATH.CALC', 'MATH.ALG']);
  const full = knowledgePrompt(map, 'SCIENCE', { counts: { 'SCIENCE.PHYS': 40, 'SCIENCE.CHEM': 12, 'SCIENCE.BIO': 3 } });
  assert.match(full, /most needed first: SCIENCE\.BIO \(3\), SCIENCE\.CHEM \(12\), SCIENCE\.PHYS \(40\)/);
  assert.match(full, /Never copy handbook text or exercises; a question modelled on a handbook example must change its figures/);
  assert.match(full, /SCIENCE\.PHYS\.MECHANICS/);
  const compact = knowledgePrompt(map, 'READING', { compact: true });
  assert.ok(compact.length < full.length && compact.includes('READING.LIT.PROSE_REALISM') && !compact.includes('Typical tasks'));
});

test('the studio asks for a handbook subtopic code on every question', async () => {
  const example = JSON.parse(await readFile(new URL('../../docs/question-bank/examples/valid/single-choice.json', import.meta.url), 'utf8'));
  assert.deepEqual(localProblems(example, new Set()).problems, []);
  const free = structuredClone(example); free.questions[0].subtopic = 'Classical probability';
  const missing = structuredClone(example); delete missing.questions[0].subtopic;
  const otherSection = structuredClone(example); otherSection.questions[0].subtopic = 'READING.LIT.PROSE_REALISM';
  for (const document of [free, missing, otherSection]) {
    assert.deepEqual(localProblems(document, new Set()).problems.map((problem) => problem.code), ['HANDBOOK_SUBTOPIC']);
  }
});
