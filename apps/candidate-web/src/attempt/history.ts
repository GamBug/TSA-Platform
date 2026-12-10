export interface LocalPracticeSectionScore {
  sectionId: 'math' | 'reading' | 'science'
  correctCount: number
  totalCount: number
}

export interface LocalPracticeEntry {
  id: string
  at: string
  mode: 'practice' | 'simulation'
  title: string
  correctCount: number
  totalCount: number
  sections?: LocalPracticeSectionScore[]
}

export const PRACTICE_HISTORY_KEY = 'tsa-student-web:history-v1'
export const PRACTICE_HISTORY_LIMIT = 50

function isValidEntry(value: unknown): value is LocalPracticeEntry {
  if (!value || typeof value !== 'object') return false
  const entry = value as Record<string, unknown>
  return typeof entry.id === 'string'
    && typeof entry.at === 'string'
    && (entry.mode === 'practice' || entry.mode === 'simulation')
    && typeof entry.title === 'string'
    && typeof entry.correctCount === 'number'
    && typeof entry.totalCount === 'number'
}

export function readPracticeHistory(storage?: Storage): LocalPracticeEntry[] {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
    if (!store) return []
    const raw = store.getItem(PRACTICE_HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidEntry).slice(0, PRACTICE_HISTORY_LIMIT)
  } catch {
    return []
  }
}

export function recordPracticeHistory(entry: LocalPracticeEntry, storage?: Storage): LocalPracticeEntry[] {
  const existing = readPracticeHistory(storage)
  const deduped = [entry, ...existing.filter((item) => item.id !== entry.id)].slice(0, PRACTICE_HISTORY_LIMIT)
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
    store?.setItem(PRACTICE_HISTORY_KEY, JSON.stringify(deduped))
  } catch { /* Ignore storage unavailability */ }
  return deduped
}

export function clearPracticeHistory(storage?: Storage): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
    store?.removeItem(PRACTICE_HISTORY_KEY)
  } catch { /* Ignore storage unavailability */ }
}
