// Jev 1.14 (TypeSafe), a one-pass decision model, rates the difficulty of new AI-studio questions through OpenRouter's
// Decisions API (owner decision 2026-12-08, "rates all, breaks ties"; benchmark of 2026-12-06 in
// plans/reports/jev-difficulty-rater-261206-2155.md). Each question is one score question with the rubric's three
// levels, and zero data retention is requested on every call. A ledger file caps the spending. The key comes from
// OPENROUTER_API_KEY only: it goes into the Authorization header and nowhere else (no log, file, note or status), and
// the demo removes it from the environment of every child process.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { LEVELS, STORED_LEVEL } from './difficulty-rating.mjs';

export const JEV_MODEL = 'typesafe/jev-1.14';
export const JEV_ENDPOINT = 'https://openrouter.ai/api/alpha/decisions';
export const JEV_LABEL = `Jev · ${JEV_MODEL}`;
/** The owner's OpenRouter key has a $1 total limit and $0.05 of it went to the benchmark of 2026-12-06. */
export const JEV_DEFAULT_BUDGET_USD = 0.9;
/** The environment variables only Jev reads; every child process gets the environment without them. */
export const JEV_ENV = Object.freeze(['OPENROUTER_API_KEY', 'JEV_BUDGET_USD']);
export const JEV_OFF_NOTE = 'Jev is off: start the demo with OPENROUTER_API_KEY set.';
export const JEV_KEY_NOTE = "Jev's OpenRouter key was refused or has reached its limit.";
/** Why Jev refuses a JEV_BUDGET_USD it cannot read; the value itself is never repeated (it could be a pasted key). */
export const JEV_BUDGET_PROBLEM = 'JEV_BUDGET_USD is not an amount such as 0.25 (with a dot); fix it and restart the demo.';
const JEV_FIGURE_NOTE = 'The question shows a figure that is not included; judge from the text.';
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
/** A budget as the owner types it: digits with an optional decimal dot, such as 0.25. */
const AMOUNT = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
const MAX_TRIES = 4;
const KEY_REFUSED = new Set([401, 402, 403]);
/** An answer without a reported cost is charged at about twice the measured $0.00004, so the ledger never undercounts. */
const UNKNOWN_COST_USD = 0.0001;

/** The score question of every request; the texts encode docs/question-bank/DIFFICULTY_RUBRIC.md. */
export const jevQuestion = Object.freeze({
  type: 'score',
  instructions: 'How hard is this exam question for a strong Vietnamese grade-12 student taking the HUST TSA test (Math, Reading or Science)? ' +
    'Judge the reasoning it demands, not the topic: count the steps of the shortest correct solution, the separate places in the passage, data or givens that must be combined, ' +
    'whether the answer is stated, reworded, implied, combined or judged, and whether the method is a textbook drill, a known method in a new setting, or must be found. ' +
    'Knowledge beyond upper-secondary school never makes a question hard. The key and the explanation show the intended solution.',
  criteria: Object.freeze([
    'EASY (M1): one step or a single lookup or recall; one place of the text or data; the answer is stated or only reworded; a routine textbook drill.',
    'MEDIUM (M2): two or three steps, or an inference, or a known method in a new setting; not easy and not hard.',
    'HARD (M3): four or more steps; or combining or evaluating at least two separate places; or a non-routine method that must be found with three or more steps.',
  ]),
});

/** A copy of an environment without Jev's variables. Pure. */
export function withoutJevEnv(env) {
  const copy = { ...env };
  for (const name of JEV_ENV) delete copy[name];
  return copy;
}

/**
 * The Decisions API request for one question. `view` is the rater view (exchangeRaterView); its section and type are
 * given once, in the state. `passage` is the plain text of the question's passage; `figure` marks a question or passage
 * that shows a figure Jev cannot see. Pure.
 */
export function jevRequest({ section, type, view, passage = null, figure = false }) {
  const question = { ...view };
  delete question.section;
  delete question.type;
  return { model: JEV_MODEL, provider: { zdr: true },
    state: { section, question_type: type, ...(passage ? { passage } : {}), question, ...(figure ? { note: JEV_FIGURE_NOTE } : {}) },
    questions: { level: jevQuestion } };
}

/** Free the connection of a response whose body is not read. */
const discard = (response) => { try { void response.body?.cancel?.().catch(() => {}); } catch { /* nothing to free */ } };
const share = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null);
const costOf = (body) => {
  const cost = body?.usage?.cost;
  return typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : null;
};

/**
 * Jev's answer as { level: 'M1'|'M2'|'M3', confidence, probabilities: { M1, M2, M3 } | null, score, model, cost }, or
 * null for a refusal or a missing or malformed answer. The level is the most probable criterion (the lower one on a
 * tie); without usable probabilities it is the rounded score, clamped to 0-2. Pure.
 */
export function parseJevAnswer(body) {
  const answer = body?.answers?.level;
  if (!answer || typeof answer !== 'object' || answer.type !== 'score') return null;
  const given = answer.probabilities && typeof answer.probabilities === 'object' ? LEVELS.map((_, index) => share(answer.probabilities[index])) : null;
  const probabilities = given?.every((value) => value !== null) ? Object.fromEntries(LEVELS.map((level, index) => [level, given[index]])) : null;
  const score = typeof answer.score === 'number' && Number.isFinite(answer.score) ? answer.score : null;
  const level = probabilities ? LEVELS.reduce((best, candidate) => (probabilities[candidate] > probabilities[best] ? candidate : best))
    : score !== null ? LEVELS[Math.min(2, Math.max(0, Math.round(score)))] : null;
  if (!level) return null;
  return { level, confidence: share(answer.confidence), probabilities, score, model: typeof body.model === 'string' ? body.model : null, cost: costOf(body) };
}

/** Jev's answer as one rater of a studio rating: { role: 'J', rater, level (EASY/MEDIUM/HARD), reason, confidence }. Pure. */
export function jevRaterEntry(answer) {
  const parts = answer.confidence === null ? [] : [`confidence ${answer.confidence.toFixed(2)}`];
  if (answer.probabilities) parts.push(...LEVELS.map((level) => `${STORED_LEVEL[level]} ${answer.probabilities[level].toFixed(2)}`));
  else if (answer.score !== null) parts.push(`score ${answer.score.toFixed(2)}`);
  return { role: 'J', rater: JEV_LABEL, level: STORED_LEVEL[answer.level], reason: parts.join(' · '), confidence: answer.confidence };
}

/** Jev's answer in the Bank's level words: { level, confidence, probabilities: { EASY, MEDIUM, HARD } | null }. Pure. */
export function jevSummary(answer) {
  return { level: STORED_LEVEL[answer.level], confidence: answer.confidence,
    probabilities: answer.probabilities ? Object.fromEntries(LEVELS.map((level) => [STORED_LEVEL[level], answer.probabilities[level]])) : null };
}

/** A path for a message: relative to the repository when it is inside it, such as .local/ai-studio/jev-usage.json. */
const shownPath = (file) => {
  const relative = path.relative(ROOT, path.resolve(file));
  return relative.startsWith('..') || path.isAbsolute(relative) ? file : relative;
};

/**
 * Jev for one studio. `configured` when OPENROUTER_API_KEY is set. The budget is `budgetUsd`, else JEV_BUDGET_USD, else
 * $0.90; a JEV_BUDGET_USD that is not an amount such as 0.25 makes the budget $0 instead. `ledgerFile` keeps
 * { spentUsd, calls, lastAt } across restarts (calls counts the answered, paid requests); only a missing ledger starts
 * from $0, and one that cannot be read stops Jev and is never overwritten. Both refusals are the status's `problem`
 * and the note of every `rate` call.
 * `rate(items, { signal, concurrency })` takes [{ id, request }] and resolves { results: Map(id -> parseJevAnswer),
 * failed: [ids without a result], note (why some or all have none, or null), cost, stopped? }; it never rejects.
 * Each request waits at most `timeoutMs`. `fetchImpl`, `retryDelayMs`, `timeoutMs` and `now` are injectable for tests.
 */
export function createJevRater({ env = process.env, fetchImpl = fetch, ledgerFile = null, budgetUsd, retryDelayMs = 1000, timeoutMs = 30_000,
  now = () => new Date() } = {}) {
  const configured = typeof env.OPENROUTER_API_KEY === 'string' && env.OPENROUTER_API_KEY.trim() !== '';
  const given = typeof budgetUsd === 'number' && Number.isFinite(budgetUsd) && budgetUsd >= 0;
  const typed = typeof env.JEV_BUDGET_USD === 'string' ? env.JEV_BUDGET_USD.trim() : '';
  const amount = AMOUNT.test(typed) ? Number(typed) : NaN;
  // A limit the owner typed wrongly (0,25 or -1) never falls back to the larger default.
  const budgetProblem = !given && typed !== '' && !Number.isFinite(amount) ? JEV_BUDGET_PROBLEM : null;
  const budget = given ? budgetUsd : typed === '' ? JEV_DEFAULT_BUDGET_USD : budgetProblem ? 0 : amount;
  const ledger = { spentUsd: 0, calls: 0, lastAt: null };
  let ledgerProblem = null;
  const ready = ledgerFile ? readFile(ledgerFile, 'utf8').then((text) => {
    const stored = JSON.parse(text);
    if (!(Number.isFinite(stored?.spentUsd) && stored.spentUsd >= 0 && Number.isInteger(stored.calls) && stored.calls >= 0
      && (stored.lastAt === null || typeof stored.lastAt === 'string'))) throw new TypeError('not a spending ledger');
    Object.assign(ledger, { spentUsd: stored.spentUsd, calls: stored.calls, lastAt: stored.lastAt });
  }).catch((error) => {
    // Only a missing ledger starts from $0: a damaged one stops Jev, so the spending it records is never lost.
    if (error?.code !== 'ENOENT') ledgerProblem = `Jev's spending ledger cannot be read; fix or remove ${shownPath(ledgerFile)} and restart the demo.`;
  }) : Promise.resolve();
  /** Why a configured Jev refuses every request (call after `ready`), or null. */
  const problem = () => (configured ? budgetProblem ?? ledgerProblem : null);
  // One write at a time, each of the latest totals, so a slower earlier write never replaces a later one.
  let writing = Promise.resolve();
  const persist = () => {
    if (!ledgerFile) return writing;
    writing = writing.then(async () => {
      await mkdir(path.dirname(ledgerFile), { recursive: true });
      const temporary = `${ledgerFile}.${randomUUID()}.tmp`;
      await writeFile(temporary, `${JSON.stringify(ledger)}\n`, 'utf8');
      await rename(temporary, ledgerFile);
    }).catch(() => {});
    return writing;
  };
  const budgetNote = () => `Jev's budget is used up ($${ledger.spentUsd.toFixed(4)} of $${budget.toFixed(budget < 0.01 ? 4 : 2)} spent); raise JEV_BUDGET_USD to rate more.`;

  /** One request with its retries: { kind: 'ANSWER', body } | { kind: 'KEY' } | { kind: 'STOPPED' } | { kind: 'FAILED', why }. */
  async function ask(request, signal) {
    let why = null;
    for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) {
      if (attempt > 0) {
        try { await sleep(retryDelayMs * 2 ** (attempt - 1), undefined, signal ? { signal } : {}); } catch { return { kind: 'STOPPED' }; }
      }
      if (signal?.aborted) return { kind: 'STOPPED' };
      const timeout = AbortSignal.timeout(timeoutMs);
      let response;
      try {
        response = await fetchImpl(JEV_ENDPOINT, { method: 'POST', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY.trim()}`, 'content-type': 'application/json' }, body: JSON.stringify(request) });
      } catch {
        if (signal?.aborted) return { kind: 'STOPPED' };
        why = `no answer within ${timeoutMs / 1000} s or the network dropped`;
        continue;
      }
      if (!response.ok) discard(response);
      if (KEY_REFUSED.has(response.status)) return { kind: 'KEY' };
      if (response.status === 429 || response.status >= 500) { why = `HTTP ${response.status}`; continue; }
      if (!response.ok) return { kind: 'FAILED', why: `HTTP ${response.status}` };
      return { kind: 'ANSWER', body: await response.json().catch(() => null) };
    }
    return { kind: 'FAILED', why: `${why} after ${MAX_TRIES} tries` };
  }

  async function rate(items, { signal = null, concurrency = 4 } = {}) {
    const results = new Map(), problems = new Set();
    let cost = 0, answered = 0, stop = null;
    // Stopping outranks a refused key, which outranks the budget.
    const halt = (reason) => { if (['BUDGET', 'KEY', 'STOPPED'].indexOf(reason) > ['BUDGET', 'KEY', 'STOPPED'].indexOf(stop)) stop = reason; };
    const outcome = (note) => ({ results, failed: items.map((item) => item.id).filter((id) => !results.has(id)), note, cost: Number(cost.toFixed(9)),
      ...(stop === 'STOPPED' ? { stopped: true } : {}) });
    if (!configured) return outcome(JEV_OFF_NOTE);
    if (items.length === 0) return outcome(null);
    await ready;
    if (problem()) return outcome(problem());
    if (ledger.spentUsd >= budget) return outcome(budgetNote());
    const queue = [...items];
    const worker = async () => {
      while (queue.length && !stop) {
        if (signal?.aborted) { halt('STOPPED'); break; }
        if (ledger.spentUsd >= budget) { halt('BUDGET'); break; }
        const item = queue.shift();
        const reply = await ask(item.request, signal);
        if (reply.kind === 'STOPPED' || reply.kind === 'KEY') { halt(reply.kind); break; }
        if (reply.kind === 'FAILED') { problems.add(reply.why); continue; }
        const charge = costOf(reply.body) ?? UNKNOWN_COST_USD;
        cost += charge; answered += 1;
        ledger.spentUsd = Number((ledger.spentUsd + charge).toFixed(9));
        ledger.calls += 1;
        ledger.lastAt = now().toISOString();
        const parsed = parseJevAnswer(reply.body);
        if (parsed) results.set(item.id, parsed);
        else problems.add(reply.body?.answers?.level?.type === 'refusal' ? 'a refusal' : 'an unreadable answer');
      }
    };
    try { await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, worker)); }
    finally { if (answered) await persist(); }
    if (stop === 'STOPPED') return outcome('Stopped.');
    if (stop === 'KEY') return outcome(JEV_KEY_NOTE);
    if (stop === 'BUDGET') return outcome(budgetNote());
    const missing = items.length - results.size;
    return outcome(missing ? `Jev did not rate ${missing} of ${items.length} question(s) (${[...problems].join('; ')}).` : null);
  }

  return Object.freeze({
    configured,
    /** { configured, spentUsd, budgetUsd, model, problem }: never the key. `problem` says why a configured Jev refuses, or is null. */
    async status() { await ready; return { configured, spentUsd: ledger.spentUsd, budgetUsd: budget, model: JEV_MODEL, problem: problem() }; },
    rate,
  });
}
