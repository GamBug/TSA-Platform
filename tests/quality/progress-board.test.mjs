import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildBoardData, parseBacklog, renderHtml } from '../../tools/progress-board/lib.mjs';
import { summarizeRenderedBoard } from '../../tools/progress-board/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BOARD_DIR = path.join(ROOT, 'tools/progress-board');

test('parseBacklog extracts cards cleanly and ignores fenced template', () => {
  const md = fs.readFileSync(path.join(ROOT, 'docs/tasks/TASK_BACKLOG.md'), 'utf8');
  const cards = parseBacklog(md);
  const codes = cards.map((c) => c.code);

  assert.ok(cards.length >= 25, `Expected at least 25 cards, got ${cards.length}`);
  assert.equal(new Set(codes).size, codes.length, 'Card codes must be unique');
  assert.ok(!codes.includes('AREA-NNN'), 'Fenced card template must be ignored');

  const ops105 = cards.find((c) => c.code === 'OPS-105');
  assert.ok(ops105);
  assert.equal(ops105.backlogStatus, 'READY');
  assert.equal(ops105.priority, 'P1');
  assert.equal(ops105.afterPitch, false);
  assert.ok(ops105.issueNums.includes(7));

  const ai101 = cards.find((c) => c.code === 'AI-101');
  assert.ok(ai101);
  assert.equal(ai101.afterPitch, true);

  const exam102 = cards.find((c) => c.code === 'EXAM-102');
  assert.ok(exam102);
  assert.equal(exam102.backlogStatus, 'BLOCKED');

  const ops106 = cards.find((c) => c.code === 'OPS-106');
  assert.ok(ops106);
  assert.ok(ops106.waits.includes('OPS-103'), 'Expected explicit "after OPS-103" wait');
});

test('buildBoardData matches PRs by code/dedicated issue and preserves shared issues', () => {
  const sampleMd = [
    '## OPS-105 Pitch pack',
    '- Status: READY · Priority: P1 · GitHub issue 7',
    '- Problem: Missing pack.',
    '',
    '## CONTENT-103 Fill pool',
    '- Status: DONE 2026-12-08 · Priority: P1 · GitHub issue 7',
    '',
    '## TEST-101 CI PG suites',
    '- Status: READY (after the pitch) · Priority: P2 · GitHub issue 12',
    '',
    '## EXAM-102 Shaped tests',
    '- Status: BLOCKED (needs ADR) · Priority: P2 · GitHub issue 5',
  ].join('\n');

  const cards = parseBacklog(sampleMd);
  const config = {
    repo: 'GamBug/TSA-Platform',
    title: 'Test board',
    areas: { OPS: { label: 'Ops', short: 'Ops', role: 'Ops', order: 1 } },
    dependencies: { 'EXAM-102': ['CONTENT-103'] },
  };
  const issues = [
    { number: 7, title: 'Shared pitch issue', state: 'OPEN', milestone: null },
    { number: 12, title: 'Dedicated CI issue', state: 'OPEN', milestone: null },
  ];
  const prs = [
    {
      number: 26,
      title: 'docs: pitch pack',
      body: 'Covers OPS-105 and Closes #7',
      headRefName: 'docs/pitch-pack',
      state: 'OPEN',
      reviewDecision: 'CHANGES_REQUESTED',
      isDraft: false,
    },
    {
      number: 31,
      title: 'ci: add pg job',
      body: 'Closes #12',
      headRefName: 'feat/pg-ci',
      state: 'OPEN',
      reviewDecision: 'APPROVED',
      isDraft: false,
    },
  ];

  const data = buildBoardData({
    cards,
    config,
    issues,
    prs,
    ghAvailable: true,
    now: new Date('2026-12-09T09:00:00Z'),
  });

  const byCode = Object.fromEntries(data.tasks.map((t) => [t.code, t]));
  assert.equal(byCode['OPS-105'].status, 'changes');
  assert.equal(byCode['OPS-105'].pr?.number, 26);
  assert.equal(byCode['CONTENT-103'].status, 'done');
  assert.equal(byCode['TEST-101'].status, 'approved');
  assert.equal(byCode['TEST-101'].pr?.number, 31);
  assert.equal(byCode['EXAM-102'].status, 'blocked');
  assert.deepEqual(byCode['EXAM-102'].waits, ['CONTENT-103']);
});

test('renderHtml escapes script tags and template client script executes cleanly in VM', () => {
  const md = fs.readFileSync(path.join(ROOT, 'docs/tasks/TASK_BACKLOG.md'), 'utf8');
  const config = JSON.parse(fs.readFileSync(path.join(BOARD_DIR, 'board.config.json'), 'utf8'));
  const templateHtml = fs.readFileSync(path.join(BOARD_DIR, 'template.html'), 'utf8');

  const cards = parseBacklog(md);
  cards[0].title = `${cards[0].title} </script><script>alert(1)</script>`;

  const data = buildBoardData({
    cards,
    config,
    issues: [],
    prs: [],
    ghAvailable: false,
    now: new Date('2026-12-09T09:00:00Z'),
  });

  const html = renderHtml(templateHtml, data);
  assert.ok(!html.includes('</script><script>alert(1)</script>'));
  assert.ok(html.includes('\\u003c/script>'));

  const summary = summarizeRenderedBoard(html, data);
  assert.equal(summary.boardHasSvg, true);
  assert.ok(summary.statsText.includes('đã xong'));
  assert.ok(summary.actionText.includes('Sẵn sàng làm ngay'));
});

test('CLI build.mjs builds index.html in --no-gh offline mode', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsa-progress-board-'));
  try {
    const out = execFileSync(
      process.execPath,
      [path.join(BOARD_DIR, 'build.mjs'), ROOT, tmpDir, '--no-gh'],
      { encoding: 'utf8' },
    );
    assert.match(out, /SVG rendered: true/);
    const built = fs.readFileSync(path.join(tmpDir, 'index.html'), 'utf8');
    assert.ok(built.includes('"repo":"GamBug/TSA-Platform"'));
    assert.ok(!built.includes('/*DATA*/'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
