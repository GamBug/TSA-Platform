// Pre-made papers (ADR-017, ADR-019): each section card lists the owner's original papers, and the full-test card the full
// tests the owner put together from them. A section paper runs as a section test (v4); a full test as a full test (v6).
import { request, SimulationError } from './simulation'

export type PaperScope = 'MATH' | 'READING' | 'SCIENCE' | 'FULL'

export interface PaperOffering {
  offeringId: string
  name: string
  source: string
  section: Exclude<PaperScope, 'FULL'>
  questionCount: number
  durationSeconds: number
  /** Questions written to fill gaps of the original paper. */
  substituteCount: number
  /** How many times this student has taken the paper. */
  attemptCount: number
}

/** A full test the owner put together: a name and one paper per section. */
export interface HandPickedFullTest {
  fullTestId: string
  name: string
  papers: Record<Exclude<PaperScope, 'FULL'>, string>
  substituteCount: number
  attemptCount: number
}

export interface PaperCatalog {
  scope: PaperScope
  items: PaperOffering[]
  full: { available: boolean; questionCount: number; durationSeconds: number; attemptCount: number; tests: HandPickedFullTest[] } | null
}

/** One line of the "Đề soạn sẵn" list: a section paper or a full test. */
export interface PaperChoice {
  id: string
  name: string
  detail: string
  questionCount: number
  durationSeconds: number
  substituteCount: number
  attemptCount: number
}

/** The choices of a card's list. */
export function paperChoices(catalog: PaperCatalog): PaperChoice[] {
  const { full } = catalog
  if (full) {
    return full.tests.map(({ fullTestId, papers, ...test }) => ({ ...test, id: fullTestId, questionCount: full.questionCount,
      durationSeconds: full.durationSeconds, detail: `Toán: ${papers.MATH} · Đọc hiểu: ${papers.READING} · Khoa học: ${papers.SCIENCE}` }))
  }
  return catalog.items.map(({ offeringId, source, ...paper }) => ({ ...paper, id: offeringId, detail: source }))
}

export interface PaperReceipt { attemptId: string; formId: string; scope: PaperScope }

const MESSAGES: Record<string, string> = {
  NOT_FOUND: 'Đề này vừa được rút hoặc không còn mở. Hãy chọn đề khác.',
  FORM_UNAVAILABLE: 'Đề soạn sẵn này tạm thời chưa làm được. Hãy thử đề ngẫu nhiên.',
}

async function paperRequest<T>(path: string, body?: unknown): Promise<T> {
  try {
    return await request<T>(path, body)
  } catch (error) {
    if (error instanceof SimulationError && MESSAGES[error.code]) {
      throw new SimulationError(MESSAGES[error.code], error.code, error.status, error.details)
    }
    throw error
  }
}

export const papersApi = {
  list: (scope: PaperScope) => paperRequest<PaperCatalog>(`/api/v6/papers?scope=${scope}`),
  /** A section paper by its offering, or a full test by its id. */
  create: (target: string, scope: PaperScope) =>
    paperRequest<PaperReceipt>(`/api/v6/papers/${encodeURIComponent(target)}/attempts`, { scope }),
}
