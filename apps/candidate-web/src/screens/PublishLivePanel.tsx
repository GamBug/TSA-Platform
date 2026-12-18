import React, { useEffect, useMemo, useState } from 'react'
import { loadLivePublish, loadTrafficReport, startLivePublish, type LivePublishStatus, type TrafficReport } from '@/api/admin'
import type { AdminLang } from '@/admin/admin-i18n'
import { formatQuietWindowLine, summarizeQuietAndPeakHours, type QuietAndPeakWindows } from '@/admin/traffic-format'
import { buttonClass, Notice } from '@/ui/Shell'

function formatBackupAge(seconds: number | null | undefined, lang: AdminLang): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return lang === 'vi' ? 'không rõ' : 'unknown'
  }
  if (seconds < 60) return lang === 'vi' ? `${seconds} giây trước` : `${seconds}s ago`
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60)
    return lang === 'vi' ? `${m} phút trước` : `${m}m ago`
  }
  if (seconds < 86_400) {
    const h = Math.floor(seconds / 3600)
    return lang === 'vi' ? `${h} giờ trước` : `${h}h ago`
  }
  const d = Math.floor(seconds / 86_400)
  return lang === 'vi' ? `${d} ngày trước` : `${d}d ago`
}

function formatAuthority(authority: LivePublishStatus['authority'], lang: AdminLang): string {
  if (!authority) return lang === 'vi' ? 'chưa kiểm tra' : 'not checked'
  if (authority.mode === 'shared') {
    return lang === 'vi'
      ? 'Kho dùng chung (máy chủ giữ bản gốc · chỉ cập nhật mã)'
      : 'Shared Bank (VPS authoritative · code-only release)'
  }
  if (authority.mode === 'standalone') {
    return lang === 'vi'
      ? 'Độc lập (máy cá nhân tải kho đề lên)'
      : 'Standalone (PC uploads Bank)'
  }
  if (authority.mode === 'conflict') {
    return lang === 'vi'
      ? `Xung đột thẩm quyền (${authority.reason ?? 'khác nhau giữa PC và máy chủ'})`
      : `Authority conflict (${authority.reason ?? 'PC and server disagree'})`
  }
  return lang === 'vi'
    ? `Không rõ thẩm quyền (${authority.reason ?? 'không đọc được'})`
    : `Unknown authority (${authority.reason ?? 'unavailable'})`
}

export function PublishLivePreview({
  status,
  lang = 'en',
  quietWindows,
  onOpenTraffic,
}: {
  status: LivePublishStatus
  lang?: AdminLang
  quietWindows?: QuietAndPeakWindows | null
  onOpenTraffic?: () => void
}) {
  const isVi = lang === 'vi'
  const blockers = status.blockers ?? []
  const locale = isVi ? 'vi-VN' : 'en-US'
  const liveCommit = status.live?.commit ? status.live.commit.slice(0, 7) : null
  const plannedCommit = status.planned?.commit ? status.planned.commit.slice(0, 7) : null

  return (
    <div className="space-y-3" data-testid="publish-preview">
      {blockers.length > 0 && (
        <Notice tone="error" testId="publish-preview-blockers">
          <div className="space-y-1">
            <p className="font-semibold">
              {isVi ? 'Đã chặn đưa lên trang công khai vì chưa an toàn:' : 'Release blocked until safeguards pass:'}
            </p>
            <ul className="list-disc pl-5 space-y-0.5 text-xs">
              {blockers.map((blocker) => (
                <li key={`${blocker.code}:${blocker.message}`}>
                  <span className="font-mono font-semibold">{blocker.code}</span>: {blocker.message}
                </li>
              ))}
            </ul>
          </div>
        </Notice>
      )}
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5 border border-rule rounded-[4px] bg-paper-recessed p-3.5 text-xs">
        <div data-testid="publish-preview-target">
          <dt className="font-semibold text-ink-secondary">{isVi ? 'Đích triển khai' : 'Target'}</dt>
          <dd className="mt-0.5 font-mono text-ink break-words">
            {status.target
              ? `${status.target.sshTarget} · ${status.target.origin} · ${status.target.bankPath}${status.target.valid ? '' : ` (${isVi ? 'không hợp lệ' : 'invalid'})`}`
              : (isVi ? 'chưa kiểm tra' : 'unavailable')}
          </dd>
        </div>
        <div data-testid="publish-preview-release">
          <dt className="font-semibold text-ink-secondary">{isVi ? 'Phiên bản' : 'Release'}</dt>
          <dd className="mt-0.5 text-ink">
            <span className="font-mono">{status.live?.release ?? (isVi ? 'không rõ' : 'unavailable')}</span>
            {liveCommit ? <span className="font-mono text-ink-secondary"> ({liveCommit})</span> : null}
            {status.planned?.release ? (
              <>
                {' → '}
                <span className="font-mono">{status.planned.release}</span>
                {plannedCommit ? <span className="font-mono text-ink-secondary"> ({plannedCommit})</span> : null}
              </>
            ) : null}
          </dd>
        </div>
        <div data-testid="publish-preview-authority">
          <dt className="font-semibold text-ink-secondary">{isVi ? 'Quyền giữ kho đề' : 'Authority'}</dt>
          <dd className={`mt-0.5 ${status.authority && !status.authority.consistent ? 'text-pen-red font-semibold' : 'text-ink'}`}>
            {formatAuthority(status.authority, lang)}
          </dd>
        </div>
        <div data-testid="publish-preview-refresh">
          <dt className="font-semibold text-ink-secondary">{isVi ? 'Đồng bộ thành công gần nhất' : 'Last successful refresh'}</dt>
          <dd className="mt-0.5 text-ink tabular-figures">
            {status.sync?.lastRefreshAt
              ? new Date(status.sync.lastRefreshAt).toLocaleString(locale)
              : (isVi ? 'Chưa ghi nhận' : 'None recorded')}
            {status.sync?.remoteGeneration !== null && status.sync?.remoteGeneration !== undefined && status.authority?.mode !== 'shared'
              ? ` · gen ${status.sync.localGeneration ?? 0}/${status.sync.remoteGeneration}`
              : ''}
          </dd>
        </div>
        <div data-testid="publish-preview-queue">
          <dt className="font-semibold text-ink-secondary">{isVi ? 'Hàng đợi / xung đột' : 'Queue / conflicts'}</dt>
          <dd className={`mt-0.5 tabular-figures ${(status.sync?.conflicts ?? 0) > 0 || (status.sync?.pendingQueue ?? 0) > 0 ? 'text-pen-red font-semibold' : 'text-ink'}`}>
            {status.sync
              ? (isVi
                ? `Chờ gửi: ${status.sync.pendingQueue} · Xung đột: ${status.sync.conflicts}${status.sync.affected.length ? ` (${status.sync.affected.join(', ')})` : ''}`
                : `Pending: ${status.sync.pendingQueue} · Conflicts: ${status.sync.conflicts}${status.sync.affected.length ? ` (${status.sync.affected.join(', ')})` : ''}`)
              : (isVi ? 'không rõ' : 'unavailable')}
          </dd>
        </div>
        <div data-testid="publish-preview-backup">
          <dt className="font-semibold text-ink-secondary">{isVi ? 'Tuổi bản sao lưu' : 'Backup age'}</dt>
          <dd className={`mt-0.5 tabular-figures ${status.backup && !status.backup.available ? 'text-pen-red font-semibold' : 'text-ink'}`}>
            {status.backup
              ? (status.backup.available
                ? `${status.backup.latestName} (${formatBackupAge(status.backup.ageSeconds, lang)})`
                : (isVi ? `Thiếu bản sao lưu (${status.backup.reason ?? 'không tìm thấy'})` : `Missing (${status.backup.reason ?? 'none found'})`))
              : (isVi ? 'không rõ' : 'unavailable')}
          </dd>
        </div>
        <div data-testid="publish-preview-activity">
          <dt className="font-semibold text-ink-secondary">{isVi ? 'Bài thi đang mở' : 'Active attempts'}</dt>
          <dd className={`mt-0.5 tabular-figures ${status.activity && (!status.activity.reliable || (status.activity.totalActive ?? 0) > 0) ? 'text-pen-red font-semibold' : 'text-ink'}`}>
            {status.activity?.reliable
              ? (isVi
                ? `${status.activity.activeAttempts} đang làm · ${status.activity.reservations} giữ chỗ · ${status.activity.ungradedJobs} chờ chấm`
                : `${status.activity.activeAttempts} active · ${status.activity.reservations} reserved · ${status.activity.ungradedJobs} ungraded`)
              : (isVi
                ? `Chưa đọc được (${status.activity?.reason ?? 'chờ tín hiệu từ máy chủ'})`
                : `Unavailable (${status.activity?.reason ?? 'awaiting server signal'})`)}
          </dd>
        </div>
        <div data-testid="publish-preview-restart">
          <dt className="font-semibold text-ink-secondary">{isVi ? 'Tác động khởi động lại' : 'Restart impact'}</dt>
          <dd className="mt-0.5 text-ink">
            {status.restartImpact?.summary ?? (isVi ? 'Khởi động lại dịch vụ công khai.' : 'Restarts the public demo service.')}
          </dd>
        </div>
        {(quietWindows || onOpenTraffic) && (
          <div className="sm:col-span-2 pt-1.5 border-t border-rule flex flex-wrap items-center justify-between gap-2" data-testid="publish-preview-quiet">
            <div>
              <dt className="font-semibold text-ink-secondary">{isVi ? 'Khung giờ êm theo giờ Việt Nam (UTC+7)' : 'Quieter release windows (Vietnam time · UTC+7)'}</dt>
              <dd className="mt-0.5 text-ink tabular-figures">
                {formatQuietWindowLine(quietWindows, lang)}
              </dd>
            </div>
            {onOpenTraffic && (
              <button
                type="button"
                onClick={onOpenTraffic}
                data-testid="publish-preview-open-traffic"
                className="inline-flex items-center px-2.5 h-8 text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink hover:border-ink rounded-[4px] cursor-pointer shrink-0"
              >
                {isVi ? 'Mở lịch lưu lượng' : 'Open traffic calendar'}
              </button>
            )}
          </div>
        )}
      </dl>
    </div>
  )
}

export function PublishLivePanel({ lang = 'en', onError, onOpenTraffic }: {
  lang?: AdminLang; onError: (error: unknown) => void; onOpenTraffic?: () => void
}) {
  const isVi = lang === 'vi'
  const [status, setStatus] = useState<LivePublishStatus | null>(null)
  const [trafficReport, setTrafficReport] = useState<TrafficReport | null>(null)
  const [confirm, setConfirm] = useState('')
  const [starting, setStarting] = useState(false)
  const running = status?.job?.state === 'running'
  const busy = starting || running
  const canPublish = status ? (status.canPublish ?? (!status.statusError && (status.blockers?.length ?? 0) === 0)) : false
  const quietWindows = useMemo(() => summarizeQuietAndPeakHours(trafficReport), [trafficReport])

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const update = async (refresh: boolean) => {
      try {
        const next = await loadLivePublish(refresh)
        if (!active) return
        setStatus(next)
        if (next.job?.state === 'running') timer = setTimeout(() => void update(false), 1000)
      } catch (error) {
        if (active) onError(error)
      }
    }
    void update(!running)
    return () => { active = false; clearTimeout(timer) }
  }, [running, onError])

  useEffect(() => {
    if (!status) return
    let active = true
    const preferredSource = status.authority?.mode === 'shared' ? 'live' : 'auto'
    void loadTrafficReport({ source: preferredSource })
      .catch(() => (preferredSource === 'live' ? loadTrafficReport({ source: 'auto' }) : null))
      .then((report) => {
        if (active && report) setTrafficReport(report)
      })
      .catch(() => {
        // Traffic visibility is read-only and must never block or trigger release actions.
      })
    return () => { active = false }
  }, [status?.authority?.mode, status?.live?.release])

  async function start(mode: 'check' | 'publish') {
    setStarting(true)
    try {
      await startLivePublish(mode, confirm)
      setConfirm('')
      setStatus(await loadLivePublish())
    } catch (error) {
      onError(error)
    } finally {
      setStarting(false)
    }
  }

  const jobTone = status?.job?.state === 'succeeded' ? 'text-ink-green' : status?.job?.state === 'failed' ? 'text-pen-red' : 'text-ink'
  return (
    <section className="max-w-[820px] border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" aria-labelledby="publish-live-title" data-testid="admin-live">
      <div className="px-5 py-4 border-b border-rule flex flex-wrap items-baseline justify-between gap-2 bg-paper/45">
        <div>
          <h2 id="publish-live-title" className="font-display text-xl font-semibold text-ink">{isVi ? 'Đưa đề lên trang web công khai' : 'Publish to public demo'}</h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Live release <span className="font-mono text-ink">{status?.live?.release ?? 'unavailable'}</span> · Last publish {status?.lastPublish
              ? `${status.lastPublish.release} (${status.lastPublish.result}, ${new Date(status.lastPublish.at).toLocaleString()})`
              : 'none recorded'}
          </p>
        </div>
        <button className="inline-flex items-center justify-center px-3.5 h-9 text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink hover:border-ink rounded-[4px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          type="button" disabled={!status || busy} onClick={() => void start('check')}>{isVi ? 'Kiểm tra trước khi đưa lên' : 'Pre-flight check'}</button>
      </div>
      <div className="p-5 space-y-4">
        {status?.statusError && <Notice tone="error">{status.statusError}</Notice>}
        {status && <>
          <PublishLivePreview status={status} lang={lang} quietWindows={quietWindows} onOpenTraffic={onOpenTraffic} />
          <p className="text-sm border border-rule border-l-[3px] border-l-pen-red bg-pen-red-wash rounded-[4px] px-3.5 py-2.5">{status.warning}</p>
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
              <span>{lang === 'vi' ? 'Gõ ' : 'Type '}<span className="font-mono text-ink">{status.confirmation}</span>{lang === 'vi' ? ' để xác nhận' : ' to confirm'}</span>
              <input className="h-10 px-3 text-sm border border-rule-strong bg-paper-sheet rounded-[4px] focus:border-ink text-ink" value={confirm}
                disabled={busy || !canPublish} onChange={(event) => setConfirm(event.target.value)} />
            </label>
            <button className={buttonClass.primary} type="button" disabled={busy || !canPublish || confirm !== status.confirmation}
              onClick={() => void start('publish')}>{isVi ? 'Đưa lên trang web' : 'Publish to live'}</button>
          </div>
        </>}
        {status?.job && <div role="log" className="text-sm pt-2 border-t border-rule">
          <p className={`font-semibold text-xs ${jobTone}`}>{status.job.state === 'running' ? 'Running…' : status.job.state === 'succeeded' ? 'Completed' : 'Failed'}</p>
          <pre className="mt-2 text-xs whitespace-pre-wrap break-words bg-paper-recessed border border-rule rounded-[4px] p-3 max-h-[22rem] overflow-y-auto admin-scroll">{status.job.lines.join('\n')}</pre>
        </div>}
      </div>
    </section>
  )
}
