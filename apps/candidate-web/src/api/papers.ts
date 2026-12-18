// Pre-made papers (ADR-017): each section card lists the owner's original papers, and the full-test card combines one
// paper per section. A section paper then runs as a section test (v4); the pre-made full test as a full test (v6).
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

export interface PaperCatalog {
  scope: PaperScope
  items: PaperOffering[]
  full: { available: boolean; questionCount: number; durationSeconds: number; attemptCount: number } | null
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
  /** A section paper by its offering, or the pre-made full test ('full'). */
  create: (target: string, scope: PaperScope) =>
    paperRequest<PaperReceipt>(`/api/v6/papers/${encodeURIComponent(target)}/attempts`, { scope }),
}
