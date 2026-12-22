import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PRIORITY_ORDER = { P0: 0, P1: 1, P2: 2, P3: 3 };

/**
 * Strip fenced code blocks from markdown while preserving character indices
 * of content outside fences by replacing fence interiors with spaces.
 */
function maskCodeFences(markdown) {
  return markdown.replace(/^```[\s\S]*?^```/gm, (block) => block.replace(/[^\n]/g, ' '));
}

/**
 * Normalize inline markdown links and code ticks to plain readable text.
 */
export function stripMarkdownLinks(text) {
  if (!text) return '';
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse task cards from docs/tasks/TASK_BACKLOG.md.
 */
export function parseBacklog(markdown) {
  const masked = maskCodeFences(markdown);
  const doneMatch = /^## Done\b/m.exec(masked);
  const doneOffset = doneMatch ? doneMatch.index : Number.POSITIVE_INFINITY;

  const headingRegex = /^## ([A-Z]+-\d+)\s+(.+)$/gm;
  const headings = [];
  let match;
  while ((match = headingRegex.exec(masked)) !== null) {
    headings.push({
      code: match[1].trim(),
      title: match[2].trim(),
      index: match.index,
      bodyStart: match.index + match[0].length,
    });
  }

  return headings.map((h, idx) => {
    const bodyEnd = idx + 1 < headings.length ? headings[idx + 1].index : masked.length;
    const rawBody = markdown.slice(h.bodyStart, bodyEnd);
    const fields = parseCardBullets(rawBody);
    const statusText = fields.status || '';

    const backlogStatus = /^DONE\b/i.test(statusText)
      ? 'DONE'
      : /^IN_PROGRESS\b/i.test(statusText)
        ? 'IN_PROGRESS'
        : /^BLOCKED\b/i.test(statusText)
          ? 'BLOCKED'
          : 'READY';

    const priorityMatch = statusText.match(/Priority:\s*(P[0-3])/i);
    const priority = priorityMatch ? priorityMatch[1].toUpperCase() : 'P2';

    const doneDateMatch =
      statusText.match(/DONE\s+(\d{4}-\d{2}-\d{2})/i) ||
      (backlogStatus === 'DONE' ? statusText.match(/\b(202\d-\d{2}-\d{2})\b/) : null);
    const doneDate = doneDateMatch ? doneDateMatch[1] : null;

    const afterPitch = backlogStatus !== 'DONE' && /after the pitch/i.test(statusText);

    const issueNums = uniqueNumbers([
      ...[...rawBody.matchAll(/\b(?:GitHub )?issue\s+#?(\d+)\b/gi)].map((m) => Number(m[1])),
    ]);
    const prNums = uniqueNumbers([
      ...[...statusText.matchAll(/\bpull request\s+#?(\d+)\b/gi)].map((m) => Number(m[1])),
    ]);

    const explicitWaits = uniqueStrings([
      ...[...statusText.matchAll(/\bafter\s+([A-Z]+-\d+)\b/gi)].map((m) => m[1].toUpperCase()),
      ...[...(fields.nextStep || '').matchAll(/\bafter\s+([A-Z]+-\d+)\b/gi)].map((m) => m[1].toUpperCase()),
    ]).filter((c) => c !== h.code);

    const area = h.code.split('-')[0];
    return {
      code: h.code,
      area,
      title: h.title,
      section: h.index >= doneOffset ? 'done' : 'active',
      backlogStatus,
      priority,
      priorityRank: PRIORITY_ORDER[priority] ?? 2,
      doneDate,
      afterPitch,
      issueNums,
      prNums,
      waits: explicitWaits,
      statusText: stripMarkdownLinks(statusText),
      problem: stripMarkdownLinks(fields.problem || fields.context || ''),
      scope: stripMarkdownLinks(fields.scope || ''),
      acceptance: stripMarkdownLinks(fields.acceptance || ''),
      verify: stripMarkdownLinks(fields.verify || ''),
      outcome: stripMarkdownLinks(fields.outcome || fields.done || ''),
      nextStep: stripMarkdownLinks(fields.nextStep || ''),
    };
  });
}

function parseCardBullets(body) {
  const fields = {};
  let currentKey = null;
  for (const line of body.split(/\r?\n/)) {
    if (/^##\s+/.test(line)) break;
    const bullet = line.match(/^- ([^:]+):\s*(.*)$/);
    if (bullet) {
      const label = bullet[1].trim().toLowerCase();
      currentKey = mapBulletKey(label);
      if (currentKey) {
        fields[currentKey] = fields[currentKey]
          ? `${fields[currentKey]} ${bullet[2].trim()}`.trim()
          : bullet[2].trim();
      }
      continue;
    }
    if (currentKey && /^\s+\S/.test(line) && !/^\s*-\s/.test(line)) {
      fields[currentKey] = `${fields[currentKey]} ${line.trim()}`.trim();
    } else if (/^\s*-\s/.test(line) && currentKey) {
      fields[currentKey] = `${fields[currentKey]}; ${line.replace(/^\s*-\s*/, '').trim()}`.trim();
    } else if (!line.trim()) {
      currentKey = null;
    }
  }
  return fields;
}

function mapBulletKey(label) {
  if (label === 'status') return 'status';
  if (label === 'problem') return 'problem';
  if (label === 'context') return 'context';
  if (label === 'scope') return 'scope';
  if (label === 'acceptance') return 'acceptance';
  if (label === 'verify') return 'verify';
  if (label === 'outcome' || label.startsWith('done ')) return 'outcome';
  if (label === 'next step') return 'nextStep';
  return null;
}

function uniqueNumbers(arr) {
  return [...new Set(arr.filter((n) => Number.isFinite(n) && n > 0))];
}

function uniqueStrings(arr) {
  return [...new Set(arr.filter(Boolean))];
}

/**
 * Parse simple YAML frontmatter (scalars and single-line inline arrays).
 */
export function parseFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: markdown };
  const meta = {};
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    const val = kv[2].trim();
    if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1).trim();
      meta[key] = inner
        ? inner.split(',').map((item) => stripQuotes(item.trim())).filter((x) => x !== '')
        : [];
    } else {
      meta[key] = stripQuotes(val);
    }
  }
  return { meta, body: markdown.slice(match[0].length) };
}

function stripQuotes(s) {
  if (!s) return '';
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function normalizePlanStatus(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (/^(done|must done|completed|complete)\b/.test(s)) return 'done';
  if (/^(in[-_\s]?progress|active|wip)\b/.test(s)) return 'in-progress';
  if (/^(blocked|hold)\b/.test(s)) return 'blocked';
  if (/^(todo|pending|planned|open)\b/.test(s)) return 'todo';
  return null;
}

function extractChecklist(markdown, { preferTodoSection = true } = {}) {
  const masked = maskCodeFences(markdown);
  let target = masked;
  if (preferTodoSection) {
    const todoHeading = /^##\s+(?:Todo(?:\s+List)?|Tasks)\b.*$/im.exec(masked);
    if (todoHeading) {
      const start = todoHeading.index + todoHeading[0].length;
      const rest = masked.slice(start);
      const nextH2 = /^##\s+/m.exec(rest);
      target = nextH2 ? rest.slice(0, nextH2.index) : rest;
    }
  }
  const items = [];
  for (const line of target.split(/\r?\n/)) {
    const m = line.match(/^\s*-\s+\[([ xX])\]\s+(.+)$/);
    if (!m) continue;
    items.push({
      done: m[1].toLowerCase() === 'x',
      text: stripMarkdownLinks(m[2]),
    });
  }
  const done = items.filter((i) => i.done).length;
  return { done, total: items.length, items };
}

function extractOverview(body) {
  const masked = maskCodeFences(body);
  let section = masked;
  const ov = /^##\s+Overview\b.*$/im.exec(masked);
  if (ov) {
    const start = ov.index + ov[0].length;
    const rest = masked.slice(start);
    const nextH2 = /^##\s+/m.exec(rest);
    section = nextH2 ? rest.slice(0, nextH2.index) : rest;
  }
  const paragraphs = section
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter((p) => {
      if (!p) return false;
      if (/^#{1,6}\s/.test(p)) return false;
      if (/^<!--/.test(p)) return false;
      if (/^\|/.test(p)) return false;
      if (/^Backlog cards?:/i.test(p)) return false;
      if (/^\*\*Recommended agent/i.test(p)) return false;
      return true;
    });
  if (!paragraphs.length) return '';
  const text = stripMarkdownLinks(paragraphs[0].replace(/\*\*([^*]+)\*\*/g, '$1'));
  return text.length > 260 ? `${text.slice(0, 257).trimEnd()}…` : text;
}

function parsePhasesTable(planBody) {
  const masked = maskCodeFences(planBody);
  const heading = /^##\s+Phases\b.*$/im.exec(masked);
  if (!heading) return new Map();
  const rest = masked.slice(heading.index + heading[0].length);
  const nextH2 = /^##\s+/m.exec(rest);
  const section = nextH2 ? rest.slice(0, nextH2.index) : rest;

  const lines = section.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('|'));
  if (lines.length < 3) return new Map();
  const headers = lines[0].split('|').slice(1, -1).map((c) => c.trim().toLowerCase());
  const statusIdx = headers.findIndex((h) => h === 'status');
  const effortIdx = headers.findIndex((h) => h === 'effort' || h === 'when');
  const prioIdx = headers.findIndex((h) => h === 'priority');

  const rows = new Map();
  for (const rowLine of lines.slice(2)) {
    const cols = rowLine.split('|').slice(1, -1).map((c) => c.trim());
    if (cols.length < 2) continue;
    const num = Number(cols[0]);
    if (!Number.isFinite(num) || num <= 0) continue;
    const linkMatch = cols[1].match(/\[([^\]]+)\]\(([^)]+)\)/);
    rows.set(num, {
      num,
      title: linkMatch ? stripMarkdownLinks(linkMatch[1]) : stripMarkdownLinks(cols[1]),
      href: linkMatch ? linkMatch[2].replace(/^\.\//, '') : null,
      statusRaw: statusIdx >= 0 ? stripMarkdownLinks(cols[statusIdx] || '') : '',
      status: statusIdx >= 0 ? normalizePlanStatus(cols[statusIdx]) : null,
      effort: effortIdx >= 0 ? stripMarkdownLinks(cols[effortIdx] || '') : '',
      priority: prioIdx >= 0 ? stripMarkdownLinks(cols[prioIdx] || '') : '',
    });
  }
  return rows;
}

function inferCreatedFromSlug(slug) {
  const m = slug.match(/^(\d{2})(\d{2})(\d{2})-/);
  if (!m) return null;
  return `20${m[1]}-${m[2]}-${m[3]}`;
}

/**
 * Scan plans/ subdirectories containing plan.md and phase-*.md files.
 */
export function parsePlans(plansDir, rootDir = path.resolve(plansDir, '..')) {
  if (!plansDir || !fs.existsSync(plansDir)) return [];
  const entries = fs.readdirSync(plansDir, { withFileTypes: true });
  const plans = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name === 'reports') continue;
    const planDir = path.join(plansDir, entry.name);
    const planFile = path.join(planDir, 'plan.md');
    if (!fs.existsSync(planFile) || fs.lstatSync(planFile).isSymbolicLink()) continue;

    const rawPlan = fs.readFileSync(planFile, 'utf8');
    const { meta, body } = parseFrontmatter(rawPlan);
    const tableByNum = parsePhasesTable(body);
    const planChecklist = extractChecklist(body, { preferTodoSection: false });
    const planStatusFromMeta = normalizePlanStatus(meta.status);

    const phaseFiles = fs
      .readdirSync(planDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.isSymbolicLink() && /^phase-\d+.*\.md$/i.test(e.name))
      .map((e) => e.name)
      .sort((a, b) => {
        const na = Number((a.match(/^phase-(\d+)/i) || [])[1] || 0);
        const nb = Number((b.match(/^phase-(\d+)/i) || [])[1] || 0);
        return na - nb || a.localeCompare(b);
      });

    const phases = phaseFiles.map((fileName) => {
      const fullPath = path.join(planDir, fileName);
      const rawPhase = fs.readFileSync(fullPath, 'utf8');
      const parsed = parseFrontmatter(rawPhase);
      const pm = parsed.meta;
      const pb = parsed.body;
      const numMatch = fileName.match(/^phase-(\d+)/i);
      const num = Number(pm.phase) || (numMatch ? Number(numMatch[1]) : 0);
      const tableRow = tableByNum.get(num) || null;
      const h1Match = pb.match(/^#\s+(.+)$/m);
      const rawTitle = pm.title || (h1Match ? stripMarkdownLinks(h1Match[1]) : tableRow?.title || fileName);
      const cleanTitle = rawTitle.replace(/^Phase\s+\d+\s*[:—–-]\s*/i, '').trim() || rawTitle;

      const checklist = extractChecklist(pb, { preferTodoSection: true });
      const fmStatus = normalizePlanStatus(pm.status);
      let status;
      if (planStatusFromMeta === 'done') status = 'done';
      else if (fmStatus === 'done' || tableRow?.status === 'done') status = 'done';
      else if (fmStatus === 'blocked' || tableRow?.status === 'blocked') status = 'blocked';
      else if (
        fmStatus === 'in-progress' ||
        tableRow?.status === 'in-progress' ||
        (checklist.total > 0 && checklist.done > 0 && checklist.done < checklist.total)
      ) {
        status = 'in-progress';
      } else if (checklist.total > 0 && checklist.done === checklist.total) {
        status = 'done';
      } else {
        status = fmStatus || tableRow?.status || 'todo';
      }

      const deps = Array.isArray(pm.dependencies)
        ? pm.dependencies.map((d) => Number(String(d).replace(/[^\d]/g, ''))).filter((n) => Number.isFinite(n) && n > 0 && n !== num)
        : [];

      const maskedPb = maskCodeFences(pb);
      const explicitBacklogLine = maskedPb.match(/^Backlog cards?:\s*(.+)$/im);
      const codeSource = explicitBacklogLine ? explicitBacklogLine[1] : maskedPb;
      const rawCodes = uniqueStrings(
        [...codeSource.matchAll(/\b([A-Z]+-\d{3})\b/g)].map((m) => m[1].toUpperCase()),
      );

      const relFile = path.relative(rootDir, fullPath).split(path.sep).join('/');
      return {
        id: `${entry.name}#p${num}`,
        num,
        slug: fileName.replace(/\.md$/i, ''),
        file: relFile,
        title: cleanTitle,
        status,
        statusNote: tableRow?.statusRaw || '',
        priority: String(pm.priority || tableRow?.priority || meta.priority || 'P1').toUpperCase(),
        effort: pm.effort || tableRow?.effort || '',
        dependencies: deps,
        todoDone: checklist.done,
        todoTotal: checklist.total,
        todos: checklist.items,
        codes: rawCodes,
        overview: extractOverview(pb),
      };
    });

    const phaseTodoDone = phases.reduce((acc, p) => acc + p.todoDone, 0);
    const phaseTodoTotal = phases.reduce((acc, p) => acc + p.todoTotal, 0);
    const todoDone = phaseTodoTotal > 0 ? phaseTodoDone : planChecklist.done;
    const todoTotal = phaseTodoTotal > 0 ? phaseTodoTotal : planChecklist.total;
    const donePhaseCount = phases.filter((p) => p.status === 'done').length;

    let planStatus = planStatusFromMeta;
    if (!planStatus) {
      if (phases.length > 0 && donePhaseCount === phases.length) planStatus = 'done';
      else if (donePhaseCount > 0 || phases.some((p) => p.status === 'in-progress')) planStatus = 'in-progress';
      else planStatus = 'todo';
    } else if (planStatus === 'todo' && (donePhaseCount > 0 || phases.some((p) => p.status === 'in-progress'))) {
      planStatus = 'in-progress';
    }

    const planCodes = uniqueStrings([
      ...phases.flatMap((p) => p.codes),
      ...[...maskCodeFences(body).matchAll(/\b([A-Z]+-\d{3})\b/g)].map((m) => m[1].toUpperCase()),
    ]);

    const relPlanFile = path.relative(rootDir, planFile).split(path.sep).join('/');
    const h1 = body.match(/^#\s+(.+)$/m);
    const issueNum = meta.issue ? Number(meta.issue) : null;
    plans.push({
      slug: entry.name,
      file: relPlanFile,
      title: meta.title || (h1 ? stripMarkdownLinks(h1[1]) : entry.name),
      description: meta.description || extractOverview(body),
      status: planStatus,
      priority: String(meta.priority || 'P1').toUpperCase(),
      effort: meta.effort || '',
      branch: meta.branch || '',
      issue: Number.isFinite(issueNum) && issueNum > 0 ? issueNum : null,
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      created: meta.created || inferCreatedFromSlug(entry.name) || '',
      phases,
      phaseCount: phases.length,
      donePhaseCount,
      todoDone,
      todoTotal,
      codes: planCodes,
    });
  }

  return plans.sort((a, b) => (b.created || '').localeCompare(a.created || '') || b.slug.localeCompare(a.slug));
}

/**
 * Format a Date or ISO string in Asia/Ho_Chi_Minh timezone.
 */
export function formatVnDateTime(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour12: false,
  }).format(date);
}

/**
 * Convert a Date or ISO timestamp into YYYY-MM-DD in Asia/Ho_Chi_Minh.
 */
export function toVnIsoDate(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * Fetch GitHub issues and PRs using the gh CLI.
 * Returns { available: boolean, issues: Array, prs: Array, error?: string }.
 */
export function fetchGitHubSnapshot(cwd) {
  const runGh = (args) =>
    JSON.parse(
      execFileSync('gh', args, {
        cwd,
        encoding: 'utf8',
        maxBuffer: 32 << 20,
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
  try {
    const issues = runGh([
      'issue',
      'list',
      '--state',
      'all',
      '--limit',
      '200',
      '--json',
      'number,title,state,closedAt,createdAt,updatedAt,milestone,labels,url',
    ]);
    const prs = runGh([
      'pr',
      'list',
      '--state',
      'all',
      '--limit',
      '100',
      '--json',
      'number,title,state,body,headRefName,baseRefName,reviewDecision,mergedAt,createdAt,updatedAt,isDraft,url',
    ]);
    return { available: true, issues, prs };
  } catch (err) {
    return {
      available: false,
      issues: [],
      prs: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function findSlotIdForDate(isoDate, slots) {
  if (!slots.length) return null;
  if (!isoDate) return slots[slots.length - 1].id;
  for (const s of slots) {
    if (isoDate >= s.start && isoDate <= s.end) return s.id;
  }
  if (isoDate < slots[0].start) return slots[0].id;
  for (const s of slots) {
    if (isoDate <= s.end) return s.id;
  }
  return slots[slots.length - 1].id;
}

/**
 * Merge parsed backlog cards, plans, config dependencies/timeSlots/plannedPrs,
 * and GitHub Issues/PRs into the JSON payload embedded inside template.html.
 */
export function buildBoardData({
  cards,
  config,
  plans = [],
  issues = [],
  prs = [],
  ghAvailable = true,
  now = new Date(),
}) {
  const snapDate = toVnIsoDate(now);
  const cardCodes = new Set(cards.map((c) => c.code));
  const issueByNum = Object.fromEntries(issues.map((i) => [i.number, i]));
  const timeSlots = (Array.isArray(config.timeSlots) ? config.timeSlots : [])
    .map((s) => ({
      id: String(s.id),
      label: String(s.label || s.id),
      sub: String(s.sub || ''),
      start: String(s.start || s.id),
      end: String(s.end || s.start || s.id),
      kind: s.kind || 'planned',
    }))
    // The build date decides which column is today, so the page stays right between config edits.
    .map((s) => ({ ...s, kind: s.end < snapDate ? 'past' : s.start > snapDate ? 'planned' : 'now' }))
    .sort((a, b) => a.start.localeCompare(b.start));

  const issueRefCount = new Map();
  for (const c of cards) {
    for (const num of c.issueNums) {
      issueRefCount.set(num, (issueRefCount.get(num) || 0) + 1);
    }
  }

  // A pull request whose work was taken out of main again is history, not progress.
  const current = prs.filter((pr) => !/^Superseded; no longer part of `main`\./.test(pr.body || ''));
  const normalizedPrs = current.map((pr) => {
    const haystack = `${pr.title || ''}\n${pr.body || ''}\n${pr.headRefName || ''}`;
    const codes = uniqueStrings(
      [...haystack.matchAll(/\b([A-Z]+-\d{3})\b/gi)].map((m) => m[1].toUpperCase()),
    ).filter((c) => cardCodes.has(c));
    const refs = uniqueNumbers(
      [...(pr.body || '').matchAll(/(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s*#(\d+)/gi)].map((m) =>
        Number(m[1]),
      ),
    );
    const matchedPlans = plans
      .filter((plan) => {
        if (plan.branch && pr.headRefName && pr.headRefName === plan.branch) return true;
        if (haystack.includes(plan.slug)) return true;
        if (plan.issue && refs.includes(plan.issue)) return true;
        const validPlanCodes = (plan.codes || []).filter((c) => cardCodes.has(c));
        return codes.some((c) => validPlanCodes.includes(c));
      })
      .map((p) => p.slug);
    return { ...pr, codes, refs, matchedPlans, haystack };
  });

  // Reconcile config.plannedPrs against live GitHub PRs
  const rawPlanned = Array.isArray(config.plannedPrs) ? config.plannedPrs : [];
  const plannedPrs = rawPlanned.map((p) => {
    const validCards = (Array.isArray(p.cards) ? p.cards : []).filter((c) => cardCodes.has(c));
    const idRe = new RegExp(`\\b${p.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const matched = normalizedPrs.filter((pr) => {
      if (pr.state === 'CLOSED') return false;
      if (p.branch && pr.headRefName && pr.headRefName === p.branch) return true;
      return idRe.test(pr.haystack);
    });
    const openMatch = matched.find((pr) => pr.state === 'OPEN') || null;
    const mergedMatch = matched
      .filter((pr) => pr.state === 'MERGED')
      .sort((a, b) => (b.mergedAt || '').localeCompare(a.mergedAt || ''))[0] || null;
    const best = openMatch || mergedMatch || null;

    let status = 'planned';
    if (openMatch) {
      if (openMatch.reviewDecision === 'CHANGES_REQUESTED') status = 'changes';
      else if (openMatch.reviewDecision === 'APPROVED') status = 'approved';
      else if (openMatch.isDraft) status = 'draft';
      else status = 'review';
    } else if (mergedMatch) {
      status = 'merged';
    }

    return {
      id: p.id,
      planSlug: p.planSlug || config.activePlan || null,
      phase: Number(p.phase) || 0,
      branch: p.branch || '',
      base: p.base || 'main',
      title: p.title || p.id,
      start: p.start || null,
      end: p.end || p.start || null,
      effort: p.effort || '',
      cards: validCards,
      dependsOn: Array.isArray(p.dependsOn) ? p.dependsOn.filter((d) => d !== p.id) : [],
      blocks: [],
      scope: p.scope || '',
      gate: p.gate || '',
      status,
      livePr: best
        ? {
            number: best.number,
            title: best.title,
            state: best.state,
            isDraft: Boolean(best.isDraft),
            review: best.reviewDecision || '',
            mergedDate: best.mergedAt ? toVnIsoDate(best.mergedAt) : null,
            url: best.url || `https://github.com/${config.repo}/pull/${best.number}`,
          }
        : null,
    };
  });

  const plannedById = Object.fromEntries(plannedPrs.map((p) => [p.id, p]));
  for (const p of plannedPrs) {
    p.dependsOn = p.dependsOn.filter((d) => Boolean(plannedById[d]));
    for (const depId of p.dependsOn) {
      plannedById[depId].blocks.push(p.id);
    }
  }

  // Choose active plan (explicit config hint -> newest non-done plan -> newest plan)
  const activeSlug =
    (config.activePlan && plans.some((p) => p.slug === config.activePlan) && config.activePlan) ||
    plans.find((p) => p.status !== 'done')?.slug ||
    plans[0]?.slug ||
    null;

  const enrichedPlans = plans.map((plan) => {
    const planValidCodes = (plan.codes || []).filter((c) => cardCodes.has(c));
    const planPlannedPrs = plannedPrs
      .filter((p) => p.planSlug === plan.slug)
      .sort((a, b) => (a.start || '').localeCompare(b.start || '') || a.phase - b.phase || a.id.localeCompare(b.id));

    const planPrs = normalizedPrs
      .filter((pr) => pr.state !== 'CLOSED' && pr.matchedPlans.includes(plan.slug))
      .map((pr) => ({
        number: pr.number,
        title: pr.title,
        state: pr.state,
        headRefName: pr.headRefName || '',
        baseRefName: pr.baseRefName || 'main',
        isDraft: Boolean(pr.isDraft),
        review: pr.reviewDecision || '',
        mergedDate: pr.mergedAt ? toVnIsoDate(pr.mergedAt) : null,
        createdAt: pr.createdAt ? toVnIsoDate(pr.createdAt) : null,
        matchedCodes: pr.codes,
        url: pr.url || `https://github.com/${config.repo}/pull/${pr.number}`,
      }));

    const phases = (plan.phases || []).map((ph) => {
      const validCodes = (ph.codes || []).filter((c) => cardCodes.has(c));
      const phasePrs = planPrs.filter((pr) => pr.matchedCodes.some((c) => validCodes.includes(c)));
      const phasePlanned = planPlannedPrs.filter((p) => p.phase === ph.num);
      const starts = phasePlanned.map((p) => p.start).filter(Boolean).sort();
      const ends = phasePlanned.map((p) => p.end).filter(Boolean).sort();
      return {
        ...ph,
        codes: validCodes,
        prs: phasePrs,
        plannedPrIds: phasePlanned.map((p) => p.id),
        plannedStart: starts[0] || null,
        plannedEnd: ends[ends.length - 1] || null,
      };
    });

    const allStarts = planPlannedPrs.map((p) => p.start).filter(Boolean).sort();
    const allEnds = planPlannedPrs.map((p) => p.end).filter(Boolean).sort();
    const plannedPrStats = {
      total: planPlannedPrs.length,
      merged: planPlannedPrs.filter((p) => p.status === 'merged').length,
      open: planPlannedPrs.filter((p) => ['review', 'approved', 'changes', 'draft'].includes(p.status)).length,
      planned: planPlannedPrs.filter((p) => p.status === 'planned').length,
    };

    return {
      ...plan,
      isActive: plan.slug === activeSlug,
      codes: planValidCodes,
      phases,
      openPrCount: planPrs.filter((p) => p.state === 'OPEN').length,
      mergedPrCount: planPrs.filter((p) => p.state === 'MERGED').length,
      prs: planPrs,
      plannedPrIds: planPlannedPrs.map((p) => p.id),
      plannedPrStats,
      scheduleStart: allStarts[0] || null,
      scheduleEnd: allEnds[allEnds.length - 1] || null,
    };
  });

  // Build reverse index: backlog card code -> plan phases (active plan first)
  const planRefsByCode = new Map();
  const orderedPlansForRefs = [...enrichedPlans].sort((a, b) => (a.isActive ? 0 : 1) - (b.isActive ? 0 : 1));
  for (const plan of orderedPlansForRefs) {
    for (const ph of plan.phases) {
      for (const code of ph.codes) {
        if (!planRefsByCode.has(code)) planRefsByCode.set(code, []);
        planRefsByCode.get(code).push({
          planSlug: plan.slug,
          planTitle: plan.title,
          isActive: plan.isActive,
          phaseNum: ph.num,
          phaseId: ph.id,
          phaseTitle: ph.title,
          phaseStatus: ph.status,
          file: ph.file,
        });
      }
    }
  }

  const configDeps = config.dependencies || {};
  const tasks = cards.map((card) => {
    const mergedWaits = uniqueStrings([
      ...card.waits,
      ...(Array.isArray(configDeps[card.code]) ? configDeps[card.code] : []),
    ]).filter((dep) => dep !== card.code && cardCodes.has(dep));

    const matchedPrs = normalizedPrs.filter((pr) => {
      if (pr.state === 'CLOSED') return false;
      if (card.prNums.includes(pr.number)) return true;
      if (pr.codes.includes(card.code)) return true;
      return pr.refs.some((num) => card.issueNums.includes(num) && issueRefCount.get(num) === 1);
    });

    const openPr = matchedPrs.find((p) => p.state === 'OPEN');
    const mergedPrs = matchedPrs
      .filter((p) => p.state === 'MERGED')
      .sort((a, b) => (b.mergedAt || '').localeCompare(a.mergedAt || ''));
    const bestPr = openPr || mergedPrs[0] || null;

    let status;
    if (card.backlogStatus === 'DONE') {
      status = 'done';
    } else if (openPr) {
      if (openPr.reviewDecision === 'CHANGES_REQUESTED') status = 'changes';
      else if (openPr.reviewDecision === 'APPROVED') status = 'approved';
      else status = 'review';
    } else if (mergedPrs.length && card.backlogStatus !== 'BLOCKED') {
      status = 'done';
    } else if (card.backlogStatus === 'IN_PROGRESS') {
      status = 'progress';
    } else if (card.backlogStatus === 'BLOCKED') {
      status = 'blocked';
    } else {
      status = 'ready';
    }

    const doneDate =
      card.doneDate ||
      (status === 'done' && mergedPrs[0]?.mergedAt ? toVnIsoDate(mergedPrs[0].mergedAt) : null);

    const linkedIssues = card.issueNums
      .map((num) => issueByNum[num])
      .filter(Boolean)
      .map((i) => ({
        number: i.number,
        title: i.title,
        state: i.state,
        url: i.url || `https://github.com/${config.repo}/issues/${i.number}`,
      }));

    const cardPlannedPrs = plannedPrs
      .filter((p) => p.cards.includes(card.code))
      .sort((a, b) => (a.start || '').localeCompare(b.start || '') || a.id.localeCompare(b.id));
    const plannedStart = cardPlannedPrs.map((p) => p.start).filter(Boolean).sort()[0] || null;
    const plannedEnd = cardPlannedPrs.map((p) => p.end).filter(Boolean).sort().slice(-1)[0] || null;
    const dateAnchor = status === 'done' ? doneDate || snapDate : plannedStart || snapDate;
    const timeSlotId = findSlotIdForDate(dateAnchor, timeSlots);

    return {
      code: card.code,
      area: card.area,
      title: card.title,
      section: card.section,
      backlogStatus: card.backlogStatus,
      status,
      priority: card.priority,
      priorityRank: card.priorityRank,
      afterPitch: card.afterPitch,
      doneDate,
      plannedStart,
      plannedEnd,
      dateAnchor,
      timeSlotId,
      plannedPrIds: cardPlannedPrs.map((p) => p.id),
      waits: mergedWaits,
      issueNums: card.issueNums,
      issues: linkedIssues,
      pr: bestPr
        ? {
            number: bestPr.number,
            title: bestPr.title,
            state: bestPr.state,
            isDraft: Boolean(bestPr.isDraft),
            review: bestPr.reviewDecision || '',
            mergedAt: bestPr.mergedAt || null,
            url: bestPr.url || `https://github.com/${config.repo}/pull/${bestPr.number}`,
          }
        : null,
      prCount: matchedPrs.length,
      statusText: card.statusText,
      problem: card.problem,
      scope: card.scope,
      acceptance: card.acceptance,
      verify: card.verify,
      outcome: card.outcome,
      nextStep: card.nextStep,
      planRefs: planRefsByCode.get(card.code) || [],
    };
  });

  const openPrs = normalizedPrs
    .filter((p) => p.state === 'OPEN')
    .map((p) => ({
      number: p.number,
      title: p.title,
      headRefName: p.headRefName || '',
      baseRefName: p.baseRefName || 'main',
      isDraft: Boolean(p.isDraft),
      review: p.reviewDecision || '',
      createdAt: p.createdAt ? toVnIsoDate(p.createdAt) : null,
      updatedAt: p.updatedAt ? toVnIsoDate(p.updatedAt) : null,
      matchedCodes: p.codes,
      matchedPlans: p.matchedPlans,
      url: p.url || `https://github.com/${config.repo}/pull/${p.number}`,
    }));

  const openIssues = issues
    .filter((i) => i.state === 'OPEN')
    .map((i) => ({
      number: i.number,
      title: i.title,
      milestone: i.milestone?.title || null,
      dueOn: i.milestone?.dueOn ? toVnIsoDate(i.milestone.dueOn) : null,
      matchedCodes: tasks.filter((t) => t.issueNums.includes(i.number)).map((t) => t.code),
      url: i.url || `https://github.com/${config.repo}/issues/${i.number}`,
    }));

  const recentMergedPrs = normalizedPrs
    .filter((p) => p.state === 'MERGED')
    .sort((a, b) => (b.mergedAt || '').localeCompare(a.mergedAt || ''))
    .slice(0, 12)
    .map((p) => ({
      number: p.number,
      title: p.title,
      headRefName: p.headRefName || '',
      baseRefName: p.baseRefName || 'main',
      mergedDate: p.mergedAt ? toVnIsoDate(p.mergedAt) : null,
      matchedCodes: p.codes,
      matchedPlans: p.matchedPlans,
      url: p.url || `https://github.com/${config.repo}/pull/${p.number}`,
    }));

  return {
    repo: config.repo,
    title: config.title || 'Tiến độ TSA-Platform',
    subtitle: config.subtitle || '',
    milestoneName: config.milestoneName || null,
    milestoneDate: config.milestoneDate || null,
    activePlanSlug: activeSlug,
    snapshot: formatVnDateTime(now),
    snapDate,
    ghAvailable,
    areas: config.areas || {},
    timeSlots,
    plannedPrs,
    plans: enrichedPlans,
    tasks,
    github: {
      openPrs,
      openIssues,
      recentMergedPrs,
    },
  };
}

/**
 * Inject serialized board JSON into template.html safely.
 */
export function renderHtml(templateHtml, boardData) {
  const json = JSON.stringify(boardData).replace(/</g, '\\u003c');
  return templateHtml.replace('/*DATA*/', () => json);
}
