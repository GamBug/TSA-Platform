import type { AdminAuditEntry, AuditCategoryFilter, Section } from '@/api/admin'
import { ADMIN_SECTION_LABELS, type AdminLang } from '@/admin/admin-i18n'

/** Audit actions that change the Bank (mirrors the server list in admin-routes.mjs). */
export const BANK_CHANGE_ACTIONS = new Set([
  'QUESTION_PUBLISH', 'QUESTION_WITHHOLD', 'QUESTION_RESTORE', 'QUESTION_MOVE',
  'QUESTIONS_BULK_PUBLISH', 'QUESTIONS_BULK_WITHHOLD', 'QUESTIONS_BULK_RESTORE',
  'PUBLISH', 'STUDIO_PUBLISH', 'STUDIO_SAVE_DRAFTS', 'DRAFT_SUBMIT', 'INBOX_RUN', 'POOL_SETUP', 'UNDO_REVERSE',
  'PAPER_FILL', 'PAPER_PUBLISH', 'PAPER_WITHDRAW', 'FULL_TEST_ADD', 'FULL_TEST_REMOVE',
])

export const isBankChange = (entry: AdminAuditEntry) => BANK_CHANGE_ACTIONS.has(entry.action)

export type HistoryCategory = Exclude<AuditCategoryFilter, 'all'>

export function categoryOfAuditEntry(entry: AdminAuditEntry): Exclude<HistoryCategory, 'login'> {
  if (isBankChange(entry)) return 'bank'
  if ((entry.action.startsWith('AUTH_') && entry.action !== 'AUTH_REVOKE_ALL') || entry.action.startsWith('TOTP_')) return 'auth'
  if (entry.action.startsWith('ACCOUNT_') || entry.action === 'AUTH_REVOKE_ALL' || entry.action === 'SESSION_REVOKE') return 'accounts'
  if (entry.action === 'FEEDBACK_STATUS') return 'feedback'
  if (entry.action.startsWith('DENIED_')) return 'denied'
  return 'other'
}

/** The newest Bank change in an audit list (entries arrive newest first), or null. */
export function latestBankChange(entries: AdminAuditEntry[]): AdminAuditEntry | null {
  return entries.find(isBankChange) ?? null
}

const detailText = (entry: AdminAuditEntry, key: string): string | null => {
  const detail = entry.detail
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return null
  const value = detail[key]
  return typeof value === 'string' && value ? value : null
}

const detailCount = (entry: AdminAuditEntry): number | null => {
  const detail = entry.detail
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return null
  return typeof detail.count === 'number' ? detail.count : null
}

export const formatAuditTime = (at: string, lang: AdminLang): string => {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return at
  return new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

const formatTimeShort = (at: string, lang: AdminLang): string => {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return at
  return new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export function formatIdentityBadge(entry: AdminAuditEntry, lang: AdminLang): {
  kind: 'verified' | 'claimed' | 'anonymous'
  text: string
} {
  if (entry.actor) {
    return {
      kind: 'verified',
      text: lang === 'vi' ? `Đã xác thực: ${entry.actor}` : `Verified: ${entry.actor}`,
    }
  }
  if (entry.claimedUsername) {
    return {
      kind: 'claimed',
      text: lang === 'vi' ? `Chưa xác thực · Tên nhập: ${entry.claimedUsername}` : `Unverified · Claimed: ${entry.claimedUsername}`,
    }
  }
  return {
    kind: 'anonymous',
    text: lang === 'vi' ? 'Ẩn danh / chưa xác thực' : 'Anonymous / unverified',
  }
}

export function formatSourceLabel(source: AdminAuditEntry['source'] | undefined, lang: AdminLang): string {
  if (source === 'live') return lang === 'vi' ? 'Trực tuyến (Live)' : 'Live'
  if (source === 'local') return lang === 'vi' ? 'Máy cá nhân (Local)' : 'Local'
  return '—'
}

export function formatOutcomeLabel(outcome: string, lang: AdminLang): string {
  const code = outcome.toUpperCase()
  const labels: Record<AdminLang, Record<string, string>> = {
    vi: {
      SUCCESS: 'Thành công',
      STARTED: 'Đã bắt đầu',
      FAILED: 'Thất bại',
      LOCKED: 'Bị khóa',
      TOTP_REQUIRED: 'Cần mã 2FA',
      INVALID_TOTP: 'Sai mã 2FA',
      ORIGIN_REJECTED: 'Sai nguồn (ORIGIN_REJECTED)',
      DENIED: 'Bị từ chối',
      REOPENED: 'Đã mở lại',
    },
    en: {
      SUCCESS: 'Success',
      STARTED: 'Started',
      FAILED: 'Failed',
      LOCKED: 'Locked',
      TOTP_REQUIRED: '2FA required',
      INVALID_TOTP: 'Invalid 2FA',
      ORIGIN_REJECTED: 'Origin rejected',
      DENIED: 'Denied',
      REOPENED: 'Reopened',
    },
  }
  return labels[lang][code] ?? outcome
}

const TEMPLATES: Record<AdminLang, Record<string, string>> = {
  vi: {
    QUESTION_PUBLISH: '{actor} xuất bản câu {name} lúc {time}',
    PAPER_FILL: '{actor} lấp ô {ordinal} của đề gốc {target} lúc {time}',
    PAPER_PUBLISH: '{actor} đăng đề gốc {target} lúc {time}',
    PAPER_WITHDRAW: '{actor} rút đề gốc {target} lúc {time}',
    FULL_TEST_ADD: '{actor} ghép đề “{target}” lúc {time}',
    FULL_TEST_REMOVE: '{actor} rút đề ghép “{target}” lúc {time}',
    QUESTION_WITHHOLD: '{actor} ẩn câu {name} lúc {time}',
    QUESTION_RESTORE: '{actor} khôi phục câu {name} lúc {time}',
    QUESTION_MOVE: '{actor} chuyển câu {name} sang {section} lúc {time}',
    QUESTIONS_BULK_PUBLISH: '{actor} xuất bản {count} câu lúc {time}',
    QUESTIONS_BULK_WITHHOLD: '{actor} ẩn {count} câu lúc {time}',
    QUESTIONS_BULK_RESTORE: '{actor} khôi phục {count} câu lúc {time}',
    QUESTION_RECHECK: '{actor} đánh dấu đã kiểm tra lại câu {name} lúc {time}',
    LIVE_APPLY: '{actor} bấm Cập nhật đề thi trực tuyến lúc {time}',
    LIVE_PUBLISH: '{actor} bắt đầu đưa kho đề lên web lúc {time}',
    PUBLISH: '{actor} xuất bản kho đề lên web lúc {time}',
    STUDIO_PUBLISH: '{actor} xuất bản từ AI Studio lúc {time}',
    STUDIO_SAVE_DRAFTS: '{actor} lưu bản nháp từ AI Studio lúc {time}',
    DRAFT_SUBMIT: '{actor} gửi bản nháp câu hỏi lúc {time}',
    INBOX_RUN: '{actor} nhập câu hỏi từ hộp thư lúc {time}',
    POOL_SETUP: '{actor} đăng ký tập đề thi lúc {time}',
    UNDO_RESTORE: '{actor} khôi phục kho đề về trước thay đổi lúc {time}',
    UNDO_REVERSE: '{actor} hoàn tác một thay đổi lúc {time}',
    AUTH_LOGIN_OK: '{actor} đăng nhập lúc {time}',
    AUTH_LOGIN_FAIL: 'Đăng nhập thất bại ({claimed}) lúc {time}',
    AUTH_LOGIN_LOCKED: 'Bị khóa đăng nhập ({claimed}) lúc {time}',
    AUTH_LOGIN_TOTP_REQUIRED: 'Yêu cầu mã xác thực 2FA ({claimed}) lúc {time}',
    AUTH_LOGIN_INVALID_TOTP: 'Sai mã xác thực 2FA ({claimed}) lúc {time}',
    AUTH_LOGIN_ORIGIN_REJECTED: 'Từ chối đăng nhập do nguồn không hợp lệ ({claimed}) lúc {time}',
    AUTH_LOGOUT: '{actor} đăng xuất lúc {time}',
    ACCOUNT_CREATE: '{actor} tạo tài khoản {target} lúc {time}',
    ACCOUNT_UPDATE: '{actor} cập nhật tài khoản {target} lúc {time}',
    ACCOUNT_ENABLE: '{actor} bật tài khoản {target} lúc {time}',
    ACCOUNT_DISABLE: '{actor} tắt tài khoản {target} lúc {time}',
    ACCOUNT_RESET_PASSWORD: '{actor} đặt lại mật khẩu cho {target} lúc {time}',
    TOTP_SETUP: '{actor} bắt đầu thiết lập mã xác thực lúc {time}',
    TOTP_ENABLE: '{actor} bật xác thực hai lớp lúc {time}',
    TOTP_DISABLE: '{actor} tắt xác thực hai lớp lúc {time}',
    SESSION_REVOKE: '{actor} thu hồi một phiên đăng nhập lúc {time}',
    AUTH_REVOKE_ALL: '{actor} thu hồi mọi phiên đăng nhập lúc {time}',
    FEEDBACK_STATUS: '{actor} cập nhật trạng thái phản hồi của thí sinh lúc {time}',
    DENIED: '{actor} bị từ chối thực hiện lúc {time}',
    FALLBACK: '{actor} • {action} lúc {time}',
  },
  en: {
    QUESTION_PUBLISH: '{actor} published question {name} at {time}',
    PAPER_FILL: '{actor} filled slot {ordinal} of original paper {target} at {time}',
    PAPER_PUBLISH: '{actor} published original paper {target} at {time}',
    PAPER_WITHDRAW: '{actor} withdrew original paper {target} at {time}',
    FULL_TEST_ADD: '{actor} put together full test “{target}” at {time}',
    FULL_TEST_REMOVE: '{actor} withdrew full test “{target}” at {time}',
    QUESTION_WITHHOLD: '{actor} withheld question {name} at {time}',
    QUESTION_RESTORE: '{actor} restored question {name} at {time}',
    QUESTION_MOVE: '{actor} moved question {name} to {section} at {time}',
    QUESTIONS_BULK_PUBLISH: '{actor} published {count} questions at {time}',
    QUESTIONS_BULK_WITHHOLD: '{actor} withheld {count} questions at {time}',
    QUESTIONS_BULK_RESTORE: '{actor} restored {count} questions at {time}',
    QUESTION_RECHECK: '{actor} marked question {name} as rechecked at {time}',
    LIVE_APPLY: '{actor} clicked Update live exams at {time}',
    LIVE_PUBLISH: '{actor} started publishing the Bank to the live site at {time}',
    PUBLISH: '{actor} published the Bank to the live site at {time}',
    STUDIO_PUBLISH: '{actor} published from the AI studio at {time}',
    STUDIO_SAVE_DRAFTS: '{actor} saved drafts from the AI studio at {time}',
    DRAFT_SUBMIT: '{actor} submitted question drafts at {time}',
    INBOX_RUN: '{actor} imported questions from the inbox at {time}',
    POOL_SETUP: '{actor} registered the practice pool at {time}',
    UNDO_RESTORE: '{actor} restored the Bank to before a change at {time}',
    UNDO_REVERSE: '{actor} undid a change at {time}',
    AUTH_LOGIN_OK: '{actor} signed in at {time}',
    AUTH_LOGIN_FAIL: 'Sign-in failed ({claimed}) at {time}',
    AUTH_LOGIN_LOCKED: 'Sign-in locked ({claimed}) at {time}',
    AUTH_LOGIN_TOTP_REQUIRED: 'Two-factor code required ({claimed}) at {time}',
    AUTH_LOGIN_INVALID_TOTP: 'Invalid two-factor code ({claimed}) at {time}',
    AUTH_LOGIN_ORIGIN_REJECTED: 'Rejected untrusted sign-in origin ({claimed}) at {time}',
    AUTH_LOGOUT: '{actor} signed out at {time}',
    ACCOUNT_CREATE: '{actor} created account {target} at {time}',
    ACCOUNT_UPDATE: '{actor} updated account {target} at {time}',
    ACCOUNT_ENABLE: '{actor} enabled account {target} at {time}',
    ACCOUNT_DISABLE: '{actor} disabled account {target} at {time}',
    ACCOUNT_RESET_PASSWORD: '{actor} reset the password for {target} at {time}',
    TOTP_SETUP: '{actor} started setting up an authenticator at {time}',
    TOTP_ENABLE: '{actor} turned on two-factor sign-in at {time}',
    TOTP_DISABLE: '{actor} turned off two-factor sign-in at {time}',
    SESSION_REVOKE: '{actor} revoked a sign-in session at {time}',
    AUTH_REVOKE_ALL: '{actor} revoked every sign-in session at {time}',
    FEEDBACK_STATUS: '{actor} updated a student feedback status at {time}',
    DENIED: '{actor} was refused at {time}',
    FALLBACK: '{actor} • {action} at {time}',
  },
}

function loginTemplateKey(outcome: string): string {
  switch (outcome.toUpperCase()) {
    case 'SUCCESS': return 'AUTH_LOGIN_OK'
    case 'LOCKED': return 'AUTH_LOGIN_LOCKED'
    case 'TOTP_REQUIRED': return 'AUTH_LOGIN_TOTP_REQUIRED'
    case 'INVALID_TOTP': return 'AUTH_LOGIN_INVALID_TOTP'
    case 'ORIGIN_REJECTED': return 'AUTH_LOGIN_ORIGIN_REJECTED'
    default: return 'AUTH_LOGIN_FAIL'
  }
}

/** One audit entry as a plain-language sentence, e.g. "AdminBao xuất bản câu Q-08EBF611 lúc 14:02". */
export function describeAuditEntry(entry: AdminAuditEntry, lang: AdminLang, displayNames: Record<string, string> = {}): string {
  const templates = TEMPLATES[lang]
  const action = entry.action.startsWith('DENIED_') ? 'DENIED'
    : entry.action === 'AUTH_LOGIN' ? loginTemplateKey(entry.outcome)
      : entry.action
  const template = templates[action] ?? templates.FALLBACK
  const sectionRaw = detailText(entry, 'section')
  const section = sectionRaw && sectionRaw in ADMIN_SECTION_LABELS[lang]
    ? ADMIN_SECTION_LABELS[lang][sectionRaw as Section] : (sectionRaw ?? '')
  const claimed = entry.claimedUsername
    ? (lang === 'vi' ? `tên đã nhập: ${entry.claimedUsername}` : `claimed: ${entry.claimedUsername}`)
    : (lang === 'vi' ? 'không rõ tên' : 'no username')
  const values: Record<string, string> = {
    actor: entry.actor ?? '—',
    claimed,
    name: detailText(entry, 'displayId') ?? (entry.targetId ? (displayNames[entry.targetId] ?? entry.targetId.slice(0, 8)) : ''),
    target: entry.targetId ?? '',
    ordinal: detailText(entry, 'ordinal') ?? '',
    count: String(detailCount(entry) ?? ''),
    section,
    action: entry.action,
    time: formatTimeShort(entry.at, lang),
  }
  let text = template.replace(/\{(\w+)\}/g, (_match, key: string) => values[key] ?? '')
  const reason = detailText(entry, 'reason')
  if (['QUESTION_WITHHOLD', 'PAPER_WITHDRAW', 'FULL_TEST_REMOVE'].includes(entry.action) && reason) {
    text += lang === 'vi' ? ` (lý do: ${reason})` : ` (reason: ${reason})`
  }
  const secondFactor = detailText(entry, 'secondFactor')
  if (entry.action === 'AUTH_LOGIN' && entry.outcome === 'SUCCESS' && (secondFactor === 'totp' || secondFactor === 'recovery')) {
    text += lang === 'vi'
      ? (secondFactor === 'recovery' ? ' (mã khôi phục 2FA)' : ' (2FA)')
      : (secondFactor === 'recovery' ? ' (2FA recovery code)' : ' (2FA)')
  }
  return text
}

export interface ReverseUndo {
  versionId: string
  /** The original action being undone. */
  action: string
  fromSection?: string
}

/** The reverse-action undo available for an older single-question change, or null when none exists. */
export function reverseUndoFor(entry: AdminAuditEntry): ReverseUndo | null {
  if (!entry.targetId || entry.targetId.length !== 36) return null
  switch (entry.action) {
    case 'QUESTION_PUBLISH':
    case 'QUESTION_WITHHOLD':
    case 'QUESTION_RESTORE':
      return { versionId: entry.targetId, action: entry.action.slice('QUESTION_'.length) }
    case 'QUESTION_MOVE': {
      const fromSection = detailText(entry, 'fromSection')
      return fromSection ? { versionId: entry.targetId, action: 'MOVE', fromSection } : null
    }
    default:
      return null
  }
}

/** Whether a live-exams reload already happened after this entry (students saw the change). */
export function reloadedAfter(entries: AdminAuditEntry[], entry: AdminAuditEntry): boolean {
  return entries.some((candidate) => candidate.action === 'LIVE_APPLY' && candidate.at > entry.at)
}
