import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  agreementReport, applyPhrase, indexRatings, parseArgs, parseLabels, parseRater, planApply, raterView, runRate, tieredRuns,
} from '../../scripts/difficulty-rate.mjs';

const FEATURES = {
  M1: { steps: 1, sources: 1, transformation: 'NONE', familiarity: 'ROUTINE' },
  M2: { steps: 2, sources: 1, transformation: 'INFERENCE', familiarity: 'VARIATION' },
  M3: { steps: 4, sources: 2, transformation: 'SYNTHESIS', familiarity: 'NON_ROUTINE' },
};
/** A rating whose features follow the rule for `level`. */
const features = (level, extra = {}) => ({ ...FEATURES[level], lures: 1, seconds: 60, reason: 'r', level, ...extra });

test('the rater view shows text, options, key and explanation, not ids or the author target', () => {
  const view = raterView({ section: 'MATH', content: [{ type: 'text', text: 'Tính' }, { type: 'math', tex: 'x^2' }],
    interaction: { type: 'SINGLE_CHOICE', options: [{ id: 'a', content: [{ type: 'text', text: '1' }] }] },
    answer_key: { type: 'SINGLE_CHOICE', optionId: 'a' }, explanation: [{ type: 'text', text: 'Vì vậy' }], difficulty: { target: 'HARD' }, id: 'secret-id' });
  assert.deepEqual(view, { section: 'MATH', type: 'SINGLE_CHOICE', prompt: 'Tính $x^2$', options: [{ id: 'a', text: '1' }], key: { optionId: 'a' }, explanation: 'Vì vậy' });
});

test('command parsing, rater specs and labels', () => {
  assert.deepEqual(parseArgs(['rate', '--gold', '--limit', '30']), { command: 'rate', options: { gold: true, limit: '30' } });
  assert.throws(() => parseArgs(['rate', '--limit']), /needs a value/);
  assert.deepEqual(parseRater('codex::medium'), { spec: 'codex::medium', provider: 'codex', model: null, effort: 'medium' });
  assert.throws(() => parseRater('gpt:x'), /Unknown rater/);
  assert.throws(() => parseRater('openai:gpt-5-mini'), /Unknown rater/, 'the paid API is never a rater');
  assert.equal(parseRater('endpoint').provider, 'endpoint');
  const labels = parseLabels('gold,section,type,label\nG01,MATH,SINGLE_CHOICE,m3\nG02,MATH,CLOZE,\nG03,READING,SINGLE_CHOICE,M5\r\nG04,SCIENCE,SINGLE_CHOICE,M1\r\n');
  assert.deepEqual([...labels], [['G01', 'M3'], ['G04', 'M1']]);
  assert.equal(applyPhrase(12), 'APPLY 12 RATINGS');
});

const record = (id, extra = {}) => ({ versionId: id, contentHash: `sha256:${id}`, section: 'MATH', type: 'SINGLE_CHOICE', figure: false, fullTestPool: true,
  stimulusVersionId: null, passage: null, view: { section: 'MATH', type: 'SINGLE_CHOICE', prompt: `question ${id}`, key: { optionId: 'a' }, explanation: '' }, ...extra });
const line = (id, role, level) => ({ versionId: id, contentHash: `sha256:${id}`, role, rater: role, ...features(level) });

test('apply plans only decided questions, skips unchanged and owner-decided ones, and lists NEEDS_OWNER', () => {
  const records = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => record(id));
  const indexed = indexRatings([
    line('a', 'A', 'M3'), line('a', 'B', 'M3'),
    line('b', 'A', 'M1'), line('b', 'B', 'M3'),
    line('c', 'A', 'M1'), line('c', 'B', 'M2'),
    line('d', 'A', 'M2'), line('d', 'B', 'M2'),
    line('e', 'A', 'M2'), line('e', 'B', 'M2'),
    line('f', 'A', 'M1'),
  ]);
  const stored = new Map([['d', { level: 'MEDIUM', confidence: 'HIGH', decidedBy: 'ensemble' }], ['e', { level: 'HARD', confidence: 'OWNER', decidedBy: 'owner' }]]);
  const plan = planApply(records, indexed, stored);
  assert.deepEqual(plan.writes.map((write) => [write.versionId, write.level, write.confidence]), [['a', 'HARD', 'HIGH']]);
  assert.deepEqual(plan.writes[0].raters.map((rater) => rater.role), ['A', 'B']);
  assert.deepEqual(plan.counts, { DECIDED: 3, NEEDS_THIRD: 1, NEEDS_OWNER: 1, PENDING: 1, unchanged: 2 });
  assert.deepEqual(plan.needsOwner, [{ versionId: 'b', section: 'MATH', why: 'EASY_AGAINST_HARD' }]);
  assert.deepEqual(plan.unresolved, [{ versionId: 'c', section: 'MATH', status: 'NEEDS_THIRD' }, { versionId: 'f', section: 'MATH', status: 'PENDING' }]);
});

test('the agreement report holds numbers only and states the target', () => {
  const records = ['a', 'b', 'c'].map((id) => record(id));
  const gold = records.map((item, i) => ({ gold: `G0${i + 1}`, versionId: item.versionId, section: 'MATH' }));
  const labels = new Map([['G01', 'M1'], ['G02', 'M2'], ['G03', 'M3']]);
  const indexed = indexRatings([line('a', 'A', 'M1'), line('a', 'B', 'M1'), line('b', 'A', 'M2'), line('b', 'B', 'M2'), line('c', 'A', 'M3'), line('c', 'B', 'M3')]);
  const report = agreementReport({ gold, labels, records, indexed, raters: { A: 'claude:sonnet:medium', B: 'codex::medium' } });
  assert.equal(report.kappa, 1);
  assert.equal(report.met, true);
  assert.match(report.text, /Target .*: MET/);
  assert.doesNotMatch(report.text, /question a|sha256/);
  // No verdict while a gold question is unlabelled or not yet decided, however good the partial numbers look.
  const partial = agreementReport({ gold, labels: new Map([['G01', 'M1'], ['G03', 'M3']]), records, indexed, raters: {} });
  assert.equal(partial.kappa, 1);
  assert.equal(partial.met, false);
  assert.match(partial.text, /NO VERDICT YET \(1 unlabelled, 0 not yet decided\)/);
  const undecided = agreementReport({ gold, labels, records, indexed: indexRatings([line('a', 'A', 'M1'), line('a', 'B', 'M1'), line('c', 'A', 'M3'), line('c', 'B', 'M3')]), raters: {} });
  assert.match(undecided.text, /NO VERDICT YET \(0 unlabelled, 1 not yet decided\)/);
});

test('runs keep the full-test pool ahead of the rest, passages and standalone questions alike', () => {
  const runs = tieredRuns([record('rest-passage', { fullTestPool: false, stimulusVersionId: 'P9', section: 'READING' }), record('pool-standalone'),
    record('pool-passage', { stimulusVersionId: 'P1', section: 'READING' }), record('rest-standalone', { fullTestPool: false })]);
  assert.deepEqual(runs.map((run) => run.questions.map((item) => item.versionId)), [['pool-passage'], ['pool-standalone'], ['rest-passage'], ['rest-standalone']]);
});

test('rate refuses raters of one family and a ratings file written by other raters', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'tsa-difficulty-config-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, 'questions.jsonl'), JSON.stringify(record('a')) + '\n');
  const runAgent = async () => { throw new Error('no rater may run'); };
  await assert.rejects(runRate({ outDir: directory, raters: 'claude:sonnet:medium,claude:haiku:medium', runAgent, log: () => {} }), /different providers/);
  await writeFile(path.join(directory, 'ratings.jsonl'), JSON.stringify({ ...line('a', 'A', 'M2'), rater: 'agy::medium', rubricVersion: 'difficulty-rubric/1' }) + '\n');
  await assert.rejects(runRate({ outDir: directory, runAgent, log: () => {} }), /fresh --out-dir/);
});

test('rate: two raters, a third only on adjacent disagreements, failures stop a rater and the job resumes', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'tsa-difficulty-rate-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const records = [record('a'), record('b'), record('c'), record('p1', { stimulusVersionId: 'P', passage: 'Đoạn', section: 'READING' })];
  await writeFile(path.join(directory, 'questions.jsonl'), records.map((item) => JSON.stringify(item)).join('\n') + '\n');
  const levels = { claude: { a: 'M2', b: 'M1', c: 'M1', p1: 'M3' }, codex: { a: 'M2', b: 'M2', c: 'M3', p1: 'M3' }, third: { b: 'M2' } };
  const calls = [];
  let codexDown = true;
  const runAgent = async ({ provider, model, prompt }) => {
    const items = JSON.parse(prompt.slice(prompt.indexOf('## Items (JSON)') + 16));
    const who = model === 'opus' ? 'third' : provider;
    calls.push({ who, ids: items.map((item) => item.prompt), peers: items.some((item) => item.earlierRatings) });
    if (who === 'codex' && codexDown) return { ok: false, error: { kind: 'LIMIT', retry: false, message: 'limit' } };
    const id = (item) => item.prompt.replace('question ', '') || 'p1';
    return { ok: true, text: JSON.stringify({ ratings: items.map((item) => ({ id: item.id, ...features(levels[who][id(item)] ?? 'M2') })) }) };
  };
  records[3].view.prompt = 'question p1';
  await writeFile(path.join(directory, 'questions.jsonl'), records.map((item) => JSON.stringify(item)).join('\n') + '\n');
  const quiet = () => {};
  const first = await runRate({ outDir: directory, runAgent, log: quiet });
  assert.deepEqual(first.stopped, ['codex::medium']);
  assert.equal(calls.filter((call) => call.who === 'codex').length, 1, 'a rater at its limit gets no further runs');
  assert.deepEqual(first.summary, { DECIDED: 0, NEEDS_THIRD: 0, NEEDS_OWNER: 0, PENDING: 4 });
  codexDown = false;
  calls.length = 0;
  const second = await runRate({ outDir: directory, runAgent, log: quiet });
  assert.equal(calls.filter((call) => call.who === 'claude').length, 0, 'finished ratings are not repeated');
  assert.equal(calls.filter((call) => call.who === 'codex').length, 2);
  const third = calls.filter((call) => call.who === 'third');
  assert.deepEqual(third.map((call) => call.ids), [['question b']], 'only the adjacent disagreement gets a third rating');
  assert.equal(third[0].peers, true, 'the stronger rater of a known family sees both reasons');
  // a: M2/M2 decided; b: M1/M2 then M2; c: M1/M3 needs the owner; p1: M3/M3 decided.
  assert.deepEqual(second.summary, { DECIDED: 3, NEEDS_THIRD: 0, NEEDS_OWNER: 1, PENDING: 0 });
  const stored = (await readFile(path.join(directory, 'ratings.jsonl'), 'utf8')).trim().split('\n').map((text) => JSON.parse(text));
  assert.equal(stored.length, 9);
  assert.ok(stored.every((entry) => entry.rubricVersion === 'difficulty-rubric/1' && entry.featureLevel));
});
