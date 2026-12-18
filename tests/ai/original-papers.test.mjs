import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { paperConfirmation, paperSlots, parsePaperDefinitions } from '../../src/local/original-papers.mjs';

const definitions = (papers) => ({ schemaVersion: 'original-papers/1', papers });

test('the committed paper definitions parse, cover each section at the exam length and name no official exam', async () => {
  const papers = parsePaperDefinitions(JSON.parse(await readFile(new URL('../../data/original-papers.json', import.meta.url), 'utf8')));
  assert.ok(papers.length >= 1);
  for (const paper of papers) {
    assert.match(paper.source, /không phải đề thi chính thức/);
    const slots = paperSlots(paper);
    for (const rule of paper.sections) {
      assert.equal(slots.filter((slot) => slot.section === rule.section).length, { MATH: 40, READING: 20, SCIENCE: 40 }[rule.section]);
    }
  }
});

test('numbered rules continue the paper numbering and tagged rules follow the shift and question tags', () => {
  const [paper] = parsePaperDefinitions(definitions([{ code: 'MOCK-A', name: 'Đề thử', source: 'Nguồn thử nghiệm',
    sections: { READING: { prefix: 'READ-S261215A-', first: 41 }, MATH: { batch: 'SRC-MATH-261124-A', kip: 2 } } }]));
  const index = new Map([
    ['SRC-MATH-261124-A-P1', [{ id: 'MATH-S261124A-000007', tags: ['kip-2', 'cau-3'] }, { id: 'MATH-S261124A-000008', tags: ['kip-1', 'cau-3'] }]],
    ['SRC-MATH-261124-B-P1', [{ id: 'MATH-S261124B-000001', tags: ['kip-2', 'cau-4'] }]],
  ]);
  const slots = paperSlots(paper, index);
  const reading = slots.filter((slot) => slot.section === 'READING');
  assert.deepEqual(reading[0], { section: 'READING', ordinal: 1, sourceNumber: 41, exchangeId: 'READ-S261215A-000041' });
  assert.equal(reading.at(-1).exchangeId, 'READ-S261215A-000060');
  const math = slots.filter((slot) => slot.section === 'MATH');
  assert.equal(math.length, 40);
  assert.equal(math[2].exchangeId, 'MATH-S261124A-000007', 'question 3 of shift 2');
  assert.equal(math[3].exchangeId, null, 'another batch is not part of the paper');
  assert.equal(paperConfirmation({ papers: [1], slots: [1, 2] }), 'PAPERS 1 SLOTS 2');
});

test('definitions refuse unknown sections, duplicate codes and rules without a slot source', () => {
  const base = { code: 'MOCK-A', name: 'Đề thử', source: 'Nguồn thử nghiệm' };
  assert.throws(() => parsePaperDefinitions(definitions([{ ...base, sections: { HISTORY: { prefix: 'MATH-X-', first: 1 } } }])), /unknown section/);
  assert.throws(() => parsePaperDefinitions(definitions([{ ...base, sections: { MATH: { prefix: 'MATH-XY-', first: 1 } } }, { ...base, sections: { MATH: { prefix: 'MATH-XY-', first: 1 } } }])), /duplicate code/);
  assert.throws(() => parsePaperDefinitions(definitions([{ ...base, sections: { MATH: {} } }])), /unknown slot rule/);
  assert.throws(() => parsePaperDefinitions(definitions([{ ...base, code: 'x', sections: { MATH: { prefix: 'MATH-XY-', first: 1 } } }])), /invalid code/);
  assert.throws(() => parsePaperDefinitions(definitions([{ ...base, sections: { MATH: { prefix: 'MATH-X-', first: 1 } } }])), /numbered rule/);
});
