// Browser journeys for the React student app (apps/candidate-web) against a disposable rehearsal demo.
// Usage: npm run test:student-web:browser   (STUDENT_BROWSER overrides the Chromium executable)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(ROOT, 'apps/candidate-web/package.json'))('playwright-core');
const port = process.env.STUDENT_WEB_VERIFY_PORT ?? '4182';
const origin = `http://127.0.0.1:${port}`;
const artifacts = path.join(ROOT, 'tmp', 'student-web-browser');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { checks: [], screenshots: [] };
// Typed and drag-and-drop answers given across all journeys of the mixed tests.
const typedAnswers = { numeric: 0, cloze: 0, matching: 0 };

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGINT');
  const done = await Promise.race([once(child, 'close').then(() => true), delay(20_000).then(() => false)]);
  if (!done) { child.kill('SIGKILL'); await once(child, 'close'); }
}

/** Lets finite animations and transitions end (cards rise in, buttons fade) so a screenshot shows the settled page. */
const settle = (page) => page.evaluate(() => Promise.race([
  Promise.all(document.getAnimations()
    .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
    .map((animation) => animation.finished.then(() => null, () => null))),
  new Promise((resolve) => setTimeout(resolve, 3_000)),
]).then(() => true));

async function journeyPage(browser, viewport, base = origin) {
  const page = await browser.newPage({ viewport });
  const problems = [];
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && /content security policy/i.test(message.text())) problems.push(message.text());
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== base) problems.push(`third-party request: ${url.origin}`);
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
  return { page, problems, byId, snap };
}

/** Check visible text (outside screen-reader MathML annotations) and aria-label attributes for unrendered TeX. */
async function assertReadableMath(page, rootSelector, { requireRenderedMath = false } = {}) {
  const findings = await page.evaluate(({ selector }) => {
    const visibleText = (node) => {
      const clone = node.cloneNode(true);
      clone.querySelectorAll('.katex-mathml').forEach((el) => el.remove());
      return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
    };
    const elements = [...document.querySelectorAll(selector)];
    const leaks = [];
    let rendered = 0;
    let emptyMath = 0;
    for (const el of elements) {
      const text = visibleText(el);
      const aria = el.getAttribute('aria-label');
      if (/\$|\\[a-zA-Z]/.test(text) || (aria && /\$|\\[a-zA-Z]/.test(aria))) leaks.push({ text, aria });
      for (const math of el.querySelectorAll('.content-math')) {
        if (math.querySelector('.katex-html')) rendered += 1;
        else emptyMath += 1;
      }
    }
    return { count: elements.length, leaks, rendered, emptyMath };
  }, { selector: rootSelector });
  assert.ok(findings.count > 0, `expected elements for ${rootSelector}`);
  assert.deepEqual(findings.leaks, [], `no raw $ or backslash command in visible text or aria-label of ${rootSelector}`);
  assert.equal(findings.emptyMath, 0, `every formula in ${rootSelector} rendered with KaTeX`);
  if (requireRenderedMath) assert.ok(findings.rendered > 0, `expected at least one rendered formula in ${rootSelector}`);
}

/**
 * Rehearsal questions name their key in the text ("nêu nhãn B", "nêu số 2.5"); answer it so grading is predictable.
 * The mixed tests draw numeric questions too: those are typed and saved with the Save button.
 */
async function answerByNote(page, byId, keyboard = false) {
  const text = await page.locator('#question-title').innerText();
  const number = /nêu số (\S+?)\.(?:\s|$)/u.exec(text)?.[1];
  if (number) {
    assert.equal(keyboard, false, 'keyboard checks use a choice question');
    await assertReadableMath(page, 'label[for^="numeric-"], [data-testid="numeric-answer-input"]');
    const field = byId('numeric-answer-input');
    await field.fill(number.replace('.', ','));
    typedAnswers.numeric += 1;
    await byId('answer-save').click();
    await page.waitForFunction(() => /^Đã lưu/.test(document.querySelector('[data-testid="save-status"]')?.textContent ?? ''), null, { timeout: 10_000 });
    return field;
  }
  const word = /nêu từ cần điền: «([^»]+)»/u.exec(text)?.[1];
  const pairs = [...text.matchAll(/([AB]) với Mục (\d)/gu)];
  if (word || pairs.length) {
    assert.equal(keyboard, false, 'keyboard checks use a choice question');
    if (word) {
      await assertReadableMath(page, '[data-testid="cloze-response-control"] label, [data-testid^="cloze-answer-"]');
      await byId('cloze-answer-tu').fill(word);
      typedAnswers.cloze += 1;
    } else {
      await assertReadableMath(page, '[data-testid^="matching-row-"]', { requireRenderedMath: true });
      await assertReadableMath(page, '[data-testid^="matching-card-"]', { requireRenderedMath: true });
      await assertReadableMath(page, '[data-testid^="matching-answer-"] option');
      if (typedAnswers.matching === 0) {
        // Also exercise the tap-card-then-row interaction before dragging all pairs.
        const [, firstRow, firstTarget] = pairs[0];
        await byId(`matching-card-m${firstTarget}`).click();
        await assertReadableMath(page, `[data-testid="matching-drop-${firstRow.toLowerCase()}"]`);
        await byId(`matching-drop-${firstRow.toLowerCase()}`).click();
        await assertReadableMath(page, `[data-testid="matching-drop-${firstRow.toLowerCase()}"]`, { requireRenderedMath: true });
        await byId(`matching-drop-${firstRow.toLowerCase()}`).click();
      }
      // Drag each card onto its row, as a student does with a mouse.
      for (const [, row, target] of pairs) await byId(`matching-card-m${target}`).dragTo(byId(`matching-drop-${row.toLowerCase()}`));
      await assertReadableMath(page, '[data-testid^="matching-drop-"]', { requireRenderedMath: true });
      typedAnswers.matching += 1;
    }
    await byId('answer-save').click();
    await page.waitForFunction(() => /^Đã lưu/.test(document.querySelector('[data-testid="save-status"]')?.textContent ?? ''), null, { timeout: 10_000 })
      .catch(async (error) => {
        const state = await page.evaluate(() => ({ status: document.querySelector('[data-testid="save-status"]')?.textContent ?? null,
          invalid: document.querySelector('[data-testid="answer-invalid"]')?.textContent ?? null,
          notice: [...document.querySelectorAll('[role="alert"],[role="status"]')].map((node) => node.textContent).join(' | '),
          save: document.querySelector('[data-testid="answer-save"]')?.disabled ?? null }));
        throw new Error(`${word ? 'cloze' : 'matching'} answer was not saved: ${JSON.stringify(state)}`, { cause: error });
      });
    return byId('answer-save');
  }
  const option = /nhãn ([A-D])/.exec(text)?.[1]?.toLowerCase();
  assert.ok(option, 'rehearsal question names its label');
  const input = byId(`option-${option}`);
  if (keyboard) {
    await input.focus();
    await page.keyboard.press('Space');
  } else {
    await page.locator(`label:has(input[data-testid="option-${option}"])`).click();
  }
  await page.waitForFunction(() => /^Đã lưu/.test(document.querySelector('[data-testid="save-status"]')?.textContent ?? ''), null, { timeout: 10_000 });
  assert.ok(await input.isChecked(), 'the saved option is checked');
  return input;
}

/** Keyboard checks need a choice question; move forward past typed ones. Returns how many questions were skipped. */
async function toChoiceQuestion(page, byId) {
  for (let skipped = 0; skipped < 40; skipped += 1) {
    if (await byId('option-list').count()) return skipped;
    const before = await page.locator('#question-title').innerText();
    await byId('question-next').click();
    await page.waitForFunction((title) => document.querySelector('#question-title')?.innerText !== title, before);
  }
  throw new Error('no choice question in this section');
}

// The local demo starts one-click guests like the public one: a card click starts this browser's guest (each journey
// page is its own browser context). The session endpoint answers a principal only once a guest exists.
const guestOf = (page) => page.evaluate(async () =>
  (await (await fetch('/local-auth/session', { credentials: 'same-origin', cache: 'no-store' })).json()).principal?.userId ?? null);

// The site header (brand, the two mode links, the "Quản trị" button) and the footer. A test in progress hides them all.
const CHROME_SHOWN = { brand: 1, modes: 2, admin: 1, footer: 1 };
const CHROME_HIDDEN = { brand: 0, modes: 0, admin: 0, footer: 0 };
async function expectChrome(page, expected, message) {
  const read = () => page.evaluate(() => ({
    brand: document.querySelectorAll('header a[href="/student/"]').length,
    modes: document.querySelectorAll('[data-testid^="mode-"]').length,
    admin: document.querySelectorAll('[data-testid="admin-link"]').length,
    footer: document.querySelectorAll('[data-testid="about-link"]').length,
  }));
  // The header follows the test's state in the next render; give it two seconds, then compare.
  for (let waited = 0; waited < 2_000 && JSON.stringify(await read()) !== JSON.stringify(expected); waited += 50) await delay(50);
  assert.deepEqual(await read(), expected, message);
}

/** The deck of a card page: its section card buttons and whether it has the full-test card. */
async function deckOf(page) {
  return {
    sections: await page.locator('[data-testid="catalog-item"]').count(),
    starts: await page.locator('[data-testid^="start-"]').evaluateAll((items) => items.map((item) => item.dataset.testid)),
    fullTest: await page.locator('[data-testid="full-test-card"]').count(),
  };
}

async function assertSubmitFits(button) {
  const lines = await button.evaluate((element) => {
    const label = document.createRange();
    label.selectNodeContents(element);
    return label.getClientRects().length;
  });
  assert.equal(lines, 1, 'the submit label fits on one line');
}

async function assertTapTargets(page) {
  // Measured once the cards have risen in: mid-animation, their fractional offsets read 44 px as 43.99997 px.
  await settle(page);
  const undersized = await page.locator('button:visible, header a:visible').evaluateAll((elements) =>
    elements.flatMap((element) => {
      const { width, height } = element.getBoundingClientRect();
      return width < 44 || height < 44 ? [{ label: element.textContent.trim(), width, height }] : [];
    }));
  assert.deepEqual(undersized, [], 'visible buttons and header links have 44 × 44 px targets');
}

/**
 * A section test from its card. Both card pages are checked: the home (four cards: Math, Reading, Science and the full
 * test) and "Thi từng phần" (the three section cards only). The Math card of `entry` starts the test. With `returning`,
 * the guest comes back to the home after the finished test and clicks its cards while signed in.
 */
async function sectionPractice(browser, viewport, label, layoutOnly = false, entry = 'home', returning = false) {
  const { page, problems, byId, snap } = await journeyPage(browser, viewport);
  const SECTION_STARTS = ['start-MATH', 'start-READING', 'start-SCIENCE'];
  for (const name of entry === 'home' ? ['practice', 'home'] : ['home', 'practice']) {
    await page.goto(name === 'home' ? `${origin}/student/` : `${origin}/student/?mode=practice`);
    await byId(name === 'home' ? 'home' : 'catalog').waitFor();
    await page.locator('[data-testid="catalog-item"]').first().waitFor();
    assert.deepEqual(await deckOf(page), { sections: 3, starts: SECTION_STARTS, fullTest: name === 'home' ? 1 : 0 },
      name === 'home' ? 'the home shows the three section cards and the full-test card'
        : '"Thi từng phần" shows exactly the three section cards and no full-test card');
    if (name === 'home') {
      assert.equal(await byId('full-test-start').getAttribute('href'), '/student/?mode=simulation', 'the full-test card opens the full test');
      assert.equal(await byId('mode-practice').getAttribute('aria-current'), null, 'the home is not "Thi từng phần"');
    } else {
      assert.equal(await byId('mode-practice').getAttribute('aria-current'), 'page', '"Thi từng phần" is marked current');
    }
    await expectChrome(page, CHROME_SHOWN, `the ${name} page has the site header (with "Quản trị") and footer`);
    assert.match(await byId('demo-notice').innerText(), /không liên kết với Đại học Bách khoa Hà Nội \(HUST\)/);
    assert.match(await byId('demo-notice').innerText(), /DIỄN TẬP · NỘI DUNG TỔNG HỢP/);
    await assertTapTargets(page);
    await snap(`${label}-${name === 'home' ? 'home' : 'practice-page'}`);
  }
  assert.equal(await page.locator('[data-testid^="mode-"]').count(), 2, 'only section tests and the full test are offered');
  assert.equal(await guestOf(page), null, 'opening the card pages starts no guest');
  if (viewport.width < 640) {
    // The compact deck can place Math above the viewport midpoint. Still exercise a real scroll before entry.
    await byId('start-MATH').evaluate((button) => button.scrollIntoView({ block: 'start' }));
    assert.ok(await page.evaluate(() => window.scrollY > 0), 'the phone card page scrolls to its Math card');
  }
  await byId('start-MATH').click();
  await byId('attempt-workspace').waitFor();
  const guest = await guestOf(page);
  assert.ok(guest, 'the Math card started this browser\'s guest and opened the test');
  await expectChrome(page, CHROME_HIDDEN, 'a section test in progress has no site header or footer');
  await assertSubmitFits(byId('submit-open'));
  await assertTapTargets(page);
  if (viewport.width < 640) {
    assert.equal(await page.evaluate(() => window.scrollY), 0, 'practice opens at the top of the question');
    const title = await page.locator('#question-title').boundingBox();
    assert.ok(title && title.y >= 0 && title.y + title.height <= viewport.height, 'the first question is on screen');
  }
  await snap(`${label}-practice-first`);
  const skipped = await toChoiceQuestion(page, byId);
  await byId('flag-toggle').focus();
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => document.activeElement?.matches('[data-testid="option-list"] input[type="radio"]')),
    'Tab moves from the flag control to the answers');
  const savedOption = await answerByNote(page, byId, true);
  assert.ok(await savedOption.evaluate((option) => option === document.activeElement),
    'the practice answer keeps keyboard focus after saving');
  if (viewport.width < 1024) {
    // Under 1024 px the board sits below the question; hidden, it shrinks to one row with a "Hiện" button. Under 640 px it
    // starts that way, so the question comes first.
    if (viewport.width < 640) assert.equal(await byId('panel-hide').count(), 0, 'a phone opens the test with the board as one row');
    else await byId('panel-hide').click();
    await byId('panel-hidden').waitFor();
    assert.equal(await byId('question-grid').count(), 0, 'the hidden board shows no question grid');
    assert.match(await byId('panel-hidden').innerText(), /Bảng câu hỏi · Đã làm 1\/40[\s\S]*Hiện/,
      'the hidden board keeps one row with the answered count and a show button');
    await snap(`${label}-practice-board-hidden`);
    // The choice is remembered by this browser: the test resumes after a reload with the board still hidden.
    await page.reload();
    await byId('panel-hidden').waitFor();
    assert.equal(await byId('question-grid').count(), 0, 'the board stays hidden after a reload');
    await byId('panel-show').click();
    await byId('question-grid').waitFor();
    assert.equal(await byId('panel-hidden').count(), 0, '"Hiện" brings the board back');
    // Reload persists the exact slotId in AttemptScreen too (no longer jumps back to question 1).
    assert.ok(await byId(`question-jump-${skipped + 1}`).evaluate((button) => button.getAttribute('aria-current') === 'step'),
      'reload preserved the current question in the section test');
  }
  if (layoutOnly) {
    // Also exercise 2-tap in-exam feedback without disturbing a dirty input, plus board filter pills.
    await byId('flag-toggle').click();
    await byId('board-filter-flagged').click();
    assert.equal(await page.locator('[data-testid^="question-jump-"]').count(), 1, 'board filter Đánh dấu shows only flagged question');
    await byId('board-filter-all').click();
    await byId('question-feedback-btn').click();
    await byId('question-feedback-popover').waitFor();
    await byId('feedback-choice-UNCLEAR_PROMPT').click();
    await byId('question-feedback-submit').click();
    await byId('question-feedback-toast').waitFor();
    assert.match(await byId('question-feedback-btn').innerText(), /Đã báo lỗi/);
    assert.deepEqual(problems, []);
    await page.close();
    return;
  }
  const count = await page.locator('[data-testid^="question-jump-"]').count();
  assert.equal(count, 40, 'the Math section test has the real length');
  if (viewport.width >= 1024) {
    const grid = page.locator('aside[aria-label="Bảng câu hỏi"]');
    const area = page.locator('main.question-oly-surface');
    const before = (await area.boundingBox()).width;
    // The board sits left of the question (eyes scan left to right, owner 2026-12-18).
    assert.ok((await grid.boundingBox()).x + 1 < (await area.boundingBox()).x, 'the board is on the left of the question');
    await byId('panel-toggle').click();
    assert.equal(await grid.isVisible(), false, 'hiding the grid removes it');
    assert.ok((await area.boundingBox()).width > before + 200, 'the question area takes the freed width');
    await byId('panel-toggle').click();
    assert.equal(await grid.isVisible(), true, 'the grid comes back');
    // The board's own "Ẩn" button hides it; a slim tab on the left edge brings it back. All three controls share one choice.
    await byId('panel-hide').click();
    assert.equal(await grid.isVisible(), false, 'the board hides from its own button');
    assert.ok((await area.boundingBox()).width > before + 200, 'the question takes the board\'s width');
    assert.match(await byId('panel-toggle').innerText(), /Hiện bảng câu hỏi/, 'the top-bar toggle follows the board\'s button');
    const tab = await byId('panel-show').boundingBox();
    assert.ok(tab && tab.width <= 48 && tab.x <= 1, 'the show tab is a slim tab on the left edge');
    await snap(`${label}-practice-board-hidden`);
    await byId('panel-show').click();
    assert.equal(await grid.isVisible(), true, 'the tab brings the board back');
    assert.ok(Math.abs((await area.boundingBox()).width - before) <= 1, 'the question returns to its width beside the board');
    assert.match(await byId('panel-toggle').innerText(), /Ẩn bảng câu hỏi/, 'the top-bar toggle shows the board as open');
  }
  if (!layoutOnly && skipped > 0) {
    // Exercise 2-tap in-exam feedback while an unsaved draft is typed into a numeric/cloze control.
    await byId('question-jump-1').click();
    const numericInput = byId('numeric-answer-input');
    if (await numericInput.count()) {
      await numericInput.fill('99,5');
      await byId('question-feedback-btn').click();
      await byId('question-feedback-popover').waitFor();
      await byId('feedback-choice-BROKEN_FORMULA').click();
      await byId('question-feedback-submit').click();
      await byId('question-feedback-toast').waitFor();
      assert.equal(await numericInput.inputValue(), '99,5', 'in-exam feedback preserves unsaved typed input');
      await numericInput.fill('');
    }
    await byId(`question-jump-${skipped + 1}`).click();
  }
  for (let position = skipped + 1; position < count; position += 1) {
    await byId('question-next').click();
    await answerByNote(page, byId);
  }
  // Go back for the typed questions skipped before the keyboard check.
  for (let position = count - 1; position >= 0; position -= 1) {
    if (position < skipped) await answerByNote(page, byId);
    if (position > 0) await byId('question-previous').click();
  }
  await snap(`${label}-question`);
  await byId('submit-open').click();
  await byId('submit-cancel').click();
  await byId('submit-open').click();
  await byId('submit-confirm').click();
  await byId('result').waitFor({ timeout: 30_000 });
  assert.equal((await byId('result-score').innerText()).replace(/\s+/g, ''), `${count}/${count}`, 'every question graded correct');
  assert.match(await byId('demo-notice').innerText(), /không liên kết với Đại học Bách khoa Hà Nội/);
  await byId('review-open').click();
  await byId('review').waitFor();
  await assertTapTargets(page);
  await snap(`${label}-review`);
  await page.locator('[data-testid="review"] button:has-text("Tất cả")').click();
  await assertReadableMath(page, '[data-testid^="review-item-"]', { requireRenderedMath: true });
  if (returning) {
    // The signed-in home of a returning guest: the same four cards. The full-test card is then a plain link, and the
    // Reading card opens its test for this guest. The full test comes first: an open Reading test would resume instead.
    await page.goto(`${origin}/student/`);
    await byId('logout').waitFor();
    await page.locator('[data-testid="catalog-item"]').first().waitFor();
    assert.deepEqual(await deckOf(page), { sections: 3, starts: SECTION_STARTS, fullTest: 1 },
      'a returning guest\'s home shows the three section cards and the full-test card');
    await byId('full-test-start').click();
    await byId('simulation-home').waitFor();
    assert.equal(await guestOf(page), guest, 'the full-test card of a signed-in home opens the full test for the same guest');
    await page.goto(`${origin}/student/`);
    await byId('logout').waitFor();
    await byId('start-READING').click();
    await byId('attempt-workspace').waitFor();
    assert.match(await page.locator('[data-testid="attempt-workspace"] header').first().innerText(), /Đọc hiểu[\s\S]*Đã làm 0\/20/,
      'the Reading card of a signed-in home opens the 20-question Reading test');
    assert.equal(await guestOf(page), guest, 'the Reading card keeps the same guest');
  }
  assert.deepEqual(problems, []);
  report.checks.push(`${label}: section practice from the ${entry === 'home' ? 'home' : '"Thi từng phần"'} Math card (guest created by the click; no site header during the test; board hidden and shown) answered ${count}/${count} correct, released review shown`
    + (returning ? '; back on the home the signed-in guest sees the four cards, and the full-test card (full-test home) and the Reading card (the 20-question Reading test) keep the same guest' : ''));
  await page.close();
}

async function fullSimulation(browser, viewport, label, layoutOnly = false) {
  const { page, problems, byId, snap } = await journeyPage(browser, viewport);
  await page.goto(`${origin}/student/?mode=simulation`);
  // A new visitor gets the full-test gate: its card starts this browser's guest and opens the full test.
  await byId('simulation-gate').waitFor();
  await expectChrome(page, CHROME_SHOWN, 'the full-test gate has the site header and footer');
  assert.equal(await guestOf(page), null, 'opening the full-test page starts no guest');
  await assertTapTargets(page);
  await snap(`${label}-simulation-gate`);
  await byId('full-test-start').click();
  await byId('simulation-home').waitFor();
  assert.ok(await guestOf(page), 'the full-test card started this browser\'s guest');
  await expectChrome(page, CHROME_SHOWN, 'the full-test home has the site header and footer');
  // The fullest site header: brand, both mode links, "Quản trị" and "Đăng xuất" (signed in), at every width.
  await assertTapTargets(page);
  await snap(`${label}-simulation-home`);
  await byId('simulation-create').click();
  await byId('demo-start').waitFor();
  await expectChrome(page, CHROME_SHOWN, 'the reserved full test still shows the site header');
  await byId('demo-start').click();
  await page.locator('#question-title').waitFor();
  await expectChrome(page, CHROME_HIDDEN, 'a full test in progress has no site header (no brand, mode links or "Quản trị") and no footer');
  await assertSubmitFits(byId('submit-open'));
  await assertTapTargets(page);
  for (const [section, name, status] of [
    ['math', 'Tư duy Toán học', 'Đang tính giờ'],
    ['reading', 'Tư duy Đọc hiểu', 'Chưa mở'],
    ['science', 'Tư duy Khoa học', 'Chưa mở'],
  ]) {
    const clock = byId(`section-${section}`);
    assert.match(await clock.innerText(), new RegExp(`${name}\\s+\\d{2}:\\d{2}\\s+${status}`));
    assert.ok(await clock.locator('span').evaluateAll((parts) =>
      parts.every((part) => part.scrollWidth <= part.clientWidth)), `${section} clock text fits its tab`);
  }
  await snap(`${label}-simulation-first`);
  const skippedTyped = await toChoiceQuestion(page, byId);
  const savedOption = await answerByNote(page, byId, true);
  assert.ok(await savedOption.evaluate((option) => option === document.activeElement),
    'the simulation answer keeps keyboard focus after saving');
  // Focus moves on to the question board: first its "Ẩn" button, then its current step (or its first question button
  // when typed questions were skipped).
  const focusAfterTab = async (selector) => {
    await page.keyboard.press('Tab');
    return page.evaluate((wanted) => ({ matches: Boolean(document.activeElement?.matches(wanted)),
      element: `${document.activeElement?.tagName}[${document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.getAttribute('aria-label') ?? ''}]` }), selector);
  };
  if (viewport.width < 640) {
    // A phone starts with the board as one row: Tab reaches its "Hiện" button, which opens the board and moves focus to "Ẩn".
    const toShow = await focusAfterTab('[data-testid="panel-show"]');
    assert.ok(toShow.matches, `Tab continues from the saved answer to the board's show button (focus on ${toShow.element})`);
    await page.keyboard.press('Enter');
    assert.ok(await page.evaluate(() => document.activeElement?.matches('aside [data-testid="panel-hide"]')), 'opening the board moves focus to its hide button');
  } else {
    const toHide = await focusAfterTab('aside [data-testid="panel-hide"]');
    assert.ok(toHide.matches, `Tab continues from the saved answer to the board's hide button (focus on ${toHide.element})`);
  }
  const nextStop = skippedTyped ? 'aside ol li:first-child > button' : 'aside ol button[aria-current="step"]';
  const focused = await focusAfterTab(nextStop);
  assert.ok(focused.matches, `Tab continues from the hide button into the question grid (focus on ${focused.element}, skipped ${skippedTyped})`);
  if (layoutOnly) {
    await byId('section-reading').click();
    await page.waitForFunction(() => /Đang tính giờ/.test(document.querySelector('[data-testid="section-reading"]')?.textContent ?? ''));
    assert.match(await byId('section-math').innerText(), /Tạm dừng/);
    await snap(`${label}-simulation-paused-clock`);
    assert.deepEqual(problems, []);
    await page.close();
    return;
  }
  const plan = [['math', 3, 40], ['reading', 2, 20], ['science', 1, 40]];
  for (const [section, answers] of plan) {
    if (section !== 'math') {
      await byId(`section-${section}`).click();
      await page.waitForFunction((id) => document.querySelector(`[data-testid="section-${id}"]`)?.getAttribute('aria-selected') === 'true', section);
    }
    for (let position = section === 'math' ? 1 : 0; position < answers; position += 1) {
      if (position) await byId('question-next').click();
      await answerByNote(page, byId);
    }
  }
  await byId('section-math').click();
  await page.waitForFunction(() => /Đang tính giờ/.test(document.querySelector('[data-testid="section-math"]')?.textContent ?? ''));
  await snap(`${label}-simulation`);
  if (viewport.width >= 1024) {
    // The full test's board has the same controls as a section test's: "Ẩn" on the board, the tab on the left edge.
    const board = page.locator('aside[aria-label="Bảng câu hỏi của phần"]');
    const area = page.locator('main.question-oly-surface');
    const before = (await area.boundingBox()).width;
    assert.ok((await board.boundingBox()).x + 1 < (await area.boundingBox()).x, 'the full test\'s board is on the left');
    await byId('panel-hide').click();
    assert.equal(await board.isVisible(), false, 'the full test\'s board hides from its own button');
    assert.ok((await area.boundingBox()).width > before + 200, 'the full test\'s question takes the board\'s width');
    await snap(`${label}-simulation-board-hidden`);
    await byId('panel-show').click();
    assert.equal(await board.isVisible(), true, 'the tab brings the full test\'s board back');
  }
  await byId('submit-open').click();
  await byId('submit-confirm').click();
  await byId('result').waitFor({ timeout: 30_000 });
  assert.equal((await byId('result-score').innerText()).replace(/\s+/g, ''), '6/100');
  for (const [section, answers, total] of plan) {
    assert.match(await byId(`result-${section}`).innerText(), new RegExp(`${answers}/${total}$`));
  }
  // The result stays past the 2 s grading poll: a re-render once read the full-test home again and replaced the result.
  await delay(4_000);
  const shownLater = await page.evaluate(() => ['result', 'result-score', 'simulation-home', 'simulation-create']
    .map((id) => document.querySelector(`[data-testid="${id}"]`) !== null));
  assert.deepEqual(shownLater, [true, true, false, false], 'the full-test result is still shown 4 s later, not the full-test home');
  await expectChrome(page, CHROME_SHOWN, 'the full-test result has the site header and footer again');
  // All 100 full-simulation answers and explanations render post-grade via normalizeSimulationReview.
  await byId('review').waitFor();
  assert.ok(await byId('print-result').isVisible(), 'print / PDF button is visible on the simulation result');
  await byId('review-section-math').click();
  await byId('review-section-all').click();
  await byId('review-filter-all').click();
  await byId('review-item-1').waitFor();
  await assertReadableMath(page, '[data-testid^="review-item-"]', { requireRenderedMath: true });
  await snap(`${label}-simulation-result`);
  await byId('simulation-home-button').click();
  await byId('simulation-home').waitFor();
  await expectChrome(page, CHROME_SHOWN, 'the site header is back on the full-test home after the test');
  // Back on the home screen, browser-local practice history is visible and clearable in 1 click.
  await page.goto(`${origin}/student/`);
  await byId('local-history').waitFor();
  await byId('clear-local-history').click();
  assert.equal(await byId('local-history').count(), 0, '1-click clears local practice history');
  assert.deepEqual(problems, []);
  report.checks.push(`${label}: full simulation from the gate card (guest created by the click; the signed-in full-test home has 44 px targets and no horizontal scroll; no site header while in progress) returned to Mathematics with time left; 6/100 with 3/40, 2/20, 1/40, the result still shown 4 s later`);
  await page.close();
}

/** Start the rehearsal demo on this port and wait until it serves the built student app. */
async function startDemo(env = {}) {
  let log = '';
  const child = spawn(process.execPath, ['scripts/start-uni-demo.mjs', '--rehearsal'], {
    cwd: ROOT, env: { ...process.env, DEMO_UNI_PORT: port, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { log += chunk; });
  for (let waited = 0; waited < 180_000 && !log.includes('{"event":"ready"'); waited += 100) {
    if (child.exitCode !== null) throw new Error(`Demo exited before it was ready:\n${log}`);
    await delay(100);
  }
  if (!log.includes('{"event":"ready"')) { await stop(child); throw new Error(`Demo did not become ready:\n${log}`); }
  const index = await fetch(`${origin}/student/`);
  assert.equal(index.status, 200, 'student app is built (run npm run build:student)');
  return child;
}

/**
 * Pre-made papers on a demo that serves them. Every card offers "Đề soạn sẵn" beside "Đề ngẫu nhiên". The Reading paper
 * opens as a 20-question section test, is graded and can be taken again. The full-test card lists the full tests put
 * together from the papers; the chosen one is reserved, then the full-test page resumes, runs and lists it as pre-made.
 */
async function paperJourney(browser, viewport, label) {
  const { page, problems, byId, snap } = await journeyPage(browser, viewport);
  await page.goto(`${origin}/student/`);
  await byId('home').waitFor();
  await page.locator('[data-testid="catalog-item"]').first().waitFor();
  const choices = await page.locator('.magic-card__ctas').evaluateAll((groups) => groups.map((group) =>
    [...group.querySelectorAll('button, a')].map((control) => control.firstChild?.textContent?.trim())));
  assert.deepEqual(choices, Array.from({ length: 4 }, () => ['Đề soạn sẵn', 'Đề ngẫu nhiên']),
    'each of the four cards offers the pre-made test beside the random one');
  const wrapped = await page.locator('.magic-card__ctas .magic-card__cta').evaluateAll((controls) => controls.filter((control) => {
    const range = document.createRange();
    range.selectNodeContents(control.firstChild);
    return range.getClientRects().length > 1 || control.scrollWidth > control.clientWidth;
  }).length);
  assert.equal(wrapped, 0, 'each choice label fits its button on one line');
  await assertTapTargets(page);
  await snap(`${label}-papers-home`);

  await byId('papers-READING').click();
  await byId('paper-item').waitFor();
  assert.equal(await page.locator('[data-testid="paper-item"]').count(), 1, 'the Reading card lists the one published paper');
  assert.match(await byId('paper-item').innerText(), /Đề diễn tập A[\s\S]*20 câu · 30 phút · chưa làm/);
  assert.ok(await guestOf(page), 'the paper list started this browser\'s guest');
  await assertTapTargets(page);
  await snap(`${label}-papers-reading`);
  await byId('paper-start').click();
  await byId('attempt-workspace').waitFor();
  await expectChrome(page, CHROME_HIDDEN, 'a section paper in progress has no site header or footer');
  if (await byId('panel-show').count()) await byId('panel-show').click();
  await byId('question-grid').waitFor();
  assert.equal(await page.locator('[data-testid^="question-jump-"]').count(), 20, 'the Reading paper has its 20 questions');
  await snap(`${label}-papers-reading-test`);
  await byId('submit-open').click();
  await byId('submit-confirm').click();
  await byId('result-score').waitFor({ timeout: 30_000 });
  assert.equal((await byId('result-score').innerText()).replace(/\s+/g, ''), '0/20', 'the unanswered paper is graded');

  await page.goto(`${origin}/student/`);
  await byId('papers-READING').click();
  await byId('paper-item').waitFor();
  assert.match(await byId('paper-meta').innerText(), /đã làm 1 lần/, 'the list counts the attempt');
  assert.match(await byId('paper-start').innerText(), /^Làm lại đề này/, 'the paper can be taken again');
  await byId('paper-back').click();
  await byId('home').waitFor();

  await byId('full-test-paper').click();
  await byId('paper-item').waitFor();
  assert.equal(await page.locator('[data-testid="paper-item"]').count(), 1, 'the full-test card lists the one hand-picked full test');
  assert.match(await byId('paper-item').innerText(), /Full đề diễn tập 01[\s\S]*Toán: Đề diễn tập A · Đọc hiểu: Đề diễn tập A · Khoa học: Đề diễn tập A[\s\S]*100 câu/);
  await assertTapTargets(page);
  await snap(`${label}-papers-full-list`);
  await byId('paper-start').click();
  await page.waitForURL(/mode=simulation/);
  await byId('demo-start').waitFor({ timeout: 30_000 });
  await snap(`${label}-papers-full-reserved`);
  await byId('demo-start').click();
  await page.locator('#question-title').waitFor();
  await byId('submit-open').click();
  await byId('submit-confirm').click();
  await byId('result-score').waitFor({ timeout: 60_000 });
  assert.equal((await byId('result-score').innerText()).replace(/\s+/g, ''), '0/100', 'the pre-made full test is graded');
  await byId('simulation-home-button').click();
  await byId('simulation-home').waitFor();
  // The home shows at once and reads the history behind it.
  const finished = page.locator('[data-testid="simulation-home"] li', { hasText: 'Đề soạn sẵn ·' }).first();
  await finished.waitFor();
  assert.match(await finished.innerText(), /Đề soạn sẵn · 0\/100 câu đúng/, 'the history marks the pre-made full test');
  await snap(`${label}-papers-full-home`);
  await byId('simulation-papers').click();
  await byId('paper-item').waitFor();
  assert.match(await byId('paper-meta').innerText(), /đã làm 1 lần/, 'the full-test page lists the full tests again, with the attempt counted');
  await byId('paper-back').click();
  await byId('simulation-home').waitFor();
  assert.deepEqual(problems, []);
  report.checks.push(`${label}: pre-made papers: two choices on all four cards, the Reading paper (20 questions) graded 0/20 and offered again, the hand-picked full test chosen from the card's list, run and graded 0/100, and listed as pre-made`);
  await page.close();
}

await mkdir(artifacts, { recursive: true });
let launcher;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.STUDENT_BROWSER ?? '/snap/bin/chromium' });
  const desktop = { width: 1440, height: 900 };
  const mobile = { width: 390, height: 844 };
  const phone = { width: 360, height: 800 };
  const layoutOnly = process.env.STUDENT_WEB_LAYOUT_ONLY === 'true';
  // STUDENT_WEB_PAPERS_ONLY=true runs only the pre-made paper journeys.
  const papersOnly = process.env.STUDENT_WEB_PAPERS_ONLY === 'true';
  if (!papersOnly) {
    launcher = await startDemo();
    // The phone starts its section test from "Thi từng phần"; the other journeys start from the home.
    await sectionPractice(browser, phone, 'phone-360', true, 'practice');
    await fullSimulation(browser, phone, 'phone-360', true);
    await sectionPractice(browser, desktop, 'desktop', layoutOnly, 'home', true);
    await fullSimulation(browser, desktop, 'desktop', layoutOnly);
    await sectionPractice(browser, mobile, 'mobile', layoutOnly);
    await fullSimulation(browser, mobile, 'mobile', layoutOnly);
    await stop(launcher);
  }
  // The same rehearsal serving pre-made papers, with one synthetic paper published.
  launcher = await startDemo({ DEMO_PAPERS_ENABLED: 'true' });
  await paperJourney(browser, desktop, 'desktop');
  await paperJourney(browser, phone, 'phone-360');

  if (!layoutOnly && !papersOnly) {
    // 30 cloze and matching questions among 135 Math ones: the mixed Math draws hold some of each.
    assert.ok(typedAnswers.cloze > 0 && typedAnswers.matching > 0, `typed and dragged answers given: ${JSON.stringify(typedAnswers)}`);
    report.checks.push(`mixed tests: answered ${typedAnswers.numeric} numeric, ${typedAnswers.cloze} cloze and ${typedAnswers.matching} matching (dragged) questions in the browser`);
  }
  console.log(JSON.stringify({ status: 'PASS', ...report }, null, 2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await stop(launcher);
}
