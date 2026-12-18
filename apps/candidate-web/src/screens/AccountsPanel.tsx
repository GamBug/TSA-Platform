import React, { useCallback, useEffect, useState } from 'react'
import {
  beginTotpSetup, createAccount, disableTotp, loadAccounts, loadAdminSessions, loadAuditLog, loadTotpStatus,
  resetAccountPassword, revokeAdminSession, revokeAllAdminSessions, setAccountActive, updateAccount, verifyTotpSetup,
  type AdminActiveSession, type AdminAuditEntry, type AdminError, type SubAdminAccount, type SubAdminPermissions,
  type TotpSetupPayload, type TotpStatus,
} from '@/api/admin'
import { buttonClass, Notice } from '@/ui/Shell'
import type { AdminLang } from '@/admin/admin-i18n'

const fieldClass = 'h-9 px-2.5 text-xs sm:text-[13px] bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink'
const smallBtn = 'inline-flex items-center justify-center gap-1.5 px-3 h-8 text-xs font-semibold border rounded-[4px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

const DEFAULT_PERMS: SubAdminPermissions = {
  canUseAiStudio: true,
  canCreateManual: true,
  canViewBank: true,
  canViewAnswerKeys: true,
  canViewHiddenQuestions: true,
  canViewFeedback: true,
  dailyAiLimit: 20,
}

const PERMISSION_LABELS: { key: Exclude<keyof SubAdminPermissions, 'dailyAiLimit'>; label: string; hint: string }[] = [
  { key: 'canUseAiStudio', label: 'AI Studio', hint: 'Generate and review own drafts' },
  { key: 'canViewBank', label: 'Search question Bank', hint: 'Check existing questions for duplicates' },
  { key: 'canViewAnswerKeys', label: 'See answer keys', hint: 'Hidden from contributors by default' },
  { key: 'canViewHiddenQuestions', label: 'See held questions', hint: 'Hidden from contributors by default' },
  { key: 'canViewFeedback', label: 'View student feedback', hint: 'Read-only access to reports' },
]

function QrMatrixSvg({ matrix, size = 180 }: { matrix: boolean[][]; size?: number }) {
  const margin = 3
  const dim = matrix.length + margin * 2
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${dim} ${dim}`} width={size} height={size}
      shapeRendering="crispEdges" role="img" aria-label="Authenticator QR code" data-testid="totp-qr"
      className="border border-rule-strong rounded-[4px] bg-white">
      <rect width={dim} height={dim} fill="#ffffff" />
      <g fill="#111111">
        {matrix.flatMap((row, r) => row.map((dark, c) => dark ? <rect key={`${r}-${c}`} x={c + margin} y={r + margin} width="1" height="1" /> : null))}
      </g>
    </svg>
  )
}

export function AccountsPanel({ lang = 'en', onError, onSignedOut }: { lang?: AdminLang; onError: (error: unknown) => void; onSignedOut: () => void }) {
  const isVi = lang === 'vi'
  const [accounts, setAccounts] = useState<SubAdminAccount[]>([])
  const [sessions, setSessions] = useState<AdminActiveSession[]>([])
  const [audit, setAudit] = useState<AdminAuditEntry[]>([])
  const [totp, setTotp] = useState<TotpStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState<{ tone: 'info' | 'success' | 'error'; text: string } | null>(null)

  // Add contributor form
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [newPerms, setNewPerms] = useState<SubAdminPermissions>(DEFAULT_PERMS)
  const [creating, setCreating] = useState(false)

  // Inline password reset
  const [resetTarget, setResetTarget] = useState<string | null>(null)
  const [resetPass, setResetPass] = useState('')
  const [busyUser, setBusyUser] = useState<string | null>(null)

  // 2FA setup & disable
  const [totpSetup, setTotpSetup] = useState<TotpSetupPayload | null>(null)
  const [totpCode, setTotpCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null)
  const [disablePassword, setDisablePassword] = useState('')
  const [totpBusy, setTotpBusy] = useState(false)

  const reload = useCallback(async () => {
    try {
      const [acctRes, sessRes, totpRes, auditRes] = await Promise.all([
        loadAccounts(),
        loadAdminSessions(),
        loadTotpStatus(),
        loadAuditLog(60),
      ])
      setAccounts(acctRes.accounts)
      setSessions(sessRes.items)
      setTotp(totpRes)
      setAudit(auditRes.items)
    } catch (failure) {
      onError(failure)
    } finally {
      setLoading(false)
    }
  }, [onError])

  useEffect(() => { void reload() }, [reload])

  const showError = (failure: unknown) => {
    const err = failure as AdminError
    if (err?.status === 401 || (err?.status === 403 && err?.code !== 'ROLE_FORBIDDEN')) { onError(failure); return }
    setNotice({ tone: 'error', text: err?.message || 'Action did not complete.' })
  }

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    setCreating(true); setNotice(null)
    try {
      const res = await createAccount({ username, displayName, password, permissions: newPerms })
      setUsername(''); setDisplayName(''); setPassword(''); setNewPerms(DEFAULT_PERMS)
      setNotice({ tone: 'success', text: `Added contributor ${res.account.username}.` })
      await reload()
    } catch (failure) {
      showError(failure)
    } finally {
      setCreating(false)
    }
  }

  const togglePermission = async (account: SubAdminAccount, key: Exclude<keyof SubAdminPermissions, 'dailyAiLimit'>) => {
    setBusyUser(account.canonicalUsername); setNotice(null)
    try {
      const nextValue = !account.permissions[key]
      const res = await updateAccount({ username: account.canonicalUsername, permissions: { [key]: nextValue } })
      setAccounts((prev) => prev.map((item) => item.canonicalUsername === res.account.canonicalUsername ? res.account : item))
      setNotice({ tone: 'success', text: `Updated permissions for ${account.username}.` })
    } catch (failure) {
      showError(failure)
    } finally {
      setBusyUser(null)
    }
  }

  const updateDailyLimit = async (account: SubAdminAccount, limit: number) => {
    setBusyUser(account.canonicalUsername); setNotice(null)
    try {
      const res = await updateAccount({ username: account.canonicalUsername, permissions: { dailyAiLimit: limit } })
      setAccounts((prev) => prev.map((item) => item.canonicalUsername === res.account.canonicalUsername ? res.account : item))
      setNotice({ tone: 'success', text: `Updated daily AI limit for ${account.username}.` })
    } catch (failure) {
      showError(failure)
    } finally {
      setBusyUser(null)
    }
  }

  const toggleActive = async (account: SubAdminAccount) => {
    setBusyUser(account.canonicalUsername); setNotice(null)
    try {
      await setAccountActive(account.canonicalUsername, !account.active)
      setNotice({ tone: 'success', text: account.active ? `Disabled access for ${account.username} and signed them out.` : `Enabled access for ${account.username}.` })
      await reload()
    } catch (failure) {
      showError(failure)
    } finally {
      setBusyUser(null)
    }
  }

  const submitResetPassword = async (event: React.FormEvent, targetUsername: string) => {
    event.preventDefault()
    setBusyUser(targetUsername); setNotice(null)
    try {
      await resetAccountPassword(targetUsername, resetPass)
      setResetTarget(null); setResetPass('')
      setNotice({ tone: 'success', text: `Password updated for ${targetUsername}; active sessions were signed out.` })
      await reload()
    } catch (failure) {
      showError(failure)
    } finally {
      setBusyUser(null)
    }
  }

  const startTotp = async () => {
    setTotpBusy(true); setNotice(null)
    try {
      setRecoveryCodes(null)
      setTotpSetup(await beginTotpSetup())
    } catch (failure) {
      showError(failure)
    } finally {
      setTotpBusy(false)
    }
  }

  const confirmTotp = async (event: React.FormEvent) => {
    event.preventDefault()
    setTotpBusy(true); setNotice(null)
    try {
      const res = await verifyTotpSetup(totpCode)
      setTotpSetup(null); setTotpCode('')
      setRecoveryCodes(res.recoveryCodes)
      setNotice({ tone: 'success', text: 'Two-factor authentication is now enabled for AdminBao. Save the recovery codes below.' })
      await reload()
    } catch (failure) {
      showError(failure)
    } finally {
      setTotpBusy(false)
    }
  }

  const turnOffTotp = async (event: React.FormEvent) => {
    event.preventDefault()
    setTotpBusy(true); setNotice(null)
    try {
      await disableTotp(disablePassword)
      setDisablePassword(''); setRecoveryCodes(null)
      setNotice({ tone: 'info', text: 'Two-factor authentication was turned off.' })
      await reload()
    } catch (failure) {
      showError(failure)
    } finally {
      setTotpBusy(false)
    }
  }

  const handleRevokeSession = async (id: string) => {
    setNotice(null)
    try {
      await revokeAdminSession(id)
      setNotice({ tone: 'info', text: 'Session signed out.' })
      await reload()
    } catch (failure) {
      showError(failure)
    }
  }

  const handleRevokeAll = async () => {
    setNotice(null)
    try {
      const res = await revokeAllAdminSessions(false)
      if (res.signedOut) { onSignedOut(); return }
      await reload()
    } catch (failure) {
      showError(failure)
    }
  }

  if (loading) return <p role="status" className="text-sm text-ink-secondary py-6">{isVi ? 'Đang tải danh sách tài khoản và bảo mật…' : 'Loading accounts and security settings…'}</p>

  return (
    <div className="space-y-5 max-w-[1120px] pb-6" data-testid="admin-accounts-panel">
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {/* Contributor accounts */}
      <section className="border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" aria-labelledby="accounts-title">
        <div className="px-5 py-3.5 border-b border-rule bg-paper/45 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="accounts-title" className="font-display text-lg font-semibold text-ink">{isVi ? 'Tài khoản cộng tác viên' : 'Contributor accounts'}</h2>
            <p className="text-xs text-ink-secondary mt-0.5">{isVi ? 'Cộng tác viên chỉ tạo bản nháp. Chỉ AdminBao có quyền xuất bản hoặc chỉnh sửa đề thi đang dùng.' : 'Contributors create draft questions only. Only AdminBao can publish, withhold, or edit live exams.'}</p>
          </div>
          <span className="text-xs font-mono text-ink-secondary">{accounts.length} {isVi ? 'cộng tác viên' : `contributor${accounts.length === 1 ? '' : 's'}`}</span>
        </div>

        <div className="p-5 space-y-5">
          <form onSubmit={handleCreate} className="border border-rule rounded-[6px] bg-paper/40 p-4 space-y-3" data-testid="account-create-form">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">{isVi ? 'Thêm cộng tác viên' : 'Add contributor'}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="grid gap-1 text-xs font-semibold text-ink">Username
                <input className={fieldClass} value={username} onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. teacher.lan" minLength={3} maxLength={32} required data-testid="account-create-username" />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-ink">Display name
                <input className={fieldClass} value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Cô Lan" maxLength={80} data-testid="account-create-display" />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-ink">Password (min 6 chars)
                <input className={fieldClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                  minLength={6} maxLength={200} required data-testid="account-create-password" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
              {PERMISSION_LABELS.map(({ key, label }) => (
                <label key={key} className="inline-flex items-center gap-1.5 text-xs text-ink cursor-pointer">
                  <input type="checkbox" checked={newPerms[key]}
                    onChange={(e) => setNewPerms((prev) => ({ ...prev, [key]: e.target.checked }))} />
                  <span>{label}</span>
                </label>
              ))}
              <label className="inline-flex items-center gap-1.5 text-xs text-ink">
                <span>{isVi ? 'Giới hạn AI mỗi ngày' : 'Daily AI limit'}</span>
                <input type="number" min={0} max={500} className={`${fieldClass} w-20`}
                  value={newPerms.dailyAiLimit ?? 20}
                  onChange={(e) => setNewPerms((prev) => ({ ...prev, dailyAiLimit: Math.max(0, Math.min(500, Number(e.target.value) || 0)) }))} />
              </label>
            </div>
            <div>
              <button type="submit" disabled={creating} className={buttonClass.ink} data-testid="account-create-submit">
                {creating ? 'Adding…' : 'Add contributor'}
              </button>
            </div>
          </form>

          {accounts.length === 0 ? (
            <p className="text-sm text-ink-secondary">{isVi ? 'Chưa có tài khoản cộng tác viên nào.' : 'No contributor accounts yet.'}</p>
          ) : (
            <ul className="space-y-3">
              {accounts.map((account) => {
                const busy = busyUser === account.canonicalUsername
                return (
                  <li key={account.canonicalUsername} data-testid={`account-row-${account.canonicalUsername}`}
                    className="border border-rule rounded-[6px] p-4 space-y-3 bg-paper-sheet">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-ink">{account.displayName}</span>
                        <span className="font-mono text-xs text-ink-secondary">@{account.username}</span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-[3px] border ${account.active ? 'border-ink-green/40 bg-ink-green-wash text-ink-green' : 'border-pen-red/40 bg-pen-red-wash text-pen-red'}`}>
                          {account.active ? 'Active' : 'Disabled'}
                        </span>
                        <span className="text-xs text-ink-muted">
                          {account.lastLoginAt ? `Last sign-in ${new Date(account.lastLoginAt).toLocaleString()}` : 'Never signed in'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" disabled={busy}
                          onClick={() => { setResetTarget(resetTarget === account.canonicalUsername ? null : account.canonicalUsername); setResetPass('') }}
                          className={`${smallBtn} bg-paper-sheet text-ink border-rule-strong hover:border-ink`}
                          data-testid={`account-reset-${account.canonicalUsername}`}>
                          Reset password
                        </button>
                        <button type="button" disabled={busy} onClick={() => void toggleActive(account)}
                          data-testid={`account-disable-${account.canonicalUsername}`}
                          className={`${smallBtn} ${account.active ? 'bg-paper-sheet text-pen-red border-pen-red/50 hover:bg-pen-red-wash' : 'bg-paper-sheet text-ink-green border-ink-green/50 hover:bg-ink-green-wash'}`}>
                          {account.active ? 'Disable access' : 'Enable access'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 border-t border-rule/60">
                      {PERMISSION_LABELS.map(({ key, label, hint }) => (
                        <label key={key} title={hint} className="inline-flex items-center gap-1.5 text-xs text-ink cursor-pointer">
                          <input type="checkbox" disabled={busy} checked={account.permissions[key]}
                            onChange={() => void togglePermission(account, key)}
                            data-testid={`account-toggle-${account.canonicalUsername}-${key}`} />
                          <span>{label}</span>
                        </label>
                      ))}
                      <label className="inline-flex items-center gap-1.5 text-xs text-ink">
                        <span>{isVi ? 'Giới hạn AI mỗi ngày' : 'Daily AI limit'}</span>
                        <input type="number" min={0} max={500} disabled={busy} className={`${fieldClass} w-20`}
                          defaultValue={account.permissions.dailyAiLimit ?? 20}
                          onBlur={(e) => {
                            const next = Math.max(0, Math.min(500, Math.floor(Number(e.target.value) || 0)))
                            if (next !== account.permissions.dailyAiLimit) void updateDailyLimit(account, next)
                          }} />
                      </label>
                    </div>

                    {resetTarget === account.canonicalUsername && (
                      <form onSubmit={(e) => void submitResetPassword(e, account.canonicalUsername)}
                        className="flex flex-wrap items-end gap-2 pt-2 border-t border-rule/60">
                        <label className="grid gap-1 text-xs font-semibold text-ink">New password (min 6 chars)
                          <input type="password" minLength={6} maxLength={200} required className={fieldClass}
                            value={resetPass} onChange={(e) => setResetPass(e.target.value)} />
                        </label>
                        <button type="submit" disabled={busy} className={`${smallBtn} bg-ink text-paper-sheet border-ink`}>{isVi ? 'Lưu mật khẩu' : 'Save password'}</button>
                        <button type="button" onClick={() => setResetTarget(null)} className={`${smallBtn} bg-paper-sheet text-ink border-rule-strong`}>Cancel</button>
                      </form>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Two-factor authentication */}
      <section className="border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" aria-labelledby="totp-title">
        <div className="px-5 py-3.5 border-b border-rule bg-paper/45 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="totp-title" className="font-display text-lg font-semibold text-ink">Two-factor authentication (AdminBao)</h2>
            <p className="text-xs text-ink-secondary mt-0.5">Optional 6-digit authenticator app code required when AdminBao signs in.</p>
          </div>
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-[3px] border ${totp?.enabled ? 'border-ink-green/40 bg-ink-green-wash text-ink-green' : 'border-rule-strong text-ink-secondary'}`}>
            {totp?.enabled ? `Enabled · ${totp.recoveryRemaining} recovery code(s) left` : 'Off'}
          </span>
        </div>

        <div className="p-5 space-y-4">
          {recoveryCodes && (
            <div className="border border-ochre bg-ochre-wash rounded-[6px] p-4 space-y-2" data-testid="totp-recovery-codes">
              <p className="text-xs font-semibold text-ink">Save these single-use recovery codes now — they will not be shown again:</p>
              <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs text-ink">
                {recoveryCodes.map((code) => <li key={code} className="bg-paper-sheet border border-rule px-2 py-1 rounded-[4px]">{code}</li>)}
              </ul>
              <button type="button" onClick={() => setRecoveryCodes(null)} className={`${smallBtn} bg-paper-sheet text-ink border-rule-strong`}>{isVi ? 'Xong' : 'Done'}</button>
            </div>
          )}

          {!totp?.enabled && !totpSetup && (
            <button type="button" disabled={totpBusy} onClick={() => void startTotp()} className={buttonClass.ink} data-testid="totp-setup-btn">
              Set up 2FA
            </button>
          )}

          {totpSetup && (
            <form onSubmit={(e) => void confirmTotp(e)} className="flex flex-wrap items-start gap-5">
              <QrMatrixSvg matrix={totpSetup.qrMatrix} />
              <div className="space-y-3 flex-1 min-w-[240px]">
                <p className="text-xs text-ink">Scan this QR code in Google Authenticator, 1Password, or Apple Passwords, or enter this key manually:</p>
                <p className="font-mono text-xs bg-paper-recessed border border-rule rounded-[4px] px-2.5 py-1.5 break-all">{totpSetup.secret}</p>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="grid gap-1 text-xs font-semibold text-ink">6-digit code
                    <input className={`${fieldClass} w-36 font-mono`} value={totpCode} onChange={(e) => setTotpCode(e.target.value)}
                      placeholder="123456" inputMode="numeric" required data-testid="totp-verify-code" />
                  </label>
                  <button type="submit" disabled={totpBusy} className={buttonClass.primary} data-testid="totp-verify-submit">Confirm & enable</button>
                  <button type="button" onClick={() => { setTotpSetup(null); setTotpCode('') }} className={`${smallBtn} bg-paper-sheet text-ink border-rule-strong h-10`}>{isVi ? 'Hủy' : 'Cancel'}</button>
                </div>
              </div>
            </form>
          )}

          {totp?.enabled && (
            <form onSubmit={(e) => void turnOffTotp(e)} className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs font-semibold text-ink">Current AdminBao password to turn off 2FA
                <input type="password" className={fieldClass} value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)}
                  required data-testid="totp-disable-password" />
              </label>
              <button type="submit" disabled={totpBusy} className={`${smallBtn} h-9 text-pen-red border-pen-red/50 bg-paper-sheet hover:bg-pen-red-wash`} data-testid="totp-disable-submit">
                Turn off 2FA
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Active sessions */}
      <section className="border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" aria-labelledby="sessions-title">
        <div className="px-5 py-3.5 border-b border-rule bg-paper/45 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="sessions-title" className="font-display text-lg font-semibold text-ink">{isVi ? 'Phiên đăng nhập đang mở' : 'Active sessions'}</h2>
            <p className="text-xs text-ink-secondary mt-0.5">Signed-in browsers (max 5 per account).</p>
          </div>
          <button type="button" onClick={() => void handleRevokeAll()} data-testid="sessions-revoke-all"
            className={`${smallBtn} text-pen-red border-pen-red/60 bg-paper-sheet hover:bg-pen-red-wash`}>
            Sign out all devices
          </button>
        </div>
        <div className="p-5">
          {sessions.length === 0 ? (
            <p className="text-sm text-ink-secondary">{isVi ? 'Không có phiên nào đang mở.' : 'No active sessions.'}</p>
          ) : (
            <ul className="divide-y divide-rule">
              {sessions.map((item) => (
                <li key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{item.username}</span>
                    <span className="px-1.5 py-0.5 rounded-[3px] border border-rule text-xs text-ink-secondary">
                      {item.role === 'OWNER' ? 'Owner' : 'Contributor'}
                    </span>
                    <span className="font-mono text-ink-muted">{item.ip}</span>
                    <span className="text-ink-secondary">signed in {new Date(item.createdAt).toLocaleString()}</span>
                    {item.isCurrent && <span className="font-semibold text-ink-green">{isVi ? 'Trình duyệt này' : 'This browser'}</span>}
                  </div>
                  {!item.isCurrent && (
                    <button type="button" onClick={() => void handleRevokeSession(item.id)}
                      className={`${smallBtn} bg-paper-sheet text-pen-red border-pen-red/40 hover:bg-pen-red-wash`}>
                      Sign out
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Recent audit log */}
      <section className="border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" aria-labelledby="audit-title">
        <div className="px-5 py-3.5 border-b border-rule bg-paper/45 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="audit-title" className="font-display text-lg font-semibold text-ink">{isVi ? 'Nhật ký hoạt động gần đây' : 'Recent activity log'}</h2>
            <p className="text-xs text-ink-secondary mt-0.5">Sign-ins, account changes, and Bank actions.</p>
          </div>
          <button type="button" onClick={() => void reload()} className={`${smallBtn} bg-paper-sheet text-ink border-rule-strong hover:border-ink`}>
            Refresh
          </button>
        </div>
        <div className="p-5 max-h-[20rem] overflow-y-auto admin-scroll" data-testid="audit-log-list">
          {audit.length === 0 ? (
            <p className="text-sm text-ink-secondary">{isVi ? 'Chưa ghi nhận hoạt động nào.' : 'No activity recorded yet.'}</p>
          ) : (
            <ul className="divide-y divide-rule text-xs">
              {audit.map((entry, idx) => (
                <li key={`${entry.at}-${idx}`} className="py-2 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-ink-muted">{new Date(entry.at).toLocaleString()}</span>
                    <span className={entry.actor ? 'font-semibold text-ink' : 'font-semibold text-ochre-text'}>
                      {entry.actor ?? (entry.claimedUsername ? `claimed:${entry.claimedUsername}` : 'anonymous')}
                    </span>
                    <span className="font-mono text-ink-secondary">{entry.action}</span>
                    {entry.targetId && <span className="font-mono text-ink-muted">{entry.targetId}</span>}
                    {entry.source && <span className="px-1 py-px rounded-[3px] border border-rule text-xs text-ink-secondary">{entry.source}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={entry.outcome === 'SUCCESS' || entry.outcome === 'STARTED' ? 'text-ink-green font-semibold' : 'text-pen-red font-semibold'}>
                      {entry.outcome}
                    </span>
                    <span className="font-mono text-ink-muted">{entry.ip}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
