// The TSA handbook's topic map (owner decision of 2026-12-18): topics, subtopics (dạng bài) and skills per section,
// written in our own words with the handbook's page numbers. Questions are written against it and labelled with it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const KNOWLEDGE_MAP_PATH = fileURLToPath(new URL('../../data/knowledge/tsa-knowledge-map.json', import.meta.url));
export const KNOWLEDGE_SECTIONS = Object.freeze(['MATH', 'READING', 'SCIENCE']);
/** The fixed topics (chủ đề) of each section, in the handbook's order. */
export const FIXED_TOPICS = Object.freeze({
  MATH: Object.freeze(['MATH.ALG', 'MATH.NUM', 'MATH.CALC', 'MATH.GEO', 'MATH.STAT']),
  READING: Object.freeze(['READING.PRESS', 'READING.SCITECH', 'READING.SOCSCI', 'READING.LIT']),
  SCIENCE: Object.freeze(['SCIENCE.PHYS', 'SCIENCE.CHEM', 'SCIENCE.BIO']),
});
const SLUG = /^[A-Z][A-Z0-9_]{1,47}$/;
const VIETNAMESE = /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i;

const pagesOk = (pages) => pages === null || (Array.isArray(pages) && pages.length === 2 && pages.every(Number.isSafeInteger) && pages[0] > 0 && pages[0] <= pages[1]);
const textOk = (value, min = 2) => typeof value === 'string' && value.trim().length >= min && VIETNAMESE.test(value);

/** Every problem of a map, or [] when it is valid. Pure. */
export function validateKnowledgeMap(map) {
  const errors = [];
  if (map?.schemaVersion !== 'tsa-knowledge-map/1') errors.push('schemaVersion must be tsa-knowledge-map/1');
  const sections = Array.isArray(map?.sections) ? map.sections : [];
  if (sections.map((section) => section?.section).join() !== KNOWLEDGE_SECTIONS.join()) errors.push('sections must be MATH, READING, SCIENCE in that order');
  const seen = new Set();
  const unique = (code) => { if (seen.has(code)) errors.push(`duplicate code ${code}`); seen.add(code); };
  for (const section of sections) {
    const name = section?.section;
    const topics = Array.isArray(section?.topics) ? section.topics : [];
    if (topics.map((topic) => topic?.code).join() !== (FIXED_TOPICS[name] ?? []).join()) errors.push(`${name}: topics must be ${(FIXED_TOPICS[name] ?? []).join(', ')}`);
    for (const topic of topics) {
      unique(topic.code);
      if (!textOk(topic.name) || !textOk(topic.summary, 20) || !pagesOk(topic.pages)) errors.push(`${topic.code}: name, summary (Vietnamese) and pages are required`);
      const subtopics = Array.isArray(topic.subtopics) ? topic.subtopics : [];
      if (subtopics.length < 2) errors.push(`${topic.code}: at least two subtopics`);
      for (const subtopic of subtopics) {
        unique(subtopic.code);
        const slug = String(subtopic.code ?? '').slice(topic.code.length + 1);
        if (!String(subtopic.code).startsWith(`${topic.code}.`) || !SLUG.test(slug)) errors.push(`${subtopic.code}: code must be ${topic.code}.<UPPER_SNAKE>`);
        if (!textOk(subtopic.name) || !textOk(subtopic.summary, 10) || !pagesOk(subtopic.pages) || typeof subtopic.handbook !== 'boolean'
          || !Array.isArray(subtopic.tasks) || !subtopic.tasks.every((task) => textOk(task, 10))) {
          errors.push(`${subtopic.code}: name, summary, tasks (Vietnamese), pages and handbook flag are required`);
        }
      }
    }
    for (const skill of Array.isArray(section?.skills) ? section.skills : []) {
      unique(skill.code);
      if (!new RegExp(`^${name}\\.SKILL\\.[A-Z][A-Z0-9_]{1,47}$`).test(skill.code) || !textOk(skill.name) || !textOk(skill.summary, 10) || !pagesOk(skill.pages)) {
        errors.push(`${skill.code}: code ${name}.SKILL.<UPPER_SNAKE>, Vietnamese name and summary, pages`);
      }
    }
  }
  return errors;
}

let cached = null;
/** The committed map, validated once per process. */
export function loadKnowledgeMap() {
  if (cached) return cached;
  const map = JSON.parse(readFileSync(KNOWLEDGE_MAP_PATH, 'utf8'));
  const errors = validateKnowledgeMap(map);
  if (errors.length) throw new Error(`Invalid knowledge map: ${errors.slice(0, 5).join('; ')}`);
  cached = map;
  return map;
}

/** Subtopic code -> { section, topic, subtopic } for a map. Pure. */
export function subtopicIndex(map) {
  const index = new Map();
  for (const section of map.sections) {
    for (const topic of section.topics) for (const subtopic of topic.subtopics) index.set(subtopic.code, { section: section.section, topic: topic.code, subtopic });
  }
  return index;
}

/** The topic of a subtopic code of `section`, or null when the code is not one of that section's subtopics. Pure. */
export function topicOfSubtopic(map, section, code) {
  const entry = typeof code === 'string' ? subtopicIndex(map).get(code.trim()) : undefined;
  return entry && entry.section === section ? entry.topic : null;
}

/** The section's topics, the least covered first (`counts`: topic code -> served questions), ties in handbook order. Pure. */
export function rankTopics(map, section, counts = {}) {
  const topics = map.sections.find((entry) => entry.section === section)?.topics ?? [];
  return topics.map((topic, order) => ({ topic, order, count: Number(counts?.[topic.code] ?? 0) }))
    .sort((left, right) => (left.count - right.count) || (left.order - right.order)).map((entry) => entry.topic);
}

/** The writer's "Handbook topics" instructions for one section. Pure. */
export function knowledgePrompt(map, section, { counts = null, compact = false } = {}) {
  const ranked = rankTopics(map, section, counts ?? {});
  const lines = [
    `Topic map of the TSA handbook for ${section} (our own summary). Set each question's "subtopic" to exactly one code below.`,
    counts ? `Topics with the fewest questions in the Bank, most needed first: ${ranked.map((topic) => `${topic.code} (${counts[topic.code] ?? 0})`).join(', ')}. Unless the owner names topics, spread new questions over the first ones.`
      : 'Unless the owner names topics, spread new questions over several topics instead of one.',
    'Use the knowledge notes only as a scope reminder. Never copy handbook text or exercises; a question modelled on a handbook example must change its figures, data and setting.',
  ];
  for (const topic of ranked) {
    lines.push(`${topic.code} ${topic.name}${compact ? '' : `: ${topic.summary}`}`);
    for (const subtopic of topic.subtopics) {
      lines.push(compact ? `  - ${subtopic.code} ${subtopic.name}`
        : `  - ${subtopic.code} ${subtopic.name}: ${subtopic.summary}${subtopic.tasks.length ? ` Typical tasks: ${subtopic.tasks.join('; ')}.` : ''}`);
    }
  }
  if (!compact) {
    const skills = map.sections.find((entry) => entry.section === section)?.skills ?? [];
    if (skills.length) lines.push(`Thinking skills the handbook names (mix them across the batch): ${skills.map((skill) => skill.name).join('; ')}.`);
  }
  return lines.join('\n');
}

const pageText = (pages) => (pages ? (pages[0] === pages[1] ? `p. ${pages[0]}` : `pp. ${pages[0]}–${pages[1]}`) : 'not a handbook heading');

/** docs/question-bank/TSA_KNOWLEDGE_MAP.md, generated from the map (`npm run knowledge:doc`). Pure. */
export function renderKnowledgeMapMarkdown(map) {
  const lines = [
    '# TSA handbook knowledge map',
    '',
    `Generated from [\`data/knowledge/tsa-knowledge-map.json\`](../../data/knowledge/tsa-knowledge-map.json) by \`npm run knowledge:doc\`; edit the JSON, not this file.`,
    '',
    `Source: ${map.source}. The handbook is a knowledge framework only (owner decision of 2026-12-18): summaries are in our own words,`,
    'page numbers are the printed ones, and a question modelled on a handbook example changes its figures, data and setting.',
    'Each question carries one subtopic code; its topic is the code\'s first two parts. Codes marked "not a handbook heading" cover',
    'questions the Bank already holds that the handbook does not list separately.',
  ];
  for (const section of map.sections) {
    lines.push('', `## ${section.section}`);
    for (const topic of section.topics) {
      lines.push('', `### ${topic.code} — ${topic.name} (${pageText(topic.pages)})`, '', topic.summary, '', '| Subtopic code | Name | Pages | Typical tasks |', '| --- | --- | --- | --- |');
      for (const subtopic of topic.subtopics) {
        lines.push(`| \`${subtopic.code}\` | ${subtopic.name} | ${subtopic.handbook ? pageText(subtopic.pages) : '—'} | ${subtopic.tasks.join('; ') || '—'} |`);
      }
    }
    if (section.skills.length) {
      lines.push('', `### ${section.section} thinking skills`, '', '| Skill code | Name | Pages |', '| --- | --- | --- |');
      for (const skill of section.skills) lines.push(`| \`${skill.code}\` | ${skill.name} | ${pageText(skill.pages)} |`);
    }
  }
  return lines.join('\n') + '\n';
}
