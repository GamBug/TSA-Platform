import React, { useCallback, useEffect, useState } from 'react'
import {
  loadFeedback, updateFeedbackStatus, type AdminFeedbackItem, type FeedbackPriority, type FeedbackScope, type FeedbackStatus,
} from '@/api/admin'
import { ADMIN_SECTION_LABELS, type AdminLang } from '@/admin/admin-i18n'
import { TextWithMath } from '@/content/ContentBlocks'
import { IconRefresh } from '@/admin/AdminIcons'

const CHOICE_LABELS: Record<AdminLang, Record<string, string>> = {
  vi: {
    WRONG_KEY: 'Nghi sai đáp án',
    BROKEN_FORMULA: 'Lỗi công thức / hình ảnh',
    UNCLEAR_PROMPT: 'Đề thiếu dữ kiện / khó hiểu',
    DISPLAY_BUG: 'Lỗi hiển thị',
    SLOW_SPEED: 'Tốc độ tải trang',
    MOBILE_UX: 'Thao tác trên điện thoại',
    QUESTION_QUALITY: 'Chất lượng đề thi',
    FEATURE_REQUEST: 'Đề xuất cải thiện',
    OTHER: 'Khác',
  },
  en: {
    WRONG_KEY: 'Suspected wrong key',
    BROKEN_FORMULA: 'Broken formula / image',
    UNCLEAR_PROMPT: 'Unclear / missing prompt',
    DISPLAY_BUG: 'Display glitch',
    SLOW_SPEED: 'Slow page load',
    MOBILE_UX: 'Mobile usability',
    QUESTION_QUALITY: 'Question quality',
    FEATURE_REQUEST: 'Feature suggestion',
    OTHER: 'Other',
  },
}

const PRIORITY_LABELS: Record<AdminLang, Record<FeedbackPriority, string>> = {
  vi: { high: 'Cao', medium: 'Trung bình', low: 'Thấp' },
  en: { high: 'High', medium: 'Medium', low: 'Low' },
}

const PRIORITY_CLASSES: Record<FeedbackPriority, string> = {
  high: 'border-pen-red bg-pen-red-wash text-pen-red',
  medium: 'border-ochre bg-ochre-wash text-ochre-text',
  low: 'border-rule-strong bg-paper text-ink-secondary',
}

const STATUS_LABELS: Record<AdminLang, Record<FeedbackStatus, string>> = {
  vi: { NEW: 'Mới', REVIEWED: 'Đã xem', RESOLVED: 'Đã xử lý' },
  en: { NEW: 'New', REVIEWED: 'Reviewed', RESOLVED: 'Resolved' },
}

const STATUS_CLASSES: Record<FeedbackStatus, string> = {
  NEW: 'border-pen-red bg-pen-red-wash text-pen-red',
  REVIEWED: 'border-ochre bg-ochre-wash text-ochre-text',
  RESOLVED: 'border-ink-green bg-ink-green-wash text-ink-green',
}

const SCOPE_LABELS: Record<AdminLang, Record<FeedbackScope, string>> = {
  vi: { in_exam: 'Trong khi làm bài', post_review: 'Khi xem lại đáp án', general: 'Góp ý chung' },
  en: { in_exam: 'During exam', post_review: 'Post-submission review', general: 'General site feedback' },
}

export function FeedbackPanel({
  lang,
  isOwner,
  canViewBank,
  onError,
  onOpenQuestion,
  onStatusChanged,
}: {
  lang: AdminLang
  isOwner: boolean
  canViewBank: boolean
  onError: (error: unknown) => void
  onOpenQuestion: (versionId: string) => void
  onStatusChanged: () => Promise<void>
}) {
  const [items, setItems] = useState<AdminFeedbackItem[] | null>(null)
  const [counts, setCounts] = useState({ total: 0, NEW: 0, REVIEWED: 0, RESOLVED: 0 })
  const [statusFilter, setStatusFilter] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  const [scopeFilter, setScopeFilter] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const res = await loadFeedback({ status: statusFilter, priority: priorityFilter, scope: scopeFilter })
      setItems(res.items)
      setCounts(res.counts)
    } catch (failure) {
      onError(failure)
    }
  }, [onError, priorityFilter, scopeFilter, statusFilter])

  useEffect(() => { void reload() }, [reload])

  const changeStatus = async (id: string, nextStatus: FeedbackStatus) => {
    if (busyId) return
    setBusyId(id)
    try {
      await updateFeedbackStatus(id, nextStatus)
      await reload()
      await onStatusChanged()
    } catch (failure) {
      onError(failure)
    } finally {
      setBusyId(null)
    }
  }

  const copy = lang === 'vi'
    ? {
      title: 'Hộp thư phản hồi từ thí sinh',
      subtitle: 'Báo lỗi câu hỏi trong giờ thi hoặc góp ý chung từ học sinh. Bấm "Mở câu hỏi" để kiểm tra hoặc ẩn ngay câu bị báo lỗi.',
      refresh: 'Tải lại',
      allStatus: 'Tất cả trạng thái',
      allPriority: 'Tất cả mức độ',
      allScope: 'Tất cả loại',
      questionScope: 'Báo lỗi câu hỏi',
      generalScope: 'Góp ý chung',
      openQuestion: 'Mở câu hỏi',
      markReviewed: 'Đánh dấu đã xem',
      markResolved: 'Đã xử lý',
      reopen: 'Mở lại',
      empty: 'Chưa có phản hồi nào khớp bộ lọc.',
      loading: 'Đang tải phản hồi…',
    }
    : {
      title: 'Student feedback inbox',
      subtitle: 'In-exam question error reports and general feedback from students. Click "Open question" to inspect or withhold a reported item.',
      refresh: 'Refresh',
      allStatus: 'All statuses',
      allPriority: 'All priorities',
      allScope: 'All scopes',
      questionScope: 'Question reports',
      generalScope: 'General feedback',
      openQuestion: 'Open question',
      markReviewed: 'Mark Reviewed',
      markResolved: 'Mark Resolved',
      reopen: 'Reopen',
      empty: 'No feedback matches these filters.',
      loading: 'Loading feedback…',
    }

  const selectClass = 'h-9 px-2.5 text-xs bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink admin-select'
  const sectionLabels = ADMIN_SECTION_LABELS[lang]

  return (
    <section className="space-y-4" data-testid="admin-feedback-panel">
      <div className="flex flex-wrap items-start justify-between gap-3 border border-rule-strong rounded-[6px] bg-paper-sheet p-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">{copy.title}</h2>
          <p className="mt-1 text-xs text-ink-secondary max-w-[70ch]">{copy.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 border border-rule-strong rounded-[4px] bg-paper-sheet font-semibold text-ink" data-testid="admin-feedback-count-new">
            {STATUS_LABELS[lang].NEW}: <span className="tabular-figures">{counts.NEW}</span>
          </span>
          <span className="px-2.5 py-1 border border-rule-strong rounded-[4px] bg-paper-sheet font-semibold text-ink" data-testid="admin-feedback-count-reviewed">
            {STATUS_LABELS[lang].REVIEWED}: <span className="tabular-figures">{counts.REVIEWED}</span>
          </span>
          <span className="px-2.5 py-1 border border-rule-strong rounded-[4px] bg-paper-sheet font-semibold text-ink" data-testid="admin-feedback-count-resolved">
            {STATUS_LABELS[lang].RESOLVED}: <span className="tabular-figures">{counts.RESOLVED}</span>
          </span>
          <button type="button" onClick={() => void reload()} className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper hover:border-ink cursor-pointer">
            <IconRefresh size={13} />{copy.refresh}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={lang === 'vi' ? 'Trạng thái' : 'Status'} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass} data-testid="feedback-filter-status">
          <option value="">{copy.allStatus}</option>
          {(['NEW', 'REVIEWED', 'RESOLVED'] as const).map((st) => <option key={st} value={st}>{STATUS_LABELS[lang][st]}</option>)}
        </select>
        <select aria-label={lang === 'vi' ? 'Mức ưu tiên' : 'Priority'} value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className={selectClass} data-testid="feedback-filter-priority">
          <option value="">{copy.allPriority}</option>
          {(['high', 'medium', 'low'] as const).map((pr) => <option key={pr} value={pr}>{PRIORITY_LABELS[lang][pr]}</option>)}
        </select>
        <select aria-label={lang === 'vi' ? 'Phạm vi' : 'Scope'} value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value)} className={selectClass} data-testid="feedback-filter-scope">
          <option value="">{copy.allScope}</option>
          <option value="question">{copy.questionScope}</option>
          <option value="general">{copy.generalScope}</option>
        </select>
      </div>

      {!items ? (
        <p role="status" className="text-sm text-ink-secondary py-6">{copy.loading}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-ink-secondary py-6 border border-rule rounded-[6px] bg-paper-sheet text-center">{copy.empty}</p>
      ) : (
        <ul className="space-y-3" data-testid="admin-feedback-list">
          {items.map((item) => (
            <li key={item.id} data-testid="admin-feedback-item"
              className="border border-rule-strong rounded-[6px] bg-paper-sheet p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className={`px-2 py-0.5 border rounded-[3px] font-semibold ${PRIORITY_CLASSES[item.priority]}`}>
                    {PRIORITY_LABELS[lang][item.priority]}
                  </span>
                  <span className={`px-2 py-0.5 border rounded-[3px] font-semibold ${STATUS_CLASSES[item.status]}`} data-testid="admin-feedback-status">
                    {STATUS_LABELS[lang][item.status]}
                  </span>
                  <span className="px-2 py-0.5 border border-rule bg-paper rounded-[3px] text-ink-secondary">
                    {SCOPE_LABELS[lang][item.scope]}
                  </span>
                  {item.section && (
                    <span className="px-2 py-0.5 border border-rule bg-paper rounded-[3px] font-semibold text-ink">
                      {sectionLabels[item.section]}
                    </span>
                  )}
                </div>
                <span className="tabular-figures text-xs text-ink-muted">
                  {new Date(item.at).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {item.choices.map((code) => (
                  <span key={code} className="px-2.5 py-1 text-xs font-semibold rounded-[4px] border border-rule-strong bg-paper text-ink">
                    {CHOICE_LABELS[lang][code] ?? code}
                  </span>
                ))}
              </div>

              {item.note && (
                <p className="text-sm text-ink bg-paper border border-rule rounded-[4px] px-3 py-2">{item.note}</p>
              )}

              {item.questionRef && (
                <div className="border-t border-rule pt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.questionRef.displayId && (
                        <span className="font-mono font-semibold text-ink" data-testid="admin-feedback-display-id">{item.questionRef.displayId}</span>
                      )}
                      {item.questionRef.ordinal !== null && (
                        <span className="text-ink-secondary tabular-figures">#{item.questionRef.ordinal}</span>
                      )}
                      {item.questionRef.apiVersion && (
                        <span className="text-ink-muted font-mono">{item.questionRef.apiVersion}</span>
                      )}
                    </div>
                    {item.questionRef.preview && (
                      <p className="text-ink-secondary line-clamp-2"><TextWithMath text={item.questionRef.preview} /></p>
                    )}
                  </div>
                  {canViewBank && item.questionRef.versionId && (
                    <button
                      type="button"
                      onClick={() => onOpenQuestion(item.questionRef!.versionId!)}
                      data-testid="admin-feedback-open-question"
                      className="px-3 h-9 text-xs font-semibold border border-ink bg-ink text-paper-sheet rounded-[4px] hover:opacity-90 cursor-pointer shrink-0"
                    >
                      {copy.openQuestion}
                    </button>
                  )}
                </div>
              )}

              {isOwner && (
                <div className="border-t border-rule pt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-xs text-ink-muted">
                    {item.reviewedBy ? `${item.reviewedBy}${item.reviewedAt ? ` · ${new Date(item.reviewedAt).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')}` : ''}` : ''}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {item.status !== 'REVIEWED' && (
                      <button type="button" disabled={busyId === item.id} onClick={() => void changeStatus(item.id, 'REVIEWED')}
                        data-testid="admin-feedback-mark-reviewed"
                        className="px-2.5 h-8 font-semibold border border-rule-strong rounded-[4px] bg-paper hover:border-ink cursor-pointer disabled:opacity-50">
                        {copy.markReviewed}
                      </button>
                    )}
                    {item.status !== 'RESOLVED' ? (
                      <button type="button" disabled={busyId === item.id} onClick={() => void changeStatus(item.id, 'RESOLVED')}
                        data-testid="admin-feedback-mark-resolved"
                        className="px-2.5 h-8 font-semibold border border-ink-green bg-ink-green-wash text-ink-green rounded-[4px] cursor-pointer disabled:opacity-50">
                        {copy.markResolved}
                      </button>
                    ) : (
                      <button type="button" disabled={busyId === item.id} onClick={() => void changeStatus(item.id, 'NEW')}
                        data-testid="admin-feedback-reopen"
                        className="px-2.5 h-8 font-semibold border border-rule-strong rounded-[4px] bg-paper hover:border-ink cursor-pointer disabled:opacity-50">
                        {copy.reopen}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
