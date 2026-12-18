import type {
  TrafficCalendarDay,
  TrafficCohort,
  TrafficDataStatus,
  TrafficHourRow,
  TrafficPracticeModeFilter,
  TrafficQuietHour,
  TrafficReport,
  TrafficSectionFilter,
} from '@/api/admin'
import type { AdminLang } from '@/admin/admin-i18n'

export const TRAFFIC_TZ = 'Asia/Ho_Chi_Minh'
export const VN_OFFSET_MS = 7 * 60 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000

export const TRAFFIC_SECTION_OPTIONS: readonly TrafficSectionFilter[] = ['ALL', 'MATH', 'READING', 'SCIENCE', 'FULL']
export const TRAFFIC_MODE_OPTIONS: readonly TrafficPracticeModeFilter[] = [
  'ALL',
  'FULL_SIMULATION',
  'SECTION_PRACTICE',
  'NUMERIC_PRACTICE',
  'TOPIC_PRACTICE',
  'STANDARD_PRACTICE',
]

export const TRAFFIC_SECTION_LABELS: Record<AdminLang, Record<TrafficSectionFilter, string>> = {
  vi: {
    ALL: 'Tất cả phần thi',
    MATH: 'Toán học',
    READING: 'Đọc hiểu',
    SCIENCE: 'Khoa học',
    FULL: 'Bài thi thử đầy đủ',
  },
  en: {
    ALL: 'All sections',
    MATH: 'Math',
    READING: 'Reading',
    SCIENCE: 'Science',
    FULL: 'Full simulation',
  },
}

export const TRAFFIC_MODE_LABELS: Record<AdminLang, Record<TrafficPracticeModeFilter, string>> = {
  vi: {
    ALL: 'Tất cả chế độ',
    FULL_SIMULATION: 'Thi thử đầy đủ (100 câu)',
    SECTION_PRACTICE: 'Thi từng phần',
    NUMERIC_PRACTICE: 'Luyện điền số',
    TOPIC_PRACTICE: 'Luyện theo chuyên đề',
    STANDARD_PRACTICE: 'Luyện tập chuẩn',
  },
  en: {
    ALL: 'All modes',
    FULL_SIMULATION: 'Full simulation (100q)',
    SECTION_PRACTICE: 'Section test',
    NUMERIC_PRACTICE: 'Numeric practice',
    TOPIC_PRACTICE: 'Topic practice',
    STANDARD_PRACTICE: 'Standard practice',
  },
}

export const TRAFFIC_STATUS_LABELS: Record<AdminLang, Record<TrafficDataStatus, string>> = {
  vi: {
    OK: 'Đầy đủ',
    MISSING: 'Thiếu dữ liệu',
    SHED: 'Giảm tải',
    PARTIAL: 'Thiếu một phần',
    BEFORE_COLLECTION: 'Trước khi thu thập',
    FUTURE: 'Chưa tới',
  },
  en: {
    OK: 'Complete',
    MISSING: 'Missing',
    SHED: 'Shed',
    PARTIAL: 'Partial',
    BEFORE_COLLECTION: 'Before collection',
    FUTURE: 'Future',
  },
}

export const TRAFFIC_WEEKDAYS: Record<AdminLang, readonly string[]> = {
  vi: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
}

/** Parse a YYYY-MM-DD Vietnam date string into UTC midnight of that calendar date (for weekday/day math). */
function parseCalendarDateUtcMs(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const ms = Date.UTC(year, month - 1, day, 0, 0, 0, 0)
  const check = new Date(ms)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null
  }
  return ms
}

/** Add `deltaDays` to a YYYY-MM-DD date string. Returns null if invalid. */
export function shiftVnDateString(dateStr: string, deltaDays: number): string | null {
  const ms = parseCalendarDateUtcMs(dateStr)
  if (ms === null) return null
  return new Date(ms + deltaDays * DAY_MS).toISOString().slice(0, 10)
}

/** Return Monday-first weekday index (0 = Monday .. 6 = Sunday) for YYYY-MM-DD. */
export function vnWeekdayIndex(dateStr: string): number {
  const ms = parseCalendarDateUtcMs(dateStr)
  if (ms === null) return 0
  const sunFirst = new Date(ms).getUTCDay()
  return (sunFirst + 6) % 7
}

/** Format an ISO instant in Asia/Ho_Chi_Minh (+07:00) for admin UI display. */
export function formatVnDateTime(iso: string | null | undefined, lang: AdminLang = 'vi'): string {
  if (!iso) return lang === 'vi' ? 'Chưa có' : 'Not recorded'
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return iso
  const locale = lang === 'vi' ? 'vi-VN' : 'en-GB'
  return new Intl.DateTimeFormat(locale, {
    timeZone: TRAFFIC_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(ms)
}

/** Format a gap interval `[fromHourUtc, toHourUtc)` in Asia/Ho_Chi_Minh. */
export function formatVnGapWindow(fromHourUtc: string, toHourUtc: string, lang: AdminLang = 'vi'): string {
  return `${formatVnDateTime(fromHourUtc, lang)} → ${formatVnDateTime(toHourUtc, lang)} (UTC+7)`
}

/** Format a Vietnam YYYY-MM-DD date as compact DD/MM. */
export function formatShortVnDate(dateStr: string): string {
  const parts = dateStr.split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[2]}/${parts[1]}`
}

/** `2026-12-18` as `18/12/2026`, the Vietnamese day-month-year order, whatever the browser's date input shows. */
export function formatVnFullDate(dateStr: string): string {
  const parts = dateStr.split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

/** Format a nullable count without ever pretending missing/uncollected values are zero. */
export function formatTrafficCount(value: number | null | undefined, lang: AdminLang = 'vi'): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  return new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US').format(value)
}

/** Format a nullable signed delta (+N / -N / 0 / —). */
export function formatSignedDelta(value: number | null | undefined, lang: AdminLang = 'vi'): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  if (value === 0) return '0'
  const formatted = new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US').format(Math.abs(value))
  return value > 0 ? `+${formatted}` : `−${formatted}`
}

/** Compute submission rate percentage among started cohort attempts; returns null when denominator is 0 or null. */
export function cohortCompletionPercent(cohort: TrafficCohort | null | undefined): number | null {
  if (!cohort || typeof cohort.started !== 'number' || cohort.started <= 0 || typeof cohort.submitted !== 'number') {
    return null
  }
  return Math.round((cohort.submitted / cohort.started) * 100)
}

export type CalendarGridCell =
  | { kind: 'pad'; key: string }
  | { kind: 'day'; key: string; day: TrafficCalendarDay; index: number }

/** Arrange calendar days into Monday-first rows of 7 cells so the calendar aligns with weekdays. */
export function buildTrafficCalendarGrid(days: TrafficCalendarDay[]): CalendarGridCell[][] {
  if (!Array.isArray(days) || days.length === 0) return []
  const leading = vnWeekdayIndex(days[0].date)
  const flat: CalendarGridCell[] = []
  for (let i = 0; i < leading; i += 1) {
    flat.push({ kind: 'pad', key: `pad-start-${i}` })
  }
  days.forEach((day, index) => {
    flat.push({ kind: 'day', key: day.date, day, index })
  })
  const remainder = flat.length % 7
  if (remainder !== 0) {
    for (let i = 0; i < 7 - remainder; i += 1) {
      flat.push({ kind: 'pad', key: `pad-end-${i}` })
    }
  }
  const weeks: CalendarGridCell[][] = []
  for (let i = 0; i < flat.length; i += 7) {
    weeks.push(flat.slice(i, i + 7))
  }
  return weeks
}

/** Compute the target calendar date for keyboard arrow/Home/End navigation within `days`. */
export function nextCalendarDateForKey(days: TrafficCalendarDay[], currentDate: string, key: string): string | null {
  if (!Array.isArray(days) || days.length === 0) return null
  const index = days.findIndex((d) => d.date === currentDate)
  if (index === -1) return null
  let nextIndex = index
  if (key === 'ArrowRight') nextIndex = index + 1
  else if (key === 'ArrowLeft') nextIndex = index - 1
  else if (key === 'ArrowDown') nextIndex = index + 7
  else if (key === 'ArrowUp') nextIndex = index - 7
  else if (key === 'Home') nextIndex = 0
  else if (key === 'End') nextIndex = days.length - 1
  else return null
  if (nextIndex < 0 || nextIndex >= days.length) return null
  return days[nextIndex].date
}

export interface QuietAndPeakWindows {
  date: string
  timezone: string
  quietHours: TrafficQuietHour[]
  peakHours: Array<{ hour: number; label: string; peakConcurrent: number; starts: number }>
  hasOkHours: boolean
}

/** Extract quietest and busiest Vietnam hours from a traffic report without triggering any mutation. */
export function summarizeQuietAndPeakHours(report: TrafficReport | null | undefined): QuietAndPeakWindows | null {
  if (!report?.dayDetail) return null
  const okHours = (report.dayDetail.hours ?? []).filter((h) => h.dataStatus === 'OK')
  const quietHours = (report.dayDetail.quietHours ?? []).slice(0, 4)
  const peakHours = [...okHours]
    .filter((h) => (h.peakConcurrent ?? 0) > 0 || (h.starts ?? 0) > 0)
    .map((h) => ({
      hour: h.hour,
      label: h.label,
      peakConcurrent: h.peakConcurrent ?? 0,
      starts: h.starts ?? 0,
    }))
    .sort((a, b) => (b.peakConcurrent - a.peakConcurrent) || (b.starts - a.starts) || (a.hour - b.hour))
    .slice(0, 3)
  return {
    date: report.dayDetail.date,
    timezone: report.timezone || TRAFFIC_TZ,
    quietHours,
    peakHours,
    hasOkHours: okHours.length > 0,
  }
}

/** Format concise quiet-window guidance for the Live Release Preview panel. */
export function formatQuietWindowLine(windows: QuietAndPeakWindows | null | undefined, lang: AdminLang = 'vi'): string {
  const isVi = lang === 'vi'
  if (!windows || !windows.hasOkHours) {
    return isVi
      ? 'Chưa có đủ giờ đo hợp lệ hôm nay theo giờ Việt Nam (UTC+7).'
      : 'No measured Vietnam-time (UTC+7) hours available yet today.'
  }
  const quietText = windows.quietHours.length > 0
    ? windows.quietHours.slice(0, 3).map((h) => `${h.label} (${h.peakConcurrent})`).join(', ')
    : (isVi ? 'chưa rõ' : 'none')
  const peakText = windows.peakHours.length > 0
    ? windows.peakHours.slice(0, 2).map((h) => `${h.label} (${h.peakConcurrent})`).join(', ')
    : (isVi ? 'chưa có đỉnh mở bài' : 'no peak activity')
  return isVi
    ? `Khung giờ êm (${windows.date} · UTC+7): ${quietText} · Cao điểm bài đang mở: ${peakText}`
    : `Quieter hours (${windows.date} · UTC+7): ${quietText} · Peak open attempts: ${peakText}`
}

/** Neutralize status badge styles consistently across calendar, hourly table, and gaps. */
export function trafficStatusTone(status: TrafficDataStatus): string {
  switch (status) {
    case 'OK':
      return 'border-ink-green/40 bg-ink-green-wash text-ink-green'
    case 'SHED':
    case 'MISSING':
      return 'border-pen-red/50 bg-pen-red-wash text-pen-red'
    case 'PARTIAL':
      return 'border-ochre bg-ochre-wash text-ochre-text'
    case 'BEFORE_COLLECTION':
    case 'FUTURE':
    default:
      return 'border-rule bg-paper-recessed text-ink-secondary'
  }
}
