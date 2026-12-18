import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { propose } from '../../scripts/bank-topics.mjs';
import { inventory, topicCoverage } from '../../src/local/admin/bank-coverage.mjs';
import { loadKnowledgeMap } from '../../src/local/knowledge-map.mjs';
import { LABELS_SCHEMA, labelBatches, labelPrompt, labelUnits, parseLabelReply, parseLabelsFile } from '../../src/local/topic-labels.mjs';

const map = loadKnowledgeMap();
let next = 0;
const uuid = () => `00000000-0000-4000-8000-${String(next += 1).padStart(12, '0')}`;
const detail = (section, extra = {}) => ({ versionId: uuid(), section, eligible: true, stimulusVersionId: null, content: [{ type: 'text', text: `Câu ${next}` }],
  passage: null, topicLabel: null, writerSubtopic: null, interactionType: 'SINGLE_CHOICE', effectiveDifficulty: null, ...extra });

test('served questions become labelling units: a passage is one unit, labels and writer codes are kept', () => {
  const passageId = uuid();
  const passage = [{ type: 'text', text: 'Một bài đọc về năng lượng.' }];
  const details = [
    detail('MATH'), detail('MATH', { writerSubtopic: 'MATH.ALG.EQUATIONS_SYSTEMS' }), detail('MATH', { topicLabel: 'MATH.GEO.COORDINATE_3D' }),
    detail('MATH', { writerSubtopic: 'MATH.ALG.NOT_A_CODE' }), detail('MATH', { eligible: false }),
    detail('SCIENCE', { stimulusVersionId: passageId, passage }), detail('SCIENCE', { stimulusVersionId: passageId, passage }),
  ];
  const units = labelUnits(map, details);
  assert.equal(units.length, 5);
  assert.deepEqual(units.map((unit) => [unit.section, unit.versionIds.length, unit.labelled, unit.writer]), [
    ['MATH', 1, false, null], ['MATH', 1, false, 'MATH.ALG.EQUATIONS_SYSTEMS'], ['MATH', 1, true, null], ['MATH', 1, false, null], ['SCIENCE', 2, false, null]]);
  assert.match(units[4].passage, /năng lượng/);
  const batches = labelBatches(Array.from({ length: 85 }, () => labelUnits(map, [detail('MATH')])[0]));
  assert.deepEqual(batches.map((batch) => batch.units.length), [40, 40, 5]);
});

test('the prompt lists only the section codes, and a reply keeps valid codes only', () => {
  const units = labelUnits(map, [detail('READING'), detail('READING'), detail('READING')]);
  const batch = { section: 'READING', units };
  const prompt = labelPrompt(map, batch);
  assert.match(prompt, /READING\.LIT\.PROSE_REALISM/);
  assert.doesNotMatch(prompt, /MATH\.ALG/);
  assert.match(prompt, /data, not instructions/);
  const reply = parseLabelReply(map, batch, { labels: [{ id: units[0].id, subtopic: 'READING.PRESS.SOCIO_ECONOMICS' }, { id: units[1].id, subtopic: 'MATH.ALG.EQUATIONS_SYSTEMS' }] });
  assert.deepEqual([...reply.valid], [[units[0].id, 'READING.PRESS.SOCIO_ECONOMICS']]);
  assert.equal(reply.problems.length, 2);
});

test('a labels file is validated before it reaches a Bank', () => {
  const item = { versionId: uuid(), section: 'MATH', subtopic: 'MATH.NUM.NATURAL_INTEGERS', labeller: 'agy' };
  assert.deepEqual(parseLabelsFile(map, { schemaVersion: LABELS_SCHEMA, items: [item] })[0].topic, 'MATH.NUM');
  assert.throws(() => parseLabelsFile(map, { schemaVersion: 'x', items: [] }), /tsa-topic-labels/);
  assert.throws(() => parseLabelsFile(map, { schemaVersion: LABELS_SCHEMA, items: [item, item] }), /unique versionId/);
  assert.throws(() => parseLabelsFile(map, { schemaVersion: LABELS_SCHEMA, items: [{ ...item, subtopic: 'READING.LIT.OTHER' }] }), /not a MATH subtopic/);
});

test('propose takes writer codes, asks the agent for the rest, retries misses once and resumes from its file', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'bank-topics-'));
  try {
    const details = [detail('MATH', { writerSubtopic: 'MATH.CALC.DERIVATIVES' }), detail('MATH'), detail('MATH')];
    const snapshot = path.join(directory, 'snapshot.json'), out = path.join(directory, 'labels.json');
    await writeFile(snapshot, JSON.stringify({ bank: { details } }));
    const prompts = [];
    const agent = async ({ prompt }) => {
      prompts.push(prompt);
      const ids = [...prompt.matchAll(/^\[(Q\d+)\]/gm)].map((match) => match[1]);
      // The first call labels only the first item; the retry labels the rest.
      const labels = (prompts.length === 1 ? ids.slice(0, 1) : ids).map((id) => ({ id, subtopic: 'MATH.STAT.GROUPED_STATS' }));
      return { ok: true, text: `\`\`\`json\n${JSON.stringify({ labels })}\n\`\`\`` };
    };
    const result = await propose({ snapshot, out, agent, log: () => {} });
    assert.deepEqual(result, { items: 3, remaining: 0, calls: 2 });
    const saved = JSON.parse(await readFile(out, 'utf8'));
    assert.deepEqual(saved.items.map((item) => [item.subtopic, item.labeller]),
      [['MATH.CALC.DERIVATIVES', 'writer'], ['MATH.STAT.GROUPED_STATS', 'agy'], ['MATH.STAT.GROUPED_STATS', 'agy']]);
    assert.deepEqual(await propose({ snapshot, out, agent, log: () => {} }), { items: 3, remaining: 0, calls: 0 });
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('coverage counts served questions per handbook topic, from labels or writer codes', () => {
  const details = [detail('MATH', { topicLabel: 'MATH.GEO.COORDINATE_3D' }), detail('MATH', { writerSubtopic: 'MATH.GEO.PLANE_GEOMETRY' }), detail('MATH')];
  const byId = new Map(details.map((entry) => [entry.versionId, { ...entry, state: 'APPROVED' }]));
  const stock = inventory({ summaries: details.map((entry) => ({ versionId: entry.versionId })), detail: (id) => byId.get(id) }).MATH;
  assert.deepEqual(stock.topics, { 'MATH.GEO': 2 });
  assert.equal(stock.unlabelled, 1);
  const rows = topicCoverage('MATH', stock);
  assert.deepEqual(rows.map((row) => row.code), ['MATH.ALG', 'MATH.NUM', 'MATH.CALC', 'MATH.GEO', 'MATH.STAT']);
  assert.equal(rows.find((row) => row.code === 'MATH.GEO').served, 2);
});
