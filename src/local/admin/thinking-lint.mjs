// Thinking-demand lint of new AI-studio questions (owner request 2026-12-06; rules in
// docs/guides/ai-studio/THINKING_DEMAND.md). Pure: it refuses the patterns that make questions easy to scan: stems that
// point to a paragraph, recall-heavy skill mixes, HARD questions that need one place only, passages of the wrong length.
// The thresholds are the constants below; relax the one that causes a loop and record the change.
import { blocksToText } from './bank-examples.mjs';

/** Passage blueprints the platform assigns, least used first. */
export const BLUEPRINTS = Object.freeze({
  'delayed-thesis': 'facts and cases first; the thesis appears only in the second half, never in the first paragraph',
  'problem-solutions': 'a problem, two or three competing solutions, an evaluated trade-off; the preferred one is argued, not announced',
  'two-viewpoints': 'two viewpoints presented fairly; the author\'s side is implied by word choice and by which objections get answered',
  'revised-explanation': 'a phenomenon, the usual explanation, evidence that does not fit, a revised explanation',
  'limited-finding': 'a finding, then a limitation (sample, method, context) that changes how far the conclusion reaches',
  'implied-comparison': 'two cases compared point by point; the main idea is the comparison\'s lesson, never stated in one sentence',
});
export const SKILLS = Object.freeze(['main-idea', 'detail', 'inference', 'evaluation', 'structure', 'author-view', 'vocabulary']);
/** Skill counts of a full passage: at least `min`, at most `max`. */
export const SKILL_LIMITS = Object.freeze({ 'main-idea': { min: 1 }, detail: { max: 2 }, inference: { min: 2 }, evaluation: { min: 2 },
  structure: { min: 1 }, 'author-view': { min: 1 }, vocabulary: { min: 1 } });
/** A passage with at least this many questions is a full passage: skill counts and length apply. */
export const FULL_PASSAGE_QUESTIONS = 8;
export const PASSAGE_WORDS = Object.freeze({ min: 800, max: 1000 });
export const MAX_PARAGRAPH_STEMS = 2;
export const MAX_FIRST_SENTENCE_PARAGRAPHS = 2;
export const HARD_MIN_PLACES = 2;

const ORDINALS = Object.freeze({ nhất: 1, một: 1, đầu: 1, 'mở đầu': 1, hai: 2, ba: 3, tư: 4, bốn: 4, năm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9, mười: 10 });
const REF = /đoạn(?:\s+văn)?(?:\s+(?:số|thứ))?\s*\(?((?:\d+|nhất|một|hai|ba|tư|bốn|năm|sáu|bảy|tám|chín|mười|đầu|mở đầu|cuối|kết(?:\s+bài)?)(?:\s*\)?\s*(?:,|và|-|–|đến|tới)\s*(?:đoạn\s*)?\(?(?:\d+|hai|ba|tư|bốn|năm|sáu|bảy|tám|chín|mười|cuối))*)/giu;

/** Distinct paragraphs a text names ("đoạn 2", "đoạn thứ ba", "đoạn 2 và 4", "đoạn cuối"), as keys. Pure. */
export function paragraphRefs(text) {
  const found = new Set();
  for (const match of String(text ?? '').normalize('NFC').matchAll(REF)) {
    for (const part of match[1].toLowerCase().split(/\s*(?:,|và|-|–|đến|tới)\s*/u)) {
      const clean = part.replace(/[()\s]+/g, ' ').replace(/^đoạn\s*/u, '').trim();
      if (!clean) continue;
      if (/^\d+$/.test(clean)) found.add(clean);
      else if (ORDINALS[clean]) found.add(String(ORDINALS[clean]));
      else if (/^(cuối|kết)/u.test(clean)) found.add('last');
    }
  }
  return found;
}

const skillOf = (question) => (question?.tags ?? []).filter((tag) => typeof tag === 'string' && tag.startsWith('skill-')).map((tag) => tag.slice(6));
const words = (blocks) => blocksToText(blocks ?? []).split(/\s+/).filter(Boolean).length;

/**
 * Thinking problems of a batch of new questions: [{ questionId, code, message }] (questionId null for a passage-wide
 * problem). Reading gets every rule; Science passages get the paragraph-stem rule. Pure.
 */
export function thinkingProblems(document, { section }) {
  const problems = [];
  if (section === 'MATH') return problems;
  const questions = document?.questions ?? [];
  const passages = new Map((document?.passages ?? []).map((passage) => [passage.passage_id, passage]));
  const groups = new Map();
  for (const question of questions) {
    if (!question?.passage_ref) continue;
    if (!groups.has(question.passage_ref)) groups.set(question.passage_ref, []);
    groups.get(question.passage_ref).push(question);
  }
  for (const [passageId, members] of groups) {
    const citing = members.filter((question) => paragraphRefs(blocksToText(question.content_blocks ?? [])).size > 0);
    for (const question of citing.filter((item) => ['MEDIUM', 'HARD'].includes(item.difficulty))) {
      problems.push({ questionId: question.question_id, code: 'STEM_CITES_PARAGRAPH', message: `a ${question.difficulty} stem must not name a paragraph: quote the phrase or ask about the whole text, so the student has to find the place` });
    }
    if (citing.length > MAX_PARAGRAPH_STEMS) {
      problems.push({ questionId: null, code: 'STEM_CITES_PARAGRAPH', message: `passage ${passageId}: ${citing.length} stems name a paragraph (${citing.map((question) => question.question_id).join(', ')}); at most ${MAX_PARAGRAPH_STEMS}, all of them EASY` });
    }
    if (section !== 'READING') continue;
    const untagged = members.filter((question) => skillOf(question).length !== 1 || !SKILLS.includes(skillOf(question)[0]));
    for (const question of untagged) {
      problems.push({ questionId: question.question_id, code: 'SKILL_MIX', message: `tag the question with exactly one skill: ${SKILLS.map((skill) => `skill-${skill}`).join(', ')}` });
    }
    if (members.length >= FULL_PASSAGE_QUESTIONS && untagged.length === 0) {
      const counts = Object.fromEntries(SKILLS.map((skill) => [skill, members.filter((question) => skillOf(question)[0] === skill).length]));
      const off = Object.entries(SKILL_LIMITS).filter(([skill, { min = 0, max = Infinity }]) => counts[skill] < min || counts[skill] > max);
      if (off.length) {
        problems.push({ questionId: null, code: 'SKILL_MIX', message: `passage ${passageId}: skills ${SKILLS.map((skill) => `${skill} ${counts[skill]}`).join(', ')}; `
          + `needed: ${off.map(([skill, { min, max }]) => (max !== undefined ? `${skill} at most ${max}` : `${skill} at least ${min}`)).join(', ')}. Rewrite questions to change their skill, not only their tag` });
      }
    }
    for (const question of members.filter((item) => item.difficulty === 'HARD')) {
      const places = paragraphRefs(blocksToText(question.explanation ?? [])).size;
      if (places < HARD_MIN_PLACES) {
        problems.push({ questionId: question.question_id, code: 'HARD_SINGLE_SPAN', message: `a HARD question must combine at least two separate places of the text, and its explanation must name both paragraphs ("đoạn 2 … đoạn 5"); this explanation names ${places}` });
      }
    }
    const passage = passages.get(passageId);
    if (passage && members.length >= FULL_PASSAGE_QUESTIONS) {
      const count = words(passage.content_blocks);
      if (count < PASSAGE_WORDS.min || count > PASSAGE_WORDS.max) {
        problems.push({ questionId: null, code: 'PASSAGE_LENGTH', message: `passage ${passageId} has ${count} words; a passage of ${members.length} questions needs ${PASSAGE_WORDS.min}-${PASSAGE_WORDS.max}` });
      }
    }
  }
  return problems;
}

/** The reviewer's paragraph audit turned into a FIX message, or null: passages with too many first-sentence paragraphs. Pure. */
export function paragraphProblem(audit, document) {
  const passages = new Set((document?.passages ?? []).map((passage) => passage.passage_id));
  const first = new Map();
  for (const entry of audit ?? []) {
    if (!passages.has(entry?.passage_id)) continue;
    if (!first.has(entry.passage_id)) first.set(entry.passage_id, []);
    if (String(entry.main_idea).toUpperCase() === 'FIRST') first.get(entry.passage_id).push(entry.paragraph);
  }
  const over = [...first].filter(([, list]) => list.length > MAX_FIRST_SENTENCE_PARAGRAPHS);
  if (over.length === 0) return null;
  return ['FIX · PARAGRAPHS: the reviewer found passages whose paragraphs open with their main idea, so a student finds',
    'the answers by reading first sentences. Restructure each listed passage (THINKING_DEMAND.md): at most 2 diễn dịch',
    'paragraphs, at least 2 quy nạp, at least 1 song hành or móc xích; keep its facts, its blueprint and the answers of its',
    'questions true (update the explanations\' paragraph numbers). Keep every other question byte for byte and send the whole batch again.', '',
    ...over.map(([id, list]) => `- ${id}: paragraphs ${list.join(', ')} state their main idea in the first sentence`)].join('\n');
}

/** Count of first-sentence paragraphs per passage of the audit. Pure. */
export function firstSentenceCounts(audit) {
  const counts = {};
  for (const entry of audit ?? []) {
    counts[entry.passage_id] ??= 0;
    if (String(entry.main_idea).toUpperCase() === 'FIRST') counts[entry.passage_id] += 1;
  }
  return counts;
}

/** `count` blueprints, least used first (ties in listed order); `usage` maps a name to how often it was used. Pure. */
export function assignBlueprints(usage, count) {
  const names = Object.keys(BLUEPRINTS);
  const used = { ...Object.fromEntries(names.map((name) => [name, 0])), ...(usage ?? {}) };
  const chosen = [];
  for (let index = 0; index < count; index += 1) {
    const next = [...names].sort((a, b) => used[a] - used[b] || names.indexOf(a) - names.indexOf(b))[0];
    chosen.push(next); used[next] += 1;
  }
  return chosen;
}

/** The blueprint lines of "This batch". Pure. */
export const blueprintInstructions = (names) => names.map((name, index) =>
  `Passage ${index + 1} blueprint: ${name}: ${BLUEPRINTS[name]}. Tag every question of the passage blueprint-${name} and with its skill-<name> tag (THINKING_DEMAND.md).`).join('\n');

/** The "raise the reasoning demand" message for questions the raters put below their slot. Pure. */
export function harderMessage(entries) {
  return ['FIX · HARDER: two independent difficulty raters rated these questions below the level of their slot. Raise the',
    'reasoning demand of each one to its slot (THINKING_DEMAND.md archetypes): more steps, two or more places combined, an',
    'inference or an evaluation instead of a lookup, a less routine task. Never raise it with outside knowledge, length or',
    'tricky wording, and keep exactly one defensible answer. Keep its id, type and passage; keep every other question byte',
    'for byte; send the whole batch again.', '',
    ...entries.map((entry) => `- ${entry.id}: slot ${entry.slot}, rated ${entry.rated}. Raters: ${entry.reasons.join(' | ')}`)].join('\n');
}
