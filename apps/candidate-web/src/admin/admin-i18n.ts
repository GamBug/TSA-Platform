import { useCallback, useState } from 'react'
import type { AdminState, Section } from '@/api/admin'

export type AdminLang = 'vi' | 'en'

const STORAGE_KEY = 'tsa_admin_lang'

export function readStoredAdminLang(): AdminLang {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'vi'
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return stored === 'en' ? 'en' : 'vi'
  } catch {
    return 'vi'
  }
}

export function writeStoredAdminLang(lang: AdminLang): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, lang)
    }
  } catch {
    // Ignore storage errors in private browsing or SSR.
  }
}

export function useAdminLang() {
  const [lang, setLangState] = useState<AdminLang>(() => readStoredAdminLang())
  const setLang = useCallback((next: AdminLang) => {
    setLangState(next)
    writeStoredAdminLang(next)
  }, [])
  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: AdminLang = prev === 'vi' ? 'en' : 'vi'
      writeStoredAdminLang(next)
      return next
    })
  }, [])
  return { lang, setLang, toggleLang }
}

export const ADMIN_SECTION_LABELS: Record<AdminLang, Record<Section, string>> = {
  vi: { MATH: 'Toán học', READING: 'Đọc hiểu', SCIENCE: 'Khoa học' },
  en: { MATH: 'Math', READING: 'Reading', SCIENCE: 'Science' },
}

export const ADMIN_STATE_LABELS: Record<AdminLang, Record<AdminState, string>> = {
  vi: { APPROVED: 'Đang dùng', DRAFT: 'Bản nháp', QUARANTINED: 'Đang ẩn' },
  en: { APPROVED: 'Published', DRAFT: 'Draft', QUARANTINED: 'Hidden' },
}

export const ADMIN_LEVEL_LABELS: Record<AdminLang, Record<'EASY' | 'MEDIUM' | 'HARD' | 'UNRATED', string>> = {
  vi: { EASY: 'Dễ', MEDIUM: 'Trung bình', HARD: 'Khó', UNRATED: 'Chưa xếp mức' },
  en: { EASY: 'EASY', MEDIUM: 'MEDIUM', HARD: 'HARD', UNRATED: 'Unrated' },
}

export const ADMIN_INTERACTION_LABELS: Record<AdminLang, Record<string, string>> = {
  vi: {
    SINGLE_CHOICE: 'Trắc nghiệm 1 đáp án',
    MULTIPLE_CHOICE: 'Chọn nhiều đáp án',
    TRUE_FALSE_GROUP: 'Đúng / Sai',
    NUMERIC: 'Điền số',
    NUMERIC_RESPONSE: 'Điền số',
    CLOZE: 'Điền khuyết',
    MATCHING: 'Kéo thả ghép nối',
  },
  en: {
    SINGLE_CHOICE: 'Single choice',
    MULTIPLE_CHOICE: 'Multiple choice',
    TRUE_FALSE_GROUP: 'Đúng/Sai',
    NUMERIC: 'Typed number',
    NUMERIC_RESPONSE: 'Typed number',
    CLOZE: 'Fill in the blanks',
    MATCHING: 'Drag-and-drop',
  },
}

export const FREE_API_WARNING_TEXT: Record<AdminLang, string> = {
  vi: 'Trang web trực tuyến dùng AI miễn phí (OpenRouter Free) — chất lượng có thể chưa ổn định. Bắt buộc kiểm tra kỹ đề bài, công thức, lời giải và đáp án trước khi xuất bản!',
  en: 'Live web uses Free AI (OpenRouter Free) — quality varies. Carefully verify wording, formulas, explanations, and answer keys before publishing!',
}

export const ADMIN_COPY = {
  vi: {
    adminTitle: 'Quản trị',
    workbenchSub: 'Khu vực quản trị đề thi',
    signInTitle: 'Đăng nhập quản trị',
    signInHint: 'Dành cho AdminBao và cộng tác viên được cấp tài khoản. Thí sinh luyện thi không cần đăng nhập.',
    signInPublicNote: 'Trên trang công khai, trang này chỉ xem trừ khi chủ hệ thống bật chế độ chỉnh sửa trực tuyến.',
    signInPublicNoteWritable: 'Trang quản trị trực tuyến đang bật chế độ chỉnh sửa trực tuyến.',
    username: 'Tên đăng nhập',
    password: 'Mật khẩu',
    totpPrompt: 'Mã xác thực 6 số hoặc mã khôi phục',
    signInBtn: 'Đăng nhập',
    signingIn: 'Đang đăng nhập…',
    openingAdmin: 'Đang mở trang quản trị…',
    signedOutMsg: 'Đã đăng xuất.',
    sessionEndedMsg: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    ownerRole: 'Chủ hệ thống',
    contributorRole: 'Cộng tác viên',
    rehearsalContent: 'nội dung diễn tập',
    realBank: 'ngân hàng đề thật',
    viewOnlyPublic: 'chỉ xem (trang công khai)',
    versionsCount: 'phiên bản câu hỏi',
    readAtPrefix: 'đọc lúc',
    trafficLabel: 'Lưu lượng hiện tại',
    trafficWaitingHits: 'lượt vào phòng chờ',
    trafficDevicesUnit: 'thiết bị đang mở phiên',
    rereadBank: 'Đọc lại kho đề',
    rereading: 'Đang đọc lại…',
    accountsSecurity: 'Tài khoản & Bảo mật',
    signOut: 'Đăng xuất',
    langToggleLabel: 'EN',
    langToggleTitle: 'Switch Admin UI to English',
    tabs: {
      questions: 'Kho câu hỏi',
      create: 'Tạo câu hỏi',
      drafts: 'Bản nháp của tôi',
      coverage: 'Độ phủ đề',
      ai: 'Tạo đề bằng AI',
      feedback: 'Phản hồi thí sinh',
      live: 'Đưa lên web',
    },
    bankSearchDisabled: 'Tài khoản cộng tác viên này chưa được cấp quyền tìm kiếm kho câu hỏi.',
    loadingBank: 'Đang tải kho câu hỏi…',
    searchPlaceholder: 'Tìm theo nội dung, mã câu hỏi (Q-…), mã hình (IMG-…) hoặc chuyên đề',
    clearSearch: 'Xóa tìm kiếm',
    allSections: 'Tất cả môn',
    allStates: 'Tất cả trạng thái',
    aiPassedDrafts: 'Bản nháp đã AI duyệt ✓',
    allLevels: 'Tất cả mức độ',
    unrated: 'Chưa xếp mức',
    allTypes: 'Tất cả dạng câu hỏi',
    missingExplanationOnly: 'Chỉ câu thiếu lời giải',
    liveRecheckFilter: 'Đăng trên web — cần kiểm tra lại',
    liveRecheckBadge: 'Đăng trên web',
    liveRecheckButton: 'Đã kiểm tra lại',
    liveTagFreeApi: 'nguồn AI miễn phí',
    authorBatchPlaceholder: 'Lọc theo tác giả hoặc mã lô',
    clearFilters: 'Xóa bộ lọc',
    keyboardHint: '↑ ↓ chuyển câu hỏi',
    noMatchingQuestions: 'Không có câu hỏi nào khớp bộ lọc.',
    resetFilters: 'Đặt lại bộ lọc',
    selectQuestionTitle: 'Chọn một câu hỏi',
    selectQuestionBody: 'Chọn một dòng bên trái để xem đề bài, đáp án, mức độ khó và trạng thái xuất bản. Dùng phím ↑ và ↓ để di chuyển.',
    prev: 'Trước',
    next: 'Sau',
    copyId: 'Sao chép mã',
    copiedId: 'Đã sao chép',
    technicalDetails: 'Thông tin kỹ thuật',
    section: 'Môn thi',
    type: 'Dạng câu hỏi',
    difficulty: 'Mức độ',
    taxonomy: 'Bộ đề',
    sources: 'Nguồn',
    exchangeId: 'Mã nhập',
    images: 'Hình ảnh',
    versionId: 'Mã phiên bản (UUID)',
    passage: 'Đoạn văn / Ngữ liệu',
    question: 'Nội dung câu hỏi',
    answer: 'Đáp án',
    answerHidden: '(ẩn với tài khoản cộng tác viên)',
    noKeyStored: '(chưa lưu đáp án)',
    explanation: 'Lời giải',
    explanationHidden: 'Lời giải được ẩn đối với tài khoản cộng tác viên.',
    noExplanation: 'Chưa có lời giải cho phiên bản này.',
    noKeyBadge: 'thiếu đáp án',
    noText: '(chưa có nội dung)',
    publish: 'Xuất bản',
    withhold: 'Ẩn câu hỏi',
    restore: 'Đưa về bản nháp',
    moveTo: 'Chuyển sang môn',
    move: 'Chuyển',
    withholdReasonLabel: 'Lý do ẩn câu hỏi',
    withholdReasonPlaceholder: 'VD: Cần kiểm tra lại đáp án',
    workingWait: 'Đang xử lý… (có thể mất vài chục giây)',
    confirmTitle: 'Xác nhận thao tác',
    confirmBtn: 'Xác nhận',
    cancelBtn: 'Hủy',
    freeApiVerifyCheck: 'Tôi đã kiểm tra kỹ đề bài, công thức, lời giải và đáp án (nguồn AI miễn phí).',
    liveNotice: 'QUAN TRỌNG: Câu hỏi sẽ được đưa vào đề thi thật cho học sinh sau khi bấm "Cập nhật đề thi trực tuyến". Hãy kiểm tra kỹ đề bài, công thức, đáp án và lời giải.',
    liveNoticeCheck: 'Tôi đã kiểm tra kỹ câu hỏi này',
    liveNoticeCheckMany: 'Tôi đã kiểm tra kỹ các câu hỏi này',
    technicalLog: 'Xem nhật ký kỹ thuật',
    actionSuccess: 'Thao tác đã hoàn tất.',
    actionRestartHint: 'Học sinh trên bản trực tuyến sẽ thấy thay đổi sau khi bấm "Cập nhật đề thi trực tuyến" (hoặc khởi động lại máy chủ).',
    bulkSelectPage: 'Chọn trang này',
    bulkClear: 'Bỏ chọn',
    bulkSelectedCount: 'Đã chọn',
    bulkPublish: 'Xuất bản đã chọn',
    bulkWithhold: 'Ẩn đã chọn',
    bulkWithholdReasonPlaceholder: 'Lý do ẩn các câu đã chọn (tối thiểu 5 ký tự)',
    liveApplyTitle: 'Thay đổi sẵn sàng đưa lên kỳ thi trực tuyến',
    liveApplyBtn: 'Cập nhật đề thi trực tuyến',
    liveApplyReloading: 'Đang áp dụng thay đổi và khởi động lại dịch vụ (~5 giây)…',
    liveApplyModalBody: (changes: number, activeStudents: number) =>
      `Có ${changes} thay đổi trong kho câu hỏi đã sẵn sàng. Hiện có ${activeStudents} thí sinh đang làm bài (cập nhật mất khoảng 5 giây và sẽ làm mới các phiên khách đang chạy).`,
    superseded: 'đã có bản mới hơn',
    first: 'Đầu',
    previous: 'Trước',
    last: 'Cuối',
    pageLabel: 'Trang',
    goBtn: 'Đi',
    perPage: 'Mỗi trang',
    showingRange: (from: number, to: number, total: number) => `Hiển thị ${from.toLocaleString('vi-VN')}–${to.toLocaleString('vi-VN')} / ${total.toLocaleString('vi-VN')}`,
  },
  en: {
    adminTitle: 'Admin',
    workbenchSub: 'Admin workbench',
    signInTitle: 'Admin sign-in',
    signInHint: 'For AdminBao and invited contributors. Students do not need an account.',
    signInPublicNote: 'On the public site this page is view-only unless live editing is enabled by the owner.',
    signInPublicNoteWritable: 'Live web editing is enabled for AdminBao and contributors.',
    username: 'Username',
    password: 'Password',
    totpPrompt: 'Authenticator or recovery code',
    signInBtn: 'Sign in',
    signingIn: 'Signing in…',
    openingAdmin: 'Opening the admin page…',
    signedOutMsg: 'Signed out.',
    sessionEndedMsg: 'Your admin session ended. Sign in again.',
    ownerRole: 'Owner',
    contributorRole: 'Contributor',
    rehearsalContent: 'rehearsal content',
    realBank: 'real Bank',
    viewOnlyPublic: 'view only (public site)',
    versionsCount: 'question versions',
    readAtPrefix: 'read',
    trafficLabel: 'Current traffic',
    trafficWaitingHits: 'waiting-room redirects',
    trafficDevicesUnit: 'active devices',
    rereadBank: 'Re-read Bank',
    rereading: 'Re-reading…',
    accountsSecurity: 'Accounts & security',
    signOut: 'Sign out',
    langToggleLabel: 'VI',
    langToggleTitle: 'Chuyển giao diện Quản trị sang Tiếng Việt',
    tabs: {
      questions: 'All questions',
      create: 'New question',
      drafts: 'My drafts',
      coverage: 'Coverage',
      ai: 'AI studio',
      feedback: 'Feedback',
      live: 'Live site',
    },
    bankSearchDisabled: 'Bank search and question browsing are disabled for your contributor account.',
    loadingBank: 'Loading the Bank…',
    searchPlaceholder: 'Search text, ID (Q-…), image code (IMG-…) or taxonomy',
    clearSearch: 'Clear search',
    allSections: 'All sections',
    allStates: 'All states',
    aiPassedDrafts: 'DRAFT, AI-checked ✓',
    allLevels: 'All levels',
    unrated: 'Unrated',
    allTypes: 'All types',
    missingExplanationOnly: 'Missing explanation',
    liveRecheckFilter: 'Published on web — needs recheck',
    liveRecheckBadge: 'On web',
    liveRecheckButton: 'Mark rechecked',
    liveTagFreeApi: 'free AI source',
    authorBatchPlaceholder: 'Filter by author or batch ID',
    clearFilters: 'Clear filters',
    keyboardHint: '↑ ↓ step questions',
    noMatchingQuestions: 'No question matches these filters.',
    resetFilters: 'Reset all filters',
    selectQuestionTitle: 'Select a question',
    selectQuestionBody: 'Pick any row from the list to inspect its full stem, answer key, difficulty ratings, and publication state. Use ↑ and ↓ keys to step through the current page.',
    prev: 'Prev',
    next: 'Next',
    copyId: 'Copy ID',
    copiedId: 'Copied',
    technicalDetails: 'Technical details',
    section: 'Section',
    type: 'Type',
    difficulty: 'Difficulty',
    taxonomy: 'Taxonomy',
    sources: 'Sources',
    exchangeId: 'Exchange ID',
    images: 'Images',
    versionId: 'Version ID',
    passage: 'Passage',
    question: 'Question',
    answer: 'Answer',
    answerHidden: '(hidden for contributor accounts)',
    noKeyStored: '(no key stored)',
    explanation: 'Explanation',
    explanationHidden: 'Explanations are hidden for contributor accounts.',
    noExplanation: 'No explanation saved for this version.',
    noKeyBadge: 'no key',
    noText: '(no text)',
    publish: 'Publish',
    withhold: 'Withhold',
    restore: 'Back to draft',
    moveTo: 'Move to',
    move: 'Move',
    withholdReasonLabel: 'Reason to withhold',
    withholdReasonPlaceholder: 'e.g. key needs checking',
    workingWait: 'Working… (a change can take a minute)',
    confirmTitle: 'Confirm change',
    confirmBtn: 'Confirm',
    cancelBtn: 'Cancel',
    freeApiVerifyCheck: 'I have carefully verified the wording, formulas, explanation, and answer key (Free AI source).',
    liveNotice: 'IMPORTANT: Students get what you publish in real tests after you click "Update live exams". Check the question, formulas, answer key and explanation carefully.',
    liveNoticeCheck: 'I have carefully checked this question',
    liveNoticeCheckMany: 'I have carefully checked these questions',
    technicalLog: 'Technical log',
    actionSuccess: 'Saved!',
    actionRestartHint: 'Students see live changes after clicking "Update live exams" (or restarting the demo).',
    bulkSelectPage: 'Select page',
    bulkClear: 'Clear selection',
    bulkSelectedCount: 'Selected',
    bulkPublish: 'Publish selected',
    bulkWithhold: 'Withhold selected',
    bulkWithholdReasonPlaceholder: 'Reason to withhold selected questions (min 5 chars)',
    liveApplyTitle: 'Pending Bank updates ready for live students',
    liveApplyBtn: 'Update live exams',
    liveApplyReloading: 'Applying updates and restarting live exams (~5 seconds)…',
    liveApplyModalBody: (changes: number, activeStudents: number) =>
      `${changes} question change(s) are ready. ${activeStudents} student(s) currently have an active exam (reloading takes ~5 seconds and resets active guest sessions).`,
    superseded: 'superseded',
    first: 'First',
    previous: 'Previous',
    last: 'Last',
    pageLabel: 'Page',
    goBtn: 'Go',
    perPage: 'Per page',
    showingRange: (from: number, to: number, total: number) => `Showing ${from.toLocaleString('en-US')}–${to.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`,
  },
} as const
