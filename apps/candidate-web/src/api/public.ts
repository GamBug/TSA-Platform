// Guest start: the demo notice says where a visitor's synthetic guest starts and where the admin page is. The public
// demo sends publicDemo.guestPath and publicDemo.adminPath; the local demo sends localGuests.guestPath and adminPath.
export interface PublicDemo { enabled: boolean; guestPath: string; localGuestPath?: string; adminPath?: string; papers?: boolean }

const LOCAL: PublicDemo = { enabled: false, guestPath: '' }
let cached: Promise<PublicDemo> | null = null

/** The admin page path, accepted only inside the student app. */
function adminPathOf(source: { adminPath?: unknown } | null | undefined): { adminPath?: string } {
  const value = source?.adminPath
  return typeof value === 'string' && value.startsWith('/student/') ? { adminPath: value } : {}
}

export function loadPublicDemo(): Promise<PublicDemo> {
  cached ??= (async () => {
    try {
      const response = await fetch('/local/demo-notice', { headers: { accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin' })
      if (!response.ok) return LOCAL
      const notice = await response.json()
      // The server serves pre-made papers beside the random tests (each card then offers both).
      const papers = notice?.papers?.enabled === true ? { papers: true } : {}
      const flag = notice?.publicDemo
      if (flag?.enabled === true && typeof flag.guestPath === 'string' && flag.guestPath.startsWith('/local-auth/')) {
        return { enabled: true, guestPath: flag.guestPath, ...adminPathOf(flag), ...papers }
      }
      const local = notice?.localGuests
      if (typeof local?.guestPath === 'string' && local.guestPath.startsWith('/local-auth/')) {
        return { ...LOCAL, localGuestPath: local.guestPath, ...adminPathOf(local), ...papers }
      }
      return { ...LOCAL, ...papers }
    } catch { /* an unreachable notice means local mode */ }
    return LOCAL
  })()
  return cached
}

/** Where this server starts a one-click guest: the public demo's path, the local demo's, or none (A/B sign-in only). */
export function guestPathOf(demo: PublicDemo | null): string | undefined {
  if (!demo) return undefined
  return demo.enabled ? demo.guestPath : demo.localGuestPath
}

export class GuestError extends Error {
  constructor(message: string, public code: string) { super(message) }
}

const csrfCookie = () => document.cookie.split(';').map((part) => part.trim())
  .find((part) => part.startsWith('tsa_local_csrf='))?.slice('tsa_local_csrf='.length) ?? ''

/** Start (or resume) this browser's guest session. */
export async function startGuest(guestPath: string): Promise<void> {
  const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' }
  const csrf = csrfCookie()
  if (csrf) headers['x-csrf-token'] = csrf
  let response: Response
  try {
    response = await fetch(guestPath, { method: 'POST', headers, body: '{}', cache: 'no-store', credentials: 'same-origin' })
  } catch {
    throw new GuestError('Chưa kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.', 'NETWORK')
  }
  if (response.ok) return
  const body = await response.json().catch(() => null) as { error?: unknown; message?: unknown; waitingRoomPath?: unknown } | null
  const code = typeof body?.error === 'string' ? body.error : 'REQUEST_FAILED'
  if (code === 'SITE_AT_CAPACITY') {
    const target = typeof body?.waitingRoomPath === 'string' && body.waitingRoomPath.startsWith('/')
      ? body.waitingRoomPath : '/waiting-room.html'
    window.location.assign(target)
    throw new GuestError('Hệ thống đang đông thí sinh, đang chuyển sang phòng chờ…', code)
  }
  if (code === 'GUEST_POOL_EXHAUSTED') {
    throw new GuestError(typeof body?.message === 'string' ? body.message : 'Bản demo đã đủ lượt truy cập, vui lòng thử lại sau.', code)
  }
  if (code === 'GUEST_RATE_LIMITED') {
    const seconds = Number(response.headers.get('retry-after'))
    const wait = Number.isFinite(seconds) && seconds > 0 ? ` Hãy thử lại sau khoảng ${Math.max(1, Math.ceil(seconds / 60))} phút.` : ' Hãy thử lại sau ít phút.'
    throw new GuestError(`Thiết bị hoặc mạng của bạn đã mở quá nhiều phiên trong một giờ.${wait}`, code)
  }
  throw new GuestError('Chưa bắt đầu được phiên luyện tập. Hãy thử lại.', code)
}

export type FeedbackScope = 'in_exam' | 'post_review' | 'general'
export type FeedbackPriority = 'low' | 'medium' | 'high'

export interface FeedbackSubmission {
  scope: FeedbackScope
  choices: string[]
  priority?: FeedbackPriority
  note?: string
  section?: string
  attemptId?: string
  slotId?: string
  apiVersion?: string
}

export class FeedbackError extends Error {
  constructor(message: string, public code: string, public status: number) { super(message) }
}

/** Submit choice-first student feedback (in-exam, post-review, or general). Never blocks active timers. */
export async function submitFeedback(payload: FeedbackSubmission): Promise<{ ok: true; id: string }> {
  const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' }
  const csrf = csrfCookie()
  if (csrf) headers['x-csrf-token'] = csrf
  let response: Response
  try {
    response = await fetch('/local/feedback', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      cache: 'no-store',
      credentials: 'same-origin',
    })
  } catch {
    throw new FeedbackError('Chưa gửi được góp ý do lỗi mạng. Vui lòng thử lại.', 'NETWORK', 0)
  }
  const body = await response.json().catch(() => null) as { ok?: boolean; id?: string; error?: string; message?: string } | null
  if (response.ok && body?.ok && typeof body.id === 'string') {
    return { ok: true, id: body.id }
  }
  const code = typeof body?.error === 'string' ? body.error : 'REQUEST_FAILED'
  if (response.status === 429 || code === 'RATE_LIMITED') {
    throw new FeedbackError('Bạn đã gửi quá nhiều góp ý trong một giờ. Vui lòng đợi một chút rồi thử lại.', code, 429)
  }
  if (response.status === 401 || response.status === 403) {
    throw new FeedbackError('Phiên làm bài chưa sẵn sàng để gửi góp ý câu hỏi này.', code, response.status)
  }
  throw new FeedbackError('Chưa ghi nhận được góp ý. Vui lòng kiểm tra lại và thử gửi lại.', code, response.status)
}
