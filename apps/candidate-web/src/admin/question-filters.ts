import type { EffectiveDifficulty, QuestionSummary } from '@/api/admin'
import { levelOf } from './DifficultyBadge'

// The filters of the admin's question list. An empty value keeps every version.

/** The list's filter values: a section, a state (or AI_PASS: drafts the AI reviewer passed), a level (or UNRATED), a type, search text, missing explanation, author/batch, and live-published questions awaiting a PC recheck. */
export interface QuestionFilters {
  section: string
  stateName: string
  level: string
  type: string
  search: string
  missingExplanation?: boolean
  authorOrBatch?: string
  liveNeedsRecheck?: boolean
}

/** Whether a difficulty passes the level filter: EASY, MEDIUM or HARD in any case; UNRATED for no level or an unknown one. */
function levelMatches(difficulty: EffectiveDifficulty | null | undefined, level: string): boolean {
  return !level || (levelOf(difficulty?.level) ?? 'UNRATED') === level
}

/** The versions that pass every filter, in list order. The search looks in the text, the ids, the image codes and the taxonomy. Pure. */
export function filterQuestions(
  items: QuestionSummary[],
  { section, stateName, level, type, search, missingExplanation = false, authorOrBatch = '', liveNeedsRecheck = false }: QuestionFilters,
): QuestionSummary[] {
  const needle = search.trim().toLowerCase()
  const authorNeedle = authorOrBatch.trim().toLowerCase()
  return items.filter((item) => (!section || item.section === section) && (!stateName || (stateName === 'AI_PASS' ? item.aiReview === 'PASS' && item.state === 'DRAFT' : item.state === stateName))
    && levelMatches(item.difficulty, level)
    && (!type || item.interactionType === type)
    && (!missingExplanation || item.hasExplanation === false)
    && (!liveNeedsRecheck || item.liveTag?.needsRecheck === true)
    && (!authorNeedle || (item.author ?? '').toLowerCase().includes(authorNeedle) || (item.batchId ?? '').toLowerCase().includes(authorNeedle) || (item.exchangeId ?? '').toLowerCase().includes(authorNeedle))
    && (!needle || item.preview.toLowerCase().includes(needle) || item.displayId.toLowerCase().includes(needle)
      || item.imageCodes.some((code) => code.toLowerCase().includes(needle)) || item.questionId.includes(needle)
      || item.versionId.includes(needle) || item.taxonomy.toLowerCase().includes(needle)))
}
