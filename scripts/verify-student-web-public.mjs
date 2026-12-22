// Browser journeys for the public demo mode of the React student app (apps/candidate-web).
// The public server trusts only its https origin, so a throwaway TLS proxy stands in for the real reverse proxy.
// Usage: npm run test:student-web:public   (STUDENT_BROWSER overrides the Chromium executable)
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(ROOT, 'apps/candidate-web/package.json'))('playwright-core');
const upstreamPort = process.env.STUDENT_WEB_VERIFY_PUBLIC_PORT ?? '4183';
const proxyPort = process.env.STUDENT_WEB_VERIFY_PROXY_PORT ?? '4443';
const origin = `https://127.0.0.1:${proxyPort}`;
// STUDENT_WEB_PUBLIC_ARTIFACT_DIR keeps a run's screenshots out of the private .local folder.
const artifacts = path.resolve(process.env.STUDENT_WEB_PUBLIC_ARTIFACT_DIR ?? path.join(ROOT, '.local', 'public-launch-qa', 'cp3'));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { checks: [], screenshots: [] };
// A per-run password replaces the owner's for this check; the account name is the real one.
const ADMIN_CHECK_PASSWORD = `public-check-${process.pid}-${Date.now()}`;

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGINT');
  const done = await Promise.race([once(child, 'close').then(() => true), delay(20_000).then(() => false)]);
  if (!done) { child.kill('SIGKILL'); await once(child, 'close'); }
}

async function startTlsProxy(directory) {
  const privateKey = path.join(directory, 'proxy-private.pem');
  const certificate = path.join(directory, 'proxy-public.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=127.0.0.1', '-days', '1',
    '-keyout', privateKey, '-out', certificate], { stdio: 'ignore' });
  const server = https.createServer({ key: readFileSync(privateKey), cert: readFileSync(certificate) }, (req, res) => {
    const headers = { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress };
    const upstream = http.request({ host: '127.0.0.1', port: upstreamPort, method: req.method, path: req.url, headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    upstream.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  await new Promise((resolve) => server.listen(Number(proxyPort), '127.0.0.1', resolve));
  return server;
}

/** Lets finite animations and transitions end (cards rise in, buttons fade) so a screenshot shows the settled page. */
const settle = (page) => page.evaluate(() => Promise.race([
  Promise.all(document.getAnimations()
    .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
    .map((animation) => animation.finished.then(() => null, () => null))),
  new Promise((resolve) => setTimeout(resolve, 3_000)),
]).then(() => true));

async function visitor(browser, viewport) {
  const context = await browser.newContext({ viewport, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) problems.push(`third-party request: ${url.origin}`);
  });
  const byId = (id) => page.locator(`[data-testid="${id}"]`).first();
  const snap = async (name) => {
    const target = path.join(artifacts, `${name}.png`);
    await settle(page);
    await page.screenshot({ path: target });
    report.screenshots.push(target);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `${name}: no horizontal page scroll (overflow ${overflow}px)`);
  };
  const guestId = () => page.evaluate(async () =>
    (await (await fetch('/local-auth/session', { credentials: 'same-origin', cache: 'no-store' })).json()).principal?.userId ?? null);
  return { context, page, problems, byId, snap, guestId };
}

/** The deck of a card page: its section card buttons and whether it has the full-test card. */
async function deckOf(page) {
  return {
    sections: await page.locator('[data-testid="catalog-item"]').count(),
    starts: await page.locator('[data-testid^="start-"]').evaluateAll((items) => items.map((item) => item.dataset.testid)),
    fullTest: await page.locator('[data-testid="full-test-card"]').count(),
  };
}
const SECTION_STARTS = ['start-MATH', 'start-READING', 'start-SCIENCE'];

/** A test in progress hides the site header: no brand link, no mode links, no "Quản trị" (it follows within a render). */
async function noSiteHeader(page, message) {
  const links = () => page.evaluate(() =>
    document.querySelectorAll('header a[href="/student/"], [data-testid^="mode-"], [data-testid="admin-link"]').length);
  for (let waited = 0; waited < 2_000 && await links() > 0; waited += 50) await delay(50);
  assert.equal(await links(), 0, message);
}

/**
 * Rehearsal questions name their key in the text ("nêu nhãn B", "nêu số 2.5", "nêu từ cần điền: «sông»", "A với Mục 2"),
 * so grading is predictable. Section and full tests mix every type: typed answers are saved with the Save button, and
 * matching uses the touch path (tap a card, then tap its row). Returns whether the answer was typed or matched.
 */
async function answerByNote({ page, byId }) {
  const text = await page.locator('#question-title').innerText();
  const number = /nêu số (\S+?)\.(?:\s|$)/u.exec(text)?.[1];
  const word = /nêu từ cần điền: «([^»]+)»/u.exec(text)?.[1];
  const pairs = [...text.matchAll(/([AB]) với Mục (\d)/gu)];
  if (number) await byId('numeric-answer-input').fill(number.replace('.', ','));
  else if (word) await byId('cloze-answer-tu').fill(word);
  else if (pairs.length) {
    for (const [, row, target] of pairs) {
      await byId(`matching-card-m${target}`).click();
      await byId(`matching-drop-${row.toLowerCase()}`).click();
    }
  } else {
    const option = /nhãn ([A-D])/.exec(text)?.[1]?.toLowerCase();
    assert.ok(option, `rehearsal question names its label: ${text}`);
    await page.locator(`label:has(input[data-testid="option-${option}"])`).click();
  }
  const typed = Boolean(number || word || pairs.length);
  if (typed) await byId('answer-save').click();
  await page.waitForFunction(() => /^Đã lưu/.test(document.querySelector('[data-testid="save-status"]')?.textContent ?? ''), null, { timeout: 10_000 });
  return typed;
}

async function journey(browser, viewport, label) {
  const a = await visitor(browser, viewport);
  await a.page.goto(`${origin}/student/`);
  // The public home: four cards for every visitor, the intro, the notice and the "Quản trị" button; no guest before a click.
  await a.byId('home').waitFor();
  await a.page.locator('[data-testid="catalog-item"]').first().waitFor();
  assert.deepEqual(await deckOf(a.page), { sections: 3, starts: SECTION_STARTS, fullTest: 1 }, 'the public home shows the four cards');
  assert.equal(await a.byId('login-studentA').count(), 0, 'local student logins are hidden in public mode');
  assert.equal(await a.byId('logout').count(), 0, 'public guests have no logout');
  assert.match(await a.byId('landing-intro').innerText(), /không chính thức/);
  assert.match(await a.byId('full-test-card').innerText(), /100 câu · 150 phút · 3 đồng hồ/);
  assert.match(await a.byId('demo-notice').innerText(), /không liên kết với Đại học Bách khoa Hà Nội \(HUST\)/);
  assert.ok(await a.byId('admin-link').isVisible(), 'the public home shows the "Quản trị" button');
  assert.equal(await a.byId('admin-link').getAttribute('href'), '/student/?page=admin', 'the "Quản trị" button opens the admin sign-in');
  assert.match(await a.byId('admin-link').innerText(), /Quản trị/);
  assert.equal(await a.guestId(), null, 'opening the home starts no guest');
  await a.snap(`${label}-home`);

  // "Thi từng phần": the three section cards only.
  await a.page.goto(`${origin}/student/?mode=practice`);
  await a.byId('catalog').waitFor();
  await a.page.locator('[data-testid="catalog-item"]').first().waitFor();
  assert.deepEqual(await deckOf(a.page), { sections: 3, starts: SECTION_STARTS, fullTest: 0 },
    '"Thi từng phần" shows the three section cards and no full-test card');
  await a.snap(`${label}-practice-page`);

  // The Math card starts this browser's guest and opens the test; a reload keeps the guest and resumes the test.
  await a.byId('start-MATH').click();
  await a.byId('attempt-workspace').waitFor();
  const guestA = await a.guestId();
  assert.ok(guestA, 'the card click started a guest');
  await noSiteHeader(a.page, 'a section test in progress has no site header');
  await a.page.reload();
  await a.byId('attempt-workspace').waitFor();
  assert.equal(await a.guestId(), guestA, 'reload keeps the guest');
  // A phone opens the test with the board as one row; open it to count the questions.
  if (await a.byId('panel-show').count()) await a.byId('panel-show').click();
  const count = await a.page.locator('[data-testid^="question-jump-"]').count();
  let typed = 0;
  for (let position = 0; position < count; position += 1) {
    if (position) await a.byId('question-next').click();
    if (await answerByNote(a)) typed += 1;
  }
  await a.byId('submit-open').click();
  await a.byId('submit-confirm').click();
  await a.byId('result').waitFor({ timeout: 30_000 });
  assert.equal((await a.byId('result-score').innerText()).replace(/\s+/g, ''), `${count}/${count}`);
  assert.match(await a.byId('demo-notice').innerText(), /không liên kết với Đại học Bách khoa Hà Nội/);
  await a.snap(`${label}-result`);

  // A second browser is a different guest and cannot see the first guest's attempts.
  const b = await visitor(browser, viewport);
  await b.page.goto(`${origin}/student/`);
  await b.byId('home').waitFor();
  assert.equal(await b.guestId(), null, 'a second browser starts without a guest');

  // The full test through the headline card: the click starts this browser's guest and opens the full test; three
  // sections, return to Mathematics, binary counts.
  await b.byId('full-test-start').click();
  await b.byId('simulation-home').waitFor();
  const guestB = await b.guestId();
  assert.ok(guestB, 'the full-test card started a guest');
  assert.notEqual(guestB, guestA, 'a second browser gets a different guest');
  const attempts = await b.page.evaluate(async () => (await (await fetch('/api/v1/attempts?limit=100', { credentials: 'same-origin' })).json()).items.length);
  assert.equal(attempts, 0, 'the second guest sees no attempts of the first');
  await b.byId('simulation-create').click();
  await b.byId('demo-start').click();
  await b.page.locator('#question-title').waitFor();
  await noSiteHeader(b.page, 'a full test in progress has no site header');
  const plan = [['math', 3, 40], ['reading', 2, 20], ['science', 1, 40]];
  for (const [section, answers] of plan) {
    if (section !== 'math') {
      await b.byId(`section-${section}`).click();
      await b.page.waitForFunction((id) => document.querySelector(`[data-testid="section-${id}"]`)?.getAttribute('aria-selected') === 'true', section);
    }
    for (let position = 0; position < answers; position += 1) {
      if (position) await b.byId('question-next').click();
      await answerByNote(b);
    }
  }
  await b.byId('section-math').click();
  await b.snap(`${label}-simulation`);
  await b.byId('submit-open').click();
  await b.byId('submit-confirm').click();
  await b.byId('result').waitFor({ timeout: 30_000 });
  assert.equal((await b.byId('result-score').innerText()).replace(/\s+/g, ''), '6/100');
  for (const [section, answers, total] of plan) {
    assert.match(await b.byId(`result-${section}`).innerText(), new RegExp(`${answers}/${total}$`));
  }
  await b.byId('review').waitFor();
  await b.byId('footer-feedback').click();
  await b.byId('general-feedback-modal').waitFor();
  await b.byId('general-choice-MOBILE_UX').click();
  await b.byId('general-feedback-submit').click();
  await b.byId('general-feedback-success').waitFor();
  await b.byId('general-feedback-modal').locator('button:has-text("Đóng")').first().click();

  // The returning guest's home: the four cards for the same guest, its catalog read without an error. The page is
  // checked once the network is idle, so a failed catalog read has shown its message by then.
  const catalogRead = b.page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v4/catalog');
  await b.page.goto(`${origin}/student/`, { waitUntil: 'networkidle' });
  await b.byId('home').waitFor();
  assert.equal((await catalogRead).status(), 200, 'the returning guest\'s home reads the catalog');
  assert.deepEqual(await deckOf(b.page), { sections: 3, starts: SECTION_STARTS, fullTest: 1 }, 'a returning guest\'s home shows the four cards');
  assert.equal(await b.guestId(), guestB, 'the returning guest keeps its guest');
  assert.equal(await b.page.locator('[role="alert"], [data-testid="home-message"]').count(), 0, 'a returning guest\'s home shows no error and no notice');

  // About page from the footer; unknown query values fall back to the section tests; the root is closed.
  await b.byId('about-link').click();
  await b.byId('about').waitFor();
  assert.match(await b.byId('about').innerText(), /không liên kết với Đại học Bách khoa Hà Nội \(HUST\)/);
  await b.snap(`${label}-about`);
  const unknown = await b.page.goto(`${origin}/student/?mode=nope&page=nope`);
  assert.equal(unknown?.status(), 200);
  await b.byId('catalog').waitFor();
  await b.page.locator('[data-testid="catalog-item"]').first().waitFor();
  assert.deepEqual(await deckOf(b.page), { sections: 3, starts: SECTION_STARTS, fullTest: 0 }, 'an unknown mode opens "Thi từng phần"');
  assert.equal((await b.page.request.get(`${origin}/student/does-not-exist`)).status(), 404, 'unknown paths are 404; the app routes by query only');
  assert.equal((await b.page.request.get(`${origin}/`)).status(), 404, 'the root of the public server is 404');
  const waitingRoom = await b.page.request.get(`${origin}/waiting-room.html`);
  assert.equal(waitingRoom.status(), 200, 'static waiting room is reachable in public mode');
  assert.match(await waitingRoom.text(), /Hệ thống đang có nhiều thí sinh truy cập cùng lúc/);
  // The waiting room draws its sleeping pixel cat without a script error (the problems list below stays empty).
  await b.page.goto(`${origin}/waiting-room.html`);
  assert.ok(await b.page.locator('#cat').evaluate((canvas) => canvas.getContext('2d').getImageData(0, 0, 32, 20).data
    .some((value, index) => index % 4 === 3 && value > 0)), 'the waiting room draws the cat');
  await b.snap(`${label}-waiting-room`);

  assert.deepEqual([...a.problems, ...b.problems], []);
  report.checks.push(`${label}: home with four cards, intro, notice and "Quản trị"; "Thi từng phần" with three cards; the Math card starts the guest, reload keeps it and resumes, second browser isolated, section practice ${count}/${count} (${typed} typed or matched), full test 6/100 via the headline card with no site header while in progress, the returning guest's home with the four cards, the same guest and no error, About page, root 404`);
  await Promise.all([a.context.close(), b.context.close()]);
}

/** The owner reaches the admin page from the "Quản trị" button and signs in; the public page only shows the Bank. */
async function adminViewOnly(browser, viewport, label) {
  const admin = await visitor(browser, viewport);
  await admin.page.goto(`${origin}/student/`);
  await admin.byId('home').waitFor();
  await admin.byId('admin-link').click();
  await admin.byId('admin-login').waitFor();
  assert.equal(new URL(admin.page.url()).search, '?page=admin', 'the "Quản trị" button opens the admin page');
  assert.equal(await admin.byId('admin-link').getAttribute('aria-current'), 'page', 'the "Quản trị" button is marked current there');
  assert.match(await admin.byId('admin-login-note').innerText(), /chỉ xem/, 'Admin UI defaults to Vietnamese');
  await admin.byId('admin-lang-toggle').click();
  assert.match(await admin.byId('admin-login-note').innerText(), /view-only/, 'Language toggle switches Admin UI to English');
  assert.equal(await admin.guestId(), null, 'the admin page starts no student guest');
  await admin.snap(`${label}-admin-sign-in`);
  await admin.byId('admin-username').fill('AdminBao');
  await admin.byId('admin-password').fill(ADMIN_CHECK_PASSWORD);
  await admin.byId('admin-submit').click();
  await admin.byId('admin-workspace').waitFor();
  await admin.page.locator('[data-testid="admin-question-item"]').first().waitFor();
  assert.match(await admin.byId('admin-overview').innerText(), /view only \(public site\)/);
  assert.deepEqual(await admin.page.locator('[data-testid^="admin-tab-"]').evaluateAll((tabs) => tabs.map((tab) => tab.dataset.testid)),
    ['admin-tab-questions'], 'the public admin page shows the Bank only');
  assert.equal(await admin.byId('admin-refresh').count(), 0, 'the public admin page cannot re-read the Bank');
  const items = await admin.page.locator('[data-testid="admin-question-item"]').count();
  assert.equal(await admin.page.locator('[data-testid="admin-question-item"] [data-testid="admin-difficulty"]').count(), items,
    'every listed question shows its difficulty');
  await admin.byId('admin-question-item').click();
  await admin.page.locator('[data-testid="admin-answer"] [data-correct="true"]').first().waitFor();
  assert.equal(await admin.byId('admin-detail-difficulty').locator('[data-testid="admin-difficulty"]').count(), 1, 'the open question shows its difficulty');
  assert.equal(await admin.byId('admin-question-actions').count(), 0, 'nothing can be changed on the public site');
  // The writable admin page's views answer 404 here, even with the admin session.
  const statuses = await admin.page.evaluate(() => Promise.all(['coverage', 'ai/sessions'].map(async (route) =>
    (await fetch(`/local/admin/${route}`, { credentials: 'same-origin', cache: 'no-store' })).status)));
  assert.deepEqual(statuses, [404, 404], 'coverage and the AI studio do not exist on the public site');
  await admin.snap(`${label}-admin-view-only`);
  await admin.byId('admin-logout').click();
  await admin.byId('admin-login').waitFor();
  assert.deepEqual(admin.problems, []);
  report.checks.push(`${label}: the "Quản trị" button leads to the admin sign-in; AdminBao signs in view-only (one tab, difficulty on every row, answer key shown, no actions, coverage and studio 404) and signs out`);
  await admin.context.close();
}

await mkdir(artifacts, { recursive: true });
const certDirectory = await mkdtemp(path.join(os.tmpdir(), 'tsa-public-proxy-'));
let launcher;
let proxy;
let browser;
let log = '';
try {
  launcher = spawn(process.execPath, ['scripts/start-uni-demo.mjs', '--rehearsal'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DEMO_PUBLIC: 'true', DEMO_PUBLIC_ORIGIN: origin, DEMO_GUEST_POOL: '20', DEMO_UNI_PORT: upstreamPort,
      DEMO_ADMIN_PASSWORD: ADMIN_CHECK_PASSWORD } });
  for (const stream of [launcher.stdout, launcher.stderr]) stream.on('data', (chunk) => { log += chunk; });
  for (let waited = 0; waited < 180_000 && !log.includes('{"event":"ready"'); waited += 100) {
    if (launcher.exitCode !== null) throw new Error(`Public demo exited before it was ready:\n${log}`);
    await delay(100);
  }
  assert.ok(log.includes('{"event":"ready"'), `Public demo did not become ready:\n${log}`);
  proxy = await startTlsProxy(certDirectory);
  browser = await chromium.launch({ executablePath: process.env.STUDENT_BROWSER ?? '/snap/bin/chromium' });
  await journey(browser, { width: 1280, height: 800 }, 'desktop-1280');
  await journey(browser, { width: 768, height: 1024 }, 'tablet-768');
  await journey(browser, { width: 360, height: 740 }, 'phone-360');
  await adminViewOnly(browser, { width: 1280, height: 800 }, 'desktop-1280');
  console.log(JSON.stringify({ status: 'PASS', ...report }, null, 2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  proxy?.close();
  await stop(launcher);
  await rm(certDirectory, { recursive: true, force: true });
}
