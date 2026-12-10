import realFs from 'node:fs';
import realPath from 'node:path';
import realCrypto from 'node:crypto';
import { execFileSync as realExecFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function runDocsCheck({
  fs = realFs,
  path = realPath,
  crypto = realCrypto,
  execFileSync = realExecFileSync,
  proc = process,
  log = console.log,
} = {}) {
  const required = ['README.md', 'AGENTS.md',
    ...['SYSTEM_ARCHITECTURE', 'DATABASE_DESIGN', 'API_CONTRACTS'].map((x) => `docs/architecture/${x}.md`),
    ...['MVP_SCOPE', 'QUESTION_SCHEMA', 'EXAM_ENGINE_SPEC', 'EXAM_ASSEMBLY_SPEC', 'AI_QUESTION_PIPELINE', 'QUESTION_FACTORY_SPEC', 'QUESTION_REUSE_POLICY'].map((x) => `docs/specifications/${x}.md`),
    ...['IMPLEMENTATION_ROADMAP', 'TASK_BACKLOG'].map((x) => `docs/tasks/${x}.md`),
    'docs/decisions/OPEN_DECISIONS.md',
    ...['AGENT_ONBOARDING', 'PROJECT_STATE', 'HANDOFF_PROTOCOL', 'HANDOFF_TEMPLATE', 'LAST_HANDOFF'].map((x) => `docs/agents/${x}.md`),
    'docs/quality/TEST_STRATEGY.md'];
  const archiveOrigins = {
    'docs/archive/2026-11-08/PROJECT_STATE.md': 'docs/agents/PROJECT_STATE.md',
    'docs/archive/2026-11-08/LAST_HANDOFF.md': 'docs/agents/LAST_HANDOFF.md',
    'docs/archive/2026-11-08/TASK_BACKLOG.md': 'docs/tasks/TASK_BACKLOG.md',
  };
  const archiveFiles = Object.keys(archiveOrigins);
  const ignoredDirectories = new Set(['.git', '.local', '.next', '.parcel-cache', '.turbo', 'build', 'coverage', 'dist', 'node_modules', 'out', 'target', 'temp', 'tmp']);
  const authoredDirectories = ['agents', 'architecture', 'decisions', 'guides', 'quality', 'reviews', 'specifications', 'tasks'].map((name) => `docs/${name}`);
  const pinnedInputs = ['docs/research/TSA_DEEP_RESEARCH.md', 'docs/reviews/ARCHITECTURE_REVIEW_001.md'];
  const pinnedWhitespaceInputs = { 'docs/research/VN_EXAMS_UI_GAP_ANALYSIS.md': '6dbab1f88148251cf3cd86e24492e35a9166e64bdfe21ab862a0cbe2666592ba' };
  const pinnedExternalEvidenceLinks = new Set([
    '/tmp/tsa-vn-exams-research-20261020/public-tests-headless.png',
    '/tmp/tsa-vn-exams-research-20261020/public-tsa-overview.png',
    '/tmp/tsa-vn-exams-research-20261020/authenticated-results.png',
    '/tmp/tsa-vn-exams-research-20261020/authenticated-review.png',
  ]);
  const sourceExtensions = new Set(['.cjs', '.css', '.cts', '.go', '.html', '.java', '.js', '.jsx', '.json', '.kt', '.mjs', '.mts', '.php', '.py', '.rb', '.rs', '.scss', '.sh', '.sql', '.ts', '.tsx', '.vue', '.yaml', '.yml']);
  // Server configuration files shipped for the public demo (not source code, not documents).
  const approvedServerConfigs = new Set(['infra/server/tsa-demo.service', 'infra/server/nginx-tsa.conf']);
  const approvedFontAssets = new Set([400, 500, 600, 700].flatMap((weight) =>
    ['latin', 'latin-ext', 'vietnamese'].map((subset) =>
      `apps/practice-prototype/public/fonts/be-vietnam-pro-${weight}-${subset}.woff2`)));
  const approvedCaptureFixtures = new Set(['single', 'multiple', 'truth-ambiguous']
    .map((name) => `tests/ai/fixtures/reading-captures/${name}.txt`));
  // Plain-text instructions the owner pastes into the three ChatGPT Projects (see docs/guides/chatgpt-projects/).
  const approvedProjectInstructions = new Set(['MATH', 'READING', 'SCIENCE']
    .map((name) => `docs/guides/chatgpt-projects/INSTRUCTIONS_${name}.txt`));
  const errors = [], warnings = [];
  let links = 0;
  let files = [], tracked = [], untracked = [], discovery = 'git';
  try {
    tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(Boolean)
      .filter((p) => !p.split('/').some((segment) => ignoredDirectories.has(segment)));
    untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '-z', '--', ...authoredDirectories, ...archiveFiles], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\0').filter((p) => p.endsWith('.md') && (authoredDirectories.some((root) => p.startsWith(`${root}/`)) || archiveFiles.includes(p)))
      .filter((p) => !p.split('/').some((segment) => ignoredDirectories.has(segment)));
    files = [...new Set([...tracked, ...untracked, ...archiveFiles])].sort();
  } catch {
    discovery = 'bounded-workspace';
    tracked = [];
    untracked = [];
    files = [...new Set([...required, ...pinnedInputs, ...Object.keys(pinnedWhitespaceInputs), ...archiveFiles])];
    warnings.push('Git discovery unavailable: tracked-artifact and Git-ignore coverage NOT_CHECKED');
    function walkWorkspace(d) {
      if (!fs.existsSync(d)) return;
      if (!safePath(d)) { errors.push(`Unsafe directory: ${d}`); return; }
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (ignoredDirectories.has(e.name)) continue;
        const p = path.join(d, e.name);
        if (e.isSymbolicLink()) { if (p.endsWith('.md')) errors.push(`Unsafe symlink: ${p}`); continue; }
        if (e.isDirectory()) walkWorkspace(p); else if (p.endsWith('.md')) files.push(p);
      }
    }
    for (const directory of authoredDirectories) walkWorkspace(directory);
    files = [...new Set(files)].sort();
  }
  function safePath(p) {
    let current = '.';
    for (const segment of p.split('/')) {
      current = path.join(current, segment);
      if (!fs.existsSync(current) || fs.lstatSync(current).isSymbolicLink()) return false;
    }
    return true;
  }
  function safeFile(p) { return safePath(p) && fs.lstatSync(p).isFile(); }
  const safeFiles = [];
  for (const p of files) { if (safeFile(p)) safeFiles.push(p); else errors.push(`Missing/unsafe file: ${p}`); }
  files = safeFiles;
  for (const p of required) if (!files.includes(p) || !fs.readFileSync(p, 'utf8').trim()) errors.push(`Missing/empty: ${p}`);
  const taskRegistries = ['docs/tasks/TASK_BACKLOG.md', 'docs/archive/2026-11-08/TASK_BACKLOG.md']
    .filter((p) => files.includes(p));
  const ids = taskRegistries.flatMap((p) => [...fs.readFileSync(p, 'utf8').matchAll(/^## ([A-Z]+-\d+) /gm)].map((m) => m[1]));
  if (new Set(ids).size !== ids.length) errors.push('Duplicate task ID across active and archived registries');
  for (const p of files.filter((p) => p.endsWith('.md') && !p.endsWith('TSA_DEEP_RESEARCH.md'))) {
    const text = fs.readFileSync(p, 'utf8');
    if ((text.match(/^```/gm) || []).length % 2) errors.push(`Unbalanced fence: ${p}`);
    if (/[\t ]+$/m.test(text)) {
      const exactPinnedWhitespace = Object.hasOwn(pinnedWhitespaceInputs, p) && crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') === pinnedWhitespaceInputs[p];
      if (p === 'docs/reviews/ARCHITECTURE_REVIEW_001.md' || exactPinnedWhitespace) warnings.push(`Preserved input whitespace: ${p}`);
      else errors.push(`Trailing whitespace: ${p}`);
    }
    for (const m of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      if (/^(https?:|mailto:|#)/.test(m[1])) continue;
      links++;
      const target = m[1].split('#')[0];
      const exactPinnedInput = Object.hasOwn(pinnedWhitespaceInputs, p) && crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') === pinnedWhitespaceInputs[p];
      if (exactPinnedInput && pinnedExternalEvidenceLinks.has(target)) {
        warnings.push(`Preserved pinned evidence link: ${p} -> ${target}`);
        continue;
      }
      const linkBase = archiveOrigins[p] || p;
      if (!fs.existsSync(path.resolve(path.dirname(linkBase), target))) errors.push(`Broken link: ${p} -> ${m[1]}`);
    }
    for (const m of text.matchAll(/\b(?:FOUND|DATA|BANK|AUTH|ASSEMBLY|EXAM|SCORE|WEB|TEST|OPS|CONTENT|AI|RESEARCH|FACTORY|INT)-\d{3}\b/g)) {
      if (!ids.includes(m[0])) errors.push(`Unknown task: ${m[0]} in ${p}`);
    }
  }
  const hash = safeFile(pinnedInputs[0]) ? crypto.createHash('sha256').update(fs.readFileSync(pinnedInputs[0])).digest('hex') : null;
  if (hash !== '97a5bbe5844626043a5aa92bef7813a1fdbe1ba7d0d65e2bce3970f4c0dd2284') errors.push('Research changed');
  const reviewPath = 'docs/reviews/ARCHITECTURE_REVIEW_001.md';
  if (!safeFile(reviewPath) || crypto.createHash('sha256').update(fs.readFileSync(reviewPath)).digest('hex') !== 'd78a114027d3441967a2a7756d1a44bf6c6e46a80d537c027a3265ce2669ee34') errors.push('Review input missing/changed');
  const unexpected = files.filter((p) => {
    if (p.endsWith('.md') || p === '.gitignore' || approvedServerConfigs.has(p) || approvedFontAssets.has(p) || approvedCaptureFixtures.has(p) || approvedProjectInstructions.has(p)) return false;
    return !sourceExtensions.has(path.extname(p).toLowerCase());
  });
  if (discovery === 'git' && unexpected.length) errors.push(`Unsupported tracked artifacts: ${unexpected.join(', ')}`);
  const decisions = files.includes('docs/decisions/OPEN_DECISIONS.md') ? fs.readFileSync('docs/decisions/OPEN_DECISIONS.md', 'utf8') : '';
  if ((decisions.match(/^- Status: PROPOSED; approval: none; revision: [1-9]\d*/gm) || []).length !== 8) errors.push('Review ADR status count');
  const output = {
    required: required.length,
    discovery,
    trackedMarkdown: discovery === 'git' ? tracked.filter((p) => p.endsWith('.md')).length : null,
    untrackedMarkdown: discovery === 'git' ? untracked.length : null,
    markdown: files.filter((p) => p.endsWith('.md')).length,
    anchors: 'NOT_CHECKED',
    links,
    tasks: ids.length,
    hash,
    warnings,
    errors,
  };
  log(JSON.stringify(output, null, 2));
  if (errors.length) proc.exitCode = 1;
  return output;
}

if (process.argv[1] && pathToFileURL(realPath.resolve(process.argv[1])).href === import.meta.url) {
  runDocsCheck();
}
