import React, { useCallback, useEffect, useState } from 'react'
import {
  loadDrafts, SECTIONS, submitDraft, type AdminDraftItem, type Section,
} from '@/api/admin'
import {
  ADMIN_COPY, ADMIN_INTERACTION_LABELS, ADMIN_SECTION_LABELS, type AdminLang,
} from '@/admin/admin-i18n'
import {
  buildExchangePatchFromState,
  defaultTopicForSection,
  draftStateFromExchangeQuestion,
  QuestionFieldsEditor,
  SUBJECT_TOPIC_OPTIONS,
  type ExchangeQuestionType,
  type QuestionDraftState,
} from '@/admin/BatchQuestionEditor'
import { DifficultyBadge } from '@/admin/DifficultyBadge'
import { StateBadge } from '@/admin/StateBadge'
import { buttonClass, Notice } from '@/ui/Shell'

const ALL_EXCHANGE_TYPES: ExchangeQuestionType[] = [
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'TRUE_FALSE_GROUP',
  'NUMERIC',
  'CLOZE',
  'MATCHING',
]

const MAX_IMAGE_BYTES = 2 * 1024 * 1024
const fieldClass = 'w-full h-9 px-2.5 text-xs sm:text-[13px] bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink'

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '')
    reader.onerror = () => reject(new Error(`Không đọc được tệp ${file.name}.`))
    reader.readAsDataURL(file)
  })
}

function emptyDraftForType(type: ExchangeQuestionType, section: Section = 'MATH'): QuestionDraftState {
  return draftStateFromExchangeQuestion({
    subject: section,
    question_type: type,
    difficulty: 'MEDIUM',
    topic: defaultTopicForSection(section),
    content_blocks: [{ type: 'text', content: '' }],
    explanation: [],
  })
}

export function CreateQuestionPanel({
  lang = 'vi',
  onBankChanged,
}: {
  lang?: AdminLang
  onBankChanged: () => Promise<void>
}) {
  const isVi = lang === 'vi'
  const [section, setSection] = useState<Section>('MATH')
  const [questionType, setQuestionType] = useState<ExchangeQuestionType>('SINGLE_CHOICE')
  const [fields, setFields] = useState<QuestionDraftState>(() => emptyDraftForType('SINGLE_CHOICE'))
  const [withPassage, setWithPassage] = useState(false)
  const [passageTitle, setPassageTitle] = useState('')
  const [passageText, setPassageText] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  const changeType = (nextType: ExchangeQuestionType) => {
    setQuestionType(nextType)
    setFields((prev) => ({
      ...emptyDraftForType(nextType, section),
      difficulty: prev.difficulty,
      topic: prev.topic,
      stem: prev.stem,
      explanation: prev.explanation,
    }))
  }

  const changeSection = (nextSection: Section) => {
    setSection(nextSection)
    const valid = SUBJECT_TOPIC_OPTIONS[nextSection].some((item) => item.code === fields.topic)
    if (!valid) {
      setFields((prev) => ({ ...prev, topic: defaultTopicForSection(nextSection) }))
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setNotice(null)
    const built = buildExchangePatchFromState(fields)
    if (built.error || !built.patch) {
      setNotice({ tone: 'error', text: built.error ?? 'Dữ liệu chưa hợp lệ.' })
      return
    }
    if (withPassage && !passageText.trim()) {
      setNotice({ tone: 'error', text: isVi ? 'Vui lòng nhập nội dung đoạn văn / ngữ liệu.' : 'Please enter passage text.' })
      return
    }
    setBusy(true)
    try {
      const nowIso = new Date().toISOString()
      const passageId = withPassage ? 'P1' : null
      const contentBlocks = [...built.patch.content_blocks]
      let imageAttachment: { name: string; base64: string } | null = null
      if (imageFile) {
        contentBlocks.push({
          type: 'image_request',
          request_id: 'NEW-IMG-001',
          description: 'Hình minh họa câu hỏi',
          alt: 'Hình minh họa câu hỏi',
        })
        imageAttachment = { name: imageFile.name, base64: await fileToBase64(imageFile) }
      }

      const schemaVersion = questionType === 'NUMERIC' ? 'tsa-question/1' : 'tsa-question/1'
      const document = {
        format: 'tsa-question-set/1',
        passages: withPassage ? [{
          passage_id: passageId,
          ...(passageTitle.trim() ? { title: passageTitle.trim() } : {}),
          content_blocks: [{ type: 'text', content: passageText.trim() }],
        }] : [],
        questions: [{
          schema_version: schemaVersion,
          question_type: questionType,
          subject: section,
          topic: built.patch.topic,
          difficulty: built.patch.difficulty,
          tags: ['manual-author'],
          ...(passageId ? { passage_ref: passageId } : {}),
          content_blocks: contentBlocks,
          ...(built.patch.options ? { options: built.patch.options } : {}),
          response_config: built.patch.response_config,
          answer: built.patch.answer,
          answer_validation: built.patch.answer_validation,
          asset_refs: [],
          explanation: built.patch.explanation,
          scoring_config: { policy: 'BINARY_ALL_OR_NOTHING', points: 1 },
          metadata: { created_at: nowIso, updated_at: nowIso, status: 'DRAFT', content_version: 1 },
        }],
      }

      const res = await submitDraft({ document, imageAttachment })
      setNotice({
        tone: 'success',
        text: isVi
          ? `Đã lưu bản nháp thành công (mã lô ${res.batchId}). Chỉ AdminBao mới có thể xuất bản lên đề thi.`
          : `Saved to drafts (${res.batchId}). Only AdminBao can publish to live exams.`,
      })
      setFields(emptyDraftForType(questionType, section))
      setImageFile(null)
      setPassageTitle('')
      setPassageText('')
      setWithPassage(false)
      await onBankChanged()
    } catch (failure) {
      setNotice({ tone: 'error', text: (failure as Error)?.message || 'Không gửi được bản nháp.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="max-w-[1160px] border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" data-testid="admin-create-panel">
      <div className="px-5 py-3.5 border-b border-rule bg-paper/45 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">
            {isVi ? 'Soạn câu hỏi mới (6 dạng TSA)' : 'New Question Composer (All 6 TSA Types)'}
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            {isVi
              ? 'Câu hỏi được lưu vào hàng đợi Bản nháp để AdminBao kiểm tra và xuất bản.'
              : 'Questions are saved as Drafts for AdminBao review and publication.'}
          </p>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {notice && <Notice tone={notice.tone} testId="create-question-notice">{notice.text}</Notice>}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>{ADMIN_COPY[lang].section}</span>
            <select className={fieldClass} value={section} onChange={(e) => changeSection(e.target.value as Section)} data-testid="create-section">
              {SECTIONS.map((sec) => <option key={sec} value={sec}>{ADMIN_SECTION_LABELS[lang][sec]}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>{ADMIN_COPY[lang].type}</span>
            <select className={fieldClass} value={questionType} onChange={(e) => changeType(e.target.value as ExchangeQuestionType)} data-testid="create-type">
              {ALL_EXCHANGE_TYPES.map((type) => <option key={type} value={type}>{ADMIN_INTERACTION_LABELS[lang][type]}</option>)}
            </select>
          </label>
          <div className="grid gap-1 text-xs font-semibold text-ink">
            <span>{isVi ? 'Hình minh họa (tối đa 2 MB)' : 'Image attachment (max 2 MB)'}</span>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp"
              data-testid="create-image-input"
              className="text-xs file:mr-2 file:px-2.5 file:py-1.5 file:border file:border-rule-strong file:rounded-[4px] file:bg-paper-sheet file:text-xs file:font-semibold"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null
                if (f && f.size > MAX_IMAGE_BYTES) {
                  setNotice({ tone: 'error', text: isVi ? 'Ảnh vượt quá giới hạn 2 MB.' : 'Image exceeds 2 MB limit.' })
                  e.target.value = ''
                  return
                }
                setImageFile(f)
              }}
            />
          </div>
        </div>

        <div className="border border-rule rounded-[4px] p-3 bg-paper/40 space-y-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
            <input type="checkbox" checked={withPassage} onChange={(e) => setWithPassage(e.target.checked)} />
            <span>{isVi ? 'Kèm đoạn văn / ngữ liệu đọc hiểu / thí nghiệm' : 'Attach a shared passage / scenario'}</span>
          </label>
          {withPassage && (
            <div className="grid gap-2 pt-1">
              <input className={fieldClass} value={passageTitle} onChange={(e) => setPassageTitle(e.target.value)}
                placeholder={isVi ? 'Tiêu đề đoạn văn (tùy chọn)' : 'Passage title (optional)'} />
              <textarea rows={4} className="w-full px-2.5 py-1.5 text-xs sm:text-[13px] bg-paper-sheet text-ink border border-rule-strong rounded-[4px]"
                value={passageText} onChange={(e) => setPassageText(e.target.value)}
                placeholder={isVi ? 'Nội dung đoạn văn hoặc bảng số liệu…' : 'Passage or scenario content…'} />
            </div>
          )}
        </div>

        <QuestionFieldsEditor state={fields} onChange={setFields} section={section} lang={lang} />

        <div className="pt-3 border-t border-rule flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className={buttonClass.primary} data-testid="create-submit">
            {busy ? (isVi ? 'Đang lưu bản nháp…' : 'Saving draft…') : (isVi ? 'Lưu vào bản nháp' : 'Save to drafts')}
          </button>
        </div>
      </div>
    </form>
  )
}

export function DraftsPanel({
  lang = 'vi',
  bankVersion,
  onError,
}: {
  lang?: AdminLang
  bankVersion: number
  onError: (error: unknown) => void
}) {
  const isVi = lang === 'vi'
  const [items, setItems] = useState<AdminDraftItem[] | null>(null)

  const reload = useCallback(async () => {
    try {
      const res = await loadDrafts()
      setItems(res.items)
    } catch (failure) {
      onError(failure)
    }
  }, [onError])

  useEffect(() => { void reload() }, [reload, bankVersion])

  if (!items) return <p role="status" className="text-sm text-ink-secondary py-6">{isVi ? 'Đang tải danh sách bản nháp…' : 'Loading drafts…'}</p>

  return (
    <section className="max-w-[1160px] border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" data-testid="admin-drafts-panel">
      <div className="px-5 py-3.5 border-b border-rule bg-paper/45 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">
            {ADMIN_COPY[lang].tabs.drafts}
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            {isVi
              ? 'Các câu hỏi bạn đã tạo từ AI Studio hoặc Trình soạn thủ công.'
              : 'Questions you submitted via AI Studio or Manual Composer.'}
          </p>
        </div>
        <span className="text-xs font-mono text-ink-secondary">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="p-6 text-sm text-ink-secondary">
          {isVi ? 'Chưa có bản nháp nào được tạo từ tài khoản này.' : 'No drafts submitted yet.'}
        </p>
      ) : (
        <ul className="divide-y divide-rule">
          {items.map((item) => (
            <li key={item.versionId} className="px-5 py-3 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-semibold text-ink">{item.displayId}</span>
                <StateBadge state={item.state} lang={lang} variant="plain" />
                <span>{ADMIN_SECTION_LABELS[lang][item.section]}</span>
                <span>{ADMIN_INTERACTION_LABELS[lang][item.interactionType] ?? item.interactionType}</span>
                {item.batchId && <span className="font-mono text-ink-muted">{item.batchId}</span>}
                {item.generatedViaFreeApi && (
                  <span className="px-1.5 py-0.5 rounded-[3px] border border-ochre bg-ochre-wash text-ochre-text text-[11px] font-semibold">
                    Free API
                  </span>
                )}
                <span className="ml-auto"><DifficultyBadge difficulty={item.difficulty} /></span>
              </div>
              <p lang="vi" className="text-sm text-ink line-clamp-2">{item.preview}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
