import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildBoardData, parseBacklog, parsePlans, renderHtml } from '../../tools/progress-board/lib.mjs';
import { summarizeRenderedBoard } from '../../tools/progress-board/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BOARD_DIR = path.join(ROOT, 'tools/progress-board');

test('parseBacklog parses statuses, priorities, afterPitch, issues and waits on frozen fixture', () => {
  const fixture = [
    '# Task backlog',
    '',
    '## Ready',
    '',
    '## OPS-901 Pitch pack fixture',
    '- Status: READY · Priority: P1 · GitHub issue 7',
    '- Problem: Missing pack.',
    '',
    '## AI-901 Follow-up fixture',
    '- Status: READY (after the pitch) · Priority: P2',
    '- Problem: Validate topics.',
    '',
    '## EXAM-902 Blocked fixture',
    '- Status: BLOCKED (needs ADR) · Priority: P2 · GitHub issue 5',
    '',
    '## OPS-906 Chained fixture',
    '- Status: READY (after the pitch and after OPS-903) · Priority: P3',
    '',
    '## Card template',
    '',
    '```md',
    '## AREA-NNN Short imperative title',
    '- Status: READY · Priority: P1',
    '```',
    '',
    '## Done',
    '',
    '## OPS-903 Completed fixture',
    '- Status: DONE 2026-12-08 · Priority: P2',
  ].join('\n');

  const cards = parseBacklog(fixture);
  const codes = cards.map((c) => c.code);
  assert.ok(!codes.includes('AREA-NNN'), 'Fenced card template must be ignored');

  const ops901 = cards.find((c) => c.code === 'OPS-901');
  assert.equal(ops901.backlogStatus, 'READY');
  assert.equal(ops901.priority, 'P1');
  assert.equal(ops901.afterPitch, false);
  assert.ok(ops901.issueNums.includes(7));

  const ai901 = cards.find((c) => c.code === 'AI-901');
  assert.equal(ai901.afterPitch, true);

  const exam902 = cards.find((c) => c.code === 'EXAM-902');
  assert.equal(exam902.backlogStatus, 'BLOCKED');

  const ops906 = cards.find((c) => c.code === 'OPS-906');
  assert.ok(ops906.waits.includes('OPS-903'), 'Expected explicit "after OPS-903" wait');

  const ops903 = cards.find((c) => c.code === 'OPS-903');
  assert.equal(ops903.backlogStatus, 'DONE');
  assert.equal(ops903.section, 'done');
  assert.equal(ops903.doneDate, '2026-12-08');
});

test('parseBacklog enforces structural invariants on live docs/tasks/TASK_BACKLOG.md', () => {
  const md = fs.readFileSync(path.join(ROOT, 'docs/tasks/TASK_BACKLOG.md'), 'utf8');
  const cards = parseBacklog(md);
  const codes = cards.map((c) => c.code);

  assert.ok(cards.length >= 25, `Expected at least 25 cards, got ${cards.length}`);
  assert.equal(new Set(codes).size, codes.length, 'Card codes must be unique');
  assert.ok(!codes.includes('AREA-NNN'), 'Fenced card template must be ignored');
  for (const card of cards) {
    assert.ok(card.area && card.title, `Card ${card.code} must have area and title`);
    assert.ok(['DONE', 'IN_PROGRESS', 'BLOCKED', 'READY'].includes(card.backlogStatus));
  }
});

test('parsePlans discovers active and historical plans while skipping reports and non-plan folders', () => {
  const plans = parsePlans(path.join(ROOT, 'plans'), ROOT);
  assert.ok(plans.length >= 3, `Expected at least 3 plans, got ${plans.length}`);
  assert.ok(!plans.some((p) => p.slug === 'reports'), 'plans/reports must be ignored');
  assert.ok(!plans.some((p) => p.slug === '261208-2110-readable-formulas'), 'folder without plan.md must be ignored');

  const postPitch = plans.find((p) => p.slug === '261209-1005-post-pitch-improvements');
  assert.ok(postPitch, 'Post-pitch plan must be parsed');
  assert.equal(postPitch.phaseCount, 8);
  assert.ok(postPitch.todoTotal > 40, `Expected todo items across 8 phases, got ${postPitch.todoTotal}`);
  assert.ok(postPitch.codes.includes('AUTH-101'));
  assert.ok(postPitch.codes.includes('WEB-110'));

  const phase4 = postPitch.phases.find((ph) => ph.num === 4);
  assert.ok(phase4);
  assert.deepEqual(phase4.dependencies, [2, 3]);
  assert.ok(phase4.codes.includes('WEB-110'));

  const uiUpgrade = plans.find((p) => p.slug === '261208-1632-ui-upgrade');
  assert.ok(uiUpgrade);
  assert.equal(uiUpgrade.status, 'done');
  assert.equal(uiUpgrade.donePhaseCount, 5);
});

test('buildBoardData matches PRs to cards and plans and builds reverse planRefs', () => {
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
    activePlan: '261209-sample-plan',
    areas: { OPS: { label: 'Ops', short: 'Ops', role: 'Ops', order: 1 } },
    dependencies: { 'EXAM-102': ['CONTENT-103'] },
  };
  const plans = [
    {
      slug: '261209-sample-plan',
      file: 'plans/261209-sample-plan/plan.md',
      title: 'Sample plan',
      description: 'Plan desc',
      status: 'in-progress',
      priority: 'P1',
      effort: '10h',
      branch: 'feat/pg-ci',
      issue: null,
      tags: ['ci'],
      created: '2026-12-09',
      phaseCount: 2,
      donePhaseCount: 0,
      todoDone: 1,
      todoTotal: 4,
      codes: ['OPS-105', 'TEST-101'],
      phases: [
        {
          id: '261209-sample-plan#p1',
          num: 1,
          slug: 'phase-01',
          file: 'plans/261209-sample-plan/phase-01.md',
          title: 'Stabilize',
          status: 'in-progress',
          statusNote: '',
          priority: 'P1',
          effort: '2h',
          dependencies: [],
          todoDone: 1,
          todoTotal: 2,
          todos: [
            { text: 'Step one', done: true },
            { text: 'Step two', done: false },
          ],
          codes: ['OPS-105'],
          overview: 'Overview one.',
        },
        {
          id: '261209-sample-plan#p2',
          num: 2,
          slug: 'phase-02',
          file: 'plans/261209-sample-plan/phase-02.md',
          title: 'CI PG',
          status: 'todo',
          statusNote: '',
          priority: 'P2',
          effort: '8h',
          dependencies: [1],
          todoDone: 0,
          todoTotal: 2,
          todos: [],
          codes: ['TEST-101'],
          overview: 'Overview two.',
        },
      ],
    },
  ];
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
      baseRefName: 'main',
      state: 'OPEN',
      reviewDecision: 'CHANGES_REQUESTED',
      isDraft: false,
    },
    {
      number: 31,
      title: 'ci: add pg job',
      body: 'Closes #12',
      headRefName: 'feat/pg-ci',
      baseRefName: 'main',
      state: 'OPEN',
      reviewDecision: 'APPROVED',
      isDraft: false,
    },
  ];

  const data = buildBoardData({
    cards,
    config,
    plans,
    issues,
    prs,
    ghAvailable: true,
    now: new Date('2026-12-09T09:00:00Z'),
  });

  const byCode = Object.fromEntries(data.tasks.map((t) => [t.code, t]));
  assert.equal(byCode['OPS-105'].status, 'changes');
  assert.equal(byCode['OPS-105'].pr?.number, 26);
  assert.equal(byCode['OPS-105'].planRefs.length, 1);
  assert.equal(byCode['OPS-105'].planRefs[0].phaseNum, 1);
  assert.equal(byCode['CONTENT-103'].status, 'done');
  assert.equal(byCode['TEST-101'].status, 'approved');
  assert.equal(byCode['TEST-101'].pr?.number, 31);
  assert.equal(byCode['EXAM-102'].status, 'blocked');
  assert.deepEqual(byCode['EXAM-102'].waits, ['CONTENT-103']);

  assert.equal(data.activePlanSlug, '261209-sample-plan');
  assert.equal(data.plans[0].isActive, true);
  assert.equal(data.plans[0].openPrCount, 2);
  assert.equal(data.plans[0].phases[0].prs[0]?.number, 26);
});

test('renderHtml escapes script tags in cards and plans and client script runs cleanly in VM', () => {
  const md = fs.readFileSync(path.join(ROOT, 'docs/tasks/TASK_BACKLOG.md'), 'utf8');
  const config = JSON.parse(fs.readFileSync(path.join(BOARD_DIR, 'board.config.json'), 'utf8'));
  const templateHtml = fs.readFileSync(path.join(BOARD_DIR, 'template.html'), 'utf8');

  const cards = parseBacklog(md);
  const plans = parsePlans(path.join(ROOT, 'plans'), ROOT);
  cards[0].title = `${cards[0].title} </script><script>alert(1)</script>`;
  if (plans[0]) {
    plans[0].title = `${plans[0].title} </script><script>alert(2)</script>`;
  }

  const data = buildBoardData({
    cards,
    config,
    plans,
    issues: [],
    prs: [],
    ghAvailable: false,
    now: new Date('2026-12-09T09:00:00Z'),
  });

  const html = renderHtml(templateHtml, data);
  assert.ok(!html.includes('</script><script>alert(1)</script>'));
  assert.ok(!html.includes('</script><script>alert(2)</script>'));
  assert.ok(html.includes('\\u003c/script>'));

  const summary = summarizeRenderedBoard(html, data);
  assert.equal(summary.boardHasSvg, true);
  assert.ok(summary.statsText.includes('đã xong'));
  assert.ok(summary.plansText.includes('giai đoạn'), `Expected plans summary, got: ${summary.plansText}`);
});

test('CLI build.mjs builds index.html with plans in --no-gh offline mode', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsa-progress-board-'));
  try {
    const out = execFileSync(
      process.execPath,
      [path.join(BOARD_DIR, 'build.mjs'), ROOT, tmpDir, '--no-gh'],
      { encoding: 'utf8' },
    );
    assert.match(out, /SVG rendered: true/);
    assert.match(out, /Active plan: 261209-1005-post-pitch-improvements/);
    const built = fs.readFileSync(path.join(tmpDir, 'index.html'), 'utf8');
    assert.ok(built.includes('"repo":"GamBug/TSA-Platform"'));
    assert.ok(built.includes('"261209-1005-post-pitch-improvements"'));
    assert.ok(!built.includes('/*DATA*/'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
