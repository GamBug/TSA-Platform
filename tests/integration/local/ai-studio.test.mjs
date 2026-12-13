import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { agentArgs, explainFailure, parseAgyModels, parseCodexModels } from '../../../src/local/admin/ai-agents.mjs';
import { parseReview, questionHash } from '../../../src/local/admin/ai-review.mjs';
import { createAiStudio, freeBatchLetter, localProblems, otherSection, requestedSection } from '../../../src/local/admin/ai-studio.mjs';
import { LEVEL_OF_STORED } from '../../../src/local/admin/difficulty-rating.mjs';
import { JEV_ENDPOINT, JEV_OFF_NOTE, jevQuestion } from '../../../src/local/admin/jev-rater.mjs';
import { DECIDER_MODEL, DECIDER_CATALOG } from '../../../src/local/admin/free-decider.mjs';
import { createLivePublishTags, summarizeLiveTags } from '../../../src/local/admin/live-publish-tags.mjs';
import { selectBankExamples } from '../../../src/local/admin/bank-examples.mjs';
import { batchIds, normalizeExchange } from '../../../src/local/admin/exchange-normalize.mjs';
import { CHOICE_TYPES, MIX_MODES, TYPE_SHARES, fixedPlan, mixInstructions, mixProblem, typeTargets } from '../../../src/local/admin/question-mix.mjs';

const EXAMPLE = JSON.parse(await readFile(new URL('../../../docs/question-bank/examples/valid/reading-passage.json', import.meta.url), 'utf8'));
const fence = (value) => `Report line.\n\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\``;
/** A clock that moves one second forward at every reading, as minutes pass between real writer rounds. */
const tickingClock = (start) => { let tick = 0; return () => new Date(Date.parse(start) + 1000 * tick++); };

async function fakeBin(root, commands) {
  const bin = path.join(root, 'bin');
  await mkdir(bin, { recursive: true });
  for (const command of commands) await writeFile(path.join(bin, command), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  return bin;
}

/**
 * A fake agent CLI: `script` answers each call from the prompt; codex writes its reply to the -o file. Difficulty rater
 * runs go to `raters` (recorded in `calls.raters`); without it they return no rating, so the writer's labels stay. The
 * environment of every run is kept in `calls.envs`.
 */
function fakeRun(script, calls, raters = null) {
  calls.raters ??= [];
  calls.envs ??= [];
  return async (executable, args, options) => {
    const name = path.basename(executable);
    calls.envs.push(options.env);
    if (args[0] === 'debug') return { exitCode: 0, stdout: JSON.stringify({ models: [{ slug: 'gpt-test', display_name: 'GPT Test', visibility: 'list', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'ultra' }] }] }), stderr: '' };
    const prompt = options.stdin ?? await readFile(path.join(options.cwd, 'PROMPT.md'), 'utf8');
    const role = prompt.includes('===== REVIEWER.md') ? 'reviewer' : prompt.startsWith('FIGURES') ? 'figures' : prompt.startsWith('# Difficulty rater') ? 'rater' : 'writer';
    if (role === 'rater') calls.raters.push({ name, args, prompt });
    else calls.push({ name, role, args, prompt, cwd: options.cwd });
    const answer = role === 'rater' ? (raters ? await raters({ name, args, prompt }) : { text: '{"ratings": []}' })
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

const emptySnapshot = { summaries: [], detail: () => null, importTaxonomyId: 'pool' };

/** A fake key for Jev: tests never reach OpenRouter. */
const JEV_KEY = 'sk-or-test-not-a-real-key';

/**
 * A fake OpenRouter Decisions API: `level(request)` gives Jev's level index (0 EASY, 1 MEDIUM, 2 HARD) for one request,
 * or null for a refusal. Every request is kept in `requests`.
 */
function fakeJev(level, requests) {
  return async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push({ url, authorization: init.headers.authorization, body });
    const index = level(body);
    const probabilities = Object.fromEntries([0, 1, 2].map((i) => [String(i), i === index ? 0.81 : i === (index === 1 ? 2 : 1) ? 0.18 : 0.01]));
    return new Response(JSON.stringify({ model: 'typesafe/jev-1.14-20261014', usage: { cost: 0.00004 },
      answers: { level: index === null ? { type: 'refusal', reason: 'unsure' } : { type: 'score', score: index, confidence: 0.81, probabilities } } }), { status: 200 });
  };
}
const LEVEL_INDEX = Object.freeze({ EASY: 0, MEDIUM: 1, HARD: 2 });
/** The writer's label a fake writer puts into each question's text, as "(mức HARD)". */
const markedLevel = (text) => text.match(/\(mức (EASY|MEDIUM|HARD)\)/)[1];
const passAll = (prefix) => ({ prompt }) => {
  const ids = [...new Set([...prompt.matchAll(new RegExp(`"question_id":\\s*"(${prefix}-[^"]+)"`, 'g'))].map((match) => match[1]))];
  return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })) }) };
};
/** A rater's reply giving each item the level `levelOf(item)` (M1-M3). */
const ratingsReply = (prompt, levelOf) => ({ text: JSON.stringify({ ratings: JSON.parse(prompt.split('## Items (JSON)\n\n')[1]).map((item) => ({ id: item.id,
  steps: 2, sources: 1, transformation: 'INFERENCE', familiarity: 'VARIATION', lures: 1, seconds: 90, reason: `Rated ${levelOf(item)}.`, level: levelOf(item) })) }) });

test('pure helpers: ids, normalisation, letters, problems, verdicts, model lists, failures', () => {
  const ids = batchIds({ section: 'READING', yymmdd: '261124', letter: 'B' });
  assert.equal(ids.batchId, 'GPT-READING-261124-B');
  const { document } = normalizeExchange(EXAMPLE, { section: 'READING', ids, now: new Date('2026-11-24T09:00:00.500Z') });
  assert.deepEqual(document.questions.map((question) => [question.question_id, question.passage_ref]),
    [['READ-G261124B-000001', 'READ-GP261124B-000001'], ['READ-G261124B-000002', 'READ-GP261124B-000001']]);
  assert.equal(document.questions[0].metadata.created_at, '2026-11-24T09:00:00Z');
  assert.ok(document.questions.every((question) => question.tags.includes('ai-original')));
  // A question's fingerprint covers its content, not the time stamps of each normalisation.
  const later = normalizeExchange(EXAMPLE, { section: 'READING', ids, now: new Date('2026-11-24T09:04:00Z') }).document;
  assert.equal(later.questions[0].metadata.updated_at, '2026-11-24T09:04:00Z');
  assert.equal(questionHash(later.questions[0], later.passages[0]), questionHash(document.questions[0], document.passages[0]));
  const edited = structuredClone(later); edited.questions[0].content_blocks[0].content += ' (sửa)';
  assert.notEqual(questionHash(edited.questions[0], edited.passages[0]), questionHash(document.questions[0], document.passages[0]));
  const promoted = structuredClone(later); promoted.questions[0].metadata.status = 'APPROVED';
  assert.notEqual(questionHash(promoted.questions[0], promoted.passages[0]), questionHash(document.questions[0], document.passages[0]), 'other metadata still counts');
  assert.deepEqual(localProblems(document, new Set()).problems, []);
  const numeric = structuredClone(document); numeric.questions[1].question_type = 'NUMERIC';
  assert.ok(localProblems(numeric, new Set(), { allowed: CHOICE_TYPES }).problems.some((problem) => problem.code === 'TYPE_NOT_ALLOWED' && problem.questionId === 'READ-G261124B-000002'));
  const labelled = structuredClone(document); labelled.questions[1].response_config = { rows: [{ row_id: 'r1', label: '$x^2$' }] };
  assert.ok(localProblems(labelled, new Set()).problems.some((problem) => problem.code === 'LABEL_NOT_PLAIN'));
  const badTopic = structuredClone(document); badTopic.questions[0].topic = 'GEOMETRY';
  assert.ok(localProblems(badTopic, new Set()).problems.some((problem) => problem.code === 'UNKNOWN_SUBJECT_TOPIC' && problem.questionId === 'READ-G261124B-000001'));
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

test('a lopsided batch is sent back once', { timeout: 60_000 }, async () => {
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
    const snapshot = { readAt: 'now', summaries: easy.map((item) => ({ versionId: item.versionId })), detail: (id) => easy.find((item) => item.versionId === id) ?? null, importTaxonomyId: 'pool' };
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
    // Without OPENROUTER_API_KEY Jev is off: no request leaves the computer.
    let jevRequests = 0;
    // The clock moves on between writer rounds, so only a question whose content changed is rated again.
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs(log), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run, fetchImpl: async () => { jevRequests += 1; throw new TypeError('no network in tests'); }, now: tickingClock('2026-12-06T09:00:00Z') });
    const chat = await studio.create({ section: 'MATH', questionTypes: 'CHOICE' });
    await studio.send(chat.id, { text: 'Mười câu' });
    await studio.settle(chat.id);
    const batch = (await studio.get(chat.id)).messages.at(-1).batch;
    assert.equal(batch?.status, 'READY', JSON.stringify((await studio.get(chat.id)).messages.at(-1)).slice(0, 400));
    assert.equal(jevRequests, 0);
    assert.equal(batch.jevNote, JEV_OFF_NOTE);
    assert.equal(batch.ratingNote, null);
    assert.deepEqual(await studio.jevStatus(), { configured: false, spentUsd: 0, budgetUsd: 0.9, model: 'typesafe/jev-1.14', problem: null });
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
    assert.ok(batch.questions.every((question) => question.rating.decidedBy === 'ensemble' && question.rating.jev === null
      && question.rating.raters.map((item) => item.role).join() === 'A,B'), 'the two raters of record decide without Jev');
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

/** A Math writer that marks each question with its label, as "(mức HARD)", and makes its HARD questions harder when asked. */
async function markedMathWriter({ role, prompt }) {
  if (role === 'reviewer') return passAll('MATH')({ prompt });
  if (prompt.includes('===== Message from the platform =====\nFIX · HARDER')) {
    const current = JSON.parse(prompt.split('===== Your current batch (JSON) =====\n')[1].split('\n\n=====')[0]);
    for (const question of current.questions) if (question.difficulty === 'HARD') question.content_blocks.push({ type: 'text', content: '(nâng mức)' });
    return { text: fence(current) };
  }
  const batch = mathBatch(slotsOf(prompt));
  for (const question of batch.questions) question.content_blocks.push({ type: 'text', content: `(mức ${question.difficulty})` });
  return { text: fence(batch) };
}
/** Raters that rate every question at its label, except `rater` rates its MEDIUM questions EASY: a one-level split. */
const splitOnMedium = (rater) => async ({ name, prompt }) => ratingsReply(prompt, (item) => {
  const level = markedLevel(item.prompt);
  return name === rater && level === 'MEDIUM' ? 'M1' : LEVEL_OF_STORED[level];
});
/** Jev's level index for a request: the question's label, or `override(label, body)` when it gives one. */
const jevAtLabel = (override = () => undefined) => (body) => {
  const label = markedLevel(body.state.question.prompt);
  const changed = override(label, body);
  return changed === undefined ? LEVEL_INDEX[label] : changed;
};
const roles = (question) => question.rating.raters.map((item) => item.role).join();
/** No agent run got Jev's key or budget. */
const withoutJev = (envs) => envs.length > 0 && envs.every((childEnv) => childEnv && !('OPENROUTER_API_KEY' in childEnv) && !('JEV_BUDGET_USD' in childEnv));
/** The text of every file under `directory`. */
async function filesText(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return Promise.all(entries.filter((entry) => entry.isFile()).map((entry) => readFile(path.join(entry.parentPath, entry.name), 'utf8')));
}
/**
 * A studio with Jev's fake key whose chat writes ten Math questions for "Mười câu"; resolves the studio, chat id, the
 * owner's message and the batch message. Its clock moves on between writer rounds, so a re-rating test cannot pass
 * only because every round shares one time stamp.
 */
async function jevBatch(root, { commands = ['claude', 'codex', 'agy'], calls, raters = null, fetchImpl, extraEnv = {}, getSnapshot = () => emptySnapshot, script = markedMathWriter }) {
  const bin = await fakeBin(root, commands);
  const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs([]), getSnapshot,
    env: Object.assign({ PATH: bin, OPENROUTER_API_KEY: JEV_KEY }, extraEnv), run: fakeRun(script, calls, raters), fetchImpl, now: tickingClock('2026-12-08T09:00:00Z') });
  const chat = await studio.create({ section: 'MATH', questionTypes: 'CHOICE' });
  await studio.send(chat.id, { text: 'Mười câu' });
  await studio.settle(chat.id);
  const [request, message] = (await studio.get(chat.id)).messages.slice(-2);
  assert.equal(message.batch?.status, 'READY', JSON.stringify(message).slice(0, 400));
  assert.equal(message.batch.questions.length, 10);
  return { studio, chatId: chat.id, request, message, batch: message.batch };
}

test('Jev rates every new question beside the two raters and casts the third vote of a one-level split, so Opus does not run', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-jev-'));
  try {
    const calls = [], requests = [];
    const { studio, request: asked, message, batch } = await jevBatch(root, { calls, raters: splitOnMedium('agy'), fetchImpl: fakeJev(jevAtLabel(), requests), extraEnv: { JEV_BUDGET_USD: '0.5' } });
    const medium = batch.questions.filter((question) => question.difficulty === 'MEDIUM');
    assert.ok(medium.length > 0);

    // One request per question, in the Decisions API's shape, with the key only in its header.
    assert.equal(requests.length, 10);
    for (const request of requests) {
      assert.equal(request.url, JEV_ENDPOINT);
      assert.equal(request.authorization, `Bearer ${JEV_KEY}`);
      assert.deepEqual([request.body.model, request.body.provider, request.body.questions], ['typesafe/jev-1.14', { zdr: true }, { level: jevQuestion }]);
      assert.equal(request.body.state.section, 'MATH');
      assert.doesNotMatch(JSON.stringify(request.body), /sk-or/);
    }
    assert.deepEqual(requests.map((request) => request.body.state.question_type).sort(), batch.questions.map((question) => question.type).sort());

    // The split goes to Jev's vote; the third rater of record is not asked.
    assert.deepEqual(calls.raters.map((call) => call.name).sort(), ['agy', 'claude']);
    assert.ok(calls.raters.every((call) => !call.args.includes('opus')), 'no Claude Opus run');
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'reviewer'], 'every level matches its slot: no "harder" round');
    for (const question of batch.questions) {
      assert.deepEqual([question.rating?.status, question.rating.level, question.rating.decidedBy, roles(question)], ['DECIDED', question.difficulty, 'ensemble', 'A,B,J'], question.id);
    }
    for (const question of medium) {
      assert.equal(question.rating.confidence, 'MEDIUM');
      assert.deepEqual(question.rating.raters.map((item) => item.level), ['MEDIUM', 'EASY', 'MEDIUM']);
      assert.deepEqual(question.rating.raters[2], { role: 'J', rater: 'Jev · typesafe/jev-1.14', level: 'MEDIUM', reason: 'confidence 0.81 · EASY 0.01 · MEDIUM 0.81 · HARD 0.18', confidence: 0.81 });
      assert.deepEqual(question.rating.jev, { level: 'MEDIUM', confidence: 0.81, probabilities: { EASY: 0.01, MEDIUM: 0.81, HARD: 0.18 } });
    }
    assert.equal(batch.ratingNote, null);
    assert.equal(batch.jevNote, null);

    // The spending is kept beside the chats, with the time of the last paid call (during this turn); the key is in no
    // file and in no agent's environment.
    const usage = JSON.parse(await readFile(path.join(root, 'studio', 'jev-usage.json'), 'utf8'));
    assert.deepEqual(Object.keys(usage), ['spentUsd', 'calls', 'lastAt']);
    assert.deepEqual([usage.spentUsd, usage.calls], [0.0004, 10]);
    assert.ok(asked.at < usage.lastAt && usage.lastAt < message.at, `${asked.at} < ${usage.lastAt} < ${message.at}`);
    assert.deepEqual(await studio.jevStatus(), { configured: true, spentUsd: 0.0004, budgetUsd: 0.5, model: 'typesafe/jev-1.14', problem: null });
    for (const text of await filesText(path.join(root, 'studio'))) assert.doesNotMatch(text, /sk-or/);
    assert.ok(withoutJev(calls.envs), 'no agent run gets Jev\'s key or budget');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a split Jev did not rate goes to the third rater of record, for that question only', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-jev-refusal-'));
  try {
    const calls = [], requests = [];
    // Jev refuses the first MEDIUM question it is asked about.
    let refused = null;
    const fetchImpl = fakeJev(jevAtLabel((label, body) => {
      if (label !== 'MEDIUM' || refused !== null) return undefined;
      refused = body.state.question.prompt;
      return null;
    }), requests);
    const { batch } = await jevBatch(root, { calls, raters: splitOnMedium('agy'), fetchImpl });
    assert.equal(requests.length, 10);
    const opus = calls.raters.filter((call) => call.args.includes('opus'));
    assert.equal(opus.length, 1, 'Claude Opus runs once');
    const asked = JSON.parse(opus[0].prompt.split('## Items (JSON)\n\n')[1]);
    assert.deepEqual(asked.map((item) => item.prompt), [refused], 'only for the split Jev did not rate');
    const third = batch.questions.filter((question) => roles(question) === 'A,B,C');
    assert.equal(third.length, 1);
    assert.deepEqual([third[0].rating.status, third[0].rating.level, third[0].rating.confidence, third[0].rating.decidedBy, third[0].rating.jev], ['DECIDED', 'MEDIUM', 'MEDIUM', 'ensemble', null]);
    assert.ok(batch.questions.filter((question) => question !== third[0]).every((question) => roles(question) === 'A,B,J' && question.rating.level === question.difficulty));
    assert.equal(batch.jevNote, 'Jev did not rate 1 of 10 question(s) (a refusal).');
    assert.equal(batch.ratingNote, null);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('without both raters Jev decides alone, and a "harder" round reads its line', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-jev-alone-'));
  try {
    const calls = [], requests = [];
    // Antigravity is not installed; Jev rates every HARD question MEDIUM.
    const { batch } = await jevBatch(root, { commands: ['claude', 'codex'], calls, fetchImpl: fakeJev(jevAtLabel((label) => (label === 'HARD' ? 1 : undefined)), requests) });
    const hardSlots = batch.plan.levels.HARD;
    assert.ok(hardSlots > 0);
    assert.equal(calls.raters.length, 0, 'no rater of record runs');
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'reviewer', 'writer', 'reviewer']);
    assert.match(calls[2].prompt, /FIX · HARDER[\s\S]*slot HARD, rated MEDIUM\. Raters: MEDIUM: confidence 0\.81 · EASY 0\.01 · MEDIUM 0\.81 · HARD 0\.18\n/);
    assert.equal(requests.length, 10 + hardSlots, 'Jev rates the changed questions again');
    for (const question of batch.questions) {
      assert.deepEqual([question.rating?.status, question.rating.confidence, question.rating.decidedBy, roles(question)], ['DECIDED', 'MEDIUM', 'jev', 'J'], question.id);
      assert.equal(question.rating.level, question.difficulty);
    }
    assert.equal(batch.planActual.levels.HARD ?? 0, 0);
    assert.equal(batch.planActual.levels.MEDIUM, batch.plan.levels.MEDIUM + hardSlots);
    assert.equal(batch.ratingNote, 'The difficulty raters (Claude Code and Antigravity) are not both available here, so Jev decided the levels alone.');
    assert.equal(batch.jevNote, null);
    assert.ok(withoutJev(calls.envs));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('when a rater does not answer, Jev decides those questions alone and a "harder" round reads both lines', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-jev-short-'));
  try {
    const calls = [], requests = [];
    // Antigravity is out of quota; Claude Sonnet rates every label as it is; Jev rates every HARD question MEDIUM.
    const raters = async ({ name, prompt }) => (name === 'agy' ? { exitCode: 1, stderr: 'Error: quota exceeded for this model.' }
      : ratingsReply(prompt, (item) => LEVEL_OF_STORED[markedLevel(item.prompt)]));
    const { batch } = await jevBatch(root, { calls, raters, fetchImpl: fakeJev(jevAtLabel((label) => (label === 'HARD' ? 1 : undefined)), requests) });
    const hardSlots = batch.plan.levels.HARD;
    assert.ok(hardSlots > 0);
    // The note counts the whole batch: the first pass and the "harder" pass each lost Antigravity's run, and each of the
    // ten levels comes from one of them.
    assert.match(batch.ratingNote, /^2 rating run\(s\) did not answer \(Antigravity has reached its usage limit for now\. Choose another agent, or try again later\.\); /);
    assert.match(batch.ratingNote, /\); Jev decided those questions alone\.$/);
    assert.equal(calls.raters.filter((call) => call.name === 'agy').length, 2, 'Antigravity was asked once per pass');
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'reviewer', 'writer', 'reviewer']);
    assert.match(calls[2].prompt, /slot HARD, rated MEDIUM\. Raters: HARD: Rated M3\. \| MEDIUM: confidence 0\.81 · EASY 0\.01 · MEDIUM 0\.81 · HARD 0\.18\n/,
      'the writer reads the rater who answered and Jev, who decided');
    for (const question of batch.questions) {
      assert.deepEqual([question.rating?.status, question.rating.level, question.rating.confidence, question.rating.decidedBy, roles(question)],
        ['DECIDED', question.difficulty, 'MEDIUM', 'jev', 'A,J'], question.id);
    }
    assert.equal(batch.planActual.levels.HARD ?? 0, 0);
    assert.equal(requests.length, 10 + hardSlots);
    assert.equal(batch.jevNote, null);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('the rating note counts the whole batch, so a pass over the changed questions does not hide a level Jev left to the writer', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-jev-note-'));
  try {
    const calls = [], requests = [];
    // Antigravity is not installed; Jev refuses the first EASY question it is asked about and rates every HARD one MEDIUM.
    let refused = null;
    const fetchImpl = fakeJev(jevAtLabel((label, body) => {
      if (label === 'HARD') return 1;
      if (label !== 'EASY' || refused !== null) return undefined;
      refused = body.state.question.prompt;
      return null;
    }), requests);
    // The reviewer passes the first batch and then stops, so the last rating pass covers only what the "harder" round changed.
    let reviews = 0;
    const script = async (call) => (call.role === 'reviewer' && reviews++ > 0 ? { exitCode: 1, stderr: 'Error: the review service stopped.' } : markedMathWriter(call));
    const { batch } = await jevBatch(root, { commands: ['claude', 'codex'], calls, fetchImpl, script });
    const hardSlots = batch.plan.levels.HARD;
    assert.ok(hardSlots > 0 && batch.plan.levels.EASY > 0);
    assert.equal(calls.filter((call) => call.role === 'writer').length, 2, 'one "harder" round');
    assert.match(batch.reviewNote, /^The review could not run: /);
    assert.equal(requests.length, 10 + hardSlots, 'the "harder" round sends only the changed questions to Jev');
    const left = batch.questions.filter((question) => question.rating.decidedBy !== 'jev');
    assert.equal(left.length, 1);
    assert.deepEqual([left[0].rating.status, left[0].rating.level, left[0].difficulty, left[0].writerLevel], ['PENDING', null, 'EASY', 'EASY']);
    assert.equal(batch.ratingNote, "The difficulty raters (Claude Code and Antigravity) are not both available here, so Jev decided 9 of the 10 levels alone and the rest are the writer's labels.");
    assert.equal(batch.jevNote, 'Jev did not rate 1 of 10 question(s) (a refusal).');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a later pass that both raters answer for every question clears the note of a run that did not answer', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-note-cleared-'));
  try {
    const calls = [], requests = [];
    // Antigravity is out of quota once; Jev rates every HARD question MEDIUM, so a "harder" round follows, and the
    // writer's "harder" reply changes every question, so the second pass rates them all with both raters.
    let agyRuns = 0;
    const raters = async ({ name, prompt }) => (name === 'agy' && agyRuns++ === 0 ? { exitCode: 1, stderr: 'Error: quota exceeded for this model.' }
      : ratingsReply(prompt, (item) => LEVEL_OF_STORED[markedLevel(item.prompt)]));
    const script = async (call) => {
      if (call.role !== 'writer' || !call.prompt.includes('===== Message from the platform =====\nFIX · HARDER')) return markedMathWriter(call);
      const current = JSON.parse(call.prompt.split('===== Your current batch (JSON) =====\n')[1].split('\n\n=====')[0]);
      for (const question of current.questions) question.content_blocks.push({ type: 'text', content: '(viết lại)' });
      return { text: fence(current) };
    };
    const { batch } = await jevBatch(root, { calls, raters, script, fetchImpl: fakeJev(jevAtLabel((label) => (label === 'HARD' ? 1 : undefined)), requests) });
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'reviewer', 'writer', 'reviewer'], 'one "harder" round');
    assert.equal(agyRuns, 2);
    assert.equal(requests.length, 20, 'every question changed, so every question was rated again');
    for (const question of batch.questions) {
      assert.deepEqual([question.rating.status, question.rating.level, question.rating.decidedBy, roles(question)], ['DECIDED', question.writerLevel, 'ensemble', 'A,B,J'], question.id);
    }
    assert.equal(batch.ratingNote, null, 'no level comes from the run that did not answer');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('EASY against HARD stays the owner\'s even when Jev answered: no level is decided and Opus does not run', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-jev-owner-'));
  try {
    const calls = [], requests = [];
    // Claude Sonnet rates every MEDIUM question EASY and Antigravity rates it HARD; Jev answers every question at its label.
    const raters = async ({ name, prompt }) => ratingsReply(prompt, (item) => {
      const level = markedLevel(item.prompt);
      return level !== 'MEDIUM' ? LEVEL_OF_STORED[level] : name === 'claude' ? 'M1' : 'M3';
    });
    const { batch } = await jevBatch(root, { calls, raters, fetchImpl: fakeJev(jevAtLabel(), requests) });
    const split = batch.questions.filter((question) => question.difficulty === 'MEDIUM');
    assert.ok(split.length > 0);
    assert.equal(requests.length, 10, 'Jev answered every question');
    for (const question of split) {
      assert.deepEqual([question.rating.status, question.rating.level, question.rating.confidence, question.rating.decidedBy, roles(question)],
        ['NEEDS_OWNER', null, null, 'ensemble', 'A,B,J'], question.id);
      assert.deepEqual(question.rating.raters.map((item) => item.level), ['EASY', 'HARD', 'MEDIUM']);
      assert.equal(question.writerLevel, 'MEDIUM', "the question keeps the writer's label");
    }
    assert.ok(batch.questions.filter((question) => !split.includes(question))
      .every((question) => question.rating.status === 'DECIDED' && question.rating.level === question.difficulty && roles(question) === 'A,B,J'));
    assert.deepEqual(calls.raters.map((call) => call.name).sort(), ['agy', 'claude']);
    assert.ok(calls.raters.every((call) => !call.args.includes('opus')), 'no Claude Opus run');
    assert.deepEqual(calls.map((call) => call.role), ['writer', 'reviewer']);
    assert.equal(batch.ratingNote, null);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a level the raters decided below the label keeps the writer\'s own label beside it, also after a restart', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-writer-level-'));
  try {
    const calls = [];
    // Both raters rate every HARD question MEDIUM, even after the "harder" round, and the others at their labels.
    const raters = async ({ prompt }) => ratingsReply(prompt, (item) => (markedLevel(item.prompt) === 'HARD' ? 'M2' : LEVEL_OF_STORED[markedLevel(item.prompt)]));
    const { chatId, message, batch } = await jevBatch(root, { calls, raters, fetchImpl: fakeJev(jevAtLabel(), []) });
    const hardSlots = batch.plan.levels.HARD;
    assert.ok(hardSlots > 0);
    const lowered = batch.questions.filter((question) => question.writerLevel === 'HARD');
    assert.equal(lowered.length, hardSlots);
    for (const question of lowered) assert.deepEqual([question.difficulty, question.rating.status, question.rating.level], ['MEDIUM', 'DECIDED', 'MEDIUM'], question.id);
    assert.ok(batch.questions.filter((question) => !lowered.includes(question)).every((question) => question.writerLevel === question.difficulty));
    assert.deepEqual(batch.writerLevels, Object.fromEntries(batch.questions.map((question) => [question.id, question.writerLevel])));
    assert.equal(batch.document.questions.filter((question) => question.difficulty === 'HARD').length, 0, 'the batch itself carries the decided levels');
    // A fresh studio reads the writer's labels back from the chat.
    const again = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs([]), getSnapshot: () => emptySnapshot, env: {} });
    const reread = (await again.get(chatId)).messages.find((item) => item.id === message.id).batch;
    assert.deepEqual(reread.writerLevels, batch.writerLevels);
    assert.deepEqual(reread.questions.map((question) => [question.id, question.difficulty, question.writerLevel]),
      batch.questions.map((question) => [question.id, question.difficulty, question.writerLevel]));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a saved version keeps the level its raters decided, for the admin page, and a later review keeps it', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-rating-store-'));
  try {
    const studioRoot = path.join(root, 'studio');
    // A draft the studio saved before: rated then, flagged by its last review.
    const OLD = '33333333-3333-4333-8333-333333333333';
    const oldRating = { level: 'HARD', confidence: 'HIGH', decidedBy: 'ensemble', raters: [], jev: null, at: '2026-12-07T09:00:00.000Z', batchId: 'GPT-MATH-261207-A' };
    await mkdir(studioRoot, { recursive: true });
    await writeFile(path.join(studioRoot, 'reviews.json'), JSON.stringify({ [OLD]: { verdict: 'FIX', issues: ['Say which value.'], reviewer: 'Codex',
      at: '2026-12-07T09:00:00.000Z', batchId: 'GPT-MATH-261207-A', rating: oldRating } }));
    const calls = [];
    let snapshot = emptySnapshot;
    const script = async (call) => {
      // The reviewer of drafts already in the Bank reads them by their short ids.
      if (call.role === 'reviewer' && call.prompt.includes('Drafts already in the Bank')) {
        const ids = [...call.prompt.matchAll(/^question_id: (\S+)$/gm)].map((match) => match[1]);
        return { text: fence({ reviews: ids.map((id) => ({ question_id: id, verdict: 'PASS', issues: [] })) }) };
      }
      return markedMathWriter(call);
    };
    const { studio, chatId, message, batch } = await jevBatch(root, { calls, script, getSnapshot: () => snapshot,
      raters: async ({ prompt }) => ratingsReply(prompt, (item) => LEVEL_OF_STORED[markedLevel(item.prompt)]), fetchImpl: fakeJev(jevAtLabel(), []) });
    const [first, second] = batch.questions;

    // The Bank creates two versions for the batch (fakeJobs); the admin snapshot names them by their exchange ids.
    const V1 = '11111111-1111-4111-8111-111111111111', V2 = '22222222-2222-4222-8222-222222222222';
    const oldDraft = { versionId: OLD, displayId: 'MATH-G261207A-000001', section: 'MATH', state: 'DRAFT', answerKey: { optionId: 'A' }, taxonomyVersionId: 'pool',
      stimulusVersionId: null, passage: null, content: [{ type: 'text', text: 'Tính 2 + 2.' }], interaction: { options: [{ id: 'A', content: [{ type: 'text', text: '4' }] }] },
      interactionType: 'SINGLE_CHOICE', explanation: [], difficulty: { target: 'HARD' } };
    snapshot = { importTaxonomyId: 'pool', summaries: [{ versionId: V1, exchangeId: first.id }, { versionId: V2, exchangeId: second.id }, { versionId: OLD, exchangeId: oldDraft.displayId }],
      detail: (id) => (id === OLD ? oldDraft : null) };
    await studio.publish(chatId, { messageId: message.id, draftsOnly: true });
    await studio.settle(chatId);
    const saved = (await studio.get(chatId)).messages.find((item) => item.id === message.id).batch;
    assert.equal(saved.status, 'SAVED', JSON.stringify((await studio.get(chatId)).messages.at(-1)).slice(0, 400));
    assert.ok(saved.savedAt > message.at, 'saved after it was written');
    for (const [versionId, row] of [[V1, first], [V2, second]]) {
      assert.deepEqual(studio.ratingOf(versionId), { level: row.rating.level, confidence: row.rating.confidence, decidedBy: 'ensemble', raters: row.rating.raters,
        jev: row.rating.jev, at: saved.savedAt, batchId: batch.batchId });
      assert.equal(studio.reviewOf(versionId).verdict, 'PASS');
    }
    assert.deepEqual(studio.ratingOf(V1).raters.map((item) => item.role), ['A', 'B', 'J']);
    assert.equal(studio.ratingOf('44444444-4444-4444-8444-444444444444'), null);
    assert.deepEqual(JSON.parse(await readFile(path.join(studioRoot, 'reviews.json'), 'utf8'))[V1].rating, studio.ratingOf(V1));

    // A later review of the earlier draft records its new verdict and keeps the rating saved with the draft.
    await studio.reviewDrafts(chatId, { section: 'MATH' });
    await studio.settle(chatId);
    const reviewed = (await studio.get(chatId)).messages.at(-1);
    assert.deepEqual(reviewed.draftReview?.items.map((item) => [item.versionId, item.review.verdict]), [[OLD, 'PASS']], JSON.stringify(reviewed).slice(0, 400));
    assert.equal(studio.reviewOf(OLD).verdict, 'PASS');
    assert.deepEqual(studio.ratingOf(OLD), oldRating);
    assert.deepEqual(JSON.parse(await readFile(path.join(studioRoot, 'reviews.json'), 'utf8'))[OLD].rating, oldRating);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a version saved without an AI review still keeps the level its raters decided', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-rating-unreviewed-'));
  try {
    const calls = [];
    let snapshot = emptySnapshot;
    // The reviewer and its stand-in both stop without verdicts.
    const script = async (call) => (call.role === 'reviewer' ? { exitCode: 1, stderr: 'Error: the review service stopped.' } : markedMathWriter(call));
    const { studio, chatId, message, batch } = await jevBatch(root, { calls, script, getSnapshot: () => snapshot,
      raters: async ({ prompt }) => ratingsReply(prompt, (item) => LEVEL_OF_STORED[markedLevel(item.prompt)]), fetchImpl: fakeJev(jevAtLabel(), []) });
    assert.equal(batch.reviewed, false);
    assert.match(batch.reviewNote, /^The review could not run: /);
    const [first, second] = batch.questions;
    assert.deepEqual([first.review, first.rating.status], [null, 'DECIDED']);

    const V1 = '11111111-1111-4111-8111-111111111111', V2 = '22222222-2222-4222-8222-222222222222';
    snapshot = { importTaxonomyId: 'pool', summaries: [{ versionId: V1, exchangeId: first.id }, { versionId: V2, exchangeId: second.id }], detail: () => null };
    await studio.publish(chatId, { messageId: message.id, draftsOnly: true });
    await studio.settle(chatId);
    const saved = (await studio.get(chatId)).messages.find((item) => item.id === message.id).batch;
    assert.equal(saved.status, 'SAVED', JSON.stringify((await studio.get(chatId)).messages.at(-1)).slice(0, 400));
    const stored = JSON.parse(await readFile(path.join(root, 'studio', 'reviews.json'), 'utf8'));
    for (const [versionId, row] of [[V1, first], [V2, second]]) {
      const rating = { level: row.rating.level, confidence: row.rating.confidence, decidedBy: 'ensemble', raters: row.rating.raters, jev: row.rating.jev,
        at: saved.savedAt, batchId: batch.batchId };
      assert.deepEqual(studio.ratingOf(versionId), rating);
      assert.deepEqual(studio.reviewOf(versionId), {
        rating,
        at: saved.savedAt,
        batchId: batch.batchId,
        author: 'adminbao',
        authorRole: 'OWNER',
        generatedViaFreeApi: false,
      }, 'a rating without a verdict');
      assert.deepEqual(stored[versionId].rating, rating);
    }
    assert.deepEqual((await readdir(path.join(root, 'studio'))).filter((name) => name.includes('reviews')), ['reviews.json'], 'no temporary file is left');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a batch of another section moves the chat once and is written again; a second mismatch stops the chat', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-section-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex']);
    const calls = [], log = [];
    // The writer answers a Math prompt with a Reading passage; under Reading it writes Reading, or Math again ("stubborn").
    let stubborn = false;
    const run = fakeRun(async ({ role, prompt }) => {
      if (role === 'reviewer') return passAll('READ')({ prompt });
      if (prompt.includes('Subject: MATH.')) return { text: fence(EXAMPLE) };
      return { text: fence(stubborn ? mathBatch([['SINGLE_CHOICE', 'EASY']]) : EXAMPLE) };
    }, calls);
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs(log), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run, now: () => new Date('2026-12-08T09:00:00Z') });
    assert.equal(requestedSection('Chép các câu trong ảnh'), null, 'the message names no section');

    const math = await studio.create({ section: 'MATH', questionTypes: 'CHOICE' });
    await studio.send(math.id, { text: 'Chép các câu trong ảnh' });
    await studio.settle(math.id);
    let view = await studio.get(math.id);
    assert.equal(view.settings.section, 'READING', 'the chat moved to the section of the material');
    assert.deepEqual(view.messages.map((message) => message.role), ['user', 'notice', 'assistant']);
    assert.equal(view.messages[1].tone, 'info');
    assert.equal(view.messages[1].text, "Switched this chat from Math to Reading: the writer's questions belong to Reading. Change the subject in the chat settings if you meant Math.");
    assert.deepEqual(view.messages[0].sectionSwitch, { from: 'MATH', to: 'READING' });
    const writers = calls.filter((call) => call.role === 'writer');
    assert.equal(writers.length, 2, 'the writer was asked once more, for the same message');
    assert.match(writers[0].prompt, /===== SUBJECT_MATH\.md =====[\s\S]*Subject: MATH\./);
    assert.match(writers[1].prompt, /===== SUBJECT_READING\.md =====[\s\S]*Subject: READING\.[\s\S]*===== Owner's new message =====\nChép các câu trong ảnh/);
    assert.match(writers[0].prompt, /The platform moves the chat to that section and asks you again\./);
    const batch = view.messages.at(-1).batch;
    assert.equal(batch?.status, 'READY', JSON.stringify(view.messages.at(-1)).slice(0, 400));
    assert.equal(batch.section, 'READING');
    assert.match(batch.batchId, /^(GPT|SRC)-READING-261208-[A-Z]/);
    assert.equal((await studio.list()).find((chat) => chat.id === math.id).section, 'READING');

    // A writer that still answers with another section after the switch: the turn stops; nothing loops.
    stubborn = true;
    calls.length = 0;
    const second = await studio.create({ section: 'MATH', questionTypes: 'CHOICE' });
    await studio.send(second.id, { text: 'Chép các câu trong ảnh' });
    await studio.settle(second.id);
    view = await studio.get(second.id);
    assert.deepEqual(view.messages.map((message) => [message.role, message.tone ?? null]), [['user', null], ['notice', 'info'], ['notice', 'error']]);
    const stopped = view.messages.at(-1);
    assert.equal(stopped.text, 'This material belongs to Math, but the chat is set to Reading. Nothing was saved. Change the subject in the chat settings to Math and press Try again.');
    assert.deepEqual(stopped.actions, ['settings', 'retry']);
    assert.equal(calls.filter((call) => call.role === 'writer').length, 2);
    assert.equal(view.settings.section, 'READING');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a request for another section moves the chat before the writer runs; neither its retry nor a gap fill moves it again',{ timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-request-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex']);
    const calls = [], log = [];
    let writerDown = false;
    const run = fakeRun(async ({ role, prompt }) => {
      if (role === 'reviewer') return passAll('(?:MATH|READ)')({ prompt });
      if (writerDown) return { exitCode: 1, stderr: 'Error: overloaded, try again (529)' };
      // The writer answers a gap fill with Math questions, whatever the chat's section.
      if (prompt.includes("that fill the Bank's largest gaps")) return { text: fence(mathBatch([['SINGLE_CHOICE', 'EASY']])) };
      return { text: fence(prompt.includes('Subject: MATH.') ? mathBatch(slotsOf(prompt)) : EXAMPLE) };
    }, calls);
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs(log), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run, now: () => new Date('2026-12-08T09:00:00Z') });
    const chat = await studio.create({ section: 'READING', questionTypes: 'CHOICE' });
    await studio.send(chat.id, { text: 'Viết 10 câu Toán về hàm số' });
    await studio.settle(chat.id);
    let view = await studio.get(chat.id);
    assert.equal(view.settings.section, 'MATH');
    assert.equal(view.title, 'Math · Viết 10 câu Toán về hàm số');
    assert.deepEqual(view.messages.map((message) => message.role), ['user', 'notice', 'assistant'], 'the notice comes before the batch');
    assert.equal(view.messages[1].tone, 'info');
    assert.equal(view.messages[1].text, 'Switched this chat from Reading to Math: your message asks for Math questions. Change the subject in the chat settings if you meant Reading.');
    assert.equal(calls.filter((call) => call.role === 'writer').length, 1, 'no Reading batch was written first');
    assert.match(calls[0].prompt, /===== SUBJECT_MATH\.md =====/);
    assert.doesNotMatch(calls[0].prompt, /===== SUBJECT_READING\.md =====/);
    assert.match(calls[0].prompt, /Subject: MATH\.\nNew questions: batch_id GPT-MATH-261208-A/);
    const batch = view.messages.at(-1).batch;
    assert.equal(batch?.status, 'READY', JSON.stringify(view.messages.at(-1)).slice(0, 400));
    assert.deepEqual([batch.section, batch.batchId, batch.questions.length], ['MATH', 'GPT-MATH-261208-A', 10]);

    // The owner moves the chat back and asks again; the writer fails, so the owner retries the same message.
    await studio.update(chat.id, { section: 'READING' });
    writerDown = true;
    await studio.send(chat.id, { text: 'Tư duy Toán học: 5 câu khó' });
    await studio.settle(chat.id);
    view = await studio.get(chat.id);
    assert.equal(view.settings.section, 'MATH', 'a new message is read again');
    assert.equal(view.messages.at(-1).tone, 'error');
    await studio.update(chat.id, { section: 'READING' });
    writerDown = false;
    calls.length = 0;
    await studio.retry(chat.id);
    await studio.settle(chat.id);
    view = await studio.get(chat.id);
    assert.equal(view.settings.section, 'READING', 'the retry of a message that already moved the chat keeps the owner\'s choice');
    assert.equal(view.messages.filter((message) => message.role === 'notice' && message.tone === 'info').length, 2);
    assert.match(calls[0].prompt, /Subject: READING\./);
    assert.equal(view.messages.at(-1).batch?.section, 'READING');

    // A gap fill never moves the chat: Math questions for a Reading gap fill stop the turn instead.
    const before = view.messages.filter((message) => message.tone === 'info').length;
    calls.length = 0;
    await studio.fill(chat.id, { batches: 1 });
    await studio.settle(chat.id);
    view = await studio.get(chat.id);
    assert.equal(view.settings.section, 'READING');
    assert.equal(view.messages.filter((message) => message.tone === 'info').length, before, 'no switch notice');
    const stopped = view.messages.at(-1);
    assert.deepEqual([stopped.role, stopped.tone], ['notice', 'error']);
    assert.equal(stopped.text, 'This material belongs to Math, but the chat is set to Reading. Nothing was saved. Change the subject in the chat settings to Math and press Try again.');
    assert.deepEqual(stopped.actions, ['settings', 'retry']);
    assert.equal(calls.filter((call) => call.role === 'writer').length, 1, 'the fill is written once');
    assert.match(calls[0].prompt, /Subject: READING\./);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a request that moved the chat stops, without moving it back, when the writer still answers with another section', { timeout: 60_000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-request-mismatch-'));
  try {
    const bin = await fakeBin(root, ['claude', 'codex']);
    const calls = [];
    // The writer answers every prompt with a Reading passage.
    const run = fakeRun(async ({ role, prompt }) => (role === 'reviewer' ? passAll('(?:MATH|READ)')({ prompt }) : { text: fence(EXAMPLE) }), calls);
    const studio = createAiStudio({ rootDirectory: path.join(root, 'studio'), inboxDirectory: path.join(root, 'inbox'), jobs: fakeJobs([]), getSnapshot: () => emptySnapshot,
      env: { PATH: bin }, run, now: () => new Date('2026-12-08T09:00:00Z') });
    const chat = await studio.create({ section: 'READING', questionTypes: 'CHOICE' });
    await studio.send(chat.id, { text: 'Viết 10 câu Toán về hàm số' });
    await studio.settle(chat.id);
    const view = await studio.get(chat.id);
    assert.equal(view.settings.section, 'MATH', 'the request moved the chat');
    assert.deepEqual(view.messages.map((message) => [message.role, message.tone ?? null]), [['user', null], ['notice', 'info'], ['notice', 'error']], 'exactly one switch notice');
    assert.equal(view.messages[1].text, 'Switched this chat from Reading to Math: your message asks for Math questions. Change the subject in the chat settings if you meant Reading.');
    const stopped = view.messages.at(-1);
    assert.equal(stopped.text, 'This material belongs to Reading, but the chat is set to Math. Nothing was saved. Change the subject in the chat settings to Reading and press Try again.');
    assert.deepEqual(stopped.actions, ['settings', 'retry']);
    assert.equal(calls.filter((call) => call.role === 'writer').length, 1, 'the writer runs once');
    assert.match(calls[0].prompt, /Subject: MATH\./);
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
    assert.deepEqual(catalog.map((entry) => [entry.id, entry.available]), [['claude', true], ['codex', true], ['agy', false], ['openai', false], ['openrouter-free', false]]);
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

test('a torn reviews.json is moved aside with a warning and the studio starts without it', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-torn-reviews-'));
  try {
    const studioRoot = path.join(root, 'studio');
    await mkdir(studioRoot, { recursive: true });
    // A write cut off half-way.
    const torn = '{"11111111-1111-4111-8111-111111111111":{"verdict":"PASS","issues":[],"reviewer":"Cod';
    await writeFile(path.join(studioRoot, 'reviews.json'), torn);
    const warn = t.mock.method(console, 'warn', () => {});
    const studio = createAiStudio({ rootDirectory: studioRoot, inboxDirectory: path.join(root, 'inbox'), jobs: null, getSnapshot: () => emptySnapshot, env: {},
      now: () => new Date('2026-12-08T09:00:00Z') });
    assert.deepEqual(await studio.list(), []);
    assert.equal(studio.reviewOf('11111111-1111-4111-8111-111111111111'), null);
    const aside = 'reviews.json.corrupt-2026-12-08T09-00-00-000Z';
    assert.deepEqual((await readdir(studioRoot)).filter((name) => name.startsWith('reviews.json')), [aside]);
    assert.equal(await readFile(path.join(studioRoot, aside), 'utf8'), torn, 'the torn file is kept as it was');
    assert.equal(warn.mock.callCount(), 1);
    assert.match(warn.mock.calls[0].arguments[0], /reviews\.json could not be read; it was moved to \S+reviews\.json\.corrupt-2026-12-08T09-00-00-000Z\./);

    // A missing file is an empty store, not a problem.
    const fresh = createAiStudio({ rootDirectory: path.join(root, 'fresh'), inboxDirectory: path.join(root, 'inbox'), jobs: null, getSnapshot: () => emptySnapshot, env: {} });
    assert.deepEqual(await fresh.list(), []);
    assert.equal(warn.mock.callCount(), 1);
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

test('free-tier studio mode enforces zero CLI spawns, zero Jev calls, compact prompts, maxRounds=2, OTHER_SECTION skip, and per-user lock', { timeout: 60_000 }, async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-studio-free-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = await fakeBin(root, ['claude', 'codex', 'agy']);
  const cliCalls = [];
  const run = async (exe, args) => {
    cliCalls.push({ exe, args });
    return { exitCode: 0, stdout: '', stderr: '' };
  };

  // Measure normal writer prompt size for compact comparison.
  let normalPromptLength = 0;
  const normalStudio = createAiStudio({
    rootDirectory: path.join(root, 'normal-studio'),
    inboxDirectory: path.join(root, 'normal-inbox'),
    jobs: fakeJobs([]),
    getSnapshot: () => emptySnapshot,
    env: { PATH: bin },
    run: fakeRun(async ({ prompt }) => {
      normalPromptLength = prompt.length;
      return { text: 'Ok, no batch.' };
    }, []),
  });
  const normalChat = await normalStudio.create({ section: 'MATH' });
  await normalStudio.send(normalChat.id, { text: 'Hỏi đáp nhanh' });
  await normalStudio.settle(normalChat.id);
  assert.ok(normalPromptLength > 50_000, `expected normal prompt > 50 KB, got ${normalPromptLength}`);

  // Free-only public studio with fake claude/codex/agy on PATH and paid OPENROUTER_API_KEY + OPENAI_API_KEY present.
  const openRouterRequests = [];
  const badJson = 'not valid json ```json { bad ```';
  const fetchImpl = async (url, init) => {
    if (String(url).includes('/api/v1/models')) {
      return new Response(JSON.stringify({
        data: [{ id: 'openrouter/free', name: 'OpenRouter Free', pricing: { prompt: '0', completion: '0', request: '0', image: '0', web_search: '0', internal_reasoning: '0' } }],
      }), { status: 200 });
    }
    const body = JSON.parse(init.body);
    openRouterRequests.push({ url: String(url), auth: init.headers.authorization, body });
    const promptText = body.messages[0].content[0].text;
    if (String(url).includes('/alpha/decisions')) {
      throw new Error('Jev must never be called when disableJev=true');
    }
    if (promptText.includes('===== REVIEWER.md')) {
      // Simulate reviewer HTTP 500 -> runReview must NOT fall back to claude/codex/agy CLIs.
      return new Response('server error', { status: 500 });
    }
    if (promptText.includes('wrong-section-test')) {
      // Return a Math batch inside a Reading chat -> OTHER_SECTION second-write rerun must be skipped.
      return new Response(JSON.stringify({
        model: 'openrouter/free',
        usage: { cost: 0 },
        choices: [{ message: { content: fence(mathBatch([['SINGLE_CHOICE', 'EASY']])) } }],
      }), { status: 200 });
    }
    return new Response(JSON.stringify({
      model: 'openrouter/free',
      usage: { cost: 0 },
      choices: [{ message: { content: badJson } }],
    }), { status: 200 });
  };

  const freeStudio = createAiStudio({
    rootDirectory: path.join(root, 'free-studio'),
    inboxDirectory: path.join(root, 'free-inbox'),
    jobs: { available: false },
    getSnapshot: () => emptySnapshot,
    env: {
      PATH: bin,
      OPENROUTER_API_KEY: JEV_KEY,
      OPENROUTER_FREE_API_KEY: 'sk-or-free-key',
      OPENROUTER_FREE_ALLOW_SHARED_KEY: 'true',
      OPENAI_API_KEY: 'sk-openai-paid',
    },
    run,
    fetchImpl,
    allowedCostTiers: ['free'],
    disableJev: true,
    isPublic: true,
    freeDailyLimit: 20,
    freeUserDailyLimit: 15,
  });

  const freeCatalog = await freeStudio.catalog({ fresh: true });
  assert.deepEqual(freeCatalog.map((p) => [p.id, p.available, p.costTier]), [['openrouter-free', true, 'free']]);
  assert.equal(cliCalls.length, 0, 'catalog({ fresh: true }) spawns zero CLIs');

  await assert.rejects(freeStudio.create({ section: 'READING', writer: { provider: 'claude' } }), /Only Free AI/);
  const chat = await freeStudio.create({ section: 'READING' });
  assert.equal(chat.settings.writer.provider, 'openrouter-free');
  assert.equal(chat.settings.reviewer.provider, 'openrouter-free');
  assert.equal(chat.settings.web, false);
  assert.equal(chat.settings.autoPublish, false);
  await assert.rejects(freeStudio.update(chat.id, { reviewer: { provider: 'codex' } }), /Only Free AI/);

  // 1. maxRounds=2 caps retries on broken JSON cleanly.
  await freeStudio.send(chat.id, { text: 'Tạo câu hỏi đọc hiểu' });
  await freeStudio.settle(chat.id);
  const failedTurn = (await freeStudio.get(chat.id)).messages.at(-1);
  assert.equal(failedTurn.role, 'notice');
  assert.match(failedTurn.text, /JSON could not be read/);
  const freePromptLength = openRouterRequests[0].body.messages[0].content[0].text.length;
  assert.ok(freePromptLength <= normalPromptLength * 0.45, `compact prompt (${freePromptLength}) must be >=55% smaller than normal (${normalPromptLength})`);
  assert.equal(openRouterRequests.length, 3, '1 initial write + 2 fix rounds (maxRounds=2)');
  // The short prompt shows all six types, and its format note names the fields the example files really use: a free
  // model given other names spends both repair rounds on the format before any review.
  const freePrompt = openRouterRequests[0].body.messages[0].content[0].text;
  const formatNote = freePrompt.split('===== JSON format & schema')[1].split('\n=====')[0];
  for (const name of ['single-choice', 'multiple-choice', 'true-false-group', 'numeric', 'cloze', 'matching']) {
    const example = JSON.parse(await readFile(new URL(`../../../docs/question-bank/examples/valid/${name}.json`, import.meta.url), 'utf8'));
    assert.ok(freePrompt.includes(`===== examples/valid/${name}.json =====`), `the short prompt shows ${name}.json`);
    const [question] = example.questions;
    const line = formatNote.split('\n').find((item) => item.includes(`) ${question.question_type}:`));
    for (const field of [...Object.keys(question.response_config), ...Object.keys(question.answer), question.answer_validation.match]) {
      assert.ok(line.includes(field), `${question.question_type} note names ${field}`);
    }
  }

  // 2. OTHER_SECTION skips second-write rerun on free tier.
  const beforeOther = openRouterRequests.length;
  await freeStudio.send(chat.id, { text: 'wrong-section-test' });
  await freeStudio.settle(chat.id);
  assert.equal(openRouterRequests.length - beforeOther, 1, 'OTHER_SECTION does not rerun writer on free tier');
  const otherNotice = (await freeStudio.get(chat.id)).messages.at(-1);
  assert.match(otherNotice.text, /This material belongs to Math, but the chat is set to Reading/);

  // 3. Batch with missing figure -> figureAgent returns null (0 CLI), writer replaces figure, reviewer 500 -> no CLI fallback, rateBatch -> no Jev, stamps generatedViaFreeApi.
  const withValidFigureReq = structuredClone(EXAMPLE);
  withValidFigureReq.questions = [withValidFigureReq.questions[0]];
  withValidFigureReq.passages[0].content_blocks.push({ type: 'image_request', request_id: 'NEW-IMG-001', description: 'Đồ thị số sách đọc theo tháng', alt: 'Đồ thị' });
  const cleanBatch = structuredClone(EXAMPLE);
  cleanBatch.questions = [cleanBatch.questions[0]];
  let writerCalls = 0;
  const livePublishTags = createLivePublishTags({ filePath: path.join(root, 'live-tags.jsonl') });
  const decisions = [];
  const freeOkStudio = createAiStudio({
    rootDirectory: path.join(root, 'free-ok-studio'),
    inboxDirectory: path.join(root, 'free-ok-inbox'),
    jobs: fakeJobs([]), livePublishTags,
    getSnapshot: () => emptySnapshot,
    env: { PATH: bin, OPENROUTER_API_KEY: JEV_KEY, OPENROUTER_FREE_API_KEY: 'sk-or-free-key' },
    run,
    fetchImpl: async (url, init) => {
      if (url === DECIDER_CATALOG) return Response.json({ data: { id: DECIDER_MODEL,
        endpoints: [{ model_id: DECIDER_MODEL, pricing: { prompt: '0', completion: '0', discount: 0 } }] } });
      const body = JSON.parse(init.body);
      if (url === JEV_ENDPOINT) {
        decisions.push({ model: body.model, auth: init.headers.authorization, level: body.questions.level });
        return Response.json({ model: DECIDER_MODEL, usage: { cost: 0 },
          answers: { level: { type: 'score', score: 2, probabilities: [0, 0, 1] } } });
      }
      const promptText = body.messages[0].content[0].text;
      if (promptText.includes('===== REVIEWER.md')) return new Response('err', { status: 500 });
      writerCalls += 1;
      return new Response(JSON.stringify({
        model: 'meta-llama/llama-3.3-70b-instruct:free',
        usage: { cost: 0 },
        choices: [{ message: { content: fence(writerCalls === 1 ? withValidFigureReq : cleanBatch) } }],
      }), { status: 200 });
    },
    allowedCostTiers: ['free'],
    disableJev: true,
    isPublic: true,
  });
  const okChat = await freeOkStudio.create({ section: 'READING', questionTypes: 'CHOICE' });
  await freeOkStudio.send(okChat.id, { text: 'Một bài đọc' });
  await freeOkStudio.settle(okChat.id);
  const okMsg = (await freeOkStudio.get(okChat.id)).messages.at(-1);
  assert.equal(okMsg.batch?.generatedViaFreeApi, true);
  assert.equal(okMsg.batch?.modelUsed, 'meta-llama/llama-3.3-70b-instruct:free');
  assert.equal(okMsg.batch?.rounds, 1);
  assert.equal(cliCalls.length, 0, 'zero CLI calls across entire studio flow');
  assert.deepEqual(decisions, [{ model: DECIDER_MODEL, auth: 'Bearer sk-or-free-key', level: jevQuestion }]);
  assert.equal(okMsg.batch.questions[0].rating.decidedBy, 'decider');
  assert.equal(okMsg.batch.questions[0].rating.level, 'HARD');
  await freeOkStudio.publish(okChat.id, { messageId: okMsg.id, draftsOnly: true });
  await freeOkStudio.settle(okChat.id);
  const tags = summarizeLiveTags(await livePublishTags.readAll());
  assert.equal(tags.size, 2);
  for (const tag of tags.values()) {
    assert.equal(tag.needsRecheck, true);
    assert.equal(tag.generatedViaFreeApi, true);
    assert.equal(tag.action, 'GENERATE');
  }
  const status = await freeOkStudio.openRouterFreeStatus('adminbao');
  assert.equal(status.configured, true);
  assert.equal(status.isLiveFreeMode, true);
  assert.equal(status.liveWarning, true);
  assert.equal(status.callsToday, 4);
  assert.equal(status.remainingToday, status.dailyLimit - 4);
  assert.ok(status.remainingToday > 0);
  const contributor = await freeOkStudio.openRouterFreeStatus('writer');
  assert.equal(contributor.remainingToday, Math.min(status.dailyLimit - 4, contributor.userDailyLimit));

  // 4. Per-user active-turn lock blocks concurrent free runs for the same user.
  let releaseHang;
  let markHangStarted;
  const hangStarted = new Promise((resolve) => { markHangStarted = resolve; });
  const hangingStudio = createAiStudio({
    rootDirectory: path.join(root, 'hang-studio'),
    inboxDirectory: path.join(root, 'hang-inbox'),
    jobs: { available: false },
    getSnapshot: () => emptySnapshot,
    env: { PATH: bin, OPENROUTER_FREE_API_KEY: 'sk-or-free-key' },
    run,
    fetchImpl: () => {
      markHangStarted();
      return new Promise((resolve) => {
        releaseHang = () => resolve(new Response(JSON.stringify({
          model: 'openrouter/free',
          usage: { cost: 0 },
          choices: [{ message: { content: 'Done' } }],
        }), { status: 200 }));
      });
    },
    allowedCostTiers: ['free'],
    disableJev: true,
    isPublic: true,
  });
  const c1 = await hangingStudio.create({ section: 'MATH' }, { owner: 'sub1', role: 'SUB_ADMIN' });
  const c2 = await hangingStudio.create({ section: 'MATH' }, { owner: 'sub1', role: 'SUB_ADMIN' });
  await hangingStudio.send(c1.id, { text: 'Câu 1', role: 'SUB_ADMIN', username: 'sub1' });
  await assert.rejects(
    hangingStudio.send(c2.id, { text: 'Câu 2', role: 'SUB_ADMIN', username: 'sub1' }),
    (err) => err?.code === 'BUSY',
  );
  await hangStarted;
  releaseHang();
  await hangingStudio.settle(c1.id);
});
