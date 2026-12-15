import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  loadAdminGeoStatus, loadAuditLog, loadQuestions, undoLatestChange, undoReverseChange,
  type AdminAuditEntry, type AdminAuditResponse, type AdminGeoStatus, type AuditCategoryFilter, type AuditIdentityFilter,
  type AuditQueryFilters, type AuditSourceFilter, type Overview,
} from '@/api/admin'
import { ADMIN_COPY, type AdminLang } from '@/admin/admin-i18n'
import { ConfirmModal, type ConfirmModalState } from '@/admin/ConfirmModal'
import { GeoExportModal, isGeoExportShortcut } from '@/admin/GeoExportModal'
import {
  describeAuditEntry, formatAuditTime, formatIdentityBadge, formatOutcomeLabel, formatSourceLabel,
  isBankChange, latestBankChange, reloadedAfter, reverseUndoFor,
} from '@/admin/history-format'
import { Notice } from '@/ui/Shell'

const CATEGORY_LABELS: Record<AdminLang, Record<AuditCategoryFilter, string>> = {
  vi: {
    all: 'Tất cả',
    login: 'Đăng nhập (chi tiết)',
    auth: 'Đăng nhập & bảo mật',
    bank: 'Thay đổi kho đề',
    accounts: 'Tài khoản',
    feedback: 'Phản hồi thí sinh',
    denied: 'Bị từ chối',
    other: 'Khác',
  },
  en: {
    all: 'All',
    login: 'Sign-in attempts',
    auth: 'Sign-in & security',
    bank: 'Bank changes',
    accounts: 'Accounts',
    feedback: 'Student feedback',
    denied: 'Refused',
    other: 'Other',
  },
}

const IDENTITY_LABELS: Record<AdminLang, Record<AuditIdentityFilter, string>> = {
  vi: { all: 'Mọi danh tính', verified: 'Đã xác thực', claimed_only: 'Chỉ tên đã nhập (chưa xác thực)' },
  en: { all: 'All identities', verified: 'Verified identity', claimed_only: 'Claimed only (unverified)' },
}

const SOURCE_LABELS: Record<AdminLang, Record<AuditSourceFilter, string>> = {
  vi: { all: 'Tất cả nguồn', local: 'Máy cá nhân (Local)', live: 'Trực tuyến (Live)' },
  en: { all: 'All sources', local: 'Local', live: 'Live' },
}

const OUTCOME_OPTIONS = ['', 'SUCCESS', 'FAILED', 'LOCKED', 'TOTP_REQUIRED', 'INVALID_TOTP', 'ORIGIN_REJECTED', 'DENIED', 'STARTED'] as const

const selectClass = 'h-9 px-2 text-xs sm:text-[13px] bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink'

function outcomeBadgeClass(outcome: string): string {
  const code = outcome.toUpperCase()
  if (code === 'SUCCESS' || code === 'STARTED') return 'border-ink-green/40 bg-ink-green-wash text-ink-green'
  if (code === 'TOTP_REQUIRED' || code === 'REOPENED') return 'border-ochre bg-ochre-wash text-ochre-text'
  return 'border-pen-red/40 bg-pen-red-wash text-pen-red'
}

function identityBadgeClass(kind: 'verified' | 'claimed' | 'anonymous'): string {
  if (kind === 'verified') return 'border-ink-green/40 bg-ink-green-wash text-ink-green'
  if (kind === 'claimed') return 'border-ochre bg-ochre-wash text-ochre-text'
  return 'border-rule-strong bg-paper text-ink-secondary'
}

/**
 * The owner's change & login history: shows verified vs claimed identities, masked IPs, host/source separation,
 * rotation & write-failure surfacing, server-backed filters, and Bank change undo controls.
 */
export function HistoryView({
  lang,
  overview,
  onChanged,
  onError,
  initialResponse = null,
  fetchAudit = loadAuditLog,
}: {
  lang: AdminLang
  overview: Overview
  onChanged: () => Promise<void>
  onError: (failure: unknown) => void
  initialResponse?: AdminAuditResponse | null
  fetchAudit?: (filters: AuditQueryFilters) => Promise<AdminAuditResponse>
}) {
  const c = ADMIN_COPY[lang]
  const isVi = lang === 'vi'
  const [response, setResponse] = useState<AdminAuditResponse | null>(initialResponse)
  const [names, setNames] = useState<Record<string, string>>({})
  const [accountFilter, setAccountFilter] = useState('')
  const [identityFilter, setIdentityFilter] = useState<AuditIdentityFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState<AuditCategoryFilter>('all')
  const [outcomeFilter, setOutcomeFilter] = useState('')
  const [sourceFilter, setSourceFilter] = useState<AuditSourceFilter>('all')
  const [fromFilter, setFromFilter] = useState('')
  const [toFilter, setToFilter] = useState('')
  const [limitFilter, setLimitFilter] = useState(200)
  const [modal, setModal] = useState<ConfirmModalState | null>(null)
  const [geoStatus, setGeoStatus] = useState<AdminGeoStatus | null>(null)
  const [geoModalOpen, setGeoModalOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(initialResponse === null)

  const currentFilters = useMemo<AuditQueryFilters>(() => ({
    limit: limitFilter,
    ...(accountFilter.trim() ? { account: accountFilter.trim() } : {}),
    ...(identityFilter !== 'all' ? { identityType: identityFilter } : {}),
    ...(categoryFilter !== 'all' ? { category: categoryFilter } : {}),
    ...(outcomeFilter ? { outcome: outcomeFilter } : {}),
    ...(sourceFilter !== 'all' ? { source: sourceFilter } : {}),
    ...(fromFilter ? { from: fromFilter } : {}),
    ...(toFilter ? { to: toFilter } : {}),
  }), [limitFilter, accountFilter, identityFilter, categoryFilter, outcomeFilter, sourceFilter, fromFilter, toFilter])

  useEffect(() => {
    if (initialResponse !== null) return
    let cancelled = false
    loadQuestions()
      .then((questions) => {
        if (!cancelled) setNames(Object.fromEntries(questions.items.map((item) => [item.versionId, item.displayId])))
      })
      .catch(() => {})
    loadAdminGeoStatus()
      .then((st) => { if (!cancelled) setGeoStatus(st) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [initialResponse])

  useEffect(() => {
    if (overview.role !== 'OWNER' || geoStatus?.exportEnabled === false) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (isGeoExportShortcut(event as unknown as Parameters<typeof isGeoExportShortcut>[0])) {
        event.preventDefault()
        setGeoModalOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [overview.role, geoStatus?.exportEnabled])

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const audit = await fetchAudit(currentFilters)
      setResponse(audit)
    } catch (failure) { onError(failure) }
    finally { setLoading(false) }
  }, [fetchAudit, currentFilters, onError])

  useEffect(() => {
    if (initialResponse !== null) return
    void reload()
  }, [reload, initialResponse])

  const entries = response?.items ?? null
  const knownAccounts = useMemo(() => {
    const set = new Set<string>()
    for (const entry of entries ?? []) {
      if (entry.actor) set.add(entry.actor)
      if (entry.claimedUsername) set.add(entry.claimedUsername)
    }
    return [...set]
  }, [entries])

  const latest = useMemo(() => (entries ? latestBankChange(entries) : null), [entries])
  const writeStatus = response?.writeStatus ?? overview.auditWriteStatus
  const coverage = response?.coverage

  const hasActiveFilters = Boolean(
    accountFilter.trim() || identityFilter !== 'all' || categoryFilter !== 'all'
    || outcomeFilter || sourceFilter !== 'all' || fromFilter || toFilter,
  )

  const resetFilters = () => {
    setAccountFilter('')
    setIdentityFilter('all')
    setCategoryFilter('all')
    setOutcomeFilter('')
    setSourceFilter('all')
    setFromFilter('')
    setToFilter('')
    setLimitFilter(200)
  }

  const reloadWarning = (entry: AdminAuditEntry) => (entries && reloadedAfter(entries, entry) ? ` ${c.undoReloadWarning}` : '')

  const confirmRestore = (backup: string) => {
    if (!latest) return
    setModal({
      title: c.undoRestoreTitle,
      body: `${c.undoRestoreBody}${reloadWarning(latest)}`,
      confirmLabel: c.undoConfirmBtn,
      danger: true,
      check: 'notice',
      onConfirm: async () => {
        setBusy(true)
        try {
          await undoLatestChange(backup)
          setModal(null)
          await reload()
          await onChanged()
        } catch (failure) { setModal(null); onError(failure) } finally { setBusy(false) }
      },
    })
  }

  const confirmReverse = (entry: AdminAuditEntry) => {
    const undo = reverseUndoFor(entry)
    if (!undo) return
    setModal({
      title: c.undoReverseTitle,
      body: `${describeAuditEntry(entry, lang, names)}.${reloadWarning(entry)}`,
      confirmLabel: c.undoConfirmBtn,
      danger: true,
      check: 'notice',
      onConfirm: async () => {
        setBusy(true)
        try {
          const result = await undoReverseChange({ versionId: undo.versionId, action: undo.action, fromSection: undo.fromSection, ofAt: entry.at })
          setModal(null)
          if (!result.ok) { onError(new Error(result.output || result.code || 'Undo failed')); return }
          await reload()
          await onChanged()
        } catch (failure) { setModal(null); onError(failure) } finally { setBusy(false) }
      },
    })
  }

  const undoControl = (entry: AdminAuditEntry) => {
    if (overview.readOnly) return null
    if (entry === latest && overview.historyUndo?.backup) {
      return overview.historyUndo.backupExists ? (
        <button type="button" data-testid="admin-history-undo-latest" onClick={() => confirmRestore(overview.historyUndo!.backup!)}
          className="shrink-0 inline-flex items-center px-2.5 h-8 text-xs font-semibold border border-pen-red/60 bg-paper-sheet text-pen-red hover:bg-pen-red-wash cursor-pointer rounded-[4px]">
          {c.historyUndoLatest}
        </button>
      ) : <span className="shrink-0 text-[11px] text-ink-secondary">{c.historyBackupGone}</span>
    }
    const undo = reverseUndoFor(entry)
    if (undo) {
      return (
        <button type="button" data-testid="admin-history-undo" onClick={() => confirmReverse(entry)}
          className="shrink-0 inline-flex items-center px-2.5 h-8 text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink hover:border-ink cursor-pointer rounded-[4px]">
          {c.historyUndo}
        </button>
      )
    }
    return isBankChange(entry) ? <span className="shrink-0 text-[11px] text-ink-secondary">{c.historyNoReverse}</span> : null
  }

  const coverageReasons: string[] = []
  if (coverage) {
    if (coverage.hasRotatedFile) {
      coverageReasons.push(isVi
        ? 'Nhật ký đã xoay vòng (.1): chỉ giữ tệp hiện tại và tệp .1, các sự kiện cũ hơn trước đó không còn trên đĩa.'
        : 'Log rotation (.1) active: showing current and .1 files; older entries prior to .1 are no longer on disk.')
    }
    if (coverage.truncatedByLimit) {
      coverageReasons.push(isVi
        ? `Đang hiển thị ${entries?.length ?? 0}/${response?.totalMatched ?? 0} bản ghi khớp bộ lọc.`
        : `Showing ${entries?.length ?? 0} of ${response?.totalMatched ?? 0} matching records.`)
    }
    if (coverage.malformedLines > 0) {
      coverageReasons.push(isVi
        ? `Đã bỏ qua ${coverage.malformedLines} dòng nhật ký bị hỏng.`
        : `Skipped ${coverage.malformedLines} malformed audit line(s).`)
    }
    if (coverage.readError) {
      coverageReasons.push(isVi
        ? `Lỗi đọc nhật ký (${coverage.readError.code}).`
        : `Audit read error (${coverage.readError.code}).`)
    }
    if ((coverage.memoryDroppedCount ?? 0) > 0) {
      coverageReasons.push(isVi
        ? `Bộ nhớ đệm đã loại ${coverage.memoryDroppedCount} bản ghi cũ.`
        : `In-memory ring buffer dropped ${coverage.memoryDroppedCount} older entry(ies).`)
    }
  }

  return (
    <div data-testid="admin-history-view" className="flex-1 flex flex-col min-h-0 gap-2">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary border border-rule rounded-[4px] bg-paper/50 px-3 py-1.5"
        data-testid="admin-history-host-banner">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{isVi ? 'Nguồn nhật ký máy chủ hiện tại:' : 'Current host audit source:'}</span>
          <span className="px-1.5 py-0.5 rounded-[3px] border border-rule-strong bg-paper-sheet font-semibold text-ink">
            {formatSourceLabel(response?.source ?? (overview.liveAdminEnabled || overview.readOnly ? 'live' : 'local'), lang)}
          </span>
          {response?.host && <span className="font-mono">{response.host}</span>}
          {typeof response?.totalMatched === 'number' && (
            <span className="tabular-figures">
              · {entries?.length ?? 0}/{response.totalMatched} {isVi ? 'bản ghi' : 'records'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {hasActiveFilters && (
            <button type="button" onClick={resetFilters} data-testid="admin-history-reset"
              className="h-7 px-2 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper-sheet text-ink hover:border-ink cursor-pointer">
              {c.clearFilters}
            </button>
          )}
          {overview.role === 'OWNER' && geoStatus?.exportEnabled !== false && (
            <button type="button" onClick={() => setGeoModalOpen(true)} data-testid="admin-history-geo-export"
              className="h-7 px-2.5 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper-sheet text-ink hover:border-ink cursor-pointer">
              {isVi ? 'Xuất khu vực (CSV)' : 'Geo export (CSV)'}
            </button>
          )}
          <button type="button" onClick={() => void reload()} disabled={loading} data-testid="admin-history-refresh"
            className="h-7 px-2.5 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper-sheet text-ink hover:border-ink cursor-pointer disabled:opacity-50">
            {isVi ? 'Làm mới' : 'Refresh'}
          </button>
        </div>
      </div>

      {writeStatus && writeStatus.failedCount > 0 && (
        <Notice tone="error" testId="admin-history-write-error">
          {isVi
            ? `Cảnh báo: Ghi nhật ký bảo mật thất bại ${writeStatus.failedCount} lần${writeStatus.lastError ? ` (${writeStatus.lastError.code})` : ''}. Một số sự kiện gần đây có thể chưa được lưu.`
            : `Warning: Audit log persistence failed ${writeStatus.failedCount} time(s)${writeStatus.lastError ? ` (${writeStatus.lastError.code})` : ''}. Recent security events may be missing.`}
        </Notice>
      )}

      {coverage && !coverage.complete && coverageReasons.length > 0 && (
        <Notice tone="info" testId="admin-history-coverage-warning">
          {isVi ? 'Phạm vi nhật ký chưa đầy đủ: ' : 'Incomplete audit coverage: '}
          {coverageReasons.join(' ')}
        </Notice>
      )}

      <div className="shrink-0 flex flex-wrap items-end gap-2 pb-1">
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-secondary">
          {c.historyFilterUser}
          <input
            type="text"
            list="admin-history-accounts-list"
            value={accountFilter}
            onChange={(event) => setAccountFilter(event.target.value)}
            placeholder={isVi ? 'Tài khoản hoặc tên nhập…' : 'Actor or claimed username…'}
            data-testid="admin-history-user-filter"
            className={`${selectClass} w-44`}
          />
          <datalist id="admin-history-accounts-list">
            {knownAccounts.map((actor) => <option key={actor} value={actor} />)}
          </datalist>
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-secondary">
          {isVi ? 'Loại danh tính' : 'Identity'}
          <select value={identityFilter} onChange={(event) => setIdentityFilter(event.target.value as AuditIdentityFilter)}
            data-testid="admin-history-identity-filter" className={selectClass}>
            {(Object.keys(IDENTITY_LABELS[lang]) as AuditIdentityFilter[]).map((key) => (
              <option key={key} value={key}>{IDENTITY_LABELS[lang][key]}</option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-secondary">
          {c.historyFilterAction}
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as AuditCategoryFilter)}
            data-testid="admin-history-action-filter" className={selectClass}>
            {(Object.keys(CATEGORY_LABELS[lang]) as AuditCategoryFilter[]).map((key) => (
              <option key={key} value={key}>{CATEGORY_LABELS[lang][key]}</option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-secondary">
          {isVi ? 'Kết quả' : 'Outcome'}
          <select value={outcomeFilter} onChange={(event) => setOutcomeFilter(event.target.value)}
            data-testid="admin-history-outcome-filter" className={selectClass}>
            <option value="">{c.historyAll}</option>
            {OUTCOME_OPTIONS.filter(Boolean).map((code) => (
              <option key={code} value={code}>{formatOutcomeLabel(code, lang)}</option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-secondary">
          {isVi ? 'Môi trường' : 'Source'}
          <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as AuditSourceFilter)}
            data-testid="admin-history-source-filter" className={selectClass}>
            {(Object.keys(SOURCE_LABELS[lang]) as AuditSourceFilter[]).map((key) => (
              <option key={key} value={key}>{SOURCE_LABELS[lang][key]}</option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-secondary">
          {isVi ? 'Từ ngày (VN)' : 'From (VN)'}
          <input type="date" value={fromFilter} onChange={(event) => setFromFilter(event.target.value)}
            data-testid="admin-history-from" className={selectClass} />
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-secondary">
          {isVi ? 'Đến ngày (VN)' : 'To (VN)'}
          <input type="date" value={toFilter} onChange={(event) => setToFilter(event.target.value)}
            data-testid="admin-history-to" className={selectClass} />
        </label>
      </div>

      {entries === null ? (
        <p className="text-sm text-ink-secondary">{c.loadingBank}</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-ink-secondary" data-testid="admin-history-empty">{c.historyEmpty}</p>
      ) : (
        <ul className="admin-scroll flex-1 overflow-y-auto pr-0.5 divide-y divide-rule" data-testid="admin-history-list">
          {entries.map((entry, index) => {
            const identity = formatIdentityBadge(entry, lang)
            return (
              <li key={`${entry.at}-${entry.action}-${index}`} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-sm text-ink">
                    {describeAuditEntry(entry, lang, names)}
                    {entry === latest && (
                      <span className="ml-2 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-ink text-paper-sheet align-middle">{c.historyLatestNote}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-secondary">
                    <span className={`px-1.5 py-0.5 rounded-[3px] border font-semibold ${identityBadgeClass(identity.kind)}`}
                      data-testid="admin-history-identity">
                      {identity.text}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded-[3px] border font-semibold ${outcomeBadgeClass(entry.outcome)}`}
                      data-testid="admin-history-outcome">
                      {formatOutcomeLabel(entry.outcome, lang)}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-[3px] border border-rule bg-paper text-ink"
                      data-testid="admin-history-source">
                      {formatSourceLabel(entry.source, lang)}
                    </span>
                    <span className="font-mono" data-testid="admin-history-host">{entry.host ?? '—'}</span>
                    <span className="font-mono" title={isVi ? 'Địa chỉ IP đã được ẩn bớt phần định danh thiết bị' : 'Masked IP address'}
                      data-testid="admin-history-ip">
                      IP: {entry.ip}
                    </span>
                    <span data-testid="admin-history-region">
                      {isVi ? 'Khu vực:' : 'Region:'} {entry.region ?? (isVi ? 'Chưa tra cứu' : 'Not enriched')}
                    </span>
                    <span className="font-mono tabular-figures" data-testid="admin-history-time">
                      {formatAuditTime(entry.at, lang)}
                    </span>
                  </div>
                </div>
                {undoControl(entry)}
              </li>
            )
          })}
        </ul>
      )}
      {modal && <ConfirmModal lang={lang} modal={modal} busy={busy} onClose={() => setModal(null)} />}
      {geoModalOpen && overview.role === 'OWNER' && (
        <GeoExportModal
          lang={lang}
          geoStatus={geoStatus}
          filters={{
            from: fromFilter || undefined,
            to: toFilter || undefined,
            account: accountFilter.trim() || undefined,
            outcome: outcomeFilter || undefined,
            source: sourceFilter,
          }}
          onClose={() => setGeoModalOpen(false)}
        />
      )}
    </div>
  )
}
