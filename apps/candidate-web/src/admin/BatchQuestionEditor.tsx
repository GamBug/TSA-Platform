import React, { useMemo, useState } from 'react'
import type { Level } from '@/api/admin'
import { LEVELS } from './DifficultyBadge'
import { ADMIN_COPY, ADMIN_INTERACTION_LABELS, ADMIN_LEVEL_LABELS, type AdminLang } from './admin-i18n'
import { TextWithMath } from '@/content/ContentBlocks'
import { buttonClass, Notice } from '@/ui/Shell'

export type ExchangeQuestionType =
  | 'SINGLE_CHOICE'
  | 'MULTIPLE_CHOICE'
  | 'TRUE_FALSE_GROUP'
  | 'NUMERIC'
  | 'CLOZE'
  | 'MATCHING'

const fieldClass = 'w-full px-2.5 py-1.5 text-xs sm:text-[13px] bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink'
const smallBtn = 'inline-flex items-center justify-center gap-1 px-2.5 h-8 text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink hover:border-ink rounded-[4px] cursor-pointer disabled:opacity-50'

export function blocksToEditableText(blocks: any[] | undefined): string {
  if (!Array.isArray(blocks)) return ''
  return blocks
    .map((block) => {
      if (!block || typeof block !== 'object') return ''
      if (block.type === 'text') return String(block.content ?? block.text ?? '')
      if (block.type === 'math') {
        const tex = String(block.content ?? block.tex ?? '').trim()
        return tex ? (block.display ? `$$${tex}$$` : `$${tex}$`) : ''
      }
      if (block.type === 'image_request') return `[Hình: ${block.alt ?? block.request_id ?? ''}]`
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

export function editableTextToBlocks(text: string, existingBlocks: any[] = []): any[] {
  const imageReqs = Array.isArray(existingBlocks)
    ? existingBlocks.filter((b) => b && typeof b === 'object' && b.type === 'image_request')
    : []
  const cleaned = text.replace(/\[Hình:[^\]]*\]/g, '').trim()
  const blocks: any[] = cleaned ? [{ type: 'text', content: cleaned }] : []
  if (imageReqs.length > 0) blocks.push(...imageReqs)
  return blocks
}

export interface QuestionDraftState {
  questionType: ExchangeQuestionType
  difficulty: Level
  topic: string
  stem: string
  explanation: string
  options: { id: string; text: string }[]
  singleOptionId: string
  multiOptionIds: string[]
  statements: { id: string; text: string; correct: boolean }[]
  numericLabel: string
  numericUnit: string
  numericFormat: 'DECIMAL' | 'INTEGER'
  numericValue: string
  numericTolerance: string
  clozeFields: { id: string; label: string; accepted: string }[]
  matchingRows: { id: string; label: string; targetId: string }[]
  matchingTargets: { id: string; label: string }[]
}

export const SUBJECT_TOPIC_OPTIONS: Record<'MATH' | 'READING' | 'SCIENCE', { code: string; vi: string; en: string }[]> = {
  MATH: [
    { code: 'ALGEBRA', vi: 'Đại số', en: 'Algebra' },
    { code: 'FUNCTIONS', vi: 'Hàm số', en: 'Functions' },
    { code: 'CALCULUS', vi: 'Giải tích', en: 'Calculus' },
    { code: 'EXP_LOG', vi: 'Mũ & Logarit', en: 'Exp & Log' },
    { code: 'SEQUENCES', vi: 'Dãy số', en: 'Sequences' },
    { code: 'TRIGONOMETRY', vi: 'Lượng giác', en: 'Trigonometry' },
    { code: 'GEOMETRY_PLANE', vi: 'Hình học phẳng', en: 'Plane geometry' },
    { code: 'GEOMETRY_SPACE', vi: 'Hình học không gian', en: 'Solid geometry' },
    { code: 'COMBINATORICS', vi: 'Tổ hợp', en: 'Combinatorics' },
    { code: 'PROBABILITY', vi: 'Xác suất', en: 'Probability' },
    { code: 'STATISTICS', vi: 'Thống kê', en: 'Statistics' },
    { code: 'COMPLEX_NUMBERS', vi: 'Số phức', en: 'Complex numbers' },
    { code: 'APPLIED_MATH', vi: 'Toán ứng dụng', en: 'Applied math' },
    { code: 'LOGIC_NUMBER', vi: 'Logic & Số học', en: 'Logic & Number' },
  ],
  READING: [
    { code: 'MAIN_IDEA', vi: 'Ý chính', en: 'Main idea' },
    { code: 'DETAIL', vi: 'Chi tiết', en: 'Detail' },
    { code: 'INFERENCE', vi: 'Suy luận', en: 'Inference' },
    { code: 'VOCABULARY', vi: 'Từ vựng', en: 'Vocabulary' },
    { code: 'STRUCTURE', vi: 'Cấu trúc', en: 'Structure' },
    { code: 'AUTHOR_VIEW', vi: 'Quan điểm tác giả', en: 'Author view' },
    { code: 'EVALUATION', vi: 'Đánh giá lập luận', en: 'Evaluation' },
    { code: 'DATA_IN_TEXT', vi: 'Số liệu trong bài', en: 'Data in text' },
  ],
  SCIENCE: [
    { code: 'PHYSICS', vi: 'Vật lí', en: 'Physics' },
    { code: 'CHEMISTRY', vi: 'Hóa học', en: 'Chemistry' },
    { code: 'BIOLOGY', vi: 'Sinh học', en: 'Biology' },
    { code: 'EARTH_ENV', vi: 'Trái Đất & Môi trường', en: 'Earth & Environment' },
    { code: 'DATA_ANALYSIS', vi: 'Phân tích số liệu', en: 'Data analysis' },
    { code: 'EXPERIMENT_DESIGN', vi: 'Thiết kế thí nghiệm', en: 'Experiment design' },
    { code: 'PROBLEM_SOLVING', vi: 'Giải quyết vấn đề', en: 'Problem solving' },
  ],
}

export function defaultTopicForSection(section?: string): string {
  const key = section === 'READING' || section === 'SCIENCE' ? section : 'MATH'
  return SUBJECT_TOPIC_OPTIONS[key][0].code
}

export function draftStateFromExchangeQuestion(q: any): QuestionDraftState {
  const questionType = (q?.question_type || 'SINGLE_CHOICE') as ExchangeQuestionType
  const optionsRaw = Array.isArray(q?.options) && q.options.length > 0
    ? q.options
    : ['A', 'B', 'C', 'D'].map((id) => ({ option_id: id, content_blocks: [{ type: 'text', content: '' }] }))
  const options = optionsRaw.map((opt: any, idx: number) => ({
    id: String(opt.option_id || String.fromCharCode(65 + idx)),
    text: blocksToEditableText(opt.content_blocks),
  }))

  const statementsRaw = Array.isArray(q?.response_config?.statements) && q.response_config.statements.length > 0
    ? q.response_config.statements
    : ['a', 'b', 'c', 'd'].map((id) => ({ statement_id: id, content_blocks: [{ type: 'text', content: '' }] }))
  const tfValues = q?.answer?.values ?? {}
  const statements = statementsRaw.map((st: any, idx: number) => {
    const id = String(st.statement_id || String.fromCharCode(97 + idx))
    return { id, text: blocksToEditableText(st.content_blocks), correct: tfValues[id] === true }
  })

  const clozeRaw = Array.isArray(q?.response_config?.fields) && q.response_config.fields.length > 0
    ? q.response_config.fields
    : [{ field_id: 'f1', label: '(1) Đáp án' }]
  const acceptedValues = q?.answer?.accepted_values ?? {}
  const clozeFields = clozeRaw.map((f: any, idx: number) => {
    const id = String(f.field_id || `f${idx + 1}`)
    const accepted = Array.isArray(acceptedValues[id]) ? acceptedValues[id].join(' | ') : String(acceptedValues[id] ?? '')
    return { id, label: String(f.label ?? ''), accepted }
  })

  const targetsRaw = Array.isArray(q?.response_config?.targets) && q.response_config.targets.length > 0
    ? q.response_config.targets
    : [{ target_id: 't1', label: 'Mục 1' }, { target_id: 't2', label: 'Mục 2' }]
  const matchingTargets = targetsRaw.map((t: any, idx: number) => ({
    id: String(t.target_id || `t${idx + 1}`),
    label: String(t.label ?? ''),
  }))

  const rowsRaw = Array.isArray(q?.response_config?.rows) && q.response_config.rows.length > 0
    ? q.response_config.rows
    : [{ row_id: 'r1', label: 'Ý 1' }, { row_id: 'r2', label: 'Ý 2' }]
  const assignments = q?.answer?.assignments ?? {}
  const matchingRows = rowsRaw.map((r: any, idx: number) => {
    const id = String(r.row_id || `r${idx + 1}`)
    return {
      id,
      label: String(r.label ?? ''),
      targetId: String(assignments[id] ?? matchingTargets[idx % matchingTargets.length]?.id ?? 't1'),
    }
  })

  const levelRaw = String(q?.difficulty ?? 'MEDIUM').toUpperCase()
  const difficulty: Level = (['EASY', 'MEDIUM', 'HARD'] as const).includes(levelRaw as Level) ? (levelRaw as Level) : 'MEDIUM'

  return {
    questionType,
    difficulty,
    topic: String(q?.topic || defaultTopicForSection(q?.subject)),
    stem: blocksToEditableText(q?.content_blocks),
    explanation: blocksToEditableText(q?.explanation),
    options,
    singleOptionId: String(q?.answer?.option_id ?? options[0]?.id ?? 'A'),
    multiOptionIds: Array.isArray(q?.answer?.option_ids) ? q.answer.option_ids.map(String) : [options[0]?.id ?? 'A'],
    statements,
    numericLabel: String(q?.response_config?.label ?? 'Đáp số'),
    numericUnit: String(q?.response_config?.unit ?? ''),
    numericFormat: q?.response_config?.format === 'INTEGER' ? 'INTEGER' : 'DECIMAL',
    numericValue: String(q?.answer?.value ?? ''),
    numericTolerance: q?.answer?.tolerance !== undefined && q?.answer?.tolerance !== null ? String(q.answer.tolerance) : '',
    clozeFields,
    matchingRows,
    matchingTargets,
  }
}

const PLAIN_TEX_PATTERN = /\$|\\[a-zA-Z]/

export function buildExchangePatchFromState(state: QuestionDraftState, existingQuestion?: any): {
  patch?: Record<string, any>
  error?: string
} {
  if (!state.stem.trim()) return { error: 'Vui lòng nhập nội dung câu hỏi.' }
  if (!state.topic.trim()) return { error: 'Vui lòng nhập chủ đề / chuyên đề.' }

  const content_blocks = editableTextToBlocks(state.stem, existingQuestion?.content_blocks)
  const explanation = state.explanation.trim() ? [{ type: 'text', content: state.explanation.trim() }] : []
  const rawTopic = state.topic.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  const fallbackTopic = defaultTopicForSection(existingQuestion?.subject)
  const topicCode = /^[A-Z][A-Z0-9_]*$/.test(rawTopic) ? rawTopic : fallbackTopic
  const base = {
    difficulty: state.difficulty,
    topic: topicCode,
    content_blocks,
    explanation,
  }

  if (state.questionType === 'SINGLE_CHOICE') {
    if (state.options.length < 2 || state.options.some((o) => !o.text.trim())) {
      return { error: 'Trắc nghiệm cần ít nhất 2 phương án đều có nội dung.' }
    }
    if (!state.options.some((o) => o.id === state.singleOptionId)) {
      return { error: 'Hãy chọn 1 đáp án đúng.' }
    }
    return {
      patch: {
        ...base,
        options: state.options.map((o) => ({ option_id: o.id, content_blocks: [{ type: 'text', content: o.text.trim() }] })),
        response_config: { selection: 'SINGLE' },
        answer: { option_id: state.singleOptionId },
        answer_validation: { match: 'EXACT_SELECTION' },
      },
    }
  }

  if (state.questionType === 'MULTIPLE_CHOICE') {
    if (state.options.length < 2 || state.options.some((o) => !o.text.trim())) {
      return { error: 'Câu chọn nhiều đáp án cần ít nhất 2 phương án đều có nội dung.' }
    }
    if (state.multiOptionIds.length === 0) {
      return { error: 'Hãy chọn ít nhất 1 đáp án đúng.' }
    }
    return {
      patch: {
        ...base,
        options: state.options.map((o) => ({ option_id: o.id, content_blocks: [{ type: 'text', content: o.text.trim() }] })),
        response_config: { selection: 'MULTIPLE' },
        answer: { option_ids: state.multiOptionIds },
        answer_validation: { match: 'EXACT_SET' },
      },
    }
  }

  if (state.questionType === 'TRUE_FALSE_GROUP') {
    if (state.statements.length < 1 || state.statements.some((s) => !s.text.trim())) {
      return { error: 'Mỗi ý Đúng / Sai cần có nội dung.' }
    }
    return {
      patch: {
        ...base,
        response_config: {
          statements: state.statements.map((s) => ({ statement_id: s.id, content_blocks: [{ type: 'text', content: s.text.trim() }] })),
        },
        answer: {
          values: Object.fromEntries(state.statements.map((s) => [s.id, s.correct])),
        },
        answer_validation: { match: 'ALL_STATEMENTS_CORRECT' },
      },
    }
  }

  if (state.questionType === 'NUMERIC') {
    const label = state.numericLabel.trim() || 'Đáp số'
    const unit = state.numericUnit.trim()
    if (PLAIN_TEX_PATTERN.test(label) || (unit && PLAIN_TEX_PATTERN.test(unit))) {
      return { error: 'Nhãn và đơn vị câu Điền số chỉ dùng chữ thường / Unicode (không dùng $...$ hay lệnh LaTeX).' }
    }
    const normalizedVal = state.numericValue.trim().replace(',', '.')
    if (!normalizedVal || !Number.isFinite(Number(normalizedVal))) {
      return { error: 'Đáp án số phải là một số hợp lệ (ví dụ 12.5 hoặc -3).' }
    }
    const tolStr = state.numericTolerance.trim().replace(',', '.')
    const tolNum = tolStr ? Number(tolStr) : null
    if (tolStr && (!Number.isFinite(tolNum) || (tolNum as number) < 0)) {
      return { error: 'Sai số cho phép phải là số >= 0.' }
    }
    return {
      patch: {
        ...base,
        response_config: {
          label,
          format: state.numericFormat,
          ...(unit ? { unit } : {}),
        },
        answer: {
          value: normalizedVal,
          ...(tolNum !== null && tolNum > 0 ? { tolerance: tolNum } : {}),
        },
        answer_validation: { match: state.numericFormat === 'INTEGER' ? 'EXACT_INTEGER' : 'EXACT_DECIMAL' },
      },
    }
  }

  if (state.questionType === 'CLOZE') {
    if (state.clozeFields.length === 0 || state.clozeFields.some((f) => !f.label.trim() || !f.accepted.trim())) {
      return { error: 'Mỗi ô điền khuyết cần có nhãn và ít nhất một đáp án chấp nhận.' }
    }
    if (state.clozeFields.some((f) => PLAIN_TEX_PATTERN.test(f.label))) {
      return { error: 'Nhãn ô điền khuyết không được chứa $...$ hoặc lệnh LaTeX.' }
    }
    const accepted_values: Record<string, string[]> = {}
    for (const f of state.clozeFields) {
      accepted_values[f.id] = f.accepted.split('|').map((s) => s.trim()).filter(Boolean)
      if (accepted_values[f.id].length === 0) return { error: `Ô "${f.label}" chưa có đáp án hợp lệ.` }
    }
    return {
      patch: {
        ...base,
        response_config: {
          fields: state.clozeFields.map((f) => ({ field_id: f.id, label: f.label.trim() })),
          max_length: 64,
        },
        answer: { accepted_values },
        answer_validation: { match: 'EXACT_AFTER_NFC_TRIM', case_sensitive: true, diacritics: 'PRESERVE' },
      },
    }
  }

  if (state.matchingRows.length === 0 || state.matchingTargets.length === 0) {
    return { error: 'Câu ghép nối cần có ít nhất 1 vế trái và 1 thẻ ghép.' }
  }
  if (state.matchingRows.some((r) => !r.label.trim()) || state.matchingTargets.some((t) => !t.label.trim())) {
    return { error: 'Các vế và thẻ ghép nối không được để trống.' }
  }
  if (state.matchingRows.some((r) => PLAIN_TEX_PATTERN.test(r.label)) || state.matchingTargets.some((t) => PLAIN_TEX_PATTERN.test(t.label))) {
    return { error: 'Nhãn ghép nối dùng chữ thường / Unicode (không dùng $...$ hoặc lệnh LaTeX).' }
  }
  const targetIds = new Set(state.matchingTargets.map((t) => t.id))
  if (state.matchingRows.some((r) => !targetIds.has(r.targetId))) {
    return { error: 'Mỗi vế cần ghép với một thẻ hợp lệ.' }
  }
  return {
    patch: {
      ...base,
      response_config: {
        rows: state.matchingRows.map((r) => ({ row_id: r.id, label: r.label.trim() })),
        targets: state.matchingTargets.map((t) => ({ target_id: t.id, label: t.label.trim(), max_uses: 1 })),
      },
      answer: {
        assignments: Object.fromEntries(state.matchingRows.map((r) => [r.id, r.targetId])),
      },
      answer_validation: { match: 'EXACT_ASSIGNMENT' },
    },
  }
}

export function QuestionFieldsEditor({
  state,
  onChange,
  section,
  lang = 'vi',
}: {
  state: QuestionDraftState
  onChange: (next: QuestionDraftState) => void
  section?: 'MATH' | 'READING' | 'SCIENCE'
  lang?: AdminLang
}) {
  const isVi = lang === 'vi'
  const topicOptions = section ? SUBJECT_TOPIC_OPTIONS[section] : null
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      <div className="space-y-3 min-w-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>{ADMIN_COPY[lang].difficulty}</span>
            <select className={fieldClass} value={state.difficulty}
              onChange={(e) => onChange({ ...state, difficulty: e.target.value as Level })} data-testid="editor-difficulty">
              {LEVELS.map((lv) => <option key={lv} value={lv}>{ADMIN_LEVEL_LABELS[lang][lv]}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>{isVi ? 'Chủ đề / Chuyên đề' : 'Topic'}</span>
            {topicOptions ? (
              <select className={fieldClass} value={state.topic} onChange={(e) => onChange({ ...state, topic: e.target.value })} data-testid="editor-topic">
                {!topicOptions.some((item) => item.code === state.topic) && state.topic && (
                  <option value={state.topic}>{state.topic}</option>
                )}
                {topicOptions.map((item) => (
                  <option key={item.code} value={item.code}>{isVi ? `${item.vi} (${item.code})` : `${item.en} (${item.code})`}</option>
                ))}
              </select>
            ) : (
              <input className={fieldClass} value={state.topic} onChange={(e) => onChange({ ...state, topic: e.target.value })}
                placeholder={isVi ? 'VD: ALGEBRA, CALCULUS, MAIN_IDEA' : 'e.g. ALGEBRA, CALCULUS'} data-testid="editor-topic" />
            )}
          </label>
        </div>

        <label className="grid gap-1 text-xs font-semibold text-ink">
          <span>{isVi ? 'Đề bài (hỗ trợ công thức $...$)' : 'Question stem (supports $...$ formulas)'}</span>
          <textarea rows={4} className={`${fieldClass} resize-y`} value={state.stem}
            onChange={(e) => onChange({ ...state, stem: e.target.value })} data-testid="editor-stem" />
        </label>

        {(state.questionType === 'SINGLE_CHOICE' || state.questionType === 'MULTIPLE_CHOICE') && (
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-ink">
              {isVi
                ? (state.questionType === 'SINGLE_CHOICE' ? 'Các phương án (chọn 1 đáp án đúng)' : 'Các phương án (tích chọn các đáp án đúng)')
                : (state.questionType === 'SINGLE_CHOICE' ? 'Options (pick 1 correct)' : 'Options (check all correct)')}
            </span>
            {state.options.map((opt, idx) => {
              const checked = state.questionType === 'SINGLE_CHOICE'
                ? state.singleOptionId === opt.id
                : state.multiOptionIds.includes(opt.id)
              return (
                <div key={opt.id} className="flex items-center gap-2">
                  <input
                    type={state.questionType === 'SINGLE_CHOICE' ? 'radio' : 'checkbox'}
                    name="editor-choice-answer"
                    checked={checked}
                    aria-label={`Correct ${opt.id}`}
                    onChange={() => {
                      if (state.questionType === 'SINGLE_CHOICE') {
                        onChange({ ...state, singleOptionId: opt.id })
                      } else {
                        const next = checked
                          ? state.multiOptionIds.filter((id) => id !== opt.id)
                          : [...state.multiOptionIds, opt.id]
                        onChange({ ...state, multiOptionIds: next })
                      }
                    }}
                  />
                  <span className="font-mono text-xs font-semibold w-5">{opt.id}</span>
                  <input className={fieldClass} value={opt.text}
                    onChange={(e) => {
                      const next = state.options.map((item, i) => i === idx ? { ...item, text: e.target.value } : item)
                      onChange({ ...state, options: next })
                    }}
                    data-testid={`editor-option-${opt.id}`}
                  />
                </div>
              )
            })}
          </div>
        )}

        {state.questionType === 'TRUE_FALSE_GROUP' && (
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-ink">{isVi ? 'Các mệnh đề Đúng / Sai' : 'True / False statements'}</span>
            {state.statements.map((st, idx) => (
              <div key={st.id} className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold w-5">{st.id})</span>
                <input className={fieldClass} value={st.text}
                  onChange={(e) => {
                    const next = state.statements.map((item, i) => i === idx ? { ...item, text: e.target.value } : item)
                    onChange({ ...state, statements: next })
                  }}
                />
                <select className="h-8 px-2 text-xs bg-paper-sheet border border-rule-strong rounded-[4px]"
                  value={st.correct ? 'true' : 'false'}
                  onChange={(e) => {
                    const next = state.statements.map((item, i) => i === idx ? { ...item, correct: e.target.value === 'true' } : item)
                    onChange({ ...state, statements: next })
                  }}>
                  <option value="true">Đúng</option>
                  <option value="false">Sai</option>
                </select>
              </div>
            ))}
          </div>
        )}

        {state.questionType === 'NUMERIC' && (
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>{isVi ? 'Nhãn ô nhập' : 'Input label'}</span>
              <input className={fieldClass} value={state.numericLabel} onChange={(e) => onChange({ ...state, numericLabel: e.target.value })} />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>{isVi ? 'Đơn vị (tùy chọn)' : 'Unit (optional)'}</span>
              <input className={fieldClass} value={state.numericUnit} onChange={(e) => onChange({ ...state, numericUnit: e.target.value })} />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>{isVi ? 'Đáp án số' : 'Numeric answer'}</span>
              <input className={fieldClass} value={state.numericValue} onChange={(e) => onChange({ ...state, numericValue: e.target.value })} />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              <span>{isVi ? 'Sai số (±)' : 'Tolerance (±)'}</span>
              <input className={fieldClass} value={state.numericTolerance} placeholder="0" onChange={(e) => onChange({ ...state, numericTolerance: e.target.value })} />
            </label>
          </div>
        )}

        {state.questionType === 'CLOZE' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">{isVi ? 'Các ô điền khuyết (phân tách nhiều đáp án bằng |)' : 'Cloze fields (separate alternatives with |)'}</span>
              <button type="button" className={smallBtn} onClick={() => {
                const nextIdx = state.clozeFields.length + 1
                onChange({ ...state, clozeFields: [...state.clozeFields, { id: `f${nextIdx}`, label: `(${nextIdx}) Ô trống`, accepted: '' }] })
              }}>+ {isVi ? 'Thêm ô' : 'Add blank'}</button>
            </div>
            {state.clozeFields.map((f, idx) => (
              <div key={f.id} className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
                <input className={fieldClass} value={f.label} placeholder={isVi ? 'Nhãn ô' : 'Label'}
                  onChange={(e) => onChange({ ...state, clozeFields: state.clozeFields.map((item, i) => i === idx ? { ...item, label: e.target.value } : item) })} />
                <input className={fieldClass} value={f.accepted} placeholder={isVi ? 'Đáp án đúng' : 'Accepted'}
                  onChange={(e) => onChange({ ...state, clozeFields: state.clozeFields.map((item, i) => i === idx ? { ...item, accepted: e.target.value } : item) })} />
                {state.clozeFields.length > 1 && (
                  <button type="button" className={smallBtn} onClick={() => onChange({ ...state, clozeFields: state.clozeFields.filter((_, i) => i !== idx) })}>×</button>
                )}
              </div>
            ))}
          </div>
        )}

        {state.questionType === 'MATCHING' && (
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">{isVi ? 'Thẻ lựa chọn (cột phải)' : 'Target cards'}</span>
                <button type="button" className={smallBtn} onClick={() => {
                  const n = state.matchingTargets.length + 1
                  onChange({ ...state, matchingTargets: [...state.matchingTargets, { id: `t${n}`, label: `Thẻ ${n}` }] })
                }}>+ {isVi ? 'Thêm thẻ' : 'Add card'}</button>
              </div>
              {state.matchingTargets.map((t, idx) => (
                <div key={t.id} className="flex gap-1.5 items-center">
                  <span className="font-mono text-xs w-6">{t.id}</span>
                  <input className={fieldClass} value={t.label}
                    onChange={(e) => onChange({ ...state, matchingTargets: state.matchingTargets.map((item, i) => i === idx ? { ...item, label: e.target.value } : item) })} />
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">{isVi ? 'Các vế ghép nối (cột trái → thẻ đúng)' : 'Rows & matching targets'}</span>
                <button type="button" className={smallBtn} onClick={() => {
                  const n = state.matchingRows.length + 1
                  onChange({ ...state, matchingRows: [...state.matchingRows, { id: `r${n}`, label: `Ý ${n}`, targetId: state.matchingTargets[0]?.id ?? 't1' }] })
                }}>+ {isVi ? 'Thêm vế' : 'Add row'}</button>
              </div>
              {state.matchingRows.map((r, idx) => (
                <div key={r.id} className="grid grid-cols-[1fr_auto] gap-1.5 items-center">
                  <input className={fieldClass} value={r.label}
                    onChange={(e) => onChange({ ...state, matchingRows: state.matchingRows.map((item, i) => i === idx ? { ...item, label: e.target.value } : item) })} />
                  <select className="h-8 px-2 text-xs bg-paper-sheet border border-rule-strong rounded-[4px]" value={r.targetId}
                    onChange={(e) => onChange({ ...state, matchingRows: state.matchingRows.map((item, i) => i === idx ? { ...item, targetId: e.target.value } : item) })}>
                    {state.matchingTargets.map((t) => <option key={t.id} value={t.id}>{t.label || t.id}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        <label className="grid gap-1 text-xs font-semibold text-ink">
          <span>{isVi ? 'Lời giải chi tiết (tùy chọn)' : 'Explanation (optional)'}</span>
          <textarea rows={3} className={`${fieldClass} resize-y`} value={state.explanation}
            onChange={(e) => onChange({ ...state, explanation: e.target.value })} data-testid="editor-explanation" />
        </label>
      </div>

      {/* Live student-accurate KaTeX preview */}
      <aside className="border border-rule rounded-[6px] bg-paper-recessed/60 p-3.5 space-y-2.5 min-w-0" data-testid="editor-preview">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-secondary">
          {isVi ? 'Xem trước hiển thị thí sinh (KaTeX)' : 'Live student preview (KaTeX)'}
        </p>
        <div className="text-xs text-ink-secondary flex flex-wrap gap-2">
          <span className="font-semibold text-ink">{ADMIN_INTERACTION_LABELS[lang][state.questionType]}</span>
          <span>· {ADMIN_LEVEL_LABELS[lang][(LEVELS.includes(state.difficulty as Level) ? state.difficulty : 'MEDIUM') as Level]}</span>
          {state.topic && <span>· {state.topic}</span>}
        </div>
        <div lang="vi" className="text-sm leading-relaxed text-ink bg-paper-sheet border border-rule rounded-[4px] p-3">
          {state.stem.trim() ? <TextWithMath text={state.stem} /> : <span className="text-ink-muted">{isVi ? '(Chưa nhập đề bài)' : '(Empty stem)'}</span>}
        </div>
        {(state.questionType === 'SINGLE_CHOICE' || state.questionType === 'MULTIPLE_CHOICE') && (
          <ol className="space-y-1 text-xs">
            {state.options.map((opt) => {
              const isCorrect = state.questionType === 'SINGLE_CHOICE'
                ? state.singleOptionId === opt.id
                : state.multiOptionIds.includes(opt.id)
              return (
                <li key={opt.id} className={`flex gap-2 px-2.5 py-1.5 rounded-[4px] border ${isCorrect ? 'border-ink-green bg-ink-green-wash' : 'border-rule bg-paper-sheet'}`}>
                  <span className="font-semibold">{opt.id}{isCorrect ? ' ✓' : ''}</span>
                  <span lang="vi" className="min-w-0 flex-1"><TextWithMath text={opt.text || '…'} /></span>
                </li>
              )
            })}
          </ol>
        )}
        {state.questionType === 'TRUE_FALSE_GROUP' && (
          <ol className="space-y-1 text-xs">
            {state.statements.map((st) => (
              <li key={st.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] border border-rule bg-paper-sheet">
                <span lang="vi"><span className="font-semibold">{st.id})</span> <TextWithMath text={st.text || '…'} /></span>
                <span className={`font-semibold ${st.correct ? 'text-ink-green' : 'text-pen-red'}`}>{st.correct ? 'Đúng' : 'Sai'}</span>
              </li>
            ))}
          </ol>
        )}
        {state.explanation.trim() && (
          <div lang="vi" className="text-xs bg-paper-sheet border border-rule rounded-[4px] p-2.5">
            <span className="font-semibold">{isVi ? 'Lời giải: ' : 'Explanation: '}</span>
            <TextWithMath text={state.explanation} />
          </div>
        )}
      </aside>
    </div>
  )
}

export function BatchQuestionEditor({
  question,
  busy,
  lang = 'vi',
  onSave,
  onCancel,
}: {
  question: any
  busy: boolean
  lang?: AdminLang
  onSave: (patch: Record<string, any>) => Promise<void>
  onCancel: () => void
}) {
  const initial = useMemo(() => draftStateFromExchangeQuestion(question), [question])
  const [state, setState] = useState<QuestionDraftState>(initial)
  const [error, setError] = useState<string | null>(null)
  const isVi = lang === 'vi'

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    const built = buildExchangePatchFromState(state, question)
    if (built.error || !built.patch) {
      setError(built.error ?? 'Dữ liệu chưa hợp lệ.')
      return
    }
    try {
      await onSave(built.patch)
    } catch (failure) {
      setError((failure as Error)?.message || 'Không lưu được chỉnh sửa.')
    }
  }

  return (
    <form onSubmit={submit} className="mt-2 border border-ink/30 rounded-[6px] bg-paper-sheet p-3.5 space-y-3" data-testid="batch-question-editor">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2">
        <p className="text-xs font-semibold text-ink">
          {isVi ? 'Chỉnh sửa câu hỏi trực tiếp' : 'Edit question inline'} · <span className="font-mono">{question.question_id}</span>
        </p>
        <span className="text-[11px] text-ink-secondary">
          {isVi ? 'Lưu sẽ đặt lại trạng thái duyệt AI của câu này.' : 'Saving clears stale AI review & rating on this question.'}
        </span>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <QuestionFieldsEditor state={state} onChange={setState} section={question?.subject} lang={lang} />
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-rule">
        <button type="submit" disabled={busy} className={buttonClass.primary} data-testid="editor-save">
          {busy ? (isVi ? 'Đang lưu…' : 'Saving…') : (isVi ? 'Lưu chỉnh sửa' : 'Save changes')}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={buttonClass.secondary} data-testid="editor-cancel">
          {ADMIN_COPY[lang].cancelBtn}
        </button>
      </div>
    </form>
  )
}
