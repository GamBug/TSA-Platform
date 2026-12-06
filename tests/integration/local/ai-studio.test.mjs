import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { agentArgs, explainFailure, parseAgyModels, parseCodexModels } from '../../../src/local/admin/ai-agents.mjs';
import { parseReview } from '../../../src/local/admin/ai-review.mjs';
import { createAiStudio, freeBatchLetter, localProblems, otherSection } from '../../../src/local/admin/ai-studio.mjs';
import { selectBankExamples } from '../../../src/local/admin/bank-examples.mjs';
import { batchIds, normalizeExchange } from '../../../src/local/admin/exchange-normalize.mjs';
import { CHOICE_TYPES, MIX_MODES, TYPE_SHARES, fixedPlan, mixInstructions, mixProblem, typeTargets } from '../../../src/local/admin/question-mix.mjs';

const EXAMPLE = JSON.parse(await readFile(new URL('../../../docs/question-bank/examples/valid/reading-passage.json', import.meta.url), 'utf8'));
const fence = (value) => `Report line.\n\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\``;

async function fakeBin(root, commands) {
  const bin = path.join(root, 'bin');
  await mkdir(bin, { recursive: true });
  for (const command of commands) await writeFile(path.join(bin, command), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  return bin;
}

/**
 * A fake agent CLI: `script` answers each call from the prompt; codex writes its reply to the -o file. Difficulty rater
 * runs go to `raters` (recorded in `calls.raters`); without it they return no rating, so the writer's labels stay.
 */
function fakeRun(script, calls, raters = null) {
  calls.raters ??= [];
  return async (executable, args, options) => {
    const name = path.basename(executable);
    if (args[0] === 'debug') return { exitCode: 0, stdout: JSON.stringify({ models: [{ slug: 'gpt-test', display_name: 'GPT Test', visibility: 'list', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'ultra' }] }] }), stderr: '' };
    const prompt = options.stdin ?? await readFile(path.join(options.cwd, 'PROMPT.md'), 'utf8');
    const role = prompt.includes('===== REVIEWER.md') ? 'reviewer' : prompt.startsWith('FIGURES') ? 'figures' : prompt.startsWith('# Difficulty rater') ? 'rater' : 'writer';
    if (role === 'rater') calls.raters.push({ name, args, prompt });
    else calls.push({ name, role, args, prompt, cwd: options.cwd });
    const answer = role === 'rater' ? (raters ? await raters({ name, prompt }) : { text: '{"ratings": []}' })
      : await script({ name, role, prompt, calls: calls.filter((call) => call.role === role).length, cwd: options.cwd });
    if (answer.exitCode && answer.exitCode !== 0) return { stdout: '', ...answer };
    if (name === 'codex') await writeFile(args[args.indexOf('-o') + 1], answer.text);
    return { exitCode: 0, stdout: name === 'codex' ? '' : answer.text, stderr: '' };
  };
}

function fakeJobs(log) {
  return {
    available: true,
    async checkAndImportOne({ only, importIt }) {
      const [folder, name] = only.split('/');
      log.push({ job: importIt ? 'import' : 'check', only });
      return { ok: true, imported: importIt, report: { taxonomyVersionId: 'pool', phrase: 'IMPORT 2', createdVersionIds: importIt ? ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'] : [],
        twinVersionIds: [], files: [{ folder, name, writes: 2, problems: [], missingFigures: [] }] } };
    },
    async ensurePool() { log.push({ job: 'pool' }); return { ok: true }; },
    async publishVersions({ versionIds }) { log.push({ job: 'publish', versionIds }); return { ok: true, output: 'Approved and published: 2' }; },
  };
}

const emptySnapshot = { summaries: [], detail: () => null, practicePoolTaxonomyId: 'pool' };

test('pure helpers: ids, normalisation, letters, problems, verdicts, model lists, failures', () => {
  const ids = batchIds({ section: 'READING', yymmdd: '261124', letter: 'B' });
  assert.equal(ids.batchId, 'GPT-READING-261124-B');
  const { document } = normalizeExchange(EXAMPLE, { section: 'READING', ids, now: new Date('2026-11-24T09:00:00.500Z') });
  assert.deepEqual(document.questions.map((question) => [question.question_id, question.passage_ref]),
    [['READ-G261124B-000001', 'READ-GP261124B-000001'], ['READ-G261124B-000002', 'READ-GP261124B-000001']]);
  assert.equal(document.questions[0].metadata.created_at, '2026-11-24T09:00:00Z');
  assert.ok(document.questions.every((question) => question.tags.includes('ai-original')));
  assert.deepEqual(localProblems(document, new Set()).problems, []);
  const numeric = structuredClone(document); numeric.questions[1].question_type = 'NUMERIC';
  assert.ok(localProblems(numeric, new Set(), { allowed: CHOICE_TYPES }).problems.some((problem) => problem.code === 'TYPE_NOT_ALLOWED' && problem.questionId === 'READ-G261124B-000002'));
  const labelled = structuredClone(document); labelled.questions[1].response_config = { rows: [{ row_id: 'r1', label: '$x^2$' }] };
  assert.ok(localProblems(labelled, new Set()).problems.some((problem) => problem.code === 'LABEL_NOT_PLAIN'));
  assert.equal(freeBatchLetter(['GPT-READING-261124-A', 'SRC-READING-261124-B-P1', 'GPT-MATH-261124-C'], 'READING', '261124', new Set(['C'])), 'D');
  const review = parseReview(fence({ reviews: [{ question_id: 'a', verdict: 'pass', my_answer: 'B', issues: [] }, { question_id: 'b', verdict: 'odd' }] }), ['a', 'b', 'c']);
  assert.deepEqual([...review.reviews].map(([id, value]) => [id, value.verdict]), [['a', 'PASS'], ['b', 'FIX'], ['c', 'FIX']]);
  assert.deepEqual(parseCodexModels('noise {"models":[{"slug":"m","visibility":"list","supported_reasoning_levels":[{"effort":"high"},{"effort":"ultra"}]},{"slug":"x","visibility":"hide"}]}'), [{ id: 'm', label: 'm', efforts: ['high'] }]);
  assert.deepEqual(parseAgyModels('Fetching available models...\ngemini-x\tGemini X\n'), [{ id: 'gemini-x', label: 'Gemini X', efforts: [] }]);
  assert.equal(explainFailure('claude', { exitCode: 1, stderr: 'Not logged in · Please run /login' }).kind, 'SIGNED_OUT');
  assert.equal(explainFailure('codex', { exitCode: 1, stderr: 'You have hit your usage limit' }).kind, 'LIMIT');
  assert.deepEqual(agentArgs('claude', { model: 'opus', effort: 'high', web: true, figures: false }).slice(0, 8), ['-p', '--no-session-persistence', '--output-format', 'text', '--model', 'opus', '--effort', 'high']);
  assert.ok(agentArgs('codex', { figures: true, replyFile: 'r', images: ['attachments/a.png'] }).join(' ').includes('--sandbox workspace-write'));
  assert.ok(agentArgs('agy', {}).at(-1).startsWith('--print=Read the file PROMPT.md'));
});

test('the type mix scales to the batch, flags only a lopsided new batch, and keeps long texts out of Math', () => {
  for (const mode of MIX_MODES) {
    for (const section of Object.keys(TYPE_SHARES[mode])) {
      assert.equal(Object.values(TYPE_SHARES[mode][section]).reduce((sum, share) => sum + share, 0), 10);
      for (let count = 1; count <= 40; count += 1) assert.equal(Object.values(typeTargets(section, mode, count)).reduce((sum, value) => sum + value, 0), count);
    }
  }
  const batch = (plan) => ({ questions: plan.slots.map((slot) => ({ question_type: slot.type, difficulty: slot.level })) });
  assert.equal(mixProblem(batch(fixedPlan('MATH', 'MIX')), fixedPlan('MATH', 'MIX')), null);
  assert.equal(mixProblem(batch(fixedPlan('SCIENCE', 'MIX', 5)), fixedPlan('SCIENCE', 'MIX', 5)), null);
  const singles = (count) => ({ questions: Array.from({ length: count }, () => ({ question_type: 'SINGLE_CHOICE', difficulty: 'EASY' })) });
  assert.match(mixProblem(singles(10), fixedPlan('READING', 'MIX')), /PLAN: .*MATCHING 2.*SINGLE_CHOICE 10/);
  assert.equal(mixProblem(singles(4), fixedPlan('MATH', 'MIX')), null, 'a small batch is a targeted request');
  assert.match(mixInstructions('MATH', 'CHOICE'), /only SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE_GROUP/);

  const text = (words) => [{ type: 'text', content: Array.from({ length: words }, () => 'chữ').join(' ') }];
  assert.equal(otherSection({ questions: [{ subject: 'READING' }] }, 'MATH'), 'READING');
  assert.equal(otherSection({ passages: [{ content_blocks: text(400) }], questions: [{ subject: 'MATH' }] }, 'MATH'), 'READING');
  assert.equal(otherSection({ passages: [{ content_blocks: text(80) }], questions: [{ subject: 'MATH' }] }, 'MATH'), null);
  assert.equal(otherSection({ passages: [{ content_blocks: text(900) }], questions: [{ subject: 'READING' }] }, 'READING'), null);
});

test('a lopsided batch is sent back once, and material of another subject stops the chat', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-mix-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex']);
    const calls = [], log = [];
    const lopsided = structuredClone(EXAMPLE);
    lopsided.questions = Array.from({ length: 5 }, (_, index) => {
      const question = { ...structuredClone(EXAMPLE.questions[0]), question_id: `READ-COMP-00000${index + 1}` };
      question.content_blocks[0].content = `Ý chính của đoạn văn là (câu ${index + 1})`;
      return question;
    });
    const run = fakeRun(async ({ role, prompt }) => {
      if (role === 'reviewer') {
        const ids = [...new Set([...prompt.matchAll(/"question_id":\s*"(READ-[^"]+)"/g)].map((match) => match[1]))];
        return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })) }) };
      }
      return { text: fence(lopsided) };
    }, calls);
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs(log), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run, now: () => new Date('2026-11-29T09:00:00Z') });
    const reading = await studio.create({ section: 'READING' });
    assert.equal(reading.settings.questionTypes, 'MIX');
    await studio.send(reading.id, { text: 'Một bài đọc, 5 câu một đáp án' });
    await studio.settle(reading.id);
    const kept = (await studio.get(reading.id)).messages.at(-1);
    assert.equal(kept.batch?.status, 'READY', String(kept.text));
    assert.equal(kept.batch.rounds, 1, 'the mix is asked for once; an unchanged reply is accepted');
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'writer', 'reviewer']);
    assert.match(calls[0].prompt, /Batch plan: the platform planned these 10 questions from what the Bank is missing/);
    assert.match(calls[0].prompt, /Totals: types SINGLE_CHOICE 4, TRUE_FALSE_GROUP 2, MATCHING 2, MULTIPLE_CHOICE 1, CLOZE 1; levels EASY 4, MEDIUM 3, HARD 3/);
    assert.match(calls[1].prompt, /FIX · PLAN:/);

    const math = await studio.create({ section: 'MATH' });
    await studio.send(math.id, { text: 'Chép các câu trong ảnh' });
    await studio.settle(math.id);
    const stopped = (await studio.get(math.id)).messages.at(-1);
    assert.equal(stopped.role, 'notice');
    assert.match(stopped.text, /belongs to Reading, but the chat is set to Math/);
    assert.deepEqual(stopped.actions, ['settings', 'retry']);
  } finally { await rm(root, { recursive: true, force: true }); }
});


const MATH_TEMPLATES = Object.fromEntries(await Promise.all([['SINGLE_CHOICE', 'single-choice.json'], ['TRUE_FALSE_GROUP', 'true-false-group.json'], ['MULTIPLE_CHOICE', 'multiple-choice.json']]
  .map(async ([type, file]) => [type, JSON.parse(await readFile(new URL(`../../../docs/question-bank/examples/valid/${file}`, import.meta.url), 'utf8')).questions[0]])));
/** A Math batch with one question per slot (types and levels as given). */
function mathBatch(slots) {
  return { format: 'tsa-question-set/1', batch_id: 'GPT-MATH-261206-Z', questions: slots.map(([type, level], index) => {
    const question = structuredClone(MATH_TEMPLATES[type]);
    question.question_id = `MATH-PLAN-${String(index + 1).padStart(6, '0')}`;
    question.difficulty = level;
    question.content_blocks = [...question.content_blocks, { type: 'text', content: `(biến thể ${index + 1})` }];
    return question;
  }) };
}
const slotsOf = (prompt) => [...prompt.split('===== This batch =====')[1].matchAll(/^\d+\. ([A-Z_]+) · (EASY|MEDIUM|HARD)$/gm)].map((match) => [match[1], match[2]]);

test('the studio plans each batch from the Bank, asks once for the plan, records plan against result, and fills a queue', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-plan-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex']);
    const calls = [], log = [];
    let mode = 'all-easy';
    const run = fakeRun(async ({ role, prompt }) => {
      if (role === 'reviewer') {
        const ids = [...new Set([...prompt.matchAll(/"question_id":\s*"(MATH-[^"]+)"/g)].map((match) => match[1]))];
        return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })) }) };
      }
      const slots = slotsOf(prompt);
      return { text: fence(mathBatch(mode === 'all-easy' ? slots.map(([type]) => [type, 'EASY']) : slots)) };
    }, calls);
    // The Bank already holds many easy single-choice questions, so the plan asks for the other levels first.
    const easy = Array.from({ length: 60 }, (_, index) => ({ versionId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`, section: 'MATH', state: 'APPROVED', eligible: true,
      interactionType: 'SINGLE_CHOICE', stimulusVersionId: null, effectiveDifficulty: { level: 'EASY' } }));
    const snapshot = { readAt: 'now', summaries: easy.map((item) => ({ versionId: item.versionId })), detail: (id) => easy.find((item) => item.versionId === id) ?? null, practicePoolTaxonomyId: 'pool' };
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs(log), getSnapshot: () => snapshot,
      env: { PATH: bin }, run, now: () => new Date('2026-12-06T09:00:00Z') });
    const chat = await studio.create({ section: 'MATH', questionTypes: 'CHOICE' });
    assert.equal(chat.settings.gapFill, true, 'gap filling is on by default');
    await studio.send(chat.id, { text: 'Mười câu trắc nghiệm' });
    await studio.settle(chat.id);
    const first = (await studio.get(chat.id)).messages.at(-1);
    assert.equal(first.batch?.status, 'READY', String(first.text));
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'writer', 'reviewer']);
    assert.match(calls[1].prompt, /FIX · PLAN: a batch of 10 should hold about types .* and levels EASY \d, MEDIUM \d, HARD \d; this one holds .*levels EASY 10/);
    assert.equal(first.batch.rounds, 1, 'the plan is asked for once; an unchanged reply is accepted');
    assert.equal(first.batch.plan.slots.length, 10);
    assert.ok(first.batch.plan.levels.EASY < 4, 'the Bank\'s easy stock lowers the EASY share');
    assert.deepEqual(first.batch.planActual.levels, { EASY: 10 });
    assert.deepEqual(Object.keys(first.batch.plan.types).sort(), [...CHOICE_TYPES].sort());

    mode = 'follow';
    calls.length = 0;
    await studio.fill(chat.id, { batches: 2 });
    await studio.settle(chat.id);
    const view = await studio.get(chat.id);
    const fills = view.messages.filter((message) => message.role === 'user' && message.fill);
    assert.deepEqual(fills.map((message) => message.text.match(/gap fill \d of \d/)?.[0]), ['gap fill 1 of 2', 'gap fill 2 of 2']);
    const batches = view.messages.filter((message) => message.batch).map((message) => message.batch);
    assert.deepEqual(batches.map((batch) => [batch.status, batch.rounds]), [['READY', 1], ['READY', 0], ['READY', 0]]);
    assert.notEqual(batches[1].batchId, batches[2].batchId, 'a gap fill writes a new batch, never a revision');
    assert.deepEqual(batches[2].planActual.levels, Object.fromEntries(Object.entries(batches[2].plan.levels).filter(([, count]) => count > 0)));
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'reviewer', 'writer', 'reviewer']);
    assert.doesNotMatch(calls[0].prompt, /The current unsaved batch is/);
    const coverage = await studio.coverage();
    const math = coverage.sections.find((entry) => entry.section === 'MATH');
    assert.equal(math.pending, 30, 'unpublished batches count as pending stock');
    assert.equal(math.served, 60);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('thinking demand: the lint and the paragraph audit are asked once, a blueprint is assigned, and the batch keeps what remains', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-thinking-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex', 'agy']);
    const calls = [], log = [];
    const pointing = structuredClone(EXAMPLE);
    pointing.questions[1].content_blocks[0].content = 'Theo đoạn 1, mỗi tối đọc mười lăm phút thì sau một năm đọc được khoảng';
    pointing.questions[1].difficulty = 'MEDIUM';
    const run = fakeRun(async ({ role, prompt }) => {
      if (role === 'reviewer') {
        const ids = [...new Set([...prompt.matchAll(/"question_id":\s*"(READ-[^"]+)"/g)].map((match) => match[1]))];
        const passage = prompt.split('===== Questions to review =====')[1].match(/"passage_id":\s*"(READ-[^"]+)"/)[1];
        return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })),
          paragraphs: [1, 2, 3].map((paragraph) => ({ passage_id: passage, paragraph, main_idea: 'FIRST' })) }) };
      }
      return { text: fence(pointing) };
    }, calls);
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs(log), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run, now: () => new Date('2026-12-06T09:00:00Z') });
    const chat = await studio.create({ section: 'READING' });
    assert.deepEqual([chat.settings.writer.model, chat.settings.writer.effort, chat.settings.rateDifficulty], ['opus', 'high', true], 'the strongest writer at high effort');
    await studio.send(chat.id, { text: 'Một bài đọc ngắn' });
    await studio.settle(chat.id);
    const batch = (await studio.get(chat.id)).messages.at(-1).batch;
    assert.equal(batch?.status, 'READY');
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'writer', 'reviewer', 'writer']);
    assert.match(calls[0].prompt, /===== Thinking-demand rules \(THINKING_DEMAND\.md\) =====/);
    assert.match(calls[0].prompt, /Passage 1 blueprint: delayed-thesis: /);
    assert.match(calls[0].prompt, /Curated exemplar \(examples\/valid\/reading-passage-inductive\.json\)/);
    assert.match(calls[1].prompt, /FIX · THINKING[\s\S]*READ-G261206A-000002: \[STEM_CITES_PARAGRAPH\] a MEDIUM stem must not name a paragraph/);
    assert.match(calls[3].prompt, /FIX · PARAGRAPHS[\s\S]*paragraphs 1, 2, 3 state their main idea/);
    assert.deepEqual(batch.lint.map((problem) => problem.code), ['STEM_CITES_PARAGRAPH'], 'what the writer did not fix stays visible');
    assert.deepEqual(Object.values(batch.paragraphAudit), [3]);
    assert.deepEqual(batch.blueprints, ['delayed-thesis']);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('two raters decide the level: a HARD slot rated MEDIUM gets one "harder" round, then keeps the rated level', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-raters-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex', 'agy']);
    const calls = [], log = [];
    const run = fakeRun(async ({ role, prompt }) => {
      if (role === 'reviewer') {
        const ids = [...new Set([...prompt.matchAll(/"question_id":\s*"(MATH-[^"]+)"/g)].map((match) => match[1]))];
        return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })) }) };
      }
      if (prompt.includes('===== Message from the platform =====\nFIX · HARDER')) {
        const current = JSON.parse(prompt.split('===== Your current batch (JSON) =====\n')[1].split('\n\n=====')[0]);
        for (const question of current.questions) if (question.difficulty === 'HARD') question.content_blocks.push({ type: 'text', content: '(nâng mức)' });
        return { text: fence(current) };
      }
      const batch = mathBatch(slotsOf(prompt));
      for (const question of batch.questions) question.content_blocks.push({ type: 'text', content: `(mức ${question.difficulty})` });
      return { text: fence(batch) };
    }, calls, async ({ prompt }) => {
      // Both raters agree with every label except HARD, which they rate M2.
      const items = JSON.parse(prompt.split('## Items (JSON)\n\n')[1]);
      const level = (item) => ({ EASY: 'M1', MEDIUM: 'M2', HARD: 'M2' })[item.prompt.match(/\(mức (EASY|MEDIUM|HARD)\)/)[1]];
      return { text: JSON.stringify({ ratings: items.map((item) => ({ id: item.id, steps: 2, sources: 1, transformation: 'INFERENCE', familiarity: 'VARIATION', lures: 1, seconds: 90, reason: 'Two steps.', level: level(item) })) }) };
    });
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs(log), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run, now: () => new Date('2026-12-06T09:00:00Z') });
    const chat = await studio.create({ section: 'MATH', questionTypes: 'CHOICE' });
    await studio.send(chat.id, { text: 'Mười câu' });
    await studio.settle(chat.id);
    const batch = (await studio.get(chat.id)).messages.at(-1).batch;
    assert.equal(batch?.status, 'READY', JSON.stringify((await studio.get(chat.id)).messages.at(-1)).slice(0, 400));
    const hardSlots = batch.plan.levels.HARD;
    assert.ok(hardSlots > 0);
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'reviewer', 'writer', 'reviewer']);
    assert.match(calls[2].prompt, /FIX · HARDER[\s\S]*slot HARD, rated MEDIUM\. Raters: MEDIUM: Two steps\. \| MEDIUM: Two steps\./);
    assert.equal(calls.raters.length, 4, 'two raters, then two again for the changed questions only');
    assert.equal(JSON.parse(calls.raters[2].prompt.split('## Items (JSON)\n\n')[1]).length, hardSlots);
    assert.equal(batch.planActual.levels.HARD ?? 0, 0, 'the rated level replaces the label');
    assert.equal(batch.planActual.levels.MEDIUM, batch.plan.levels.MEDIUM + hardSlots);
    const rated = batch.questions.filter((question) => question.rating?.status === 'DECIDED');
    assert.equal(rated.length, 10);
    assert.ok(batch.questions.every((question) => question.difficulty === question.rating.level));
    assert.equal(batch.document.questions.filter((question) => question.difficulty === 'HARD').length, 0, 'the saved batch carries the rated levels');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a rater out of quota leaves the writer\'s labels and says why on the batch', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-rater-limit-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex', 'agy']);
    const calls = [], log = [];
    const run = fakeRun(async ({ role, prompt }) => {
      if (role === 'reviewer') {
        const ids = [...new Set([...prompt.matchAll(/"question_id":\s*"(MATH-[^"]+)"/g)].map((match) => match[1]))];
        return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })) }) };
      }
      return { text: fence(mathBatch(slotsOf(prompt))) };
    }, calls, async ({ name, prompt }) => {
      if (name === 'agy') return { exitCode: 1, stderr: 'Error: quota exceeded for this model.' };
      const items = JSON.parse(prompt.split('## Items (JSON)\n\n')[1]);
      return { text: JSON.stringify({ ratings: items.map((item) => ({ id: item.id, steps: 1, sources: 1, transformation: 'RECALL', familiarity: 'ROUTINE', lures: 0, seconds: 30, reason: 'One step.', level: 'M1' })) }) };
    });
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs(log), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run, now: () => new Date('2026-12-06T09:00:00Z') });
    const chat = await studio.create({ section: 'MATH', questionTypes: 'CHOICE' });
    await studio.send(chat.id, { text: 'Mười câu' });
    await studio.settle(chat.id);
    const batch = (await studio.get(chat.id)).messages.at(-1).batch;
    assert.equal(batch?.status, 'READY');
    assert.match(batch.ratingNote, /rating run\(s\) did not answer \(Antigravity has reached its usage limit for now\./);
    assert.deepEqual(batch.planActual.levels, Object.fromEntries(Object.entries(batch.plan.levels).filter(([, count]) => count > 0)), 'one rater is not a decision');
    assert.ok(batch.questions.every((question) => question.rating?.status !== 'DECIDED'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('bank examples give Reading whole passages with every question and their keys', () => {
  const passage = [{ type: 'text', text: 'Năng lượng mặt trời ở Việt Nam phát triển nhanh.' }];
  const detail = (index, extra = {}) => ({ versionId: `v${index}`, displayId: `READ-X-${index}`, section: 'READING', state: 'APPROVED', answerKey: { type: 'SINGLE_CHOICE', optionId: 'B' },
    stimulusVersionId: 's1', passage, content: [{ type: 'text', text: `Câu hỏi ${index}` }], interaction: { type: 'SINGLE_CHOICE', options: [{ id: 'A', content: [{ type: 'text', text: 'x' }] }, { id: 'B', content: [{ type: 'text', text: 'y' }] }] },
    interactionType: 'SINGLE_CHOICE', explanation: [], difficulty: { target: 'EASY' }, ...extra });
  const details = [detail(1), detail(2), detail(3, { state: 'DRAFT' })];
  const snapshot = { summaries: details.map((item) => ({ versionId: item.versionId })), detail: (id) => details.find((item) => item.versionId === id) };
  const examples = selectBankExamples(snapshot, { section: 'READING', request: 'năng lượng mặt trời' });
  assert.equal(examples.count, 2);
  const math = (index, level) => ({ versionId: `m${index}`, displayId: `MATH-X-${index}`, section: 'MATH', state: 'APPROVED', answerKey: { optionId: 'A' }, stimulusVersionId: null,
    content: [{ type: 'text', text: `Bài toán ${index}` }], interaction: {}, interactionType: 'SINGLE_CHOICE', explanation: [], effectiveDifficulty: { level } });
  const mathDetails = [math(1, 'EASY'), math(2, 'EASY'), math(3, 'HARD'), math(4, 'MEDIUM')];
  const mathSnapshot = { summaries: mathDetails.map((item) => ({ versionId: item.versionId })), detail: (id) => mathDetails.find((item) => item.versionId === id) };
  assert.deepEqual(selectBankExamples(mathSnapshot, { section: 'MATH', questions: 1, hardFirst: true }).ids, ['MATH-X-3'], 'HARD slots: rated-HARD examples first');
  assert.match(examples.text, /Năng lượng mặt trời[\s\S]*Câu hỏi 1[\s\S]*Đáp án: B[\s\S]*Câu hỏi 2/);
});

test('a chat turn writes, fixes, reviews and publishes exactly its batch', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex']);
    const inboxDirectory = path.join(root, 'inbox');
    const calls = [], log = [];
    const bad = structuredClone(EXAMPLE); bad.questions[1].question_type = 'NUMERIC';
    const run = fakeRun(async ({ role, prompt, calls: n }) => {
      if (role === 'writer') {
        if (prompt.includes("===== Owner's new message =====\nWhat topics")) return { text: 'Try energy and medicine.' };
        if (n === 1) return { text: fence(bad) };
        const current = JSON.parse(prompt.split('===== Your current batch (JSON) =====\n')[1].split('\n\n=====')[0]);
        if (n === 2) { assert.match(prompt, /TYPE_NOT_ALLOWED/); current.questions[1].question_type = 'SINGLE_CHOICE'; return { text: fence(current) }; }
        assert.match(prompt, /reviewer found problems[\s\S]*READ-G\d{6}A-000002 \[FIX\]/);
        current.questions[1].explanation[0].content = 'Đoạn văn, câu 2: khoảng mười cuốn sách.';
        return { text: fence(current) };
      }
      const ids = [...new Set([...prompt.matchAll(/"question_id":\s*"(READ-[^"]+)"/g)].map((match) => match[1]))];
      if (n === 1) return { text: fence({ reviews: ids.map((id, index) => ({ question_id: id, verdict: index === 1 ? 'FIX' : 'PASS', issues: index === 1 ? ['Name the sentence.'] : [] })) }) };
      return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })), summary: 'All good.' }) };
    }, calls);
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory, jobs: fakeJobs(log), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run, now: () => new Date('2026-11-24T09:00:00Z') });
    const catalog = await studio.catalog();
    assert.deepEqual(catalog.map((entry) => [entry.id, entry.available]), [['claude', true], ['codex', true], ['agy', false], ['openai', false]]);
    assert.deepEqual(catalog[1].models, [{ id: 'gpt-test', label: 'GPT Test', efforts: ['low'] }]);
    const session = await studio.create({ section: 'READING', questionTypes: 'CHOICE' });
    assert.deepEqual([session.settings.writer.provider, session.settings.reviewer.provider, session.settings.autoPublish], ['claude', 'codex', false]);

    await studio.send(session.id, { text: 'Một bài đọc về đọc sách', attachments: [{ name: 'page 1.png', base64: Buffer.from('fake').toString('base64') }] });
    await studio.settle(session.id);
    let view = await studio.get(session.id);
    const answer = view.messages.at(-1);
    assert.equal(answer.role, 'assistant', String(view.messages.at(-1).text).slice(0, 1500));
    assert.equal(answer.batch.status, 'READY');
    assert.equal(answer.batch.batchId, 'GPT-READING-261124-A');
    assert.equal(answer.batch.rounds, 2);
    assert.deepEqual(answer.batch.questions.map((question) => question.review.verdict), ['PASS', 'PASS']);
    assert.deepEqual(calls.map((call) => `${call.name}:${call.role}`), ['claude:writer', 'claude:writer', 'codex:reviewer', 'claude:writer', 'codex:reviewer']);
    assert.match(calls[0].prompt, /Attachments \(open them\): attachments\/page-1\.png/);
    assert.deepEqual(await readdir(path.join(calls[0].cwd)).catch(() => 'removed'), 'removed', 'the run folder is removed afterwards');
    assert.equal(log.filter((entry) => entry.job === 'check').length, 2, 'the Bank dry run runs before each review');
    assert.deepEqual(await readdir(path.join(inboxDirectory, 'reading')), ['rejected'].filter(() => false), 'staged files are removed');

    await studio.publish(session.id, { messageId: answer.id });
    await studio.settle(session.id);
    view = await studio.get(session.id);
    const published = view.messages.find((message) => message.id === answer.id).batch;
    assert.equal(published.status, 'PUBLISHED', JSON.stringify(view.messages.at(-1)));
    assert.deepEqual(log.at(-1), { job: 'publish', versionIds: ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'] });

    await studio.send(session.id, { text: 'What topics are missing?' });
    await studio.settle(session.id);
    view = await studio.get(session.id);
    assert.equal(view.messages.at(-1).text, 'Try energy and medicine.');
    assert.equal(view.messages.at(-1).batch, undefined);

    // A fresh studio reads the chats back.
    const again = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory, jobs: fakeJobs([]), getSnapshot: () => emptySnapshot, env: { PATH: bin }, run });
    assert.equal((await again.list()).length, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a figure the writer draws is kept with the batch and staged with the import', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex']);
    const log = [], calls = [];
    const withFigure = structuredClone(EXAMPLE);
    withFigure.passages[0].content_blocks.push({ type: 'image_request', request_id: 'NEW-IMG-001', description: 'Đồ thị số sách đọc theo tháng', alt: 'Đồ thị' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
    const run = fakeRun(async ({ role, prompt, cwd }) => {
      if (role === 'writer') {
        await mkdir(path.join(cwd, 'figures'), { recursive: true });
        await writeFile(path.join(cwd, 'figures', 'READ-PASSAGE-000001_NEW-IMG-001.png'), png);
        return { text: fence(withFigure) };
      }
      const ids = [...new Set([...prompt.matchAll(/"question_id":\s*"(READ-[^"]+)"/g)].map((match) => match[1]))];
      return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })) }) };
    }, calls);
    const inboxDirectory = path.join(root, 'inbox');
    const jobs = fakeJobs(log);
    const staged = [];
    const check = jobs.checkAndImportOne;
    jobs.checkAndImportOne = async (options) => { staged.push((await readdir(path.join(inboxDirectory, 'reading'))).sort()); return check(options); };
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory, jobs, getSnapshot: () => emptySnapshot, env: { PATH: bin }, run });
    const session = await studio.create({ section: 'READING', writer: { provider: 'codex' }, reviewer: { provider: 'claude' } });
    await studio.send(session.id, { text: 'Một bài đọc có đồ thị' });
    await studio.settle(session.id);
    const answer = (await studio.get(session.id)).messages.at(-1);
    assert.equal(answer.role, 'assistant', answer.text);
    assert.deepEqual(answer.batch.figures, ['READ-GP261124A-000001_NEW-IMG-001.png'].map((name) => name.replace('261124', answer.batch.yymmdd)));
    const figure = await studio.file(session.id, { kind: 'figure', owner: answer.id, name: answer.batch.figures[0] });
    assert.deepEqual(figure.bytes, png);
    assert.ok(staged[0].includes(answer.batch.figures[0]), 'the figure is staged next to the batch for the Bank check');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('failures read as plain sentences; auto-publish publishes a passed batch at once', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex']);
    const log = [], calls = [];
    let signedIn = false;
    const run = fakeRun(async ({ role, prompt }) => {
      if (role === 'writer' && !signedIn) return { exitCode: 1, stderr: 'Not logged in · Please run /login' };
      if (role === 'writer') return { text: fence(EXAMPLE) };
      const ids = [...new Set([...prompt.matchAll(/"question_id":\s*"(READ-[^"]+)"/g)].map((match) => match[1]))];
      return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })) }) };
    }, calls);
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs(log), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run });
    const session = await studio.create({ section: 'READING', autoPublish: true });
    await studio.send(session.id, { text: 'Một bài đọc' });
    await studio.settle(session.id);
    let view = await studio.get(session.id);
    assert.equal(view.messages.at(-1).role, 'notice');
    assert.match(view.messages.at(-1).text, /Claude Code is not signed in on this computer\. Open a terminal and run: claude auth login/);
    assert.deepEqual(view.messages.at(-1).actions, ['retry', 'settings']);
    signedIn = true;
    await studio.retry(session.id);
    await studio.settle(session.id);
    view = await studio.get(session.id);
    assert.equal(view.messages.at(-1).batch.status, 'PUBLISHED', JSON.stringify(view.messages.at(-1)));
    assert.deepEqual(log.map((entry) => entry.job), ['check', 'import', 'publish']);
    await assert.rejects(studio.update(session.id, { section: 'ART' }), /Choose Math, Reading or Science/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

// A child process that imports the agent runner, starts one agent, then receives SIGINT.
const SIGNAL_PROBE = (ownHandler) => `
  import { runProcess } from ${JSON.stringify(new URL('../../../src/local/admin/ai-agents.mjs', import.meta.url).href)};
  ${ownHandler ? "process.once('SIGINT', () => { setTimeout(() => { process.stdout.write('closed'); process.exitCode = 0; }, 200); });" : ''}
  await runProcess(process.execPath, ['-e', ''], { cwd: process.cwd(), env: process.env });
  process.kill(process.pid, 'SIGINT');
  setTimeout(() => {}, 2_000);
`;

test('agent cleanup on Ctrl+C leaves the demo\'s own shutdown handler in charge', async () => {
  const { spawnSync } = await import('node:child_process');
  const handled = spawnSync(process.execPath, ['--input-type=module', '-e', SIGNAL_PROBE(true)], { encoding: 'utf8', timeout: 20_000 });
  assert.equal(handled.signal, null, 'the agent hook must not re-raise the signal over the demo handler');
  assert.equal(handled.status, 0, handled.stderr);
  assert.equal(handled.stdout, 'closed', 'the demo handler finished its asynchronous shutdown');
  const unhandled = spawnSync(process.execPath, ['--input-type=module', '-e', SIGNAL_PROBE(false)], { encoding: 'utf8', timeout: 20_000 });
  assert.equal(unhandled.signal, 'SIGINT', 'without a demo handler Ctrl+C still ends the process');
});
