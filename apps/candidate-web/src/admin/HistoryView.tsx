import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { loadAuditLog, loadQuestions, undoLatestChange, undoReverseChange, type AdminAuditEntry, type Overview } from '@/api/admin'
import { ADMIN_COPY, type AdminLang } from '@/admin/admin-i18n'
import { ConfirmModal, type ConfirmModalState } from '@/admin/ConfirmModal'
import { describeAuditEntry, isBankChange, latestBankChange, reloadedAfter, reverseUndoFor } from '@/admin/history-format'

type Category = 'all' | 'bank' | 'auth' | 'accounts' | 'feedback' | 'denied' | 'other'

const CATEGORY_LABELS: Record<AdminLang, Record<Category, string>> = {
  vi: { all: 'Tất cả', bank: 'Thay đổi kho đề', auth: 'Đăng nhập & bảo mật', accounts: 'Tài khoản', feedback: 'Phản hồi thí sinh', denied: 'Bị từ chối', other: 'Khác' },
  en: { all: 'All', bank: 'Bank changes', auth: 'Sign-in & security', accounts: 'Accounts', feedback: 'Student feedback', denied: 'Refused', other: 'Other' },
}

const categoryOf = (entry: AdminAuditEntry): Exclude<Category, 'all'> => {
  if (isBankChange(entry)) return 'bank'
  if (entry.action.startsWith('AUTH_') && entry.action !== 'AUTH_REVOKE_ALL' || entry.action.startsWith('TOTP_')) return 'auth'
  if (entry.action.startsWith('ACCOUNT_') || entry.action === 'AUTH_REVOKE_ALL' || entry.action === 'SESSION_REVOKE') return 'accounts'
  if (entry.action === 'FEEDBACK_STATUS') return 'feedback'
  if (entry.action.startsWith('DENIED_')) return 'denied'
  return 'other'
}

const selectClass = 'h-9 px-2 text-xs sm:text-[13px] bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink'

/**
 * The owner's change history: the audit log in plain language, filterable by actor and kind, with undo —
 * a backup restore for the newest Bank change and the reverse action for older single-question changes.
 */
export function HistoryView({ lang, overview, onChanged, onError }: {
  lang: AdminLang
  overview: Overview
  onChanged: () => Promise<void>
  onError: (failure: unknown) => void
}) {
  const c = ADMIN_COPY[lang]
  const [entries, setEntries] = useState<AdminAuditEntry[] | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [actorFilter, setActorFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<Category>('all')
  const [modal, setModal] = useState<ConfirmModalState | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    try {
      const [audit, questions] = await Promise.all([
        loadAuditLog(200),
        loadQuestions().catch(() => ({ readAt: '', items: [] })),
      ])
      setEntries(audit.items)
      setNames(Object.fromEntries(questions.items.map((item) => [item.versionId, item.displayId])))
    } catch (failure) { onError(failure) }
  }, [onError])
  useEffect(() => { void reload() }, [reload])

  const actors = useMemo(() => [...new Set((entries ?? []).map((entry) => entry.actor).filter(Boolean))] as string[], [entries])
  const latest = useMemo(() => (entries ? latestBankChange(entries) : null), [entries])
  const visible = (entries ?? []).filter((entry) =>
    (!actorFilter || entry.actor === actorFilter)
    && (categoryFilter === 'all' || categoryOf(entry) === categoryFilter))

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

  return (
    <div data-testid="admin-history-view" className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 flex flex-wrap items-end gap-2 pb-2">
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-secondary">
          {c.historyFilterUser}
          <select value={actorFilter} onChange={(event) => setActorFilter(event.target.value)} data-testid="admin-history-user-filter" className={selectClass}>
            <option value="">{c.historyAll}</option>
            {actors.map((actor) => <option key={actor} value={actor}>{actor}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-secondary">
          {c.historyFilterAction}
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as Category)} data-testid="admin-history-action-filter" className={selectClass}>
            {(Object.keys(CATEGORY_LABELS[lang]) as Category[]).map((key) => <option key={key} value={key}>{CATEGORY_LABELS[lang][key]}</option>)}
          </select>
        </label>
      </div>
      {entries === null ? (
        <p className="text-sm text-ink-secondary">{c.loadingBank}</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-ink-secondary" data-testid="admin-history-empty">{c.historyEmpty}</p>
      ) : (
        <ul className="admin-scroll flex-1 overflow-y-auto pr-0.5 divide-y divide-rule" data-testid="admin-history-list">
          {visible.map((entry, index) => (
            <li key={`${entry.at}-${index}`} className="py-2 flex items-center justify-between gap-3">
              <span className="text-sm text-ink">
                {describeAuditEntry(entry, lang, names)}
                {entry === latest && (
                  <span className="ml-2 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-ink text-paper-sheet align-middle">{c.historyLatestNote}</span>
                )}
              </span>
              {undoControl(entry)}
            </li>
          ))}
        </ul>
      )}
      {modal && <ConfirmModal lang={lang} modal={modal} busy={busy} onClose={() => setModal(null)} />}
    </div>
  )
}
