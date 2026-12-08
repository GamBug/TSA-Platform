// Jev as a difficulty rater of new AI-studio questions (owner decision 2026-12-08): the request, the answer parser, the
// retries, the key refusal, the budget and its ledger. Offline: every test uses a fake fetch, never the network.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { exchangeRaterView } from '../../src/local/admin/difficulty-rating.mjs';
import { blocksToText } from '../../src/local/admin/bank-examples.mjs';
import {
  createJevRater, JEV_BUDGET_PROBLEM, JEV_DEFAULT_BUDGET_USD, JEV_ENDPOINT, JEV_KEY_NOTE, JEV_MODEL, JEV_OFF_NOTE, jevQuestion, jevRaterEntry, jevRequest,
  jevSummary, parseJevAnswer, withoutJevEnv,
} from '../../src/local/admin/jev-rater.mjs';

const KEY = 'sk-or-test-not-a-real-key';
const QUESTION = { question_id: 'MATH-G261208A-000001', question_type: 'SINGLE_CHOICE',
  content_blocks: [{ type: 'text', content: 'Cho hàm số y = x². Giá trị nhỏ nhất của hàm số là' }],
  options: [{ option_id: 'A', content_blocks: [{ type: 'text', content: '0' }] }, { option_id: 'B', content_blocks: [{ type: 'text', content: '1' }] }],
  answer: { option_id: 'A' }, explanation: [{ type: 'text', content: 'x² ≥ 0, bằng 0 khi x = 0.' }] };
const view = exchangeRaterView(QUESTION, 'MATH', blocksToText);

/** A Decisions API answer: Jev's level index (0-2) with probabilities, or a refusal. */
const answerBody = (index, { cost = 0.00004 } = {}) => ({ model: 'typesafe/jev-1.14-20261014', usage: { cost, input_tokens: 800 },
  answers: { level: index === null ? { type: 'refusal', reason: 'unsure' }
    : { type: 'score', score: index, confidence: 0.81, probabilities: Object.fromEntries([0, 1, 2].map((i) => [String(i), i === index ? 0.81 : i === (index === 1 ? 2 : 1) ? 0.18 : 0.01])) } } });
const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A fake fetch answering from `script(call number, request)`; every request is recorded. */
function fakeFetch(script) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return script(calls.length, calls.at(-1));
  };
  return { calls, fetchImpl };
}

const items = (count) => Array.from({ length: count }, (_, index) => ({ id: `Q${index + 1}`, request: jevRequest({ section: 'MATH', type: 'SINGLE_CHOICE', view }) }));

test('the request carries the model, zero retention, the score question, the passage and the figure note', () => {
  const request = jevRequest({ section: 'MATH', type: 'SINGLE_CHOICE', view });
  assert.equal(request.model, JEV_MODEL);
  assert.equal(JEV_MODEL, 'typesafe/jev-1.14');
  assert.deepEqual(request.provider, { zdr: true });
  assert.deepEqual(request.questions, { level: jevQuestion });
  assert.equal(jevQuestion.type, 'score');
  // The exact texts of the plan, which encode docs/question-bank/DIFFICULTY_RUBRIC.md: every paid call rates against them.
  assert.equal(jevQuestion.instructions, 'How hard is this exam question for a strong Vietnamese grade-12 student taking the HUST TSA test (Math, Reading or Science)? '
    + 'Judge the reasoning it demands, not the topic: count the steps of the shortest correct solution, the separate places in the passage, data or givens that must be combined, '
    + 'whether the answer is stated, reworded, implied, combined or judged, and whether the method is a textbook drill, a known method in a new setting, or must be found. '
    + 'Knowledge beyond upper-secondary school never makes a question hard. The key and the explanation show the intended solution.');
  assert.deepEqual(jevQuestion.criteria, [
    'EASY (M1): one step or a single lookup or recall; one place of the text or data; the answer is stated or only reworded; a routine textbook drill.',
    'MEDIUM (M2): two or three steps, or an inference, or a known method in a new setting; not easy and not hard.',
    'HARD (M3): four or more steps; or combining or evaluating at least two separate places; or a non-routine method that must be found with three or more steps.',
  ]);
  assert.deepEqual(Object.keys(request.state), ['section', 'question_type', 'question']);
  assert.deepEqual(request.state, { section: 'MATH', question_type: 'SINGLE_CHOICE',
    question: { prompt: 'Cho hàm số y = x². Giá trị nhỏ nhất của hàm số là', options: [{ id: 'A', text: '0' }, { id: 'B', text: '1' }], key: { option_id: 'A' },
      explanation: 'x² ≥ 0, bằng 0 khi x = 0.' } }, 'section and type are given once, in the state');
  assert.equal(view.section, 'MATH', 'the caller\'s view is not changed');

  const reading = jevRequest({ section: 'READING', type: 'MULTIPLE_CHOICE', view: { ...view, section: 'READING' }, passage: 'Đoạn 1. Văn bản.', figure: true });
  assert.equal(reading.state.passage, 'Đoạn 1. Văn bản.');
  assert.equal(reading.state.note, 'The question shows a figure that is not included; judge from the text.');
  assert.deepEqual(Object.keys(reading.state), ['section', 'question_type', 'passage', 'question', 'note']);
  assert.equal('passage' in jevRequest({ section: 'MATH', type: 'NUMERIC', view, passage: '' }).state, false, 'an empty passage is left out');
});

test('the answer parser takes the most probable level, falls back to the score, and never guesses', () => {
  assert.deepEqual(parseJevAnswer(answerBody(2)), { level: 'M3', confidence: 0.81, probabilities: { M1: 0.01, M2: 0.18, M3: 0.81 }, score: 2,
    model: 'typesafe/jev-1.14-20261014', cost: 0.00004 });
  // The most probable criterion decides even when the score rounds elsewhere.
  const leaning = { answers: { level: { type: 'score', score: 1.5, confidence: 0.24, probabilities: { 0: 0.02, 1: 0.51, 2: 0.47 } } } };
  assert.equal(parseJevAnswer(leaning).level, 'M2');
  assert.equal(parseJevAnswer({ answers: { level: { type: 'score', probabilities: { 0: 0.4, 1: 0.4, 2: 0.2 } } } }).level, 'M1', 'a tie goes to the lower level');
  // Without usable probabilities: the rounded score, clamped to 0-2.
  for (const [score, level] of [[0.4, 'M1'], [1.49, 'M2'], [1.5, 'M3'], [2.7, 'M3'], [-0.6, 'M1']]) {
    assert.equal(parseJevAnswer({ answers: { level: { type: 'score', score } } }).level, level, String(score));
  }
  const partial = parseJevAnswer({ answers: { level: { type: 'score', score: 1, confidence: 7, probabilities: { 0: 0.5, 2: 0.5 } } } });
  assert.deepEqual(partial, { level: 'M2', confidence: null, probabilities: null, score: 1, model: null, cost: null });
  // A refusal, a missing answer and a malformed one give no rating.
  assert.equal(parseJevAnswer(answerBody(null)), null);
  for (const body of [null, {}, { answers: {} }, { answers: { level: 'M2' } }, { answers: { level: { type: 'choice', score: 1 } } },
    { answers: { level: { type: 'score', score: '1' } } }, { answers: { level: { type: 'score', probabilities: { 0: 'x', 1: 0.2, 2: 0.3 } } } }]) {
    assert.equal(parseJevAnswer(body), null, JSON.stringify(body));
  }

  const parsed = parseJevAnswer(answerBody(2));
  assert.deepEqual(jevRaterEntry(parsed), { role: 'J', rater: 'Jev · typesafe/jev-1.14', level: 'HARD', reason: 'confidence 0.81 · EASY 0.01 · MEDIUM 0.18 · HARD 0.81', confidence: 0.81 });
  assert.deepEqual(jevSummary(parsed), { level: 'HARD', confidence: 0.81, probabilities: { EASY: 0.01, MEDIUM: 0.18, HARD: 0.81 } });
  assert.deepEqual(jevRaterEntry(partial), { role: 'J', rater: 'Jev · typesafe/jev-1.14', level: 'MEDIUM', reason: 'score 1.00', confidence: null });
});

test('Jev is off without a key, and the key leaves no trace in its status', async () => {
  const off = fakeFetch(() => assert.fail('no request without a key'));
  for (const env of [{}, { OPENROUTER_API_KEY: '' }, { OPENROUTER_API_KEY: '   ' }]) {
    const rater = createJevRater({ env, fetchImpl: off.fetchImpl });
    assert.equal(rater.configured, false);
    const result = await rater.rate(items(2));
    assert.deepEqual([result.results.size, result.failed, result.note, result.cost], [0, ['Q1', 'Q2'], JEV_OFF_NOTE, 0]);
  }
  assert.equal(off.calls.length, 0, 'no request without a key');
  assert.equal(JEV_OFF_NOTE, 'Jev is off: start the demo with OPENROUTER_API_KEY set.');

  const rater = createJevRater({ env: { OPENROUTER_API_KEY: KEY } });
  assert.equal(rater.configured, true);
  const status = await rater.status();
  assert.deepEqual(status, { configured: true, spentUsd: 0, budgetUsd: JEV_DEFAULT_BUDGET_USD, model: JEV_MODEL, problem: null });
  assert.equal(status.budgetUsd, 0.9);
  assert.doesNotMatch(JSON.stringify(status), /sk-or/);
  // The budget: the argument, else JEV_BUDGET_USD, else $0.90 when the variable is unset or blank.
  assert.equal((await createJevRater({ env: { OPENROUTER_API_KEY: KEY, JEV_BUDGET_USD: '0.25' } }).status()).budgetUsd, 0.25);
  assert.equal((await createJevRater({ env: { OPENROUTER_API_KEY: KEY, JEV_BUDGET_USD: ' 0.3 ' } }).status()).budgetUsd, 0.3);
  assert.equal((await createJevRater({ env: { OPENROUTER_API_KEY: KEY, JEV_BUDGET_USD: '0.25' }, budgetUsd: 0.5 }).status()).budgetUsd, 0.5);
  for (const blank of ['', ' ']) {
    assert.deepEqual(await createJevRater({ env: { OPENROUTER_API_KEY: KEY, JEV_BUDGET_USD: blank } }).status(),
      { configured: true, spentUsd: 0, budgetUsd: 0.9, model: JEV_MODEL, problem: null }, JSON.stringify(blank));
  }
  // A value that is not an amount with a dot never becomes the $0.90 default: the budget is $0, Jev sends nothing, and
  // the status and every note say why without repeating the value (it could be a pasted key).
  assert.equal(JEV_BUDGET_PROBLEM, 'JEV_BUDGET_USD is not an amount such as 0.25 (with a dot); fix it and restart the demo.');
  const refused = fakeFetch(() => assert.fail('no request with an unusable budget'));
  for (const unusable of ['lots', '-1', '0,25', 'Infinity', '0x10', KEY]) {
    const wrong = createJevRater({ env: { OPENROUTER_API_KEY: KEY, JEV_BUDGET_USD: unusable }, fetchImpl: refused.fetchImpl });
    assert.deepEqual(await wrong.status(), { configured: true, spentUsd: 0, budgetUsd: 0, model: JEV_MODEL, problem: JEV_BUDGET_PROBLEM }, JSON.stringify(unusable));
    const result = await wrong.rate(items(2));
    assert.deepEqual([result.results.size, result.failed, result.note, result.cost], [0, ['Q1', 'Q2'], JEV_BUDGET_PROBLEM, 0], JSON.stringify(unusable));
  }
  assert.equal(refused.calls.length, 0);
  // The argument wins over an unusable variable, and without a key Jev is simply off.
  assert.deepEqual(await createJevRater({ env: { OPENROUTER_API_KEY: KEY, JEV_BUDGET_USD: 'lots' }, budgetUsd: 0.5 }).status(),
    { configured: true, spentUsd: 0, budgetUsd: 0.5, model: JEV_MODEL, problem: null });
  assert.equal((await createJevRater({ env: { JEV_BUDGET_USD: 'lots' } }).status()).problem, null);

  assert.deepEqual(withoutJevEnv({ PATH: '/bin', OPENROUTER_API_KEY: KEY, JEV_BUDGET_USD: '1', OPENAI_MODEL: 'm' }), { PATH: '/bin', OPENAI_MODEL: 'm' });
});

test('rate sends each question to the Decisions API, retries a rate limit and a network drop, and records the cost in the ledger', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-jev-'));
  try {
    const ledgerFile = path.join(root, 'studio', 'jev-usage.json');
    const { calls, fetchImpl } = fakeFetch((call) => {
      if (call === 1) return reply(429, { error: { message: 'rate limited' } });
      if (call === 2) throw new TypeError('fetch failed');
      return reply(200, answerBody(call % 3));
    });
    const rater = createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl, ledgerFile, retryDelayMs: 1, now: () => new Date('2026-12-08T10:00:00Z') });
    const result = await rater.rate(items(3), { concurrency: 1 });
    assert.deepEqual(result.failed, []);
    assert.equal(result.note, null);
    assert.deepEqual([...result.results.keys()], ['Q1', 'Q2', 'Q3']);
    assert.equal(calls.length, 5, 'the first question took three tries');
    for (const call of calls) {
      assert.equal(call.url, JEV_ENDPOINT);
      assert.equal(JEV_ENDPOINT, 'https://openrouter.ai/api/alpha/decisions');
      assert.equal(call.init.method, 'POST');
      assert.equal(call.init.headers.authorization, `Bearer ${KEY}`);
      assert.equal(call.init.headers['content-type'], 'application/json');
      assert.ok(call.init.signal instanceof AbortSignal, 'each request has its time limit');
      assert.deepEqual(call.body, items(1)[0].request);
    }
    assert.equal(result.cost, 0.00012);
    const ledger = JSON.parse(await readFile(ledgerFile, 'utf8'));
    assert.deepEqual(ledger, { spentUsd: 0.00012, calls: 3, lastAt: '2026-12-08T10:00:00.000Z' });
    assert.deepEqual(await rater.status(), { configured: true, spentUsd: 0.00012, budgetUsd: 0.9, model: JEV_MODEL, problem: null });
    // The next start reads the ledger back.
    const again = createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl, ledgerFile });
    assert.equal((await again.status()).spentUsd, 0.00012);
    assert.doesNotMatch(await readFile(ledgerFile, 'utf8'), /sk-or/, 'the ledger never holds the key');

    // A server error is retried at most four times; refusals and other errors fail one question and the run goes on.
    const failing = fakeFetch((call, { body }) => (body.state.question.prompt === 'refuse' ? reply(200, answerBody(null))
      : body.state.question.prompt === 'broken' ? reply(400, { error: 'bad request' }) : reply(503, {})));
    const mixed = await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: failing.fetchImpl, retryDelayMs: 1 })
      .rate([...['refuse', 'broken', 'busy'].map((prompt) => ({ id: prompt, request: jevRequest({ section: 'MATH', type: 'NUMERIC', view: { ...view, prompt } }) }))], { concurrency: 1 });
    assert.deepEqual(mixed.failed, ['refuse', 'broken', 'busy']);
    assert.equal(failing.calls.length, 1 + 1 + 4);
    assert.equal(mixed.note, 'Jev did not rate 3 of 3 question(s) (a refusal; HTTP 400; HTTP 503 after 4 tries).');
    assert.equal(mixed.cost, 0.00004, 'the refusal was answered and paid');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a refused key stops the run, a used-up budget sends nothing, and Stop ends the run', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-jev-budget-'));
  try {
    const notes = [];
    for (const status of [401, 402, 403]) {
      const refused = fakeFetch(() => reply(status, { error: { message: `Key ${KEY} is over its limit` } }));
      const result = await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: refused.fetchImpl }).rate(items(5), { concurrency: 1 });
      assert.equal(refused.calls.length, 1, `HTTP ${status} stops the run`);
      assert.equal(result.note, JEV_KEY_NOTE);
      assert.equal(result.failed.length, 5);
      notes.push(result.note);
    }
    assert.equal(JEV_KEY_NOTE, "Jev's OpenRouter key was refused or has reached its limit.");

    // A used-up budget: no request at all.
    const ledgerFile = path.join(root, 'jev-usage.json');
    await writeFile(ledgerFile, JSON.stringify({ spentUsd: 0.9, calls: 20_000, lastAt: '2026-12-07T00:00:00.000Z' }));
    const none = fakeFetch(() => assert.fail('no request once the budget is used up'));
    const spent = await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: none.fetchImpl, ledgerFile }).rate(items(2));
    assert.equal(spent.note, "Jev's budget is used up ($0.9000 of $0.90 spent); raise JEV_BUDGET_USD to rate more.");
    assert.deepEqual(spent.failed, ['Q1', 'Q2']);
    assert.equal(none.calls.length, 0);
    notes.push(spent.note);

    // The budget is checked before each request: the run stops when it is reached.
    const tight = fakeFetch(() => reply(200, answerBody(1, { cost: 0.001 })));
    const capped = await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: tight.fetchImpl, budgetUsd: 0.0015, ledgerFile: path.join(root, 'tight.json') })
      .rate(items(4), { concurrency: 1 });
    assert.equal(tight.calls.length, 2);
    assert.equal(capped.results.size, 2);
    assert.match(capped.note, /^Jev's budget is used up \(\$0\.0020 of \$0\.0015 spent\)/);
    notes.push(capped.note);

    // An answer without a reported cost is charged a safe estimate.
    const unpriced = fakeFetch(() => reply(200, { answers: answerBody(0).answers }));
    const estimated = await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: unpriced.fetchImpl }).rate(items(1));
    assert.equal(estimated.cost, 0.0001);

    // Stop: an aborted turn sends nothing more and reports the run as stopped.
    const controller = new AbortController();
    const stopping = fakeFetch((call) => { if (call === 1) controller.abort(); return reply(200, answerBody(1)); });
    const stopped = await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: stopping.fetchImpl }).rate(items(3), { signal: controller.signal, concurrency: 1 });
    assert.equal(stopping.calls.length, 1);
    assert.equal(stopped.stopped, true);
    assert.equal(stopped.note, 'Stopped.');
    const hanging = fakeFetch((call, { init }) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))));
    const late = new AbortController();
    const pending = createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: hanging.fetchImpl }).rate(items(1), { signal: late.signal });
    setTimeout(() => late.abort(), 20);
    assert.equal((await pending).stopped, true, 'an abort ends a request that is still waiting');

    for (const note of notes) assert.doesNotMatch(note, /sk-or/, 'no note carries the key');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('a ledger that cannot be read stops Jev and is left as it is; only a missing one starts from $0', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-jev-ledger-'));
  try {
    // A missing ledger, even in a missing folder, starts from $0 and is written after the first paid answer.
    const fresh = path.join(root, 'new', 'jev-usage.json');
    const answering = fakeFetch(() => reply(200, answerBody(1)));
    const first = await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: answering.fetchImpl, ledgerFile: fresh,
      now: () => new Date('2026-12-08T10:00:00Z') }).rate(items(1));
    assert.equal(first.note, null);
    assert.deepEqual(JSON.parse(await readFile(fresh, 'utf8')), { spentUsd: 0.00004, calls: 1, lastAt: '2026-12-08T10:00:00.000Z' });

    // A damaged ledger would otherwise read as $0 spent and be replaced by the next small total.
    const damaged = {
      truncated: '{"spentUsd":0.89,"calls":22000,"lastAt":"2026-12',
      empty: '',
      'not an object': 'null',
      'spending as text': '{"spentUsd":"0.89","calls":22000,"lastAt":"2026-12-07T00:00:00.000Z"}',
      'negative spending': '{"spentUsd":-1,"calls":2,"lastAt":"2026-12-07T00:00:00.000Z"}',
      'no call count': '{"spentUsd":0.89,"lastAt":"2026-12-07T00:00:00.000Z"}',
      'time as a number': '{"spentUsd":0.89,"calls":22000,"lastAt":1}',
    };
    const silent = fakeFetch(() => assert.fail('no request while the ledger cannot be read'));
    for (const [name, text] of Object.entries(damaged)) {
      const ledgerFile = path.join(root, `${name.replaceAll(' ', '-')}.json`);
      await writeFile(ledgerFile, text);
      const problem = `Jev's spending ledger cannot be read; fix or remove ${ledgerFile} and restart the demo.`;
      const rater = createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: silent.fetchImpl, ledgerFile });
      assert.deepEqual(await rater.status(), { configured: true, spentUsd: 0, budgetUsd: 0.9, model: JEV_MODEL, problem }, name);
      const result = await rater.rate(items(2));
      assert.deepEqual([result.results.size, result.failed, result.note, result.cost], [0, ['Q1', 'Q2'], problem, 0], name);
      assert.equal(await readFile(ledgerFile, 'utf8'), text, `the ${name} ledger is not overwritten`);
    }
    assert.equal(silent.calls.length, 0);
    // A folder in place of the file cannot be read either; inside the repository the note names it from the root.
    const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
    assert.equal((await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: silent.fetchImpl, ledgerFile: folder }).status()).problem,
      "Jev's spending ledger cannot be read; fix or remove tests/ai/fixtures and restart the demo.");
    // Without a key Jev is off whatever its ledger holds.
    assert.equal((await createJevRater({ env: {}, ledgerFile: path.join(root, 'truncated.json') }).status()).problem, null);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('each request waits at most its time limit, 30 s unless set, and a request that never answers is tried four times', async () => {
  // A server that never answers: the request ends only when its signal aborts it.
  const reasons = [];
  const hanging = fakeFetch((call, { init }) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => {
    reasons.push(init.signal.reason?.name);
    reject(init.signal.reason);
  })));
  const waited = await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: hanging.fetchImpl, timeoutMs: 20, retryDelayMs: 1 }).rate(items(1));
  assert.equal(hanging.calls.length, 4);
  assert.deepEqual(reasons, ['TimeoutError', 'TimeoutError', 'TimeoutError', 'TimeoutError'], 'each try ends at its time limit');
  assert.equal(waited.stopped, undefined, 'a time limit is not a Stop');
  assert.deepEqual(waited.failed, ['Q1']);
  assert.equal(waited.note, 'Jev did not rate 1 of 1 question(s) (no answer within 0.02 s or the network dropped after 4 tries).');

  // The default limit, as the note of a dropped network shows it.
  const dropped = fakeFetch(() => { throw new TypeError('fetch failed'); });
  const offline = await createJevRater({ env: { OPENROUTER_API_KEY: KEY }, fetchImpl: dropped.fetchImpl, retryDelayMs: 1 }).rate(items(1));
  assert.equal(dropped.calls.length, 4);
  assert.equal(offline.note, 'Jev did not rate 1 of 1 question(s) (no answer within 30 s or the network dropped after 4 tries).');
});
