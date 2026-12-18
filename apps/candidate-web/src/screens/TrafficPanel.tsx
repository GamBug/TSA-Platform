import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  loadTrafficReport,
  trafficCsvUrl,
  type TrafficCalendarDay,
  type TrafficDataStatus,
  type TrafficPracticeModeFilter,
  type TrafficQueryFilters,
  type TrafficReport,
  type TrafficSectionFilter,
  type TrafficSourceFilter,
} from '@/api/admin'
import type { AdminLang } from '@/admin/admin-i18n'
import { IconCalendar, IconDownload, IconRefresh } from '@/admin/AdminIcons'
import {
  buildTrafficCalendarGrid,
  cohortCompletionPercent,
  formatShortVnDate,
  formatSignedDelta,
  formatTrafficCount,
  formatVnDateTime,
  formatVnFullDate,
  formatVnGapWindow,
  nextCalendarDateForKey,
  shiftVnDateString,
  summarizeQuietAndPeakHours,
  TRAFFIC_MODE_LABELS,
  TRAFFIC_MODE_OPTIONS,
  TRAFFIC_SECTION_LABELS,
  TRAFFIC_SECTION_OPTIONS,
  TRAFFIC_STATUS_LABELS,
  TRAFFIC_WEEKDAYS,
  trafficStatusTone,
} from '@/admin/traffic-format'
import { Notice } from '@/ui/Shell'

const fieldClass = 'h-9 px-2 text-xs sm:text-[13px] bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink min-w-0'
const btnClass = 'inline-flex items-center justify-center gap-1.5 px-3 h-9 text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink hover:border-ink rounded-[4px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

function dayCellTone(day: TrafficCalendarDay, selected: boolean): string {
  const base = selected
    ? 'border-pen-red bg-ochre-wash ring-1 ring-pen-red'
    : 'border-rule hover:border-ink bg-paper-sheet'
  if (day.dataStatus === 'BEFORE_COLLECTION' || day.dataStatus === 'FUTURE') {
    return selected
      ? 'border-pen-red bg-paper-recessed ring-1 ring-pen-red text-ink-secondary'
      : 'border-dashed border-rule bg-paper-recessed/70 text-ink-secondary hover:border-ink'
  }
  if (day.dataStatus === 'MISSING' || day.dataStatus === 'SHED') {
    return selected
      ? 'border-pen-red bg-pen-red-wash ring-1 ring-pen-red'
      : 'border-pen-red/50 bg-pen-red-wash/60 hover:border-pen-red'
  }
  if (day.dataStatus === 'PARTIAL') {
    return selected
      ? 'border-pen-red bg-ochre-wash ring-1 ring-pen-red'
      : 'border-ochre bg-ochre-wash/60 hover:border-ink'
  }
  return base
}

function StatusPill({ status, lang }: { status: TrafficDataStatus; lang: AdminLang }) {
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 text-xs font-semibold border rounded-[3px] whitespace-nowrap ${trafficStatusTone(status)}`}>
      {TRAFFIC_STATUS_LABELS[lang][status]}
    </span>
  )
}

export interface TrafficPanelProps {
  lang?: AdminLang
  hasLiveChannel?: boolean
  canOpenReleasePreview?: boolean
  onOpenReleasePreview?: () => void
  onError?: (error: unknown) => void
  initialReport?: TrafficReport | null
  fetchReport?: (filters: TrafficQueryFilters) => Promise<TrafficReport>
}

export function TrafficPanel({
  lang = 'vi',
  hasLiveChannel = false,
  canOpenReleasePreview = false,
  onOpenReleasePreview,
  onError,
  initialReport = null,
  fetchReport = loadTrafficReport,
}: TrafficPanelProps) {
  const isVi = lang === 'vi'
  const [filters, setFilters] = useState<TrafficQueryFilters>(() => (
    initialReport
      ? {
          from: initialReport.filters.from,
          to: initialReport.filters.to,
          day: initialReport.filters.day,
          section: initialReport.filters.section,
          practiceMode: initialReport.filters.practiceMode,
          source: 'auto',
        }
      : { section: 'ALL', practiceMode: 'ALL', source: 'auto' }
  ))
  const [report, setReport] = useState<TrafficReport | null>(initialReport)
  const [loading, setLoading] = useState(!initialReport)
  const [localError, setLocalError] = useState<string | null>(null)
  const dayRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const load = useCallback(async (nextFilters: TrafficQueryFilters) => {
    setLoading(true)
    setLocalError(null)
    try {
      const next = await fetchReport(nextFilters)
      setReport(next)
      setFilters((prev) => ({
        ...prev,
        from: next.filters.from,
        to: next.filters.to,
        day: next.filters.day,
        section: next.filters.section,
        practiceMode: next.filters.practiceMode,
      }))
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : (isVi ? 'Không tải được dữ liệu lưu lượng.' : 'Could not load traffic report.')
      setLocalError(message)
      onError?.(failure)
    } finally {
      setLoading(false)
    }
  }, [fetchReport, isVi, onError])

  useEffect(() => {
    if (!initialReport) {
      void load(filters)
    }
    // Load initial report once on mount unless initialReport is supplied (e.g. SSR tests).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const applyFilters = (patch: Partial<TrafficQueryFilters>) => {
    const base: TrafficQueryFilters = {
      from: filters.from ?? report?.filters.from,
      to: filters.to ?? report?.filters.to,
      day: filters.day ?? report?.filters.day,
      section: filters.section ?? report?.filters.section ?? 'ALL',
      practiceMode: filters.practiceMode ?? report?.filters.practiceMode ?? 'ALL',
      source: filters.source ?? 'auto',
      ...patch,
    }
    if (base.from && base.to && base.from > base.to) {
      if (patch.from) base.to = base.from
      else base.from = base.to
    }
    if (base.day && base.from && base.day < base.from) base.day = base.from
    if (base.day && base.to && base.day > base.to) base.day = base.to
    setFilters(base)
    void load(base)
  }

  const applyPresetDays = (days: number) => {
    const anchorTo = filters.to ?? report?.filters.to
    if (!anchorTo) {
      applyFilters({})
      return
    }
    const nextFrom = shiftVnDateString(anchorTo, -(days - 1))
    if (!nextFrom) return
    applyFilters({ from: nextFrom, to: anchorTo, day: anchorTo })
  }

  const activeFilters: TrafficQueryFilters = {
    from: filters.from ?? report?.filters.from,
    to: filters.to ?? report?.filters.to,
    day: filters.day ?? report?.filters.day,
    section: filters.section ?? report?.filters.section ?? 'ALL',
    practiceMode: filters.practiceMode ?? report?.filters.practiceMode ?? 'ALL',
    source: filters.source ?? 'auto',
  }

  const weeks = useMemo(() => buildTrafficCalendarGrid(report?.calendar ?? []), [report?.calendar])
  const quietAndPeak = useMemo(() => summarizeQuietAndPeakHours(report), [report])

  const maxHourMetric = useMemo(() => {
    let max = 1
    for (const h of report?.dayDetail.hours ?? []) {
      const candidate = Math.max(h.starts ?? 0, h.peakConcurrent ?? 0)
      if (candidate > max) max = candidate
    }
    return max
  }, [report?.dayDetail.hours])

  const handleCalendarKeyDown = (dateStr: string, event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!report?.calendar) return
    const targetDate = nextCalendarDateForKey(report.calendar, dateStr, event.key)
    if (!targetDate) return
    event.preventDefault()
    dayRefs.current.get(targetDate)?.focus()
    applyFilters({ day: targetDate })
  }

  const dailyCsvHref = trafficCsvUrl({ ...activeFilters, granularity: 'daily' })
  const hourlyCsvHref = trafficCsvUrl({ ...activeFilters, granularity: 'hourly' })

  if (loading && !report) {
    return (
      <p role="status" className="text-sm text-ink-secondary py-6" data-testid="traffic-loading">
        {isVi ? 'Đang tải lịch lưu lượng thi…' : 'Loading exam traffic calendar…'}
      </p>
    )
  }

  return (
    <div className="grid gap-3 grid-cols-[minmax(0,1fr)] max-w-[1280px] pb-6" data-testid="admin-traffic">
      {/* Header strip */}
      <section className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <IconCalendar size={17} className="text-pen-red shrink-0" />
              <h2 className="font-display text-lg sm:text-xl font-semibold text-ink">
                {isVi ? 'Lịch lưu lượng thi' : 'Exam traffic calendar'}
              </h2>
              {report && (
                <span
                  data-testid="traffic-source-badge"
                  className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold border rounded-[3px] ${
                    report.source === 'live'
                      ? 'border-ink-green/50 bg-ink-green-wash text-ink-green'
                      : 'border-rule-strong bg-paper-recessed text-ink'
                  }`}
                >
                  {report.source === 'live'
                    ? (isVi ? 'Nguồn: Live' : 'Source: Live')
                    : (isVi ? 'Nguồn: Local' : 'Source: Local')}
                </span>
              )}
              <span
                data-testid="traffic-timezone"
                className="inline-flex items-center px-2 py-0.5 text-xs font-mono border border-rule rounded-[3px] bg-paper text-ink-secondary"
              >
                {report?.timezone ?? 'Asia/Ho_Chi_Minh'} (UTC+7)
              </span>
            </div>
            {report && (
              <p className="mt-1 text-xs text-ink-secondary flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                <span data-testid="traffic-last-refresh">
                  {isVi ? 'Làm mới gần nhất:' : 'Last refresh:'} {formatVnDateTime(report.lastRefreshAt, lang)}
                </span>
                <span data-testid="traffic-collection-start">
                  {isVi ? 'Bắt đầu thu thập:' : 'Collection started:'} {formatVnDateTime(report.collectionStartedAt, lang)}
                </span>
                <span>
                  {isVi
                    ? `Lưu chi tiết ${report.reporting.eventRetentionDays} ngày · tổng theo giờ ${report.reporting.hourlyRetentionMonths} tháng`
                    : `${report.reporting.eventRetentionDays}d events · ${report.reporting.hourlyRetentionMonths}mo hourly totals`}
                </span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void load(activeFilters)}
              disabled={loading}
              data-testid="traffic-refresh"
              className={btnClass}
            >
              <IconRefresh size={13} className={loading ? 'animate-spin' : ''} />
              {isVi ? 'Làm mới' : 'Refresh'}
            </button>
            <a
              href={dailyCsvHref}
              download
              data-testid="traffic-export-daily"
              className={btnClass}
            >
              <IconDownload size={13} />
              {isVi ? 'Tải CSV theo ngày' : 'Daily CSV'}
            </a>
            <a
              href={hourlyCsvHref}
              download
              data-testid="traffic-export-hourly"
              className={btnClass}
            >
              <IconDownload size={13} />
              {isVi ? 'Tải CSV theo giờ' : 'Hourly CSV'}
            </a>
          </div>
        </div>

        {/* Reading notes fold into one block; error notices below stay outside it so they are always seen. */}
        <details className="border border-rule rounded-[4px] bg-paper/60" data-testid="traffic-how-to-read"
          open={Boolean(report && (!report.reporting.enabled || report.reporting.excludedRehearsal))}>
          <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold text-ink">
            {isVi ? 'Cách đọc số liệu' : 'How to read these numbers'}
          </summary>
          <div className="px-3 pb-3 space-y-2">
            <p
              data-testid="traffic-open-attempts-note"
              className="border-l-[3px] border-l-ochre pl-3 text-xs leading-relaxed text-ink"
            >
              {isVi
                ? 'Lưu ý: Số bài đang mở đồng thời chỉ phản ánh các lượt thi đã bắt đầu nhưng chưa đóng (nộp bài, hết giờ hoặc hủy) trong khoảng thời gian trùng nhau; không chứng minh thí sinh đang trực tuyến.'
                : report?.reporting.openAttemptsNote ?? 'Open attempts reflect started unclosed exam intervals and do not prove active online presence.'}
            </p>
            {report && (!report.reporting.enabled || report.reporting.excludedRehearsal) && (
              <Notice tone="info" testId="traffic-disabled-notice">
                {report.reporting.excludedRehearsal
                  ? (isVi
                    ? 'Chế độ diễn tập (rehearsal) loại trừ toàn bộ lượt chạy diễn tập và kiểm thử khỏi thống kê lưu lượng.'
                    : 'Rehearsal mode excludes rehearsal and smoke runs from exam traffic totals.')
                  : (isVi
                    ? 'Chức năng ghi nhận lưu lượng thi hiện đang tắt.'
                    : 'Exam traffic recording is currently disabled.')}
              </Notice>
            )}
          </div>
        </details>

        {localError && <Notice tone="error" testId="traffic-error">{localError}</Notice>}

        {report && (report.reporting.stale || report.reporting.degraded) && (
          <Notice tone="error" testId="traffic-degraded-notice">
            {isVi
              ? `Dữ liệu lưu lượng có gián đoạn hoặc trễ đồng bộ${report.reporting.staleReason ? ` (${report.reporting.staleReason})` : ''}: ${report.reporting.shedEvents} sự kiện giảm tải · ${report.reporting.writeFailures} lỗi ghi.`
              : `Traffic reporting is degraded or stale${report.reporting.staleReason ? ` (${report.reporting.staleReason})` : ''}: ${report.reporting.shedEvents} shed event(s) · ${report.reporting.writeFailures} write failure(s).`}
          </Notice>
        )}
      </section>

      {/* Filters */}
      <section className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3.5" aria-label={isVi ? 'Bộ lọc lưu lượng' : 'Traffic filters'} data-testid="traffic-filters">
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="flex items-center gap-1.5 pb-0.5">
            <button type="button" onClick={() => applyPresetDays(7)} data-testid="traffic-preset-7d"
              className="px-2.5 h-8 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper text-ink hover:border-ink cursor-pointer">
              {isVi ? '7 ngày' : '7 days'}
            </button>
            <button type="button" onClick={() => applyPresetDays(30)} data-testid="traffic-preset-30d"
              className="px-2.5 h-8 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper text-ink hover:border-ink cursor-pointer">
              {isVi ? '30 ngày' : '30 days'}
            </button>
          </div>
          <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
            <span>{isVi ? 'Từ ngày (VN)' : 'From (VN)'}</span>
            <input
              type="date"
              className={fieldClass}
              value={activeFilters.from ?? ''}
              onChange={(e) => e.target.value && applyFilters({ from: e.target.value })}
              data-testid="traffic-filter-from"
            />
            {isVi && activeFilters.from && (
              <span className="text-xs font-normal text-ink-secondary tabular-figures" data-testid="traffic-filter-from-vn">{formatVnFullDate(activeFilters.from)}</span>
            )}
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
            <span>{isVi ? 'Đến ngày (VN)' : 'To (VN)'}</span>
            <input
              type="date"
              className={fieldClass}
              value={activeFilters.to ?? ''}
              onChange={(e) => e.target.value && applyFilters({ to: e.target.value })}
              data-testid="traffic-filter-to"
            />
            {isVi && activeFilters.to && (
              <span className="text-xs font-normal text-ink-secondary tabular-figures" data-testid="traffic-filter-to-vn">{formatVnFullDate(activeFilters.to)}</span>
            )}
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink-secondary min-w-[140px]">
            <span>{isVi ? 'Phần thi' : 'Section'}</span>
            <select
              className={fieldClass}
              value={activeFilters.section ?? 'ALL'}
              onChange={(e) => applyFilters({ section: e.target.value as TrafficSectionFilter })}
              data-testid="traffic-filter-section"
            >
              {TRAFFIC_SECTION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{TRAFFIC_SECTION_LABELS[lang][opt]}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink-secondary min-w-[165px]">
            <span>{isVi ? 'Chế độ thi' : 'Practice mode'}</span>
            <select
              className={fieldClass}
              value={activeFilters.practiceMode ?? 'ALL'}
              onChange={(e) => applyFilters({ practiceMode: e.target.value as TrafficPracticeModeFilter })}
              data-testid="traffic-filter-mode"
            >
              {TRAFFIC_MODE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{TRAFFIC_MODE_LABELS[lang][opt]}</option>
              ))}
            </select>
          </label>
          {hasLiveChannel && (
            <label className="grid gap-1 text-xs font-semibold text-ink-secondary min-w-[130px]">
              <span>{isVi ? 'Nguồn số liệu' : 'Source'}</span>
              <select
                className={fieldClass}
                value={activeFilters.source ?? 'auto'}
                onChange={(e) => applyFilters({ source: e.target.value as TrafficSourceFilter })}
                data-testid="traffic-filter-source"
              >
                <option value="auto">{isVi ? 'Tự động (Local)' : 'Auto (Local)'}</option>
                <option value="live">{isVi ? 'Live (VPS qua SSH)' : 'Live (VPS via SSH)'}</option>
                <option value="local">{isVi ? 'Local (máy cá nhân)' : 'Local (this PC)'}</option>
              </select>
            </label>
          )}
        </div>
      </section>

      {report && (
        <>
          {/* Summary KPI strip */}
          <section
            aria-label={isVi ? 'Tổng hợp trong khoảng ngày' : 'Range summary'}
            data-testid="traffic-summary"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5"
          >
            <article className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3">
              <p className="text-xs font-semibold text-ink-secondary">{isVi ? 'Lượt bắt đầu' : 'Starts'}</p>
              <p className="mt-1 text-xl font-bold tabular-figures text-ink" data-testid="traffic-total-starts">
                {formatTrafficCount(report.totals.starts, lang)}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary tabular-nums">
                {isVi ? 'Giữ chỗ:' : 'Reserved:'} {formatTrafficCount(report.totals.reservations, lang)}
              </p>
            </article>
            <article className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3">
              <p className="text-xs font-semibold text-ink-secondary">{isVi ? 'Đỉnh bài đang mở' : 'Peak open attempts'}</p>
              <p className="mt-1 text-xl font-bold tabular-figures text-ink" data-testid="traffic-total-peak">
                {formatTrafficCount(report.totals.peakConcurrent, lang)}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary">
                {isVi ? 'Không phải số người trực tuyến' : 'Not online people'}
              </p>
            </article>
            <article className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3">
              <p className="text-xs font-semibold text-ink-secondary">{isVi ? 'Nộp bài' : 'Submissions'}</p>
              <p className="mt-1 text-xl font-bold tabular-figures text-ink" data-testid="traffic-total-submissions">
                {formatTrafficCount(report.totals.submissions, lang)}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary tabular-nums">
                {isVi ? 'Tỉ lệ hoàn thành:' : 'Cohort rate:'}{' '}
                {cohortCompletionPercent(report.totals.cohort) !== null ? `${cohortCompletionPercent(report.totals.cohort)}%` : '—'}
              </p>
            </article>
            <article className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3">
              <p className="text-xs font-semibold text-ink-secondary">{isVi ? 'Hết giờ' : 'Expirations'}</p>
              <p className="mt-1 text-xl font-bold tabular-figures text-ink" data-testid="traffic-total-timeouts">
                {formatTrafficCount(report.totals.timeouts, lang)}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary tabular-nums">
                {isVi ? 'Hủy:' : 'Cancelled:'} {formatTrafficCount(report.totals.cancellations, lang)} · {isVi ? 'Vô hiệu:' : 'Invalid:'} {formatTrafficCount(report.totals.invalidations, lang)}
              </p>
            </article>
            <article className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3">
              <p className="text-xs font-semibold text-ink-secondary">{isVi ? 'Phòng chờ' : 'Waiting room'}</p>
              <p className="mt-1 text-xl font-bold tabular-figures text-ink" data-testid="traffic-total-waiting">
                {report.reporting.waitingRoomMeasured
                  ? formatTrafficCount(report.totals.waitingRoomHits, lang)
                  : (isVi ? 'Chưa đo' : 'Not measured')}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary">
                {report.reporting.waitingRoomMeasured
                  ? (isVi ? 'Lượt chuyển phòng chờ' : 'Measured redirects')
                  : (isVi ? 'Chưa bật bộ đếm phòng chờ' : 'Waiting room not measured')}
              </p>
            </article>
            <article className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3">
              <p className="text-xs font-semibold text-ink-secondary">{isVi ? 'Trạng thái dữ liệu' : 'Data status'}</p>
              <div className="mt-1.5" data-testid="traffic-total-status">
                <StatusPill status={report.totals.dataStatus} lang={lang} />
              </div>
              <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                {isVi
                  ? `Thiếu ${report.totals.missingHours}g · Giảm tải ${report.totals.shedHours}g · Chưa thu ${report.totals.uncollectedHours}g`
                  : `${report.totals.missingHours}h missing · ${report.totals.shedHours}h shed · ${report.totals.uncollectedHours}h uncollected`}
              </p>
            </article>
          </section>

          {/* 7-day & 30-day comparisons + Cohort completion */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {[
              { id: '7d', title: isVi ? 'So sánh 7 ngày' : '7-day comparison', data: report.comparisons.last7Days },
              { id: '30d', title: isVi ? 'So sánh 30 ngày' : '30-day comparison', data: report.comparisons.last30Days },
            ].map(({ id, title, data }) => (
              <section
                key={id}
                data-testid={`traffic-compare-${id}`}
                className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">{title}</h3>
                  <StatusPill status={data.dataStatus} lang={lang} />
                </div>
                <p className="text-xs text-ink-secondary tabular-nums">
                  {data.from} → {data.to} {isVi ? 'so với' : 'vs'} {data.previous.from} → {data.previous.to}{' '}
                  ({TRAFFIC_STATUS_LABELS[lang][data.previous.dataStatus]})
                </p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs tabular-nums">
                  <div>
                    <dt className="text-ink-secondary">{isVi ? 'Bắt đầu' : 'Starts'}</dt>
                    <dd className="font-semibold text-ink">
                      {formatTrafficCount(data.starts, lang)} <span className="text-ink-secondary">({formatSignedDelta(data.deltas.starts, lang)})</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-secondary">{isVi ? 'Nộp bài' : 'Submissions'}</dt>
                    <dd className="font-semibold text-ink">
                      {formatTrafficCount(data.submissions, lang)} <span className="text-ink-secondary">({formatSignedDelta(data.deltas.submissions, lang)})</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-secondary">{isVi ? 'Hết giờ' : 'Expirations'}</dt>
                    <dd className="font-semibold text-ink">
                      {formatTrafficCount(data.timeouts, lang)} <span className="text-ink-secondary">({formatSignedDelta(data.deltas.timeouts, lang)})</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-secondary">{isVi ? 'Đỉnh bài đang mở' : 'Peak open'}</dt>
                    <dd className="font-semibold text-ink">
                      {formatTrafficCount(data.peakConcurrent, lang)} <span className="text-ink-secondary">({formatSignedDelta(data.deltas.peakConcurrent, lang)})</span>
                    </dd>
                  </div>
                </dl>
              </section>
            ))}

            {/* Start-cohort completion with pending kept separate */}
            <section
              data-testid="traffic-cohort"
              className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3.5 space-y-2"
            >
              <h3 className="text-sm font-semibold text-ink">
                {isVi ? 'Hoàn thành theo nhóm ngày bắt đầu' : 'Completion by start cohort'}
              </h3>
              <p className="text-xs text-ink-secondary">
                {isVi
                  ? 'Các bài chưa đóng được tách riêng thành Đang chờ xử lý.'
                  : 'Unclosed attempts remain separate as Pending.'}
              </p>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs tabular-nums">
                <div>
                  <dt className="text-ink-secondary">{isVi ? 'Đã bắt đầu (khoảng)' : 'Started (range)'}</dt>
                  <dd className="font-semibold text-ink">{formatTrafficCount(report.totals.cohort.started, lang)}</dd>
                </div>
                <div>
                  <dt className="text-ink-secondary">{isVi ? 'Đã nộp' : 'Submitted'}</dt>
                  <dd className="font-semibold text-ink">
                    {formatTrafficCount(report.totals.cohort.submitted, lang)}
                    {cohortCompletionPercent(report.totals.cohort) !== null ? ` (${cohortCompletionPercent(report.totals.cohort)}%)` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-secondary">{isVi ? 'Hết giờ' : 'Expired'}</dt>
                  <dd className="font-semibold text-ink">{formatTrafficCount(report.totals.cohort.timedOut, lang)}</dd>
                </div>
                <div>
                  <dt className="text-ink-secondary">{isVi ? 'Vô hiệu hóa' : 'Invalidated'}</dt>
                  <dd className="font-semibold text-ink">{formatTrafficCount(report.totals.cohort.invalidated, lang)}</dd>
                </div>
                <div className="col-span-2 border-t border-rule pt-1.5">
                  <dt className="text-ink-secondary">{isVi ? 'Đang chờ (chưa đóng)' : 'Pending (still open, separate)'}</dt>
                  <dd className={`font-semibold ${(report.totals.cohort.pending ?? 0) > 0 ? 'text-pen-red' : 'text-ink'}`} data-testid="traffic-cohort-pending">
                    {formatTrafficCount(report.totals.cohort.pending, lang)}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Calendar Grid */}
          <section className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3.5 sm:p-4 space-y-3" aria-labelledby="traffic-calendar-title">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 id="traffic-calendar-title" className="font-display text-base font-semibold text-ink">
                  {isVi ? 'Lịch lượt bắt đầu theo ngày (giờ Việt Nam)' : 'Daily starts calendar (Vietnam time)'}
                </h3>
                <p className="text-xs text-ink-secondary">
                  {isVi
                    ? 'Chọn một ngày hoặc dùng phím mũi tên / Home / End để xem chi tiết từng giờ.'
                    : 'Select a day or use Arrow keys / Home / End to inspect its 24 Vietnam hours.'}
                </p>
              </div>
              <span className="text-xs text-ink-secondary tabular-nums">
                {report.filters.from} → {report.filters.to}
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-xs font-semibold text-ink-secondary">
              {TRAFFIC_WEEKDAYS[lang].map((dayName) => (
                <div key={dayName} className="py-1">{dayName}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="grid" aria-label={isVi ? 'Lịch lưu lượng' : 'Traffic calendar'} data-testid="traffic-calendar">
              {weeks.flatMap((week) => week.map((cell) => {
                if (cell.kind === 'pad') {
                  return <div key={cell.key} aria-hidden="true" className="min-h-[54px] sm:min-h-[64px] rounded-[4px] bg-paper/40" />
                }
                const { day } = cell
                const selected = day.date === report.dayDetail.date
                const hasGap = day.gapHours > 0 || day.shedHours > 0
                const uncollected = day.dataStatus === 'BEFORE_COLLECTION' || day.dataStatus === 'FUTURE'
                return (
                  <button
                    key={day.date}
                    ref={(el) => {
                      if (el) dayRefs.current.set(day.date, el)
                      else dayRefs.current.delete(day.date)
                    }}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${day.date}: ${uncollected ? TRAFFIC_STATUS_LABELS[lang][day.dataStatus] : `${day.starts ?? 0} ${isVi ? 'lượt bắt đầu' : 'starts'}, ${isVi ? 'đỉnh mở' : 'peak open'} ${day.peakConcurrent ?? 0}`}${hasGap ? `, ${day.gapHours + day.shedHours}h gap` : ''}`}
                    data-testid={`traffic-day-${day.date}`}
                    onClick={() => applyFilters({ day: day.date })}
                    onKeyDown={(e) => handleCalendarKeyDown(day.date, e)}
                    className={`min-w-0 min-h-[54px] sm:min-h-[64px] p-1 sm:p-2 rounded-[4px] border text-left flex flex-col justify-between cursor-pointer transition-colors ${dayCellTone(day, selected)}`}
                  >
                    <span className="flex items-center justify-between gap-0.5 text-xs sm:text-xs font-mono leading-none">
                      <span className={selected ? 'font-bold text-pen-red' : 'text-ink-secondary'}>{formatShortVnDate(day.date)}</span>
                      {hasGap && (
                        <span className="text-xs font-bold text-pen-red" title={TRAFFIC_STATUS_LABELS[lang][day.dataStatus]}>!</span>
                      )}
                    </span>
                    <span className="mt-1 text-xs sm:text-sm font-bold tabular-figures leading-tight text-ink truncate">
                      {uncollected ? '—' : formatTrafficCount(day.starts, lang)}
                    </span>
                    <span className="hidden sm:block text-xs text-ink-secondary tabular-nums truncate">
                      {uncollected
                        ? TRAFFIC_STATUS_LABELS[lang][day.dataStatus]
                        : `${isVi ? 'đỉnh' : 'pk'} ${formatTrafficCount(day.peakConcurrent, lang)}`}
                    </span>
                  </button>
                )
              }))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary pt-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[2px] border border-rule bg-paper-sheet inline-block" aria-hidden="true" />
                {isVi ? 'Đo đủ (0 = thật sự 0 lượt)' : 'Measured (0 = true zero)'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[2px] border border-ochre bg-ochre-wash inline-block" aria-hidden="true" />
                {isVi ? 'Thiếu một phần' : 'Partial data'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[2px] border border-pen-red/50 bg-pen-red-wash inline-block" aria-hidden="true" />
                {isVi ? 'Thiếu / Giảm tải' : 'Missing / Shed'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[2px] border border-dashed border-rule bg-paper-recessed inline-block" aria-hidden="true" />
                {isVi ? '— = Trước khi thu thập / Chưa tới' : '— = Before collection / Future'}
              </span>
            </div>
          </section>

          {/* Selected Day Drill-Down & Quiet Hours */}
          <section
            className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3.5 sm:p-4 space-y-3"
            data-testid="traffic-day-detail"
            aria-labelledby="traffic-day-detail-title"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id="traffic-day-detail-title" className="font-display text-base font-semibold text-ink">
                    {isVi ? `Chi tiết theo giờ · ${report.dayDetail.date} (UTC+7)` : `Hourly drill-down · ${report.dayDetail.date} (UTC+7)`}
                  </h3>
                  <StatusPill status={report.dayDetail.totals.dataStatus} lang={lang} />
                </div>
                <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                  {isVi ? 'Bắt đầu:' : 'Starts:'} <strong className="text-ink">{formatTrafficCount(report.dayDetail.totals.starts, lang)}</strong> ·{' '}
                  {isVi ? 'Nộp:' : 'Submissions:'} <strong className="text-ink">{formatTrafficCount(report.dayDetail.totals.submissions, lang)}</strong> ·{' '}
                  {isVi ? 'Hết giờ:' : 'Expirations:'} <strong className="text-ink">{formatTrafficCount(report.dayDetail.totals.timeouts, lang)}</strong> ·{' '}
                  {isVi ? 'Đỉnh bài đang mở:' : 'Peak open:'} <strong className={(report.dayDetail.totals.peakConcurrent ?? 0) > 0 ? 'text-pen-red' : 'text-ink'}>{formatTrafficCount(report.dayDetail.totals.peakConcurrent, lang)}</strong> ·{' '}
                  {isVi ? 'Đang chờ (nhóm ngày):' : 'Cohort pending:'} <strong className="text-ink">{formatTrafficCount(report.dayDetail.totals.cohort.pending, lang)}</strong>
                </p>
              </div>
            </div>

            {/* Quiet & Peak windows linked to Release Preview */}
            <div
              data-testid="traffic-quiet-hours"
              className="border border-rule rounded-[4px] bg-paper-recessed/70 p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-1 min-w-0">
                <p className="font-semibold text-ink">
                  {isVi ? 'Khung giờ êm gợi ý cho bảo trì / phát hành (giờ Việt Nam):' : 'Quieter windows for maintenance / releases (Vietnam time):'}
                </p>
                <p className="text-ink-secondary tabular-nums">
                  {quietAndPeak?.quietHours.length
                    ? quietAndPeak.quietHours.map((h) => `${h.label} (${isVi ? 'đỉnh mở' : 'peak open'} ${h.peakConcurrent}, ${isVi ? 'bắt đầu' : 'starts'} ${h.starts})`).join(' · ')
                    : (isVi ? 'Chưa có giờ đo hợp lệ trong ngày này.' : 'No measured hours on this day yet.')}
                  {quietAndPeak?.peakHours.length ? (
                    <>
                      {' · '}
                      <span className="text-pen-red font-semibold">
                        {isVi ? 'Cao điểm:' : 'Peak:'}{' '}
                        {quietAndPeak.peakHours.map((h) => `${h.label} (${h.peakConcurrent})`).join(', ')}
                      </span>
                    </>
                  ) : null}
                </p>
              </div>
              {canOpenReleasePreview && onOpenReleasePreview && (
                <button
                  type="button"
                  onClick={onOpenReleasePreview}
                  data-testid="traffic-open-release-preview"
                  className={btnClass}
                >
                  {isVi ? 'Mở xem trước phát hành' : 'Open release preview'}
                </button>
              )}
            </div>

            {/* Compact 24h bar strip (visual only; full accessible table directly below) */}
            <div aria-hidden="true" className="grid grid-cols-12 sm:grid-cols-24 gap-1 items-end h-14 pt-2 border-b border-rule pb-1">
              {report.dayDetail.hours.map((h) => {
                const uncollected = h.dataStatus === 'BEFORE_COLLECTION' || h.dataStatus === 'FUTURE'
                const val = uncollected ? 0 : Math.max(h.starts ?? 0, h.peakConcurrent ?? 0)
                const pct = val > 0 ? Math.max(12, Math.round((val / maxHourMetric) * 100)) : 4
                const barTone = h.dataStatus === 'MISSING' || h.dataStatus === 'SHED'
                  ? 'bg-pen-red/70'
                  : uncollected
                    ? 'bg-rule'
                    : (h.peakConcurrent ?? 0) > 0
                      ? 'bg-pen-red'
                      : 'bg-ink-secondary/40'
                return (
                  <div key={h.hour} className="flex flex-col items-center justify-end h-full min-w-0" title={`${h.label}: ${val}`}>
                    <div className={`w-full rounded-t-[2px] ${barTone}`} style={{ height: `${pct}%` }} />
                    <span className="text-xs font-mono text-ink-muted leading-none mt-0.5">{String(h.hour).padStart(2, '0')}</span>
                  </div>
                )
              })}
            </div>

            {/* Accessible hourly table */}
            <div className="overflow-x-auto">
              <table className="admin-table w-full text-xs border-collapse tabular-nums" data-testid="traffic-hourly-table">
                <caption className="sr-only">
                  {isVi
                    ? `Bảng lưu lượng theo 24 giờ Việt Nam ngày ${report.dayDetail.date}, lọc ${TRAFFIC_SECTION_LABELS[lang][report.filters.section]} và ${TRAFFIC_MODE_LABELS[lang][report.filters.practiceMode]}`
                    : `24-hour Vietnam time exam traffic table for ${report.dayDetail.date}, filtered by ${TRAFFIC_SECTION_LABELS[lang][report.filters.section]} and ${TRAFFIC_MODE_LABELS[lang][report.filters.practiceMode]}`}
                </caption>
                <thead>
                  <tr className="border-b border-rule-strong text-ink-secondary">
                    <th scope="col" className="py-2 pr-3 text-left font-semibold whitespace-nowrap">{isVi ? 'Giờ (VN)' : 'Hour (VN)'}</th>
                    <th scope="col" className="px-2 py-2 text-left font-semibold whitespace-nowrap">{isVi ? 'Trạng thái' : 'Status'}</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold whitespace-nowrap">{isVi ? 'Bắt đầu' : 'Starts'}</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold whitespace-nowrap">{isVi ? 'Nộp bài' : 'Submits'}</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold whitespace-nowrap">{isVi ? 'Hết giờ' : 'Expiries'}</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold whitespace-nowrap">{isVi ? 'Đỉnh đang mở' : 'Peak open'}</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold whitespace-nowrap">{isVi ? 'Giữ chỗ' : 'Reserved'}</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold whitespace-nowrap">{isVi ? 'Hủy' : 'Cancelled'}</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold whitespace-nowrap">{isVi ? 'Vô hiệu' : 'Invalid'}</th>
                    <th scope="col" className="px-2 py-2 text-right font-semibold whitespace-nowrap">{isVi ? 'Phòng chờ' : 'Waiting room'}</th>
                    <th scope="col" className="pl-2 py-2 text-right font-semibold whitespace-nowrap">{isVi ? 'Nhóm giờ (Nộp/Hết giờ/Chờ)' : 'Cohort (Sub/Exp/Pend)'}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.dayDetail.hours.map((h) => {
                    const uncollected = h.dataStatus === 'BEFORE_COLLECTION' || h.dataStatus === 'FUTURE'
                    return (
                      <tr key={h.hour} className="border-t border-rule hover:bg-paper/60" data-testid={`traffic-hour-row-${h.hour}`}>
                        <th scope="row" className="py-1.5 pr-3 text-left font-mono font-semibold text-ink whitespace-nowrap">
                          {h.label}
                        </th>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          <StatusPill status={h.dataStatus} lang={lang} />
                        </td>
                        <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(h.starts, lang)}</td>
                        <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(h.submissions, lang)}</td>
                        <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(h.timeouts, lang)}</td>
                        <td className={`px-2 py-1.5 text-right font-semibold ${!uncollected && (h.peakConcurrent ?? 0) > 0 ? 'text-pen-red' : 'text-ink'}`}>{uncollected ? '—' : formatTrafficCount(h.peakConcurrent, lang)}</td>
                        <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(h.reservations, lang)}</td>
                        <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(h.cancellations, lang)}</td>
                        <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(h.invalidations, lang)}</td>
                        <td className="px-2 py-1.5 text-right">
                          {uncollected
                            ? '—'
                            : report.reporting.waitingRoomMeasured
                              ? formatTrafficCount(h.waitingRoomHits, lang)
                              : (isVi ? 'Chưa đo' : 'N/M')}
                        </td>
                        <td className="pl-2 py-1.5 text-right whitespace-nowrap text-ink-secondary">
                          {uncollected
                            ? '—'
                            : `${formatTrafficCount(h.cohort.submitted, lang)} / ${formatTrafficCount(h.cohort.timedOut, lang)} / ${formatTrafficCount(h.cohort.pending, lang)}`}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Daily accessible table for keyboard & screen-reader parity with CSV */}
            <details className="pt-2 border-t border-rule">
              <summary className="cursor-pointer text-xs font-semibold text-ink-secondary hover:text-ink">
                {isVi ? 'Xem bảng tổng hợp từng ngày (đồng bộ với CSV theo ngày)' : 'View daily summary table (matches daily CSV)'}
              </summary>
              <div className="overflow-x-auto mt-2">
                <table className="admin-table w-full text-xs border-collapse tabular-nums" data-testid="traffic-daily-table">
                  <caption className="sr-only">
                    {isVi ? 'Bảng tổng hợp lưu lượng theo ngày (giờ Việt Nam)' : 'Daily exam traffic summary table (Vietnam time)'}
                  </caption>
                  <thead>
                    <tr className="border-b border-rule-strong text-ink-secondary">
                      <th scope="col" className="py-1.5 pr-3 text-left font-semibold">{isVi ? 'Ngày (VN)' : 'Date (VN)'}</th>
                      <th scope="col" className="px-2 py-1.5 text-left font-semibold">{isVi ? 'Trạng thái' : 'Status'}</th>
                      <th scope="col" className="px-2 py-1.5 text-right font-semibold">{isVi ? 'Bắt đầu' : 'Starts'}</th>
                      <th scope="col" className="px-2 py-1.5 text-right font-semibold">{isVi ? 'Nộp bài' : 'Submits'}</th>
                      <th scope="col" className="px-2 py-1.5 text-right font-semibold">{isVi ? 'Hết giờ' : 'Expiries'}</th>
                      <th scope="col" className="px-2 py-1.5 text-right font-semibold">{isVi ? 'Đỉnh đang mở' : 'Peak open'}</th>
                      <th scope="col" className="pl-2 py-1.5 text-right font-semibold">{isVi ? 'Chờ (nhóm ngày)' : 'Pending'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.calendar.map((d) => {
                      const uncollected = d.dataStatus === 'BEFORE_COLLECTION' || d.dataStatus === 'FUTURE'
                      return (
                        <tr key={d.date} className="border-t border-rule">
                          <th scope="row" className="py-1.5 pr-3 text-left font-mono font-semibold text-ink">{d.date}</th>
                          <td className="px-2 py-1.5"><StatusPill status={d.dataStatus} lang={lang} /></td>
                          <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(d.starts, lang)}</td>
                          <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(d.submissions, lang)}</td>
                          <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(d.timeouts, lang)}</td>
                          <td className="px-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(d.peakConcurrent, lang)}</td>
                          <td className="pl-2 py-1.5 text-right">{uncollected ? '—' : formatTrafficCount(d.cohort.pending, lang)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          </section>

          {/* Data gaps section */}
          <section className="border border-rule-strong rounded-[6px] bg-paper-sheet p-3.5 sm:p-4 space-y-2" data-testid="traffic-gaps">
            <h3 className="text-sm font-semibold text-ink">
              {isVi ? 'Khoảng thiếu hoặc giảm tải dữ liệu' : 'Data gaps & shed intervals'}
            </h3>
            {report.gaps.length === 0 ? (
              <p className="text-xs text-ink-secondary">
                {isVi
                  ? 'Không ghi nhận khoảng thiếu (MISSING) hoặc giảm tải (SHED) trong khoảng ngày đã chọn.'
                  : 'No MISSING or SHED intervals recorded in the selected date range.'}
              </p>
            ) : (
              <ul className="divide-y divide-rule text-xs">
                {report.gaps.map((gap, index) => (
                  <li key={`${gap.fromHourUtc}-${gap.status}-${index}`} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="flex flex-wrap items-center gap-2">
                      <StatusPill status={gap.status} lang={lang} />
                      <span className="font-mono text-ink">{formatVnGapWindow(gap.fromHourUtc, gap.toHourUtc, lang)}</span>
                    </span>
                    <span className="text-ink-secondary">
                      {gap.reason}
                      {gap.shedCount > 0 ? ` · ${gap.shedCount} ${isVi ? 'sự kiện giảm tải' : 'shed'}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}
