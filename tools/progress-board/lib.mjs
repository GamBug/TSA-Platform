import { execFileSync } from 'node:child_process';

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
      'number,title,state,body,headRefName,reviewDecision,mergedAt,createdAt,updatedAt,isDraft,url',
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

/**
 * Merge parsed backlog cards, config dependencies, and GitHub Issues/PRs
 * into the JSON payload embedded inside template.html.
 */
export function buildBoardData({
  cards,
  config,
  issues = [],
  prs = [],
  ghAvailable = true,
  now = new Date(),
}) {
  const cardCodes = new Set(cards.map((c) => c.code));
  const issueByNum = Object.fromEntries(issues.map((i) => [i.number, i]));

  const issueRefCount = new Map();
  for (const c of cards) {
    for (const num of c.issueNums) {
      issueRefCount.set(num, (issueRefCount.get(num) || 0) + 1);
    }
  }

  const normalizedPrs = prs.map((pr) => {
    const haystack = `${pr.title || ''}\n${pr.body || ''}\n${pr.headRefName || ''}`;
    const codes = uniqueStrings(
      [...haystack.matchAll(/\b([A-Z]+-\d{3})\b/gi)].map((m) => m[1].toUpperCase()),
    ).filter((c) => cardCodes.has(c));
    const refs = uniqueNumbers(
      [...(pr.body || '').matchAll(/(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s*#(\d+)/gi)].map((m) =>
        Number(m[1]),
      ),
    );
    return { ...pr, codes, refs };
  });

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
    };
  });

  const openPrs = normalizedPrs
    .filter((p) => p.state === 'OPEN')
    .map((p) => ({
      number: p.number,
      title: p.title,
      headRefName: p.headRefName,
      isDraft: Boolean(p.isDraft),
      review: p.reviewDecision || '',
      createdAt: p.createdAt ? toVnIsoDate(p.createdAt) : null,
      matchedCodes: p.codes,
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
    .slice(0, 10)
    .map((p) => ({
      number: p.number,
      title: p.title,
      mergedDate: p.mergedAt ? toVnIsoDate(p.mergedAt) : null,
      matchedCodes: p.codes,
      url: p.url || `https://github.com/${config.repo}/pull/${p.number}`,
    }));

  return {
    repo: config.repo,
    title: config.title || 'Tiến độ TSA-Platform',
    subtitle: config.subtitle || '',
    milestoneName: config.milestoneName || null,
    milestoneDate: config.milestoneDate || null,
    snapshot: formatVnDateTime(now),
    snapDate: toVnIsoDate(now),
    ghAvailable,
    areas: config.areas || {},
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
