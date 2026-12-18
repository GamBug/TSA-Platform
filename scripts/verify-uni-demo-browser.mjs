// Chromium rehearsal of the university demo run of show. It starts the real
// one-command launcher in rehearsal mode, walks the student and staff journeys,
// saves screenshots, then stops the launcher the way Ctrl+C does and checks that
// nothing it started is left behind.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { restoreArchive, startUniDemo } from '../src/local/uni-demo.mjs';
import { buildRehearsalSource } from './uni-demo-rehearsal-source.mjs';
import { setupPracticePool } from './questions-inbox.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.resolve(process.env.UNI_DEMO_ARTIFACT_DIR ?? '/tmp/tsa-uni-demo-evidence');
const port = process.env.UNI_DEMO_VERIFY_PORT ?? '4181';
// The live-writable pass stands a throwaway TLS proxy in front of its demo (the real server sits behind nginx
// the same way), so the public https origin the demo trusts is the one the browser actually uses.
const liveProxyPort = process.env.UNI_DEMO_VERIFY_PROXY_PORT ?? '4444';
const liveOrigin = `https://127.0.0.1:${liveProxyPort}`;
const LIVE_ADMIN_PASSWORD = `live-browser-${process.pid}-${Date.now()}`;
const OWNED_PROCESS = /tsa-uni-demo|tsa-bank-core-|tsa-track-b-socket/;
const report = { engine: 'chromium', mode: 'REHEARSAL', checks: [], screenshots: [] };
const query = (id) => `document.querySelector(${JSON.stringify(`[data-testid="${id}"]`)})`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function ownedProcesses() {
  const listing = spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' }).stdout ?? '';
  return new Map(listing.split('\n').map((line) => line.trim()).filter((line) => OWNED_PROCESS.test(line))
    .map((line) => [line.slice(0, line.indexOf(' ')), line]));
}
async function demoDirectories() {
  return new Set((await readdir(tmpdir())).filter((name) => name.startsWith('tsa-uni-demo-')));
}
async function stop(child, signal = 'SIGTERM') {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill(signal);
  const done = await Promise.race([once(child, 'close').then(() => true), delay(5_000).then(() => false)]);
  if (!done) { child.kill('SIGKILL'); await once(child, 'close'); }
}

// The text colour of a difficulty badge per level: the --ink-green, --ink-ochre-text and --pen-red tokens, and the grey
// --ink-secondary of an unrated version.
const LEVEL_COLOURS = Object.freeze({ EASY: 'rgb(47, 107, 79)', MEDIUM: 'rgb(138, 90, 18)', HARD: 'rgb(196, 50, 43)', UNRATED: 'rgb(72, 81, 100)' });

// The rehearsal's AI studio reads a disposable folder (TSA_AI_STUDIO_DIRECTORY), never the owner's .local/ai-studio. It
// holds one saved Science chat in the shape ai-studio.mjs saves: a READY batch of three rated questions. Jev rated two
// (MEDIUM 81%, EASY 74%) and not the third (the batch's Jev note); the raters decided MEDIUM where the writer said HARD.
const STUDIO_SECTION = 'SCIENCE';
const STUDIO_JEV_NOTE = 'Jev did not rate 1 of 3 question(s) (HTTP 503 after 4 tries).';
async function writeStudioFixture(directory) {
  const at = new Date().toISOString(), yymmdd = at.slice(2, 10).replaceAll('-', ''), batchId = `GPT-${STUDIO_SECTION}-${yymmdd}-Z`;
  const raters = ['Claude Code · sonnet · medium', 'Antigravity · gemini-4-hydrogen-medium · medium'];
  const plan = [
    { writer: 'HARD', decided: 'MEDIUM', votes: ['MEDIUM', 'HARD'], jev: { level: 'MEDIUM', confidence: 0.81, probabilities: { EASY: 0.07, MEDIUM: 0.81, HARD: 0.12 } } },
    { writer: 'EASY', decided: 'EASY', votes: ['EASY', 'EASY'], jev: { level: 'EASY', confidence: 0.74, probabilities: { EASY: 0.74, MEDIUM: 0.2, HARD: 0.06 } } },
    { writer: 'HARD', decided: 'HARD', votes: ['HARD', 'HARD'], jev: null },
  ].map((entry, index) => ({ ...entry, id: `SCIE-G${yymmdd}Z-${String(index + 1).padStart(6, '0')}`,
    text: `Câu kiểm thử ${index + 1}: dựa vào bảng số liệu của thí nghiệm, chọn kết luận đúng.` }));
  const exchange = { batch_id: batchId, questions: plan.map(({ id, decided, text }) => ({ question_id: id, question_type: 'SINGLE_CHOICE',
    subject: STUDIO_SECTION, difficulty: decided, topic: 'Đọc bảng số liệu', tags: ['skill-data-reading'], content_blocks: [{ type: 'text', content: text }],
    options: ['A', 'B', 'C', 'D'].map((option) => ({ option_id: option, content_blocks: [{ type: 'text', content: `Kết luận ${option}` }] })),
    answer: { option_id: 'B' }, explanation: [{ type: 'text', content: 'Lời giải của câu kiểm thử.' }] })) };
  const rows = plan.map(({ id, writer, decided, votes, jev, text }) => ({ id, type: 'SINGLE_CHOICE', difficulty: decided, writerLevel: writer,
    topic: 'Đọc bảng số liệu', passageRef: null, preview: text, skill: 'data-reading',
    review: { verdict: 'PASS', myAnswer: 'B', issues: [], reviewer: 'Antigravity · gemini-4-hydrogen-high · high' },
    rating: { status: 'DECIDED', level: decided, confidence: votes[0] === votes[1] ? 'HIGH' : 'MEDIUM', decidedBy: 'ensemble', jev,
      raters: [...votes.map((level, index) => ({ role: 'AB'[index], rater: raters[index], level, reason: `Rated ${level} for the browser check.` })),
        ...(jev ? [{ role: 'J', rater: 'Jev · typesafe/jev-1.16', level: jev.level, confidence: jev.confidence,
          reason: [`confidence ${jev.confidence.toFixed(2)}`, ...Object.entries(jev.probabilities).map(([level, share]) => `${level} ${share.toFixed(2)}`)].join(' · ') }] : [])] } }));
  const messageId = randomUUID();
  const session = { id: randomUUID(), title: 'Science · three questions on one data table', createdAt: at, updatedAt: at, turn: null,
    settings: { section: STUDIO_SECTION, writer: { provider: 'claude', model: 'opus', effort: 'high' }, reviewer: { provider: 'agy', model: '', effort: '' },
      questionTypes: 'MIX', gapFill: true, rateDifficulty: true, web: true, bankExamples: true, autoPublish: false },
    messages: [{ id: randomUUID(), role: 'user', at, text: '3 câu Khoa học dựa trên một bảng số liệu (1 dễ, 1 vừa, 1 khó)', attachments: [] },
      { id: messageId, role: 'assistant', at, text: 'Three Science questions on one data table.', author: 'Claude Code · opus · high',
        batch: { messageId, batchId, kind: 'CREATE', letter: 'Z', yymmdd, section: STUDIO_SECTION, questions: rows, passages: {}, figures: [], dropped: [],
          rounds: 1, reviewed: true, reviewNote: null, status: 'READY', document: exchange, plan: null, planActual: null, blueprints: [], lint: [],
          paragraphAudit: null, ratingNote: null, jevNote: STUDIO_JEV_NOTE, writerLevels: Object.fromEntries(rows.map((row) => [row.id, row.writerLevel])) } }] };
  const folder = path.join(directory, 'sessions', session.id);
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'session.json'), JSON.stringify(session), 'utf8');
  return session;
}

// The live pass's studio holds one empty chat whose writer and reviewer are the free provider, in the shape
// ai-studio.mjs saves, so opening the tab needs no fixture batch and makes no AI call.
async function writeLiveStudioFixture(directory) {
  const at = new Date().toISOString();
  const session = { id: randomUUID(), title: 'Live parity chat', createdAt: at, updatedAt: at, turn: null,
    settings: { section: 'MATH', writer: { provider: 'openrouter-free', model: '', effort: '' },
      reviewer: { provider: 'openrouter-free', model: '', effort: '' },
      questionTypes: 'MIX', gapFill: true, rateDifficulty: true, web: false, bankExamples: true, autoPublish: false },
    messages: [{ id: randomUUID(), role: 'user', at, text: 'Kiểm thử giao diện quản trị trực tuyến', attachments: [] }] };
  // A ready batch, so the studio's Publish button can be pressed without calling any AI.
  const messageId = randomUUID();
  session.messages.push({ id: messageId, role: 'assistant', at, author: 'OpenRouter Free', text: '',
    batch: { messageId, batchId: 'LIVE-NOTICE', kind: 'CREATE', section: 'MATH', status: 'READY', reviewed: false, generatedViaFreeApi: true,
      questions: [{ id: 'LIVE-NOTICE-Q1', type: 'SINGLE_CHOICE', passageRef: null, preview: 'Câu hỏi kiểm thử', review: null }],
      passages: {}, figures: [], dropped: [], document: { questions: [] } } });
  // A draft review of one passage that did not wholly pass and one lone question that did, plus a notice asking to
  // publish it again: the server would publish one question from it.
  const reviewId = randomUUID();
  const draft = (number, stimulusVersionId, verdict) => ({ versionId: randomUUID(), displayId: `Q-NOTICE${number}`, stimulusVersionId,
    preview: 'Bản nháp kiểm thử', review: { verdict, issues: [] } });
  const passage = randomUUID();
  session.messages.push({ id: reviewId, role: 'assistant', at, author: 'OpenRouter Free', text: '',
    draftReview: { section: 'READING', status: 'READY', items: [draft(1, passage, 'PASS'), draft(2, passage, 'FIX'), draft(3, null, 'PASS')] } });
  session.messages.push({ id: randomUUID(), role: 'notice', at, tone: 'error', text: 'Publishing stopped.', actions: ['publish'], messageId: reviewId });
  const folder = path.join(directory, 'sessions', session.id);
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'session.json'), JSON.stringify(session), 'utf8');
  return session;
}

/** A throwaway TLS proxy in front of the live-writable demo, standing in for the server's reverse proxy. */
async function startLiveTlsProxy(upstreamPort) {
  const privateKey = path.join(liveWork, 'proxy-private.pem');
  const certificate = path.join(liveWork, 'proxy-public.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=127.0.0.1', '-days', '1',
    '-keyout', privateKey, '-out', certificate], { stdio: 'ignore' });
  const server = https.createServer({ key: await readFile(privateKey), cert: await readFile(certificate) }, (req, res) => {
    const headers = { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress };
    const upstream = http.request({ host: '127.0.0.1', port: upstreamPort, method: req.method, path: req.url, headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    upstream.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  // A busy port rejects, so the clean-up below still runs.
  await new Promise((resolve, reject) => server.once('error', reject).listen(Number(liveProxyPort), '127.0.0.1', resolve));
  return server;
}

await mkdir(artifacts, { recursive: true });
const baselineProcesses = ownedProcesses();
const baselineDirectories = await demoDirectories();
let launcher, browser, socket, profile, studioDirectory, launcherLog = '', browserLog = '', sequence = 0;
let liveDemo = null, liveProxy = null, liveWork = null;
const pending = new Map();
const consoleErrors = [];

function command(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 15_000);
    pending.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value); }, reject: (error) => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const value = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description ?? value.exceptionDetails.text);
  return value.result.value;
}

// A rehearsal has no live publish job. For the Live site check the browser holds two kinds of request (CDP Fetch) and the
// suite answers them: the overview comes back from the server with livePublish true, and every live-publish request is
// answered in the browser with canned JSON before it is sent, so none of them reaches a server.
const LIVE_STATUS = Object.freeze({ live: { release: 'rehearsal-canned-release', commit: null }, lastPublish: null, statusError: null, job: null,
  confirmation: 'PUBLISH REHEARSAL', warning: 'Canned answer of the rehearsal check: nothing is published.' });
const liveAnswered = [], heldProblems = [];
async function answerHeld({ requestId, request, responseStatusCode, responseHeaders = [] }) {
  const url = new URL(request.url);
  const fulfil = (responseCode, text, headers = [{ name: 'content-type', value: 'application/json; charset=utf-8' }]) =>
    command('Fetch.fulfillRequest', { requestId, responseCode, responseHeaders: headers, body: Buffer.from(text).toString('base64') });
  try {
    if (url.pathname.startsWith('/api/admin/live/')) {
      liveAnswered.push(`${request.method} ${url.pathname}${url.search}`);
      const publish = url.pathname.endsWith('/publish');
      await fulfil(publish ? 202 : 200, JSON.stringify(publish ? { started: true } : LIVE_STATUS));
      return;
    }
    // The overview, held at the response stage: the server's own answer, re-sent without its length and encoding headers.
    const { body, base64Encoded } = await command('Fetch.getResponseBody', { requestId });
    const text = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body;
    await fulfil(responseStatusCode, responseStatusCode === 200 ? JSON.stringify({ ...JSON.parse(text), livePublish: true }) : text,
      responseHeaders.filter(({ name }) => !/^content-(length|encoding)$/i.test(name)));
  } catch (error) {
    heldProblems.push(`${url.pathname}: ${error.message}`);
    await command('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
  }
}
async function waitFor(expression, label, timeout = 20_000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    try { if (await evaluate(expression)) return; }
    catch (error) { if (!/context|document unloaded|Cannot find/i.test(error.message)) throw error; }
    await delay(40);
  }
  throw new Error(`Timed out: ${label}`);
}
/** Click the element an expression returns; inputs are clicked through their label. */
async function clickElement(expression, label) {
  await waitFor(`(()=>{const e=${expression};return Boolean(e&&!e.disabled)})()`, label);
  const point = await evaluate(`(()=>{const e=${expression};const t=e.matches('input')?e.closest('label'):e;t.scrollIntoView({block:'center'});const r=t.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
}
const click = (id) => clickElement(query(id), id);
async function capture(name) {
  // Finite animations and transitions end first (cards rise in, buttons fade). The full-page shot is taken from the top,
  // where a visitor sees the sticky header, and the scroll position is restored after it.
  const scrolled = await evaluate(`Promise.race([Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().endTime!==Infinity)
    .map(a=>a.finished.then(()=>null,()=>null))),new Promise(r=>setTimeout(r,3000))]).then(()=>{const y=scrollY;scrollTo(0,0);return y})`);
  const data = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  await evaluate(`scrollTo(0,${scrolled})`);
  const target = path.join(artifacts, `${name}.png`);
  await writeFile(target, Buffer.from(data.data, 'base64'));
  report.screenshots.push(target);
}
async function navigate(url, ready, label) {
  await command('Page.navigate', { url });
  await waitFor(`location.href===${JSON.stringify(url)}&&document.readyState==='complete'&&(${ready})`, label);
}
/** The visible notice block with its asynchronously added content-source line. */
async function readNotice(label) {
  await waitFor(`Boolean(${query('demo-notice-source')})`, `${label}: content-source notice`);
  const notice = await evaluate(`(()=>{const n=${query('demo-notice')};n.scrollIntoView({block:'center'});const r=n.getBoundingClientRect();const s=getComputedStyle(n);
    return{text:n.innerText,visible:r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none',inViewport:r.top>=0&&r.bottom<=innerHeight,rehearsal:n.classList.contains('demo-notice--rehearsal')}})()`);
  assert.equal(notice.visible && notice.inViewport, true, `${label}: notice is visible`);
  assert.equal(notice.rehearsal, true, `${label}: rehearsal content is labelled`);
  return notice.text;
}
const answerLabel = (slot) => {
  const label = slot.content.map((block) => block.text ?? '').join(' ').match(/nêu nhãn ([ABC])\./)?.[1];
  assert.ok(label, 'rehearsal item states its label');
  return label.toLowerCase();
};
const activeAttempt = (version) => evaluate(`fetch('/api/${version}/attempts?limit=100').then(r=>r.json())
  .then(p=>fetch('/api/${version}/attempts/'+p.items.find(x=>x.state==='IN_PROGRESS').attemptId)).then(r=>r.json())`);

// A per-run password replaces the owner's for this check; the account name is the real one.
const ADMIN_CHECK_PASSWORD = `rehearsal-${process.pid}-${Date.now()}`;
// React-controlled inputs need the native value setter plus an input event.
const typeInto = (testId, value) => evaluate(`(()=>{const el=${query(testId)};const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));return el.value.length})()`);
const chooseOption = (testId, value) => evaluate(`(()=>{const el=${query(testId)};const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('change',{bubbles:true}));return el.value})()`);

try {
  // 1. One command starts the database, the server and the staff and student URLs. Its AI studio reads a disposable
  // folder holding one saved chat.
  studioDirectory = await mkdtemp(path.join(tmpdir(), 'tsa-ai-studio-fixture-'));
  const studioChat = await writeStudioFixture(studioDirectory);
  launcher = spawn(process.execPath, ['scripts/start-uni-demo.mjs', '--rehearsal'], {
    cwd: ROOT, env: { ...process.env, DEMO_UNI_PORT: port, DEMO_ADMIN_PASSWORD: ADMIN_CHECK_PASSWORD, TSA_AI_STUDIO_DIRECTORY: studioDirectory },
    stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [launcher.stdout, launcher.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => { launcherLog += chunk; });
  }
  let ready;
  for (let waited = 0; waited < 180_000 && !ready; waited += 100) {
    if (launcher.exitCode !== null) throw new Error(`Launcher exited before it was ready:\n${launcherLog}`);
    const line = launcherLog.split('\n').find((entry) => entry.startsWith('{"event":"ready"'));
    if (line) ready = JSON.parse(line); else await delay(100);
  }
  assert.ok(ready, `Launcher did not become ready:\n${launcherLog}`);
  assert.equal(ready.mode, 'REHEARSAL');
  assert.equal(ready.fullSimulationsWithoutRepeats, 2, "the rehearsal stock holds two full tests without repeats since 9f21e78");
  Object.assign(report, { urls: ready.urls, published: ready.published, fullSimulationsWithoutRepeats: ready.fullSimulationsWithoutRepeats });
  assert.match(launcherLog, /Content mode: REHEARSAL/);
  report.checks.push('One command printed the stock report and the student, full-simulation and admin URLs');

  profile = await mkdtemp(path.join(tmpdir(), 'tsa-uni-demo-chromium-'));
  browser = spawn(process.env.STUDENT_BROWSER ?? '/snap/bin/chromium', ['--headless', '--disable-gpu', '--disable-background-networking', '--ignore-certificate-errors',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    ...(process.env.STUDENT_BROWSER_NO_SANDBOX === 'true' ? ['--no-sandbox'] : []),
    `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  browser.stderr.setEncoding('utf8');
  browser.stderr.on('data', (chunk) => { browserLog = (browserLog + chunk).slice(-32_000); });
  browser.on('error', (error) => { browserLog += error.message; });
  for (let i = 0; i < 200 && !browserLog.includes('DevTools listening on'); i++) {
    if (browser.exitCode !== null) throw new Error(browserLog);
    await delay(50);
  }
  const endpoint = browserLog.match(/DevTools listening on (ws:\/\/\S+)/)?.[1];
  assert.ok(endpoint, browserLog);
  const targets = await (await fetch(`${endpoint.replace('ws:', 'http:').split('/devtools/')[0]}/json/list`)).json();
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
  socket.addEventListener('message', ({ data }) => {
    const value = JSON.parse(data);
    if (value.method === 'Runtime.consoleAPICalled' && value.params.type === 'error') consoleErrors.push(value.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '));
    if (value.method === 'Runtime.exceptionThrown') consoleErrors.push(value.params.exceptionDetails.text);
    if (value.method === 'Log.entryAdded' && value.params.entry.level === 'error') consoleErrors.push(`${value.params.entry.text} ${value.params.entry.url ?? ''}`);
    if (value.method === 'Fetch.requestPaused') void answerHeld(value.params);
    const task = value.id ? pending.get(value.id) : null;
    if (!task) return;
    pending.delete(value.id);
    if (value.error) task.reject(new Error(value.error.message)); else task.resolve(value.result);
  });
  await once(socket, 'open');
  await command('Page.enable');
  await command('Runtime.enable');
  await command('Log.enable');
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  // Check visible text (excluding KaTeX's hidden MathML annotation) and aria-labels for raw TeX.
  const inspectVisibleMath = (selector) => evaluate(`(()=>{
    const visibleText = (node) => {
      const clone = node.cloneNode(true);
      clone.querySelectorAll('.katex-mathml').forEach((el) => el.remove());
      return (clone.textContent ?? '').replace(/\\s+/g, ' ').trim();
    };
    const elements = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const leaks = [];
    let rendered = 0;
    let emptyMath = 0;
    for (const el of elements) {
      const text = visibleText(el);
      const aria = el.getAttribute('aria-label');
      if (/\\$|\\\\[a-zA-Z]/.test(text) || (aria && /\\$|\\\\[a-zA-Z]/.test(aria))) leaks.push({ text, aria });
      for (const math of el.querySelectorAll('.content-math')) {
        if (math.querySelector('.katex-html')) rendered += 1;
        else emptyMath += 1;
      }
    }
    return { count: elements.length, leaks, rendered, emptyMath };
  })()`);
  const assertVisibleMath = async (selector, label, { requireRendered = false } = {}) => {
    const res = await inspectVisibleMath(selector);
    assert.ok(res.count > 0, `${label}: expected elements for ${selector}`);
    assert.deepEqual(res.leaks, [], `${label}: no raw $ or backslash command in visible text or aria-label`);
    assert.equal(res.emptyMath, 0, `${label}: every formula rendered with KaTeX`);
    if (requireRendered) assert.ok(res.rendered > 0, `${label}: expected at least one rendered formula`);
  };

  // 2. Student catalog in the React student app with the three notices.
  // Mixed tests draw choice and typed questions; each rehearsal item names its own answer.
  let typedAnswers = 0;
  let checkedMatchingTeX = 0;
  const answerOnScreen = async (label) => {
    const title = await evaluate(`document.querySelector('#question-title')?.innerText??''`);
    const number = title.match(/nêu số (\S+?)\.(?:\s|$)/u)?.[1];
    const word = title.match(/nêu từ cần điền: «([^»]+)»/u)?.[1];
    const pairs = [...title.matchAll(/([AB]) với Mục (\d)/gu)];
    if (number) {
      await waitFor(`Boolean(${query('numeric-answer-input')})`, `${label}: numeric input`);
      await assertVisibleMath('label[for^="numeric-"], [data-testid="numeric-answer-input"]', `${label} numeric label`);
      await typeInto('numeric-answer-input', number.replace('.', ','));
      await click('answer-save');
      typedAnswers += 1;
    } else if (word) {
      await waitFor(`Boolean(${query('cloze-answer-tu')})`, `${label}: cloze input`);
      await assertVisibleMath('[data-testid="cloze-response-control"] label, [data-testid^="cloze-answer-"]', `${label} cloze labels`);
      await typeInto('cloze-answer-tu', word);
      await click('answer-save');
      typedAnswers += 1;
    } else if (pairs.length) {
      // The list fallback of the drag-and-drop control; the Playwright check drags the cards.
      await assertVisibleMath('[data-testid^="matching-row-"]', `${label} matching rows`, { requireRendered: true });
      await assertVisibleMath('[data-testid^="matching-card-"]', `${label} matching cards`, { requireRendered: true });
      await assertVisibleMath('[data-testid^="matching-answer-"] option', `${label} matching select options`);
      for (const [, row, target] of pairs) await chooseOption(`matching-answer-${row.toLowerCase()}`, `m${target}`);
      await assertVisibleMath('[data-testid^="matching-drop-"]', `${label} matching selected drop`, { requireRendered: true });
      await click('answer-save');
      typedAnswers += 1;
      checkedMatchingTeX += 1;
    } else {
      const option = title.match(/nêu nhãn ([ABC])\./)?.[1]?.toLowerCase();
      assert.ok(option, `${label}: rehearsal item states its label`);
      await click(`option-${option}`);
    }
    await waitFor(`/^Đã lưu/.test(${query('save-status')}?.textContent??'')`, `${label} saved`);
  };
  for (const width of [1280, 360]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width === 360 });
    consoleErrors.length = 0;
    await navigate(ready.urls.simulation, `Boolean(${query('simulation-gate')})&&Boolean(${query('full-test-start')})`, 'full-test gate for a new visitor');
    await evaluate('new Promise((resolve) => setTimeout(resolve, 500))');
    const protectedCalls = await evaluate("performance.getEntriesByType('resource').filter(e => new URL(e.name).pathname.startsWith('/api/v5/')).length");
    assert.equal(protectedCalls, 0, `fresh guest at ${width}px loads no authenticated exam resources`);
    assert.deepEqual(consoleErrors, [], `fresh guest at ${width}px logs no console error`);
  }
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  report.checks.push('Fresh visitor on the full-test page at 1280 and 360 CSS pixels saw the full-test card with no exam request and no console error');
  const guestPrincipal = () => evaluate("fetch('/local-auth/session',{cache:'no-store'}).then(r=>r.json()).then(s=>s.principal?.userId??null)");
  await navigate(ready.urls.student, `document.querySelectorAll('[data-testid="catalog-item"]').length===3&&Boolean(${query('full-test-card')})&&Boolean(${query('home')})`, 'student home with its four cards');
  assert.equal(await evaluate(`Boolean(${query('login-studentA')})`), false, 'the synthetic A/B accounts are not offered');
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-testid^="start-"]')].map(e=>e.dataset.testid)`),
    ['start-MATH', 'start-READING', 'start-SCIENCE'], 'the home offers the three section tests beside the full test');
  assert.equal(await guestPrincipal(), null, 'opening the home starts no guest');
  // The local home shows "Quản trị" as an outlined button with a key icon in the site header.
  const adminButton = await evaluate(`(()=>{const a=${query('admin-link')};if(!a)return null;const r=a.getBoundingClientRect();const s=getComputedStyle(a);
    return{href:a.getAttribute('href'),text:a.innerText.trim(),icon:Boolean(a.querySelector('svg')),border:parseFloat(s.borderTopWidth),height:r.height,inHeader:Boolean(a.closest('header')),visible:r.width>0&&r.height>0}})()`);
  assert.ok(adminButton, 'the local home shows the admin button');
  assert.equal(adminButton.href, '/student/?page=admin');
  assert.equal(adminButton.text, 'Quản trị');
  assert.ok(adminButton.visible && adminButton.icon && adminButton.border >= 1 && adminButton.height >= 44 && adminButton.inHeader,
    `"Quản trị" is an outlined button with an icon in the site header: ${JSON.stringify(adminButton)}`);
  const homeNotice = await readNotice('home');
  assert.match(homeNotice, /Luyện tập không chính thức — không liên kết với Đại học Bách khoa Hà Nội \(HUST\)\./);
  assert.match(homeNotice, /Dự án phi lợi nhuận: không quảng cáo, không thu phí\./);
  assert.match(homeNotice, /Nguồn nội dung: Câu hỏi tổng hợp do dự án tự biên soạn để diễn tập/);
  assert.match(homeNotice, /DIỄN TẬP · NỘI DUNG TỔNG HỢP/);
  await capture('01-student-home-notices');
  report.checks.push('React student home shows the three section cards and the full-test card, the "Quản trị" button and the unofficial/not-affiliated, non-profit and content-source notices with the rehearsal label');

  // 3. Section practice (topic practice is paused) from its card, answered correctly, to a released result.
  await click('start-MATH');
  await waitFor(`Boolean(${query('attempt-workspace')})&&Boolean(document.querySelector('#question-title'))`, 'practice attempt started');
  assert.ok(await guestPrincipal(), 'the Math card started this browser\'s guest');
  assert.equal(await evaluate(`Boolean(${query('admin-link')})||Boolean(${query('mode-practice')})`), false, 'a section test in progress has no site header');
  const practiceAttempt = await activeAttempt('v4');
  for (const [position] of practiceAttempt.slots.entries()) {
    if (position) await click('question-next');
    await answerOnScreen(`practice answer ${position + 1}`);
  }
  await click('submit-open');
  await click('submit-confirm');
  await waitFor(`Boolean(${query('result')})`, 'practice result released', 30_000);
  const practiceResult = await evaluate(`fetch('/api/v4/attempts/${practiceAttempt.attemptId}/result').then(r=>r.json())`);
  assert.equal(practiceResult.correctCount, practiceResult.totalCount);
  assert.ok(checkedMatchingTeX > 0, 'answered at least one matching question with rendered TeX labels and plain select options');
  assert.equal(await evaluate(`Boolean(${query('result')}.querySelector('[data-testid="demo-notice"]'))`), true, 'notice sits on the result page');
  await readNotice('practice result');
  await capture('03-section-practice-result');
  report.checks.push(`Section practice (mixed, v4): ${practiceResult.totalCount} published Mathematics items answered (${typedAnswers} numeric, cloze or matching), submitted and graded ${practiceResult.correctCount}/${practiceResult.totalCount}; notices visible on the result page`);

  // 4. Full simulation: three sections, return navigation, per-section and total correct counts.
  await navigate(ready.urls.simulation, `Boolean(${query('simulation-create')})`, 'full-simulation offering');
  await readNotice('simulation offering');
  await capture('04-full-simulation-offering');
  await click('simulation-create');
  await waitFor(`Boolean(${query('preparation-clock')})`, 'five-minute preparation countdown');
  assert.match(await evaluate(`${query('preparation-clock')}.innerText`), /05:00|04:[0-5][0-9]/);
  await click('demo-start');
  await waitFor(`Boolean(${query('section-math')})&&Boolean(document.querySelector('#question-title'))`, 'mathematics opened');
  await waitFor(`!${query('admin-link')}&&!${query('mode-practice')}&&!document.querySelector('header a[href="/student/"]')`,
    'a full test in progress has no site header (no brand, mode links or "Quản trị")', 3_000);
  // Submit 2-tap in-exam student feedback on Math Q1 to verify Admin Feedback Inbox + 1-click Open question.
  await click('question-feedback-btn');
  await waitFor(`Boolean(${query('question-feedback-popover')})`, 'in-exam feedback popover opens');
  await click('feedback-choice-WRONG_KEY');
  await typeInto('question-feedback-note', 'Báo lỗi kiểm thử trong bài thi');
  await click('question-feedback-submit');
  await waitFor(`Boolean(${query('question-feedback-toast')})`, 'in-exam feedback toast shown');
  const plan = [['math', 3, 40], ['reading', 2, 20], ['science', 1, 40]];
  let simulationId;
  for (const [sectionId, answers, total] of plan) {
    if (sectionId !== 'math') {
      await click(`section-${sectionId}`);
      await waitFor(`${query(`section-${sectionId}`)}?.getAttribute('aria-selected')==='true'&&Boolean(document.querySelector('#question-title'))`, `${sectionId} opened`);
    }
    const view = await activeAttempt('v5');
    simulationId = view.attemptId;
    assert.equal(view.slots.filter((slot) => slot.sectionId === sectionId).length, total);
    for (let position = 0; position < answers; position++) {
      if (sectionId === 'reading' && position === 1) {
        await click('question-jump-7');
        await answerOnScreen('reading question seven');
        const title = await evaluate("document.querySelector('#question-title').innerText");
        const saved = (await activeAttempt('v5')).answers;
        await command('Page.reload');
        await waitFor(`${query('section-reading')}?.getAttribute('aria-selected')==='true' && document.querySelector('#question-title')?.getAttribute('aria-label')==='Câu 7'`, 'reload restores reading question seven');
        assert.equal(await evaluate("document.querySelector('#question-title').innerText"), title);
        assert.deepEqual((await activeAttempt('v5')).answers, saved);
        assert.match(await evaluate("document.querySelector('button[aria-current=step]').getAttribute('aria-label')"), /đã làm/);
        report.checks.push('Reload restored Reading question 7 with its answer and the previous answers');
      } else {
        if (position) await click('question-next');
        await answerOnScreen(`${sectionId} answer ${position + 1}`);
      }
    }
  }
  await click('section-math');
  await waitFor(`/Đang tính giờ/.test(${query('section-math')}?.innerText??'')`, 'returned to mathematics with time remaining');
  await capture('05-full-simulation-in-progress');
  await click('submit-open');
  await click('submit-confirm');
  await waitFor(`Boolean(${query('result')})`, 'simulation result released', 30_000);
  assert.equal((await evaluate(`${query('result-score')}.innerText`)).replace(/\s+/g, ''), '6/100');
  for (const [sectionId, answers, total] of plan) {
    assert.match(await evaluate(`${query(`result-${sectionId}`)}.innerText`), new RegExp(`${answers}/${total}$`));
  }
  // The result stays past the 2 s grading poll: a re-render once read the full-test home again and replaced the result.
  await delay(4_000);
  assert.deepEqual(await evaluate(`['result','result-score','simulation-home','simulation-create'].map(id=>Boolean(document.querySelector('[data-testid="'+id+'"]')))`),
    [true, true, false, false], 'the full-test result is still shown 4 s later, not the full-test home');
  await readNotice('simulation result');
  await capture('06-full-simulation-result');
  report.simulationAttemptId = simulationId;
  report.checks.push('Full simulation: 100 questions, three section clocks, return to Mathematics, result 6/100 with Mathematics 3/40, Reading 2/20, Science 1/40, still shown 4 s later; notices visible');

  await click('simulation-home-button');
  await click('simulation-create');
  await click('demo-start');
  await waitFor(`${query('section-math')}?.getAttribute('aria-selected')==='true' && document.querySelector('#question-title')?.getAttribute('aria-label')==='Câu 1'`, 'new attempt opens at Math question one');
  const fresh = await activeAttempt('v5');
  assert.notEqual(fresh.attemptId, simulationId);
  assert.equal(fresh.answers.length, 0);
  report.checks.push('A second attempt in the same guest session opened at Math question 1 with zero answers');

  // 5. Admin page: the whole Bank, including the unpublished versions students never see. The full test in progress
  // has no site header, so the student signs out from the home, which shows the cards with the sign-out button.
  assert.equal(await evaluate(`Boolean(${query('logout')})`), false, 'the full test in progress hides the sign-out button with the site header');
  await navigate(ready.urls.student, `Boolean(${query('logout')})&&document.querySelectorAll('[data-testid="catalog-item"]').length===3&&Boolean(${query('full-test-card')})`,
    'the returning student\'s home with its four cards while the full test is open');
  await click('logout');
  await waitFor(`/Đã đăng xuất\./.test(${query('home-message')}?.innerText??'')&&document.querySelectorAll('[data-testid="catalog-item"]').length===3&&!${query('logout')}`, 'student signed out to the home cards');
  assert.equal(await guestPrincipal(), null, 'signing out ends the guest session');
  assert.equal(await evaluate(`Boolean(${query('admin-link')})`), true, 'the local home links to the admin page');
  report.checks.push('The returning student\'s home shows the three section cards, the full-test card and the sign-out button; signing out ends the guest session');
  await navigate(ready.urls.admin, `Boolean(${query('admin-login')})`, 'admin sign-in');
  await waitFor(`/chỉ xem|Đăng nhập quản trị/.test(${query('admin-login-note')}?.innerText??'')||Boolean(${query('admin-lang-toggle')})`, 'Vietnamese default login');
  await click('admin-lang-toggle');
  await waitFor(`/view-only/.test(${query('admin-login-note')}?.innerText??'')`, 'switched Admin UI to English');
  await typeInto('admin-username', 'AdminBao');
  await typeInto('admin-password', 'not-the-password');
  await click('admin-submit');
  await waitFor(`/Wrong username or password/.test(${query('admin-login-message')}?.innerText??'')`, 'wrong password refused');
  await typeInto('admin-password', ADMIN_CHECK_PASSWORD);
  await click('admin-submit');
  await waitFor(`Boolean(${query('admin-question-list')})&&${query('admin-question-list')}.querySelectorAll('[data-testid="admin-question-item"]').length>0`, 'admin question list');
  await chooseOption('admin-filter-state', 'DRAFT');
  await waitFor(`${query('admin-question-list')}.querySelectorAll('[data-testid="admin-question-item"]').length===5`, 'five unpublished versions (drafts and versions in review)');
  await assertVisibleMath('[data-testid="admin-question-preview"]', 'admin DRAFT previews', { requireRendered: true });
  const draftClamp = await evaluate(`[...document.querySelectorAll('[data-testid="admin-question-preview"]')].map(el=>({
    clamp:getComputedStyle(el).webkitLineClamp, overflow:getComputedStyle(el).overflow,
    height:el.getBoundingClientRect().height, overflowX:el.closest('button').scrollWidth-el.closest('button').clientWidth
  }))`);
  assert.ok(draftClamp.every((row) => row.clamp === '2' && row.overflow === 'hidden' && row.height <= 56 && row.overflowX <= 1),
    `admin previews keep two-line clamp without horizontal overflow: ${JSON.stringify(draftClamp)}`);
  const listedId = await evaluate(`${query('admin-question-id')}?.innerText??''`);
  assert.match(listedId, /^(Q-[0-9A-F]{8}|[A-Z]+-[A-Z0-9]+-\d{6})$/, 'each listed question shows its id');
  await click('admin-question-item');
  await waitFor(`Boolean(${query('admin-answer')}?.querySelector('[data-correct="true"]'))`, 'question with its marked answer key');
  assert.equal(await evaluate(`${query('admin-detail-id')}?.innerText??''`), listedId, 'the open question shows the same id');
  assert.equal(await evaluate(`Boolean(${query('admin-technical-details')})`), true, 'technical details fold cleanly into a collapsible disclosure');
  assert.equal(await evaluate(`Boolean(${query('admin-copy-id')})`), true, 'question id copy button is shown');
  const detailBadge = await evaluate(`(()=>{const b=${query('admin-detail-difficulty')}?.querySelector('[data-testid="admin-difficulty"][data-level]');return b?[b.dataset.level,getComputedStyle(b).color]:null})()`);
  assert.ok(detailBadge && detailBadge[1] === LEVEL_COLOURS[detailBadge[0]], `the open question shows its difficulty badge in its level's colour: ${JSON.stringify(detailBadge)}`);
  await typeInto('admin-search', listedId);
  await waitFor(`${query('admin-question-list')}.querySelectorAll('[data-testid="admin-question-item"]').length>=1`, 'search by question id');
  await capture('07-admin-unpublished-question');

  // Tabs: All questions, Coverage and AI studio; Live site only where the live publish exists (never in a rehearsal).
  // The Import & publish tab is gone; a rehearsal has no Bank to change, so no question offers an action.
  const overview = await evaluate("fetch('/local/admin/overview',{cache:'no-store'}).then(r=>r.json())");
  assert.equal(overview.livePublish, false, 'a rehearsal has no live publish');
  assert.equal(overview.jobs.available, false, 'a rehearsal has no real Bank to import into or change');
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-testid^="admin-tab-"]')].map(e=>e.dataset.testid)`),
    ['admin-tab-questions', 'admin-tab-coverage', 'admin-tab-papers', 'admin-tab-ai', 'admin-tab-feedback', 'admin-tab-history'], 'admin tabs: All questions, Coverage, Original papers, AI studio, Feedback, History (no Import & publish, no Live site)');
  assert.equal(await evaluate(`Boolean(${query('admin-question-actions')})`), false, 'the rehearsal offers no action that changes the Bank');
  assert.equal(await evaluate(`Boolean(${query('admin-health-strip')})`), true, 'the health strip shows under the admin header');

  // Difficulty: a coloured badge on every row, the server's level; the filter narrows the list to one level.
  await click('admin-clear-filters');
  await waitFor(`!${query('admin-clear-filters')}`, 'filters cleared');
  const summaries = (await evaluate("fetch('/local/admin/questions',{cache:'no-store'}).then(r=>r.json())")).items;
  const total = summaries.length;
  const levelOf = (item) => { const level = String(item.difficulty?.level ?? '').toUpperCase(); return ['EASY', 'MEDIUM', 'HARD'].includes(level) ? level : 'UNRATED'; };
  assert.ok(summaries.every((item) => item.difficulty && 'level' in item.difficulty && 'source' in item.difficulty), 'every summary carries its difficulty');
  const levelById = new Map(summaries.map((item) => [item.displayId, levelOf(item)]));
  await waitFor(`${query('admin-result-count')}?.innerText==='${total} of ${total} versions'`, 'the whole list again');
  await assertVisibleMath('[data-testid="admin-question-preview"]', 'admin page 1 previews', { requireRendered: true });
  // Search still matches on the plain preview text (including TeX commands such as \vec u).
  await typeInto('admin-search', '\\vec u');
  await waitFor(`${query('admin-question-list')}.querySelectorAll('[data-testid="admin-question-item"]').length>=1 && (${query('admin-result-count')}?.innerText??'')!=='${total} of ${total} versions'`, 'search by TeX preview text');
  await assertVisibleMath('[data-testid="admin-question-preview"]', 'admin search \\vec u previews', { requireRendered: true });
  await click('admin-clear-filters');
  await waitFor(`!${query('admin-clear-filters')} && ${query('admin-result-count')}?.innerText==='${total} of ${total} versions'`, 'search cleared');
  const rows = await evaluate(`[...${query('admin-question-list')}.querySelectorAll('[data-testid="admin-question-item"]')].map(item=>[item.querySelector('[data-testid="admin-question-id"]')?.innerText,item.querySelector('[data-testid="admin-difficulty"]')?.dataset.level??null])`);
  assert.ok(rows.length > 0 && rows.every(([id, level]) => level !== null && level === levelById.get(id)),
    `every listed question shows its own difficulty badge: ${JSON.stringify(rows.slice(0, 3))}`);
  const perLevel = {};
  for (const level of ['HARD', 'MEDIUM', 'UNRATED', 'EASY']) {
    perLevel[level] = summaries.filter((item) => levelOf(item) === level).length;
    await chooseOption('admin-filter-difficulty', level);
    await waitFor(`${query('admin-result-count')}?.innerText==='${perLevel[level]} of ${total} versions'`, `difficulty filter ${level}: ${perLevel[level]} of ${total}`);
    const shown = await evaluate(`[...${query('admin-question-list')}.querySelectorAll('[data-testid="admin-question-item"] [data-testid="admin-difficulty"]')].map(b=>[b.dataset.level,getComputedStyle(b).color])`);
    assert.equal(shown.length, Math.min(perLevel[level], 50), `${level}: the first page lists that level's questions`);
    assert.ok(shown.every(([value]) => value === level), `${level}: every listed question has that level`);
    assert.ok(shown.every(([, colour]) => colour === LEVEL_COLOURS[level]), `${level}: every listed badge is in ${LEVEL_COLOURS[level]}: ${JSON.stringify(shown.slice(0, 3))}`);
  }
  assert.ok(Object.values(perLevel).some((count) => count < total) && perLevel.EASY > 0, `the difficulty filter narrows the list: ${JSON.stringify(perLevel)} of ${total}`);
  await chooseOption('admin-filter-difficulty', '');
  await waitFor(`${query('admin-result-count')}?.innerText==='${total} of ${total} versions'`, 'all levels again');

  // Numbered pages: Last, a jump by the Go button and by Enter, First, and the page size.
  const pageSize = total > 50 ? 50 : 25;
  if (pageSize !== 50) await chooseOption('admin-page-size', String(pageSize));
  const pages = Math.ceil(total / pageSize);
  assert.ok(pages > 1, `the rehearsal Bank fills more than one page (${total} versions)`);
  const range = (first, last) => `Showing ${first.toLocaleString('en-US')}–${last.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`;
  const onPage = (number) => `${query('admin-page-range')}?.innerText===${JSON.stringify(range((number - 1) * pageSize + 1, Math.min(total, number * pageSize)))}`
    + `&&${query(`admin-page-${number}`)}?.getAttribute('aria-current')==='page'`;
  await waitFor(onPage(1), 'first page');
  await click('admin-last-page');
  await waitFor(onPage(pages), `last page ${pages}`);
  assert.equal(await evaluate(`${query('admin-next-page')}.disabled&&${query('admin-last-page')}.disabled&&!${query('admin-first-page')}.disabled`), true,
    'Next and Last stop at the last page');
  await capture('08-admin-last-page');
  await typeInto('admin-page-jump', '2');
  await click('admin-page-go');
  await waitFor(onPage(2), 'Go to page 2');
  await typeInto('admin-page-jump', String(pages));
  await evaluate(`${query('admin-page-jump')}.focus()`);
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await waitFor(onPage(pages), `Enter in Go to page opens page ${pages}`);
  await click('admin-first-page');
  await waitFor(onPage(1), 'First goes back to page 1');
  assert.equal(await evaluate(`${query('admin-first-page')}.disabled&&${query('admin-prev-page')}.disabled`), true, 'First and Previous stop at the first page');
  await chooseOption('admin-page-size', '25');
  await waitFor(`${query('admin-page-range')}?.innerText===${JSON.stringify(range(1, Math.min(total, 25)))}`, '25 per page');
  await chooseOption('admin-page-size', String(pageSize));
  await waitFor(onPage(1), `${pageSize} per page again`);
  // The scrolling layout, at the two desktop sizes it was asked for.
  for (const [width, height] of [[1280, 720], [1920, 1080]]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const questionsShell = await evaluate(`(()=>{const list=${query('admin-question-list')};
      const rows=list.querySelectorAll('[data-testid="admin-question-item"]');
      const detail=document.querySelector('section[aria-label="Question"]');
      scrollTo(0,0);
      const before={scrollHeight:document.documentElement.scrollHeight,innerHeight,listScrollHeight:list.scrollHeight,listClientHeight:list.clientHeight,rows:rows.length,topNext:Boolean(${query('admin-top-next-page')})};
      rows[rows.length-1]?.scrollIntoView({block:'end'});
      const rect=detail?.getBoundingClientRect();
      return{...before,detailTop:rect?.top??null,detailBottom:rect?.bottom??null}})()`);
    assert.ok(questionsShell.scrollHeight > questionsShell.innerHeight,
      `All questions scrolls the page at ${pageSize} per page (document taller than the viewport): ${JSON.stringify(questionsShell)}`);
    assert.ok(questionsShell.listScrollHeight <= questionsShell.listClientHeight + 2,
      `All questions list does not scroll inside at ${pageSize} per page: ${JSON.stringify(questionsShell)}`);
    assert.ok(questionsShell.topNext,
      `All questions has the top pagination copy with its own next-page button: ${JSON.stringify(questionsShell)}`);
    assert.ok(questionsShell.detailTop >= 0 && questionsShell.detailBottom <= questionsShell.innerHeight + 2,
      `question detail stays inside the viewport after scrolling the last row into view: ${JSON.stringify(questionsShell)}`);
    await capture(`08b-admin-scroll-${width}x${height}`);
    await evaluate('scrollTo(0,0)');
  }
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  report.checks.push(`Admin page: AdminBao signs in (a wrong password is refused), sees all versions in three states (the 3 in review count as DRAFT) with ids, finds one by its id and sees the marked answer key; tabs are All questions, Coverage, Original papers (none registered in a rehearsal, which names the bank:papers commands) and AI studio (no Import & publish; no Live site and no Bank change in a rehearsal); every row and the open question show the difficulty badge in its level's colour, and the filter gives ${JSON.stringify(perLevel)} of ${total}; ${pages} numbered pages: Last, Go to page (button and Enter), First and the page size work; on desktop the page scrolls with the ${pageSize} rows in page flow (no inner list scroll) and the question detail stays in view at the last row`);

  // Change history: the audit trail as plain sentences (visited after the filters, whose state a tab switch resets).
  await click('admin-tab-history');
  await waitFor(`(${query('admin-history-list')}?.innerText??'').includes('AdminBao')`, 'the change history with the plain-language sign-in sentence');
  await click('admin-tab-questions');
  await waitFor(`Boolean(${query('admin-question-list')})`, 'back on the questions tab');

  // Original papers: a rehearsal registers none and, without a real Bank, offers the owner commands instead of changes.
  await click('admin-tab-papers');
  await waitFor(`Boolean(${query('papers-empty')})`, 'original papers tab');
  assert.match(await evaluate(`${query('papers-panel')}.innerText`), /npm run bank:papers -- publish/, 'without a real Bank the tab names the commands');

  // Coverage in the difficulty colours, and the AI studio, whose columns must not paint over each other.
  await click('admin-tab-coverage');
  await waitFor(`Boolean(${query('admin-coverage')})`, 'coverage tab');
  assert.equal(await evaluate(`${query('coverage-charts')}.querySelectorAll('figure .bg-current').length`), 9);
  const coverageColours = await evaluate(`(()=>{const c=${query('admin-coverage')};return{
    heads:[...c.querySelectorAll('thead [data-level]')].map(b=>[b.dataset.level,getComputedStyle(b).color]),
    cells:[...c.querySelectorAll('[data-testid^="coverage-cell-"]')].map(td=>[td.dataset.testid.split('-').at(-1),getComputedStyle(td).color])}})()`);
  assert.deepEqual(coverageColours.heads, [1, 2, 3].flatMap(() => ['EASY', 'MEDIUM', 'HARD'].map((level) => [level, LEVEL_COLOURS[level]])),
    'each of the three coverage tables heads its EASY, MEDIUM and HARD columns with a badge in that level\'s colour');
  assert.ok(coverageColours.cells.length > 0 && coverageColours.cells.every(([level, colour]) => colour === LEVEL_COLOURS[level]),
    `every coverage cell is written in its level's colour: ${JSON.stringify(coverageColours.cells.filter(([level, colour]) => colour !== LEVEL_COLOURS[level]).slice(0, 3))}`);
  for (const width of [375, 768, 1440]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await waitFor(`innerWidth===${width}`, 'coverage viewport');
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, `coverage fits ${width}px`);
    await capture(`09-admin-coverage-${width}`);
  }
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await capture('09-admin-coverage');
  // The toolbar's density switch makes the admin tables' rows shorter and back.
  const coverageRowHeight = () => evaluate(`${query('admin-coverage')}.querySelector('tbody tr').getBoundingClientRect().height`);
  const comfortableRow = await coverageRowHeight();
  await click('admin-density-toggle');
  await waitFor(`${query('admin-workspace')}?.dataset.density==='compact'`, 'compact admin tables');
  const compactRow = await coverageRowHeight();
  assert.ok(compactRow < comfortableRow, `compact coverage rows are shorter: ${compactRow} < ${comfortableRow}`);
  await capture('09-admin-coverage-compact');
  await click('admin-density-toggle');
  await waitFor(`${query('admin-workspace')}?.dataset.density==='comfortable'`, 'comfortable admin tables');
  // Traffic: the reading notes fold into one block, while the totals stay in view.
  await click('admin-traffic-button');
  await waitFor(`Boolean(${query('traffic-total-starts')})`, 'traffic totals');
  assert.equal(await evaluate(`${query('traffic-how-to-read')}?.tagName`), 'DETAILS', 'the traffic reading notes are one foldable block');
  await capture('09-admin-traffic');
  await click('admin-tab-ai');
  // The studio appears once it has listed the agent CLIs on this computer, which may take a while. It must read the
  // disposable folder, which holds only the saved chat, before anything here can write a chat.
  await waitFor(`Boolean(${query('admin-ai')})&&Boolean(${query('studio-chat-header')})&&Boolean(${query('studio-chat-section')})`, 'AI studio', 90_000);
  const studioChats = () => evaluate("fetch('/local/admin/ai/sessions',{cache:'no-store'}).then(r=>r.json())");
  assert.deepEqual((await studioChats()).map((chat) => chat.id), [studioChat.id], 'the studio reads the disposable folder, never the owner\'s .local/ai-studio');
  assert.match(await evaluate(`${query('admin-ai')}.innerText`), /Rehearsal mode: .*saving them needs the real Bank/, 'the studio says a rehearsal cannot save into the Bank');
  assert.equal(overview.jev?.configured, process.env.OPENROUTER_API_KEY ? true : false, 'the overview reports whether Jev can rate');

  // The saved chat opens with its batch: Jev's level and confidence on the questions it rated, the levels line, Jev's
  // note, each decided level in its colour and the writer's other label struck through beside it.
  await waitFor(`Boolean(${query('studio-batch')})&&${query('studio-chat-section')}.dataset.section===${JSON.stringify(STUDIO_SECTION)}`, 'the saved Science chat with its batch');
  const savedBatch = await evaluate(`(()=>{const b=${query('studio-batch')};const text=(e)=>e?e.textContent.replace(/\\s+/g,' ').trim():null;
    return{status:b.dataset.status,jev:[...b.querySelectorAll('[data-testid="studio-jev"]')].map(text),levels:text(b.querySelector('[data-testid="studio-levels"]')),
      note:text(b.querySelector('[data-testid="studio-jev-note"]')),badges:[...b.querySelectorAll('[data-testid="studio-level"]')].map(e=>[e.dataset.level,getComputedStyle(e).color]),
      struck:[...b.querySelectorAll('*')].filter(e=>getComputedStyle(e).textDecorationLine.includes('line-through'))
        .map(e=>[text(e),e.parentElement.querySelector('[data-testid="studio-level"]')?.dataset.level??null])}})()`);
  assert.equal(savedBatch.status, 'READY');
  assert.deepEqual(savedBatch.jev, ['Jev MEDIUM 81%', 'Jev EASY 74%'], 'Jev\'s level and confidence show on the two questions it rated');
  assert.match(savedBatch.levels ?? '', /^Levels: EASY 1 · MEDIUM 1 · HARD 1\b.*rated 3 of 3/, `the levels line counts the decided levels: ${savedBatch.levels}`);
  assert.equal(savedBatch.note, STUDIO_JEV_NOTE, 'the batch says Jev did not rate one question');
  assert.deepEqual(savedBatch.badges, ['MEDIUM', 'EASY', 'HARD'].map((level) => [level, LEVEL_COLOURS[level]]), 'each question shows its decided level in that level\'s colour');
  assert.deepEqual(savedBatch.struck, [['HARD', 'MEDIUM']], 'the writer\'s HARD is struck through beside the MEDIUM the raters decided, and only there');
  await clickElement(`${query('studio-batch')}.querySelector('button[aria-expanded]')`, 'the first question of the saved batch');
  await waitFor(`Boolean(${query('studio-raters')})`, 'the raters of the first question');
  const raterRows = await evaluate(`[...${query('studio-raters')}.querySelectorAll('li')].map(li=>({role:li.firstElementChild.textContent.trim(),
    level:li.querySelector('[data-level]')?.dataset.level??null,text:li.textContent.replace(/\\s+/g,' ')}))`);
  assert.deepEqual(raterRows.map(({ role, level }) => [role, level]), [['A', 'MEDIUM'], ['B', 'HARD'], ['J', 'MEDIUM']], 'the raters A and B, and Jev as J, each with its level');
  assert.match(raterRows[2].text, /Jev · typesafe\/jev-1\.16.*81%/, 'Jev\'s row names its model and its confidence');
  await capture('10-admin-ai-studio-batch');

  // A new chat is only saved settings (no AI call) and keeps the open chat's section. The server refuses one when no
  // agent CLI is installed here; the layout is then checked on the saved chat alone.
  const agentHere = await evaluate("fetch('/local/admin/ai/catalog',{cache:'no-store'}).then(r=>r.json()).then(list=>list.some(p=>p.available))");
  if (agentHere) {
    await click('studio-new-chat');
    await waitFor(`Boolean(${query('studio-empty')})&&${query('studio-chats')}?.querySelectorAll('li').length===2`, 'a new empty chat beside the saved one');
    const chats = await studioChats();
    assert.deepEqual(chats.map((chat) => [chat.title, chat.section]), [['New chat', STUDIO_SECTION], [studioChat.title, STUDIO_SECTION]],
      'the new chat, saved in the disposable folder, keeps the open chat\'s section');
  }
  const studioColumns = `(()=>{const studio=${query('admin-ai')};
    const boxes=[studio.querySelector('aside[aria-label="Chats"]'),studio.querySelector('aside[aria-label="Chat settings"]'),studio.lastElementChild];
    const rects=boxes.map(box=>box.getBoundingClientRect());
    // Content inside a scrolling or clipping element cannot paint past it; that element is checked itself.
    const clipped=(e,box)=>{for(let a=e.parentElement;a&&a!==box;a=a.parentElement)if(getComputedStyle(a).overflowX!=='visible')return true;return false;};
    const overflow=boxes.flatMap((box,i)=>[...box.querySelectorAll('*')].filter(e=>e.getClientRects().length&&!clipped(e,box)&&e.getBoundingClientRect().right>rects[i].right+1)
      .slice(0,3).map(e=>e.tagName.toLowerCase()+'.'+String(e.className).slice(0,50)));
    const overlaps=[];
    for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const a=rects[i],b=rects[j];
      if(a.top<b.bottom-1&&b.top<a.bottom-1&&a.left<b.right-1&&b.left<a.right-1)overlaps.push([i,j]);}
    const settings=boxes[1].querySelector('[data-testid="studio-settings"]');
    return{overflow,overlaps,settings:Boolean(settings),selects:settings?settings.querySelectorAll('select').length:0,
      chip:${query('studio-chat-section')}?.dataset.section??null,subject:${query('studio-section')}?.value??null,page:document.documentElement.scrollWidth-innerWidth,
      pageY:Math.max(0,document.documentElement.scrollHeight-innerHeight),composerBottom:${query('studio-input')}?.getBoundingClientRect().bottom??null}})()`;
  for (const width of [1280, 1920]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await waitFor(`innerWidth===${width}`, `studio at ${width}px`);
    await evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const layout = await evaluate(studioColumns);
    assert.deepEqual({ overlaps: layout.overlaps, overflow: layout.overflow, page: Math.max(0, layout.page) }, { overlaps: [], overflow: [], page: 0 },
      `the AI studio's columns sit side by side without overlapping at ${width}px`);
    // Like a chat app, the studio fills the screen: the page does not scroll and the composer is always in view.
    assert.ok(layout.pageY === 0 && layout.composerBottom !== null && layout.composerBottom <= 900,
      `the AI studio fits the screen with the composer in view at ${width}x900: ${JSON.stringify({ pageY: layout.pageY, composerBottom: layout.composerBottom })}`);
    // Subject, question types and the writer's and the reviewer's agent are always there; a model and an effort may follow.
    assert.ok(layout.settings && layout.selects >= 4, `the chat settings with their selects show at ${width}px: ${JSON.stringify(layout)}`);
    assert.deepEqual([layout.chip, layout.subject], [STUDIO_SECTION, STUDIO_SECTION], `the chat header and the settings show the chat's section at ${width}px`);
    await capture(`10-admin-ai-studio-${width}`);
  }
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  report.checks.push('Admin coverage tab heads every level column with its coloured badge and writes every cell in its level\'s colour; the AI studio reads a disposable folder '
    + 'whose saved Science chat shows Jev\'s level and confidence (Jev MEDIUM 81%, J among the raters), the levels line, Jev\'s note and the writer\'s HARD struck through beside the decided MEDIUM; '
    + `${agentHere ? 'a new chat opens empty with the same section; ' : 'no agent CLI here, so no new chat was opened; '}`
    + 'at 1280 and 1920 px the chat settings with their selects show, the chat header and the settings name the chat\'s section, no column overlaps or overflows another, and the studio fits the screen with the composer in view');

  // Live site: a rehearsal has no live publish, so the browser holds the overview and every live-publish request and
  // the suite answers them (answerHeld): the tab appears and opens on a canned status; nothing reaches a server.
  await command('Fetch.enable', { patterns: [{ urlPattern: '*/local/admin/overview*', requestStage: 'Response' }, { urlPattern: '*/api/admin/live/*', requestStage: 'Request' }] });
  try {
    await navigate(ready.urls.admin, `Boolean(${query('admin-tab-live')})`, 'admin page with the Live site tab');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-testid^="admin-tab-"]')].map(e=>e.dataset.testid)`),
      ['admin-tab-questions', 'admin-tab-coverage', 'admin-tab-papers', 'admin-tab-ai', 'admin-tab-feedback', 'admin-tab-live', 'admin-tab-history'], 'with a live publish the admin tabs end with Live site, then History');
    await click('admin-tab-live');
    await waitFor(`(${query('admin-live')}?.innerText??'').includes(${JSON.stringify(LIVE_STATUS.live.release)})`, 'the Live site panel with the canned live release');
    assert.ok(liveAnswered.includes('GET /api/admin/live/status?refresh=1'), `the panel read the live status, answered in the browser: ${JSON.stringify(liveAnswered)}`);
    assert.ok(liveAnswered.every((entry) => entry.startsWith('GET ')), `opening the tab starts no publish: ${JSON.stringify(liveAnswered)}`);
    await capture('11-admin-live-site');
  } finally {
    await command('Fetch.disable');
  }
  assert.deepEqual(heldProblems, [], 'every held request was answered');
  report.checks.push('With a live publish (the overview\'s flag set and every live-publish request answered in the browser) the admin tabs end with Live site, which opens on the canned live release');

  // Feedback Inbox: unread badge shows 1, 1-click "Open question" jumps directly to the reported question in All questions.
  await waitFor(`${query('admin-feedback-badge')}?.innerText?.trim()==='1'`, 'unread feedback badge shows 1');
  await click('admin-tab-feedback');
  await waitFor(`Boolean(${query('admin-feedback-list')}) && Boolean(${query('admin-feedback-open-question')})`, 'feedback inbox shows the student report');
  const reportedDisplayId = await evaluate(`${query('admin-feedback-display-id')}?.innerText?.trim()??''`);
  assert.ok(reportedDisplayId.length > 0, 'feedback report shows resolved displayId');
  await click('admin-feedback-mark-resolved');
  await waitFor(`(${query('admin-feedback-status')}?.innerText??'').includes('Resolved')`, 'feedback marked Resolved');
  await click('admin-feedback-open-question');
  await waitFor(`${query('admin-detail-id')}?.innerText?.trim()===${JSON.stringify(reportedDisplayId)}`, '1-click Open question jumps directly to the reported question');
  report.checks.push(`Admin Feedback Inbox showed unread badge (1), displayed report for ${reportedDisplayId}, marked Resolved, and 1-click jumped straight to that question`);

  await click('admin-logout');
  await waitFor(`Boolean(${query('admin-login')})`, 'admin signed out');

  // 5b. Live admin parity: the same workbench served as the public site with DEMO_LIVE_ADMIN_ENABLED=true, a
  // fake free key and a disposable Bank copy behind a TLS proxy. AdminBao sees every PC tab except Live site;
  // one publish (through the free-AI checkbox) and one withhold go through the UI on the copy, the Update live
  // exams banner confirms, the AI studio lists only OpenRouter Free, and a contributor publish is refused.
  try {
    liveWork = await mkdtemp(path.join(tmpdir(), 'tsa-live-browser-'));
    const liveSource = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
    const liveBankDir = path.join(liveWork, 'track-b');
    await mkdir(liveBankDir, { recursive: true, mode: 0o700 });
    const restoreWork = path.join(liveWork, 'restore-work');
    await mkdir(restoreWork, { recursive: true, mode: 0o700 });
    await restoreArchive({ archive: liveSource.archive, roles: liveSource.roles, clusterDirectory: liveBankDir, workDirectory: restoreWork });
    await liveSource.close();
    await setupPracticePool({ dataDirectory: liveBankDir, confirm: 'REGISTER TAXONOMY', log: () => {} });
    const liveImages = path.join(liveWork, 'track-b-images');
    await mkdir(liveImages, { recursive: true, mode: 0o700 });
    const liveStudioDir = path.join(liveWork, 'ai-studio');
    await writeLiveStudioFixture(liveStudioDir);
    liveDemo = await startUniDemo({ mode: 'PUBLISHED', sourceDataDirectory: liveBankDir, imageStoreDirectory: liveImages, port: 0,
      publicOrigin: liveOrigin, sourceCredit: 'Câu hỏi kiểm thử trình duyệt phi lợi nhuận.', liveAdminEnabled: true,
      aiStudioDirectory: liveStudioDir,
      adminEnv: { DEMO_BANK_SYNC: 'true', DEMO_ADMIN_PASSWORD: LIVE_ADMIN_PASSWORD, DEMO_SUBADMIN_USERNAME: 'LiveHelper', DEMO_SUBADMIN_PASSWORD: 'helper-strong-password',
        OPENROUTER_FREE_API_KEY: 'fake-free-key-browser-check' },
      onLiveApply: async () => ({ scheduled: true }) });
    liveProxy = await startLiveTlsProxy(liveDemo.port);

    const liveAdminUrl = `${liveOrigin}/student/?page=admin`;
    await navigate(liveAdminUrl, `Boolean(${query('admin-login')})`, 'live admin sign-in');
    await typeInto('admin-username', 'AdminBao');
    await typeInto('admin-password', LIVE_ADMIN_PASSWORD);
    await click('admin-submit');
    await waitFor(`Boolean(${query('admin-workspace')})`, 'live admin workspace', 30_000);
    await waitFor(`Boolean(${query('admin-tab-coverage')})&&Boolean(${query('admin-free-api-banner')})`, 'live overview loaded with its writable tabs', 30_000);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-testid^="admin-tab-"]')].map(e=>e.dataset.testid)`),
      ['admin-tab-questions', 'admin-tab-coverage', 'admin-tab-papers', 'admin-tab-ai', 'admin-tab-feedback', 'admin-tab-history'],
      'live admin tabs: every PC tab except Live site');
    assert.equal(await evaluate(`Boolean(${query('admin-free-api-banner')})`), true, 'the live free-AI banner shows');
    assert.equal(await evaluate(`Boolean(${query('admin-counts')})`), true, 'the section strip shows on live');
    assert.equal(await evaluate(`${query('admin-health-strip')}.checkVisibility()`), false);
    await click('admin-status-toggle');
    assert.equal(await evaluate(`${query('admin-health-strip')}.checkVisibility()`), true);
    await click('admin-status-toggle');
    const liveOverview = await evaluate("fetch('/local/admin/overview',{cache:'no-store'}).then(r=>r.json())");
    assert.equal(liveOverview.bankSync.state, 'synced');
    assert.equal(await evaluate(`${query('bank-sync')}.checkVisibility()`), true);
    assert.equal(liveOverview.readOnly, false, 'live overview is writable');
    assert.equal(liveOverview.liveAdminEnabled, true, 'live overview marks the live admin');
    assert.equal('jev' in liveOverview, false, 'live overview sends no Jev status');
    assert.equal(liveOverview.jobs.available, true, 'live Bank jobs are available');
    assert.equal(liveOverview.canRefresh, true, 'live refresh is available');
    assert.equal(liveOverview.livePublish, false, 'live overview has no PC live publish');
    await capture('12-live-admin-questions');

    await chooseOption('admin-filter-state', 'DRAFT');
    await waitFor(`document.querySelectorAll('[data-testid="admin-question-item"]').length>0`, 'live draft list');
    const liveVersionId = await evaluate(`document.querySelector('[data-testid="admin-question-item"]').dataset.versionId`);
    assert.ok(liveVersionId, 'a draft version id on live');
    await clickElement(`document.querySelector('[data-testid="admin-question-item"]')`, 'the first live draft');
    await waitFor(`Boolean(${query('admin-action-publish')})`, 'publish button on the live draft', 30_000);
    const liveDetail = await evaluate(`fetch('/local/admin/question?id=${liveVersionId}',{cache:'no-store'}).then(r=>r.json())`);
    if (!liveDetail.rating && !liveDetail.studioRating) {
      assert.equal(await evaluate(`Boolean(${query('admin-detail-decider-off')})`), true, 'an unrated live question says it was not rated by Decider');
      assert.match(await evaluate(`${query('admin-detail-decider-off')}?.innerText ?? ''`), /chưa chấm độ khó bằng Decider/);
    }
    // Every live publish step shows the red notice, and its confirm button waits for the one checkbox.
    const assertLiveNotice = async (label, text = /QUAN TRỌNG/) => {
      await waitFor(`Boolean(${query('admin-live-notice')})&&Boolean(${query('admin-live-check')})`, `${label}: live notice`, 30_000);
      assert.match(await evaluate(`${query('admin-live-notice')}.innerText`), text, `${label}: notice text`);
      assert.equal(await evaluate(`${query('admin-action-confirm')}.disabled`), true, `${label}: confirm waits for the checkbox`);
    };
    const checkboxText = () => evaluate(`${query('admin-live-check')}.parentElement.innerText`);
    await click('admin-action-publish');
    await assertLiveNotice('single publish');
    assert.match(await checkboxText(), /câu hỏi này/);
    assert.doesNotMatch(await checkboxText(), /các câu/, 'one question is spoken of in the singular');
    assert.doesNotMatch(await evaluate(`${query('admin-live-notice')}.innerText`), /OpenRouter Free/, 'no Free AI sentence for a Bank question');
    await capture('12b-live-publish-notice');
    await click('admin-live-check');
    await click('admin-action-confirm');
    await waitFor(`fetch('/local/admin/question?id=${liveVersionId}',{cache:'no-store'}).then(r=>r.json()).then(q=>q.state==='APPROVED')`,
      'the live publish approved the question on the copy', 60_000);

    await waitFor(`!${query('admin-confirm-modal')}&&!${query('admin-action-publish')}&&Boolean(${query('admin-action-withhold')})`, 'withhold on the published live question', 30_000);
    await typeInto('admin-action-reason', 'Kiểm thử live parity trên bản sao');
    await click('admin-action-withhold');
    await waitFor(`Boolean(${query('admin-confirm-modal')})`, 'live withhold confirm', 30_000);
    assert.equal(await evaluate(`Boolean(${query('admin-live-notice')})`), false, 'withhold carries no publish notice');
    await click('admin-action-confirm');
    await waitFor(`fetch('/local/admin/question?id=${liveVersionId}',{cache:'no-store'}).then(r=>r.json()).then(q=>q.state==='QUARANTINED')`,
      'the live withhold quarantined the question on the copy', 60_000);

    // The server holds a change before the page does: wait until the withhold dialog has closed and the banner counts
    // both writes, or the click lands on the dialog or reads the count of one.
    await waitFor(`!${query('admin-confirm-modal')}&&Boolean(${query('admin-live-apply-btn')})&&${query('admin-live-apply-btn')}.parentElement.innerText.includes('(2)')`,
      'Update live exams banner counting both live writes', 30_000);
    assert.match(await evaluate(`${query('admin-live-apply-btn')}.parentElement.innerText`), /Cập nhật đề thi trực tuyến/);
    await click('admin-live-apply-btn');
    await assertLiveNotice('Update live exams');
    assert.match(await checkboxText(), /các câu hỏi này/, 'two live edits are spoken of in the plural');
    assert.match(await evaluate(`${query('admin-confirm-modal')}.innerText`), /\d+ thí sinh đang làm bài/, 'Update live exams states who is mid-test');
    await click('admin-live-check');
    await click('admin-action-confirm');
    await waitFor(`!${query('admin-live-apply-btn')}?.disabled`, 'Update live exams finished', 30_000);

    await click('admin-lang-toggle');
    await clickElement(`document.querySelector('[data-testid="admin-bulk-bar"] button')`, 'select the draft page');
    await click('admin-bulk-publish');
    await assertLiveNotice('bulk publish (EN)', /IMPORTANT/);
    assert.match(await checkboxText(), /these questions/);
    await click('admin-confirm-cancel');
    await click('admin-lang-toggle');

    await click('admin-tab-ai');
    await waitFor(`Boolean(${query('admin-ai')})&&Boolean(${query('studio-settings')})`, 'live AI studio settings', 90_000);
    const liveCatalog = await evaluate("fetch('/local/admin/ai/catalog',{cache:'no-store'}).then(r=>r.json())");
    assert.deepEqual(liveCatalog.map((p) => p.id), ['openrouter-free'], 'the live AI catalog lists only OpenRouter Free');
    await waitFor(`[...(${query('studio-writer')}?.querySelectorAll('option')??[])].some(o=>o.value==='openrouter-free')`,
      'the free provider in the writer select', 90_000);
    const writerValues = await evaluate(`[...${query('studio-writer')}.querySelector('select').querySelectorAll('option')].map(o=>o.value)`);
    assert.deepEqual(writerValues.filter(Boolean), ['openrouter-free'], 'the writer select offers only OpenRouter Free on live');
    assert.equal(await evaluate(`${query('studio-rateDifficulty')}.closest('label').innerText.includes('Decider')`), true, 'the free Decider option shows in the live studio settings');
    assert.equal(await evaluate(`Boolean(${query('studio-web')})`), false, 'no web research toggle on live');
    assert.equal(await evaluate(`Boolean(${query('studio-autoPublish')})`), false, 'no auto-publish toggle on live');
    assert.equal(await evaluate(`Boolean(${query('studio-free-left')})`), false,
      'AdminBao has no site countdown');
    await capture('13-live-admin-ai-studio');
    assert.deepEqual(await evaluate(`[${query('studio-rateDifficulty')}.checked,${query('studio-rateDifficulty')}.disabled]`), [true, false]);
    for (const setting of ['studio-bankExamples']) {
      assert.deepEqual(await evaluate(`[${query(setting)}.checked,${query(setting)}.disabled]`), [false, true], `${setting} is off and locked on live`);
    }
    assert.equal(await evaluate(`${query('studio-file')}.accept`), '.png,.jpg,.jpeg,.webp', 'the live studio asks for pictures only');
    await evaluate(`(()=>{const files=new DataTransfer();files.items.add(new File(['x'],'de-thi.pdf',{type:'application/pdf'}));
      const input=${query('studio-file')};input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await waitFor(`${query('admin-ai')}.innerText.includes('de-thi.pdf: bản trực tuyến chỉ nhận ảnh')`, 'a PDF is refused before it is sent');
    await waitFor(`Boolean(${query('studio-publish')})`, 'the fixture batch in the live studio', 30_000);
    await click('studio-publish');
    await assertLiveNotice('studio publish', /QUAN TRỌNG[\s\S]*OpenRouter Free/);
    assert.equal(await evaluate(`Boolean(${query('studio-publish-confirm')})`), false, 'live studio publish uses the shared confirm');
    await click('admin-confirm-cancel');
    for (const button of ['studio-publish-passed', 'studio-publish-again']) {
      await click(button);
      await assertLiveNotice(button);
      assert.match(await evaluate(`${query('admin-confirm-modal')}.innerText`), /xuất bản 1 câu hỏi/, `${button}: only the wholly passed question counts`);
      await click('admin-confirm-cancel');
    }

    const subCheck = await evaluate(`(async()=>{const login=await fetch('/local/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'LiveHelper',password:'helper-strong-password'})});
      const info=await login.json();
      const res=await fetch('/local/admin/question/change',{method:'POST',headers:{'content-type':'application/json','x-admin-csrf':info.csrf},body:JSON.stringify({versionId:${JSON.stringify(liveVersionId)},action:'PUBLISH'})});
      return{loginStatus:login.status,status:res.status,body:await res.json().catch(()=>null)};})()`);
    assert.equal(subCheck.loginStatus, 200, 'the contributor signs in on live');
    assert.equal(subCheck.status, 403, `the contributor publish is refused (got ${subCheck.status})`);
    assert.equal(subCheck.body?.error, 'ROLE_FORBIDDEN', 'the contributor publish refusal names the role');
    await click('admin-logout');
    await waitFor(`Boolean(${query('admin-login')})`, 'live admin signed out');
    report.checks.push('Live-writable admin on a Bank copy (DEMO_PUBLIC + DEMO_LIVE_ADMIN_ENABLED, fake free key, TLS proxy): AdminBao sees every PC tab except Live site with the section strip and free-AI banner, shows the red publish notice with its one checkbox on single, bulk (EN), AI studio batch, passed-drafts, publish-again and Update live exams confirms, locks the studio settings the live server does not run, refuses a PDF, publishes one draft and withholds it through the UI, the AI studio lists only OpenRouter Free (free Decider, no web or auto-publish toggle), a contributor publish is refused 403 ROLE_FORBIDDEN, and sign-out returns to the login');
  } finally {
    if (liveProxy) await new Promise((resolve) => liveProxy.close(() => resolve()));
    liveProxy = null;
    if (liveDemo) await liveDemo.close().catch(() => {});
    liveDemo = null;
    if (liveWork) await rm(liveWork, { recursive: true, force: true }).catch(() => {});
    liveWork = null;
  }
} catch (error) {
  process.stderr.write(`${error.stack}\n--- launcher\n${launcherLog.slice(-3000)}\n--- browser\n${browserLog.slice(-1500)}\n`);
  process.exitCode = 1;
} finally {
  socket?.close();
  await stop(browser);
  if (profile) await rm(profile, { recursive: true, force: true }).catch(() => {});
  // 6. Ctrl+C: the launcher must exit by itself and leave no process, port or folder behind.
  if (launcher && launcher.exitCode === null && launcher.signalCode === null) {
    launcher.kill('SIGINT');
    const exited = await Promise.race([once(launcher, 'close').then(() => true), delay(30_000).then(() => false)]);
    if (!exited) { await stop(launcher, 'SIGKILL'); process.exitCode = 1; process.stderr.write('Launcher ignored Ctrl+C\n'); }
  }
  report.launcherExitCode = launcher?.exitCode ?? null;
  // The studio's disposable folder goes once the server that wrote it has stopped.
  if (studioDirectory) await rm(studioDirectory, { recursive: true, force: true }).catch(() => {});
  const orphans = [...ownedProcesses()].filter(([pid]) => !baselineProcesses.has(pid)).map(([, line]) => line);
  const leftovers = [...await demoDirectories()].filter((name) => !baselineDirectories.has(name));
  const listening = await fetch(`http://127.0.0.1:${port}/local/demo-notice`, { signal: AbortSignal.timeout(2_000) }).then(() => true, () => false);
  report.cleanup = { orphans, leftovers, listening };
  if (report.launcherExitCode !== 0 || orphans.length || leftovers.length || listening) {
    process.exitCode = 1;
    process.stderr.write(`Cleanup check failed: ${JSON.stringify(report.cleanup)} exit=${report.launcherExitCode}\n--- launcher\n${launcherLog.slice(-2000)}\n`);
  } else if (process.exitCode !== 1) {
    report.checks.push('Ctrl+C stopped the launcher with exit code 0; no owned process, listening port or demo folder remained');
  }
  report.status = process.exitCode === 1 ? 'FAIL' : 'PASS';
  await writeFile(path.join(artifacts, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
