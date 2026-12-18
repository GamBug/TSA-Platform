import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSpreadManifest, SECTION_TOPIC_COUNTS, topicCaps } from '../../src/modules/assembly/difficulty-shaping.mjs';
import { FIXED_TOPICS } from '../../src/local/knowledge-map.mjs';

const LEVELS = ['EASY', 'MEDIUM', 'HARD'];

function unit(index, sectionId = 'math-section-test') {
  return { id: `u-${String(index).padStart(4, '0')}`, sectionId,
    members: [{ versionId: `v-${index}`, questionId: `q-${index}`, groupId: `g-${index}`, sourceIds: ['src'], exposureCount: 0 }] };
}

function manifest(units, sections = [{ id: 'math-section-test', section: 'MATH', count: 40, durationSeconds: 3600 }]) {
  return { schemaVersion: 'assembly-manifest/4', algorithmVersion: 'assembly/1', blueprintVersionId: 'bp', blueprintHash: 'sha256:0',
    blueprint: { sections, excludedQuestionIds: [], maxPerSource: null, quotas: [] }, seed: 7, reuseMode: 'NEW_ONLY', bankRevision: '1',
    rightsVersions: [{ sourceId: 'src', versionId: 'rv', contentHash: 'sha256:1' }], historyQuestionIds: [], historyGroupIds: [],
    units, conflicts: [], limits: { maxNodes: 50000, maxUnits: 2000 } };
}

const countBy = (values) => values.reduce((map, value) => map.set(value, (map.get(value) ?? 0) + 1), new Map());

test('the caps follow the handbook map: a topic at most 1.5 times its even share, a subtopic at most 3 units', () => {
  for (const [section, topics] of Object.entries(FIXED_TOPICS)) assert.equal(SECTION_TOPIC_COUNTS[section], topics.length, section);
  assert.deepEqual(topicCaps('MATH', 40), { topic: 12, subtopic: 3 });
  assert.deepEqual(topicCaps('READING', 20), { topic: 8, subtopic: 3 });
  assert.deepEqual(topicCaps('SCIENCE', 40), { topic: 20, subtopic: 3 });
});

test('a labelled Math section keeps 4:3:3, at most 12 per topic and 3 per subtopic, even when one topic dominates stock', () => {
  const units = []; const ratings = {}; const labels = {};
  // 200 questions: 120 Algebra (6 subtopics), 80 spread over the four other topics (5 subtopics each).
  for (let index = 0; index < 200; index += 1) {
    units.push(unit(index));
    ratings[`v-${index}`] = LEVELS[index % 3];
    const topic = index < 120 ? 'MATH.ALG' : ['MATH.NUM', 'MATH.CALC', 'MATH.GEO', 'MATH.STAT'][index % 4];
    labels[`v-${index}`] = { topic, subtopic: `${topic}.S${index % (index < 120 ? 6 : 5)}` };
  }
  const spread = buildSpreadManifest(manifest(units), { ratings, labels });
  assert.ok(spread);
  const chosen = spread.manifest.units.map((entry) => entry.members[0].versionId);
  assert.equal(chosen.length, 40);
  const topics = countBy(chosen.map((id) => labels[id].topic));
  assert.ok(Math.max(...topics.values()) <= 12, JSON.stringify([...topics]));
  assert.ok(Math.max(...countBy(chosen.map((id) => labels[id].subtopic)).values()) <= 3);
  assert.deepEqual(spread.sectionSummary['math-section-test'].actual, { EASY: 16, MEDIUM: 12, HARD: 12, UNRATED: 0 });
  assert.deepEqual(spread.sectionSummary['math-section-test'].caps, { topic: 12, subtopic: 3 });
});

test('without ratings the caps still apply, and questions never seen come before those seen longest ago', () => {
  const units = []; const labels = {}; const questions = {};
  for (let index = 0; index < 60; index += 1) {
    units.push(unit(index));
    const topic = ['MATH.ALG', 'MATH.NUM', 'MATH.CALC', 'MATH.GEO', 'MATH.STAT'][index % 5];
    labels[`v-${index}`] = { topic, subtopic: `${topic}.S${Math.floor(index / 5) % 4}` };
    // 30 questions were seen in earlier attempts: 0-14 long ago, 15-29 recently.
    if (index < 30) questions[`q-${index}`] = index < 15 ? '2026-12-01T00:00:00Z' : '2026-12-17T00:00:00Z';
  }
  const spread = buildSpreadManifest(manifest(units), { labels, seen: { questions, groups: {} } });
  assert.ok(spread);
  const chosen = new Set(spread.manifest.units.map((entry) => Number(entry.id.slice(2))));
  assert.equal(chosen.size, 40);
  for (let index = 30; index < 60; index += 1) assert.ok(chosen.has(index), `unseen question ${index} is used`);
  assert.equal([...chosen].filter((index) => index >= 15 && index < 30).length, 0, 'recently seen questions are the last resort');
  assert.equal(spread.sectionSummary['math-section-test'].distance, null);
});

test('caps loosen step by step when stock cannot fill a section, and Reading passages count once per subtopic', () => {
  const units = []; const labels = {};
  // Six passages of five questions, all in one Reading subtopic: the strict 3-per-subtopic cap cannot fill 20.
  for (let passage = 0; passage < 6; passage += 1) {
    const members = [];
    for (let offset = 0; offset < 5; offset += 1) {
      const index = passage * 5 + offset;
      members.push({ versionId: `v-${index}`, questionId: `q-${index}`, groupId: `g-${index}`, sourceIds: ['src'], exposureCount: 0 });
      labels[`v-${index}`] = passage < 4
        ? { topic: 'READING.PRESS', subtopic: 'READING.PRESS.SOCIO_ECONOMICS' }
        : { topic: 'READING.LIT', subtopic: 'READING.LIT.PROSE_REALISM' };
    }
    units.push({ id: `p-${passage}`, sectionId: 'reading-section-test', members });
  }
  const sections = [{ id: 'reading-section-test', section: 'READING', count: 20, durationSeconds: 1800 }];
  const spread = buildSpreadManifest(manifest(units, sections), { labels });
  assert.ok(spread);
  assert.equal(spread.manifest.units.reduce((sum, entry) => sum + entry.members.length, 0), 20);
  // Two topics hold at most 8 + 8 questions, so no step with the topic cap can fill 20; the subtopic cap alone still
  // spreads the passages: at most 3 Press passages (15 questions) and both Literature passages.
  assert.deepEqual(spread.sectionSummary['reading-section-test'].caps, { topic: null, subtopic: 3 });
  const press = spread.manifest.units.filter((entry) => labels[entry.members[0].versionId].topic === 'READING.PRESS');
  assert.equal(press.length, 3);
  const empty = buildSpreadManifest(manifest(units.slice(0, 3), sections), { labels });
  assert.equal(empty, null, 'a section that cannot be filled keeps the full pool');
});
