import React, { useState } from 'react'
import {
  AdminError,
  downloadAdminGeoExport,
  previewAdminGeoExport,
  type AdminGeoExportPreview,
  type AdminGeoStatus,
  type AuditSourceFilter,
} from '@/api/admin'
import type { AdminLang } from '@/admin/admin-i18n'
import { formatAuditTime, formatOutcomeLabel } from '@/admin/history-format'
import { Notice } from '@/ui/Shell'

/**
 * Check whether a keyboard event matches the unadvertised owner-only Ctrl+Alt+Shift+L shortcut.
 * Ignores key repeats and events originating while typing in form inputs or contentEditable elements.
 */
export function isGeoExportShortcut(event: {
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey?: boolean
  repeat?: boolean
  key?: string
  code?: string
  target?: { tagName?: string; isContentEditable?: boolean } | null
}): boolean {
  if (event.repeat) return false
  if (!event.ctrlKey || !event.altKey || !event.shiftKey || event.metaKey) return false
  const tag = (event.target?.tagName ?? '').toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) {
    return false
  }
  return event.code === 'KeyL' || (event.key ?? '').toLowerCase() === 'l'
}

export interface GeoExportModalProps {
  lang: AdminLang
  geoStatus: AdminGeoStatus | null
  filters: {
    from?: string
    to?: string
    account?: string
    outcome?: string
    source?: AuditSourceFilter
  }
  onClose: () => void
  previewFn?: typeof previewAdminGeoExport
  downloadFn?: typeof downloadAdminGeoExport
}

export function GeoExportModal({
  lang,
  geoStatus,
  filters,
  onClose,
  previewFn = previewAdminGeoExport,
  downloadFn = downloadAdminGeoExport,
}: GeoExportModalProps) {
  const isVi = lang === 'vi'
  const [password, setPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [needsTotp, setNeedsTotp] = useState(Boolean(geoStatus?.totpEnabled))
  const [preview, setPreview] = useState<AdminGeoExportPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null)

  const handlePreview = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await previewFn({
        password,
        ...(totpCode.trim() ? { totpCode: totpCode.trim() } : {}),
        ...(filters.from ? { from: filters.from } : {}),
        ...(filters.to ? { to: filters.to } : {}),
        ...(filters.account ? { account: filters.account } : {}),
        ...(filters.outcome ? { outcome: filters.outcome } : {}),
        ...(filters.source && filters.source !== 'all' ? { source: filters.source } : {}),
      })
      setPreview(result)
      setPassword('')
      setTotpCode('')
    } catch (failure) {
      if (failure instanceof AdminError && (failure.code === 'TOTP_REQUIRED' || failure.code === 'INVALID_TOTP')) {
        setNeedsTotp(true)
      }
      setError(failure instanceof Error ? failure.message : (isVi ? 'Không thể tạo bản xem trước.' : 'Could not load preview.'))
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmDownload = async () => {
    if (!preview) return
    setBusy(true)
    setError(null)
    try {
      const { filename, csv } = await downloadFn(preview.exportToken)
      if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof Blob !== 'undefined') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        a.rel = 'noopener'
        document.body.appendChild(a)
        a.click()
        a.remove()
        URL.revokeObjectURL(url)
      }
      setDownloadedFile(filename)
      setPreview(null)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : (isVi ? 'Không thể tải tệp CSV.' : 'Could not download CSV.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="geo-export-title"
      data-testid="geo-export-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
    >
      <div className="w-full max-w-[740px] max-h-[88vh] flex flex-col border border-rule-strong bg-paper-sheet rounded-[6px] shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-rule flex items-center justify-between gap-2 bg-paper/60">
          <h2 id="geo-export-title" className="font-display text-base font-semibold text-ink">
            {isVi ? 'Xuất báo cáo khu vực đăng nhập quản trị (CSV)' : 'Admin login geographic export (CSV)'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            data-testid="geo-export-close"
            className="h-7 px-2.5 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper-sheet text-ink hover:border-ink cursor-pointer"
          >
            {isVi ? 'Đóng' : 'Close'}
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto text-xs text-ink">
          <p className="border border-rule border-l-[3px] border-l-ochre bg-ochre-wash rounded-[4px] px-3 py-2 leading-relaxed">
            {isVi
              ? 'Chỉ xuất sự kiện đăng nhập quản trị trong tối đa 30 ngày gần nhất (không có địa chỉ IP gốc, mật khẩu, mã phiên hay dữ liệu thí sinh). Vị trí địa lý chỉ mang tính ước lượng; VPN hoặc mạng di động có thể lệch.'
              : 'Exports admin login events within at most the last 30 days (no raw IP addresses, passwords, tokens, or student data). Geolocation is approximate; VPNs or mobile carriers may be inaccurate.'}
          </p>

          {error && <Notice tone="error" testId="geo-export-error">{error}</Notice>}

          {downloadedFile && (
            <Notice tone="info" testId="geo-export-done">
              {isVi ? `Đã tải tệp ${downloadedFile} và ghi nhật ký xuất báo cáo.` : `Downloaded ${downloadedFile} and recorded export audit entry.`}
            </Notice>
          )}

          {!preview ? (
            <form onSubmit={(e) => void handlePreview(e)} className="space-y-3" data-testid="geo-export-reauth-form">
              <p className="text-ink-secondary">
                {isVi
                  ? 'Yêu cầu xác thực lại mật khẩu chủ sở hữu (AdminBao) trước khi xem trước dữ liệu xuất:'
                  : 'Re-enter the owner (AdminBao) password to preview the filtered geographic export:'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
                  <span>{isVi ? 'Mật khẩu AdminBao' : 'Owner password'}</span>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    data-testid="geo-export-password"
                    className="h-9 px-2.5 text-xs bg-paper text-ink border border-rule-strong rounded-[4px]"
                  />
                </label>
                {needsTotp && (
                  <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
                    <span>{isVi ? 'Mã xác thực 2FA / mã khôi phục' : '2FA / recovery code'}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      data-testid="geo-export-totp"
                      className="h-9 px-2.5 text-xs font-mono bg-paper text-ink border border-rule-strong rounded-[4px]"
                    />
                  </label>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  data-testid="geo-export-cancel"
                  className="h-9 px-3 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper-sheet text-ink cursor-pointer"
                >
                  {isVi ? 'Hủy' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={busy || !password}
                  data-testid="geo-export-preview-btn"
                  className="h-9 px-3.5 text-xs font-semibold border border-ink rounded-[4px] bg-ink text-paper-sheet cursor-pointer disabled:opacity-50"
                >
                  {isVi ? 'Xác thực & xem trước' : 'Verify & preview'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3" data-testid="geo-export-preview">
              <div className="flex flex-wrap items-center justify-between gap-2 text-ink-secondary">
                <span data-testid="geo-export-count">
                  {isVi
                    ? `Tìm thấy ${preview.totalRows} dòng hợp lệ${preview.capped ? ` (giới hạn từ ${preview.totalMatched})` : ''} · Độ chính xác: ${preview.precision}`
                    : `${preview.totalRows} row(s) ready${preview.capped ? ` (capped from ${preview.totalMatched})` : ''} · Precision: ${preview.precision}`}
                </span>
              </div>

              {preview.previewRows.length === 0 ? (
                <p className="text-ink-secondary py-2">
                  {isVi ? 'Không có bản ghi khu vực nào trong bộ lọc này.' : 'No geographic login records match these filters.'}
                </p>
              ) : (
                <div className="overflow-x-auto border border-rule rounded-[4px]">
                  <table className="admin-table w-full text-left border-collapse text-xs">
                    <thead className="bg-paper border-b border-rule text-ink-secondary">
                      <tr>
                        <th className="py-1.5 px-2">{isVi ? 'Thời gian (VN)' : 'Time (VN)'}</th>
                        <th className="py-1.5 px-2">{isVi ? 'Tài khoản' : 'Account'}</th>
                        <th className="py-1.5 px-2">{isVi ? 'Kết quả' : 'Outcome'}</th>
                        <th className="py-1.5 px-2">{isVi ? 'Máy chủ' : 'Host'}</th>
                        <th className="py-1.5 px-2">{isVi ? 'Khu vực ước lượng' : 'Approx. region'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule">
                      {preview.previewRows.map((row, idx) => (
                        <tr key={`${row.at}-${idx}`}>
                          <td className="py-1.5 px-2 font-mono whitespace-nowrap">{formatAuditTime(row.at, lang)}</td>
                          <td className="py-1.5 px-2">{row.actor ?? (row.claimedUsername ? `claimed:${row.claimedUsername}` : '—')}</td>
                          <td className="py-1.5 px-2">{formatOutcomeLabel(row.outcome, lang)}</td>
                          <td className="py-1.5 px-2 font-mono">{row.host ?? '—'}</td>
                          <td className="py-1.5 px-2">{row.regionLabel ?? row.geoStatus}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  data-testid="geo-export-cancel"
                  className="h-9 px-3 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper-sheet text-ink cursor-pointer"
                >
                  {isVi ? 'Hủy' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmDownload()}
                  data-testid="geo-export-confirm-btn"
                  className="h-9 px-3.5 text-xs font-semibold border border-pen-red rounded-[4px] bg-pen-red text-paper-sheet cursor-pointer disabled:opacity-50"
                >
                  {isVi ? 'Xác nhận tải CSV' : 'Confirm CSV download'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
