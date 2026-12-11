import React, { useState } from 'react'
import { ADMIN_COPY, FREE_API_WARNING_TEXT, type AdminLang } from '@/admin/admin-i18n'
import { buttonClass } from '@/ui/Shell'

/**
 * What must be ticked before confirming: 'live' and 'live-free-ai' show the red live-site notice (the second adds the
 * Free AI sentence); 'free-ai' is the PC's Free AI checkbox; 'notice' shows the caller's own red notice text.
 */
export type PublishCheck = 'free-ai' | 'live' | 'live-free-ai' | 'notice' | null

export const publishCheck = (live: boolean, freeAi: boolean): PublishCheck =>
  live ? (freeAi ? 'live-free-ai' : 'live') : freeAi ? 'free-ai' : null

export interface ConfirmModalState {
  title: string
  body: string
  confirmLabel: string
  danger?: boolean
  check?: PublishCheck
  /** The live site's checkbox speaks of several questions. */
  many?: boolean
  /** Red notice text for check 'notice' (defaults to the undo notice). */
  notice?: string
  /** Checkbox label for check 'notice'. */
  checkLabel?: string
  onConfirm: () => Promise<void>
}

export function ConfirmModal({
  lang,
  modal,
  busy,
  onClose,
}: {
  lang: AdminLang
  modal: ConfirmModalState
  busy: boolean
  onClose: () => void
}) {
  const c = ADMIN_COPY[lang]
  const [checked, setChecked] = useState(false)
  const live = modal.check === 'live' || modal.check === 'live-free-ai'
  const redNotice = live || modal.check === 'notice'
  const canConfirm = !busy && (!modal.check || checked)
  return (
    <div className="fixed inset-0 z-50 bg-ink/45 grid place-items-center p-4" role="dialog" aria-modal="true" data-testid="admin-confirm-modal">
      <div className="w-full max-w-[480px] max-h-[calc(100dvh-2rem)] overflow-y-auto border border-rule-strong rounded-[6px] bg-paper-sheet p-5 space-y-4 shadow-xl">
        {redNotice && (
          <div className="border-2 border-pen-red bg-pen-red-wash rounded-[4px] p-3 space-y-2 text-sm font-bold leading-snug text-pen-red" data-testid="admin-live-notice">
            <p>{modal.check === 'notice' ? (modal.notice ?? c.undoNotice) : c.liveNotice}</p>
            {modal.check === 'live-free-ai' && <p>{FREE_API_WARNING_TEXT[lang]}</p>}
          </div>
        )}
        <h2 className="font-display text-lg font-semibold text-ink">{modal.title}</h2>
        <p className="text-sm leading-relaxed text-ink">{modal.body}</p>
        {modal.check && (
          <label className={`flex items-start gap-2.5 p-3 border rounded-[4px] text-ink cursor-pointer ${redNotice ? 'border-pen-red text-sm font-semibold leading-snug' : 'border-ochre bg-ochre-wash text-xs leading-snug'}`}>
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 shrink-0" data-testid={modal.check === 'notice' ? 'admin-undo-check' : live ? 'admin-live-check' : 'admin-free-api-check'} />
            <span>{modal.check === 'notice' ? (modal.checkLabel ?? c.undoNoticeCheck) : !live ? c.freeApiVerifyCheck : modal.many ? c.liveNoticeCheckMany : c.liveNoticeCheck}</span>
          </label>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={busy} data-testid="admin-confirm-cancel"
            className="px-3.5 h-9 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper text-ink hover:border-ink cursor-pointer disabled:opacity-50">
            {c.cancelBtn}
          </button>
          <button type="button" onClick={() => void modal.onConfirm()} disabled={!canConfirm} data-testid="admin-action-confirm"
            className={modal.danger ? 'px-4 h-9 text-xs font-semibold rounded-[4px] bg-pen-red text-paper-sheet hover:opacity-90 cursor-pointer disabled:opacity-50' : buttonClass.primary}>
            {busy ? c.workingWait : modal.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
