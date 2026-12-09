#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildBoardData, fetchGitHubSnapshot, parseBacklog, parsePlans, renderHtml } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function parseCliArgs(argv) {
  const positional = [];
  let noGh = false;
  for (const arg of argv) {
    if (arg === '--no-gh') noGh = true;
    else positional.push(arg);
  }
  return {
    rootDir: path.resolve(positional[0] || path.resolve(HERE, '../..')),
    outDir: path.resolve(positional[1] || HERE),
    noGh,
  };
}

/**
 * Smoke-test the client script in template.html against a minimal DOM stub
 * and return plain-text summary metrics for CI logs.
 */
export function summarizeRenderedBoard(html, boardData) {
  const json = JSON.stringify(boardData).replace(/</g, '\\u003c');
  const els = {};
  const makeEl = (id) => {
    if (!els[id]) {
      els[id] = {
        id,
        className: '',
        innerHTML: '',
        textContent: id === 'data' ? json : '',
        style: {},
        classList: { add() {}, remove() {}, contains: () => false },
        querySelectorAll: () => [],
        addEventListener() {},
        scrollIntoView() {},
        scrollTo() {},
        setAttribute() {},
      };
    }
    return els[id];
  };
  const sandbox = {
    document: {
      getElementById: makeEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      documentElement: { setAttribute() {}, removeAttribute() {} },
    },
    window: { matchMedia: () => ({ matches: false }) },
    Intl,
    Date,
    Math,
    JSON,
    Object,
    Set,
    Map,
    Array,
    String,
    Number,
    Boolean,
  };
  const script = html.split('<script>')[1].split('</script>')[0];
  vm.runInNewContext(script, sandbox);

  const stripTags = (s) => s.replace(/<br>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    statsText: stripTags(els.stats?.innerHTML || ''),
    actionText: stripTags(els.action?.innerHTML || ''),
    plansText: stripTags(els['plans-summary']?.textContent || els['plans-summary']?.innerHTML || ''),
    boardHasSvg: (els.board?.innerHTML || '').includes('<svg'),
  };
}

function main() {
  const { rootDir, outDir, noGh } = parseCliArgs(process.argv.slice(2));
  const backlogPath = path.join(rootDir, 'docs/tasks/TASK_BACKLOG.md');
  const plansDir = path.join(rootDir, 'plans');
  const configPath = path.join(HERE, 'board.config.json');
  const templatePath = path.join(HERE, 'template.html');

  const backlogMd = fs.readFileSync(backlogPath, 'utf8');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const templateHtml = fs.readFileSync(templatePath, 'utf8');

  const cards = parseBacklog(backlogMd);
  const plans = parsePlans(plansDir, rootDir);
  const gh = noGh ? { available: false, issues: [], prs: [] } : fetchGitHubSnapshot(rootDir);
  if (!noGh && !gh.available) {
    process.stderr.write(`Warning: GitHub CLI unavailable (${gh.error}); building offline snapshot.\n`);
  }

  const boardData = buildBoardData({
    cards,
    config,
    plans,
    issues: gh.issues,
    prs: gh.prs,
    ghAvailable: gh.available,
  });

  const html = renderHtml(templateHtml, boardData);
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'index.html');
  fs.writeFileSync(outFile, html, 'utf8');

  const summary = summarizeRenderedBoard(html, boardData);
  const counts = {
    total: boardData.tasks.length,
    done: boardData.tasks.filter((t) => t.status === 'done').length,
    ready: boardData.tasks.filter((t) => t.status === 'ready').length,
    blocked: boardData.tasks.filter((t) => t.status === 'blocked').length,
    openPrs: boardData.github.openPrs.length,
    openIssues: boardData.github.openIssues.length,
    plans: boardData.plans.length,
  };
  const activePlan = boardData.plans.find((p) => p.isActive);
  const prBlueprintNote = boardData.plannedPrs?.length
    ? ` | Planned PRs: ${boardData.plannedPrs.length} (${boardData.plannedPrs.filter((p) => p.livePr).length} matched live)`
    : '';
  const planNote = activePlan
    ? ` | Active plan: ${activePlan.slug} (${activePlan.donePhaseCount}/${activePlan.phaseCount} phases, ${activePlan.todoDone}/${activePlan.todoTotal} todos)`
    : '';
  process.stdout.write(
    `Built ${outFile}\n` +
      `Cards: ${counts.total} (done ${counts.done}, ready ${counts.ready}, blocked ${counts.blocked}) | ` +
      `Plans: ${counts.plans}${planNote}${prBlueprintNote} | ` +
      `GitHub open PRs: ${counts.openPrs}, open issues: ${counts.openIssues} | ` +
      `Snapshot: ${boardData.snapshot} | SVG rendered: ${summary.boardHasSvg}\n`,
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
