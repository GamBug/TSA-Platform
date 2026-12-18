import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createChat, deleteChat, editStudioQuestion, fillChat, loadAgents, loadChat, loadChats, publishBatch, retryChat, reviewDrafts, SECTION_NAMES, SECTIONS, sendChat, stopChat,
  studioFileUrl, submitDraft, updateChat,
  type AgentProvider, type AgentSetting, type BatchQuestion, type DraftReview, type JevStatus, type Level, type OpenRouterFreeStatus, type Overview, type QuestionRating, type Review,
  type Section, type StudioBatch, type StudioMessage, type StudioSession, type StudioSettings, type StudioSummary,
} from '@/api/admin'
import { ContentBlocks } from '@/content/ContentBlocks'
import { PixelCat } from '@/components/PixelCat'
import { buttonClass, Notice } from '@/ui/Shell'
import type { ContentBlock } from '@/api/types'
import { IconArrowUp, IconChart, IconPaperclip, IconPlus, IconSidebar, IconSliders, IconSpark, IconTrash, IconX } from '@/admin/AdminIcons'
import { ADMIN_COPY, ADMIN_SECTION_LABELS, FREE_API_WARNING_TEXT, useAdminLangValue, type AdminLang } from '@/admin/admin-i18n'
import { BatchQuestionEditor } from '@/admin/BatchQuestionEditor'
import { ConfirmModal, publishCheck } from '@/admin/ConfirmModal'
import { CHIP, JevBadge, LEVELS, LevelBadge, LevelWord, levelOf, NEUTRAL_CHIP, percent, raterRole } from '@/admin/DifficultyBadge'
import { JevLine } from '@/admin/JevLine'
import { formatBankAnswerLines, formatInteractionType } from '@/admin/question-labels'
import { SectionChip } from '@/admin/SectionChip'

// The AI studio: 3-column workbench on xl (1280px+) with independently scrolling chat history and settings rail.
// On desktop the page scrolls: the message thread has a tall minimum (70dvh) with the composer pinned at its bottom.

const fieldClass = 'h-8 px-2 text-xs bg-paper-sheet text-ink border border-rule-strong rounded-[4px] focus:border-ink'
const selectClass = `${fieldClass} admin-select w-full min-w-0 truncate`
const compactBtn = 'inline-flex items-center justify-center gap-1.5 px-3 h-9 text-xs font-semibold border rounded-[4px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
const MAX_FILE_BYTES = 20 * 1024 * 1024
const MAX_TOTAL_BYTES = 24 * 1024 * 1024
const ACCEPT = '.png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.md,.csv,.json'
// The live server takes pictures only (ai-studio.mjs MAX_PUBLIC_IMAGE_BYTES, twice that per message).
const LIVE_MAX_FILE_BYTES = 2 * 1024 * 1024
const LIVE_MAX_TOTAL_BYTES = 4 * 1024 * 1024
const LIVE_ACCEPT = '.png,.jpg,.jpeg,.webp'
const IDEAS: Record<Section, string[]> = {
  MATH: ['10 câu Toán mức TSA: hàm số, xác suất, hình học không gian (4 dễ, 3 vừa, 3 khó)', '5 câu khó về tối ưu hóa trong thực tế, có số liệu', 'Chuyển các câu trong ảnh đính kèm thành câu hỏi (giữ nguyên đề và đáp án)'],
  READING: ['1 bài đọc 900 từ về năng lượng tái tạo, 10 câu hỏi', '1 bài đọc 500 từ về y học, 5 câu: suy luận, đánh giá lập luận', 'Chép bài đọc trong ảnh đính kèm cùng các câu hỏi của nó'],
  SCIENCE: ['2 tình huống thí nghiệm (Vật lý, Sinh học), mỗi tình huống 5 câu, có bảng số liệu', '1 tình huống Hóa học về cân bằng, 5 câu, mức khó', 'Chép các câu Khoa học trong PDF đính kèm'],
}

/** A request the coverage panel hands over: a planned message to edit and send, or a queue of planned batches. */
export interface StudioDraft { section: Section; text?: string; batches?: number }

const messageOf = (error: unknown) => (error as Error)?.message || 'The request did not complete.'

function InlineFormatted({ text }: { text: string }) {
  const pattern = /\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g
  const parts: React.ReactNode[] = []
  let last = 0, key = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index! > last) parts.push(text.slice(last, match.index))
    if (match[1] !== undefined) parts.push(<strong key={key++} className="font-semibold text-ink">{match[1]}</strong>)
    else if (match[2] !== undefined) parts.push(<code key={key++} className="font-mono text-[12px] bg-paper-recessed px-1 rounded-[3px]">{match[2]}</code>)
    else parts.push(<a key={key++} href={match[4]} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 text-ink">{match[3]}</a>)
    last = match.index! + match[0].length
  }
  parts.push(text.slice(last))
  return <>{parts}</>
}

/** The writer's report with clean bullet formatting and light Markdown (**bold**, `code`, [label](https://link)). */
function ReportText({ text }: { text: string }) {
  const lines = text.split('\n')
  const nodes: React.ReactNode[] = []
  let bullets: string[] = []
  let key = 0

  const flushBullets = () => {
    if (bullets.length === 0) return
    nodes.push(
      <ul key={key++} className="list-disc pl-5 space-y-1 my-1">
        {bullets.map((line, i) => <li key={i}><InlineFormatted text={line} /></li>)}
      </ul>,
    )
    bullets = []
  }

  for (const line of lines) {
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line)
    if (bullet) {
      bullets.push(bullet[1])
      continue
    }
    flushBullets()
    if (!line.trim()) nodes.push(<div key={key++} className="h-2" />)
    else nodes.push(<p key={key++} className="[overflow-wrap:anywhere]"><InlineFormatted text={line} /></p>)
  }
  flushBullets()
  return <div className="space-y-1 text-sm leading-relaxed">{nodes}</div>
}

function fileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '')
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`))
    reader.readAsDataURL(file)
  })
}

/** Exchange-format blocks (what the writer produced) as the student renderer's blocks; figures point at the studio. */
function toBlocks(blocks: any[] | undefined, figure: (key: string) => string | null): ContentBlock[] {
  return (blocks ?? []).map((block): ContentBlock | null => {
    if (block?.type === 'text') return { type: 'text', text: String(block.content ?? '') }
    if (block?.type === 'math') return { type: 'math', tex: String(block.content ?? ''), display: block.display === true }
    if (block?.type === 'table') return { type: 'table', caption: block.caption, headers: block.headers, rows: block.rows }
    if (block?.type === 'image_request') {
      const url = figure(block.request_id)
      return url ? { type: 'image', assetVersionId: url, alt: block.alt ?? '', caption: block.request_id } : { type: 'text', text: `[Figure missing: ${block.description ?? block.request_id}]` }
    }
    return null
  }).filter((block): block is ContentBlock => block !== null)
}

function Verdict({ review }: { review: Review | null | undefined }) {
  if (!review) return <span className="text-xs px-1.5 py-0.5 rounded-[3px] border border-rule text-ink-secondary">unreviewed</span>
  const tone = review.verdict === 'PASS' ? 'border-ink-green/40 text-ink-green bg-ink-green-wash' : 'border-pen-red/40 text-pen-red bg-pen-red-wash'
  return <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-[3px] border ${tone}`} data-testid="studio-verdict">{review.verdict === 'PASS' ? 'AI-checked ✓' : review.verdict}</span>
}

// ---------------------------------------------------------------- agent pickers

function AgentPicker({ label, value, providers, allowNone, onChange, testId }: {
  label: string; value: AgentSetting | null; providers: AgentProvider[]; allowNone?: boolean; onChange: (value: AgentSetting | null) => void; testId: string
}) {
  const available = providers.filter((provider) => provider.available)
  const current = available.find((provider) => provider.id === value?.provider) ?? null
  const model = current?.models.find((item) => item.id === value?.model) ?? null
  const efforts = model?.efforts?.length ? model.efforts : current?.models[0]?.efforts ?? []
  const showModel = Boolean(current && current.models.length > 0)
  const showEffort = Boolean(current && efforts.length > 0)
  const vi = useAdminLangValue() === 'vi'
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5 min-w-0" data-testid={testId}>
      <span className="text-xs font-semibold text-ink">{label}</span>
      <select className={selectClass} aria-label={vi ? `${label}: tác tử AI` : `${label} agent`} value={current?.id ?? ''} onChange={(event) => {
        const id = event.target.value
        onChange(id ? { provider: id, model: '', effort: '' } : null)
      }}>
        {allowNone && <option value="">{vi ? 'Không dùng AI kiểm tra' : 'No AI review'}</option>}
        {!current && !allowNone && <option value="">{vi ? 'Chọn…' : 'Choose…'}</option>}
        {available.map((provider) => <option key={provider.id} value={provider.id}>{provider.label}</option>)}
      </select>
      {(showModel || showEffort) && (
        <div className={`grid gap-1.5 min-w-0 ${showModel && showEffort ? 'grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]'}`}>
          {showModel && (
            <select className={selectClass} aria-label={vi ? `${label}: mô hình` : `${label} model`} value={value?.model ?? ''} onChange={(event) => onChange({ ...value!, model: event.target.value, effort: '' })}>
              <option value="">{vi ? 'Mô hình mặc định' : 'Default model'}</option>
              {current!.models.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          )}
          {showEffort && (
            <select className={selectClass} aria-label={vi ? `${label}: mức suy luận` : `${label} effort`} value={value?.effort ?? ''} onChange={(event) => onChange({ ...value!, effort: event.target.value })}>
              <option value="">{vi ? 'Mức suy luận mặc định' : 'Default effort'}</option>
              {efforts.map((effort) => <option key={effort} value={effort}>{effort}</option>)}
            </select>
          )}
        </div>
      )}
      {current?.note && <p className="text-xs text-ink-secondary [overflow-wrap:anywhere]">{current.note}</p>}
    </div>
  )
}

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={title} className="grid grid-cols-[minmax(0,1fr)] gap-1.5 min-w-0 pt-2.5 first:pt-0 border-t first:border-t-0 border-rule">
      <h3 className="text-xs font-semibold text-ink-secondary">{title}</h3>
      {children}
    </div>
  )
}

const QUESTION_TYPES = { MIX: 'TSA mix (all 6 types)', CHOICE: 'Choice & Đúng/Sai only' } as const
const QUESTION_TYPES_TOOLTIP = { MIX: 'TSA mix: choice, Đúng/Sai, typed, drag-and-drop', CHOICE: 'Test-ready: choice and Đúng/Sai only' } as const
const RATE_TOOLTIP = 'Claude Sonnet and Gemini 4 Hydrogen rate each new question. Jev (OpenRouter) rates it too, decides a one-level split and decides alone when the raters cannot run. A question below its slot gets one \'make it harder\' round.'
const WRITER_TOOLTIP = 'Use the strongest model at high effort (default: Claude Opus, high). Measured on 2026-12-06: batches written by Haiku and a medium Gemini model had 0 HARD questions of 17.'

function SettingsPanel({
  lang = 'en', isSubAdmin = false, sharedBank, openRouterFree, settings, providers, jev, disabled, onChange,
}: {
  lang?: AdminLang; isSubAdmin?: boolean; sharedBank: boolean; openRouterFree?: OpenRouterFreeStatus; settings: StudioSettings; providers: AgentProvider[]; jev?: JevStatus; disabled: boolean; onChange: (settings: Partial<StudioSettings>) => void
}) {
  const isVi = lang === 'vi'
  const sectionLabels = ADMIN_SECTION_LABELS[lang]
  const liveFree = Boolean(openRouterFree?.isLiveFreeMode)
  const hideAutoPublish = isSubAdmin || liveFree || sharedBank
  // `off`: the server never does this here, so the box shows unticked and cannot be changed.
  const toggle = (key: 'web' | 'bankExamples' | 'autoPublish' | 'gapFill' | 'rateDifficulty', text: string, hint?: string, tooltip?: string, off = false) => (
    <label className={`flex gap-2 items-start text-xs min-w-0 ${off ? '' : 'cursor-pointer'}`} title={tooltip ?? hint ?? text}>
      <input type="checkbox" className="mt-0.5 shrink-0 accent-pen-red" checked={!off && settings[key] !== false} disabled={disabled || off}
        onChange={(event) => onChange({ [key]: event.target.checked })} data-testid={`studio-${key}`} />
      <span className="min-w-0 leading-snug">
        <span className="font-semibold text-ink">{text}</span>
        {hint && <span className="block text-xs text-ink-secondary">{hint}</span>}
      </span>
    </label>
  )
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] gap-2.5 min-w-0 ${disabled ? 'opacity-70' : ''}`} data-testid="studio-settings">
      <SettingsGroup title={isVi ? 'Cuộc trò chuyện' : 'Chat'}>
        <div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)] gap-1.5 min-w-0">
          <label className="grid grid-cols-[minmax(0,1fr)] gap-1 text-xs font-semibold text-ink-secondary min-w-0">{isVi ? 'Môn thi' : 'Subject'}
            <select className={selectClass} value={settings.section} disabled={disabled} onChange={(event) => onChange({ section: event.target.value as Section })} data-testid="studio-section">
              {SECTIONS.map((section) => <option key={section} value={section}>{sectionLabels[section]}</option>)}
            </select>
          </label>
          <label className="grid grid-cols-[minmax(0,1fr)] gap-1 text-xs font-semibold text-ink-secondary min-w-0">{isVi ? 'Dạng câu hỏi' : 'Types'}
            <select className={selectClass} value={settings.questionTypes ?? 'MIX'} disabled={disabled} onChange={(event) => onChange({ questionTypes: event.target.value as 'MIX' | 'CHOICE' })} data-testid="studio-question-types"
              title={isVi ? ((settings.questionTypes ?? 'MIX') === 'MIX' ? 'Đủ dạng TSA: trắc nghiệm, Đúng/Sai, điền đáp án, kéo thả' : 'Sẵn sàng cho đề thi: chỉ trắc nghiệm và Đúng/Sai') : QUESTION_TYPES_TOOLTIP[settings.questionTypes ?? 'MIX']}>
              <option value="MIX">{isVi ? 'Đủ 6 dạng TSA' : QUESTION_TYPES.MIX}</option>
              <option value="CHOICE">{isVi ? 'Chỉ Trắc nghiệm & Đ/S' : QUESTION_TYPES.CHOICE}</option>
            </select>
          </label>
        </div>
      </SettingsGroup>
      <SettingsGroup title={isVi ? 'Mô hình AI' : 'Agents'}>
        <AgentPicker label={isVi ? 'AI viết đề' : 'Writer'} value={settings.writer} providers={providers} onChange={(writer) => onChange({ writer })} testId="studio-writer" />
        <p className="text-xs text-ink-secondary" data-testid="studio-writer-hint" title={isVi ? 'Dùng mô hình mạnh nhất ở mức suy luận cao (mặc định: Claude Opus, cao). Đo ngày 06/12/2026: các lô do Haiku và một mô hình Gemini mức vừa viết có 0/17 câu KHÓ.' : WRITER_TOOLTIP}>
          {isVi ? 'Gợi ý: chọn mô hình mạnh nhất ở mức suy luận cao.' : 'Tip: strongest model at high effort.'}
        </p>
        <AgentPicker label={isVi ? 'AI kiểm tra' : 'Reviewer'} value={settings.reviewer} providers={providers} allowNone onChange={(reviewer) => onChange({ reviewer })} testId="studio-reviewer" />
        {settings.reviewer && settings.writer && settings.reviewer.provider === settings.writer.provider && (
          <p className="text-xs text-ochre-text">{isVi ? 'Gợi ý: chọn 2 AI khác nhau để bắt lỗi tốt hơn.' : 'Tip: a different reviewer catches more errors.'}</p>
        )}
        {openRouterFree?.configured && (
          <p className="text-xs text-ink-secondary tabular-figures" data-testid="studio-free-quota">
            Free API: {isSubAdmin
              ? `${openRouterFree.userCallsToday}/${openRouterFree.userDailyLimit} (${isVi ? 'toàn web' : 'shared'}: ${openRouterFree.callsToday}/${openRouterFree.dailyLimit})`
              : `${openRouterFree.userCallsToday} ${isVi ? 'lượt hôm nay · không giới hạn nội bộ' : 'calls today · no site cap'}`}
          </p>
        )}
      </SettingsGroup>
      <SettingsGroup title={isVi ? 'Chất lượng & quy trình' : 'Quality & workflow'}>
        {toggle('rateDifficulty', isVi ? 'Đánh giá độ khó' : 'Rate difficulty',
          liveFree ? 'Perplexity Decider V1.3 Free' : 'Sonnet, Hydrogen + Jev',
          liveFree ? (isVi ? 'Mỗi câu dùng một lượt AI miễn phí.' : 'Uses one free call per question.') : isVi ? 'Claude Sonnet và Gemini 4 Hydrogen chấm độ khó từng câu mới. Jev (OpenRouter) cũng chấm, phân xử khi hai bên lệch một mức và tự quyết khi hai AI kia không chạy được. Câu dễ hơn ô của nó được làm khó thêm một vòng.' : RATE_TOOLTIP)}
        {jev && <div className="pl-5"><JevLine jev={jev} /></div>}
        {liveFree && (
          <p className="pl-5 text-xs text-ink-secondary" data-testid="studio-decider">
            {isVi ? 'Mỗi câu dùng một lượt. Nếu chưa chấm được, giữ mức độ của người viết. Câu lưu trên web sẽ được đánh dấu để kiểm tra lại.'
              : 'One call per question. Unrated questions keep the writer’s level. Questions saved online are flagged for recheck.'}
          </p>
        )}
        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pt-0.5">
          {toggle('gapFill', isVi ? 'Bù lỗ hổng' : 'Fill gaps', undefined, isVi ? 'Lập kế hoạch mỗi lô theo phần kho đề còn thiếu (dạng câu và mức độ).' : 'Plan each batch from what the Bank is missing (types and levels).')}
          {!liveFree && toggle('web', isVi ? 'Tìm nguồn web' : 'Web research', undefined, isVi ? 'Tìm trên web văn phong TSA và dữ kiện.' : 'Search the web for TSA style and facts.')}
          {toggle('bankExamples', isVi ? 'Câu mẫu từ kho' : 'Bank examples',
            liveFree ? (isVi ? 'Không chạy trên bản trực tuyến' : 'Not run on the live site') : undefined,
            liveFree ? undefined : isVi ? 'Đưa các câu đã duyệt phù hợp trong kho làm mẫu văn phong.' : 'Show matching approved Bank questions as style examples.', liveFree)}
          {!hideAutoPublish && toggle('autoPublish', isVi ? 'Tự động xuất bản' : 'Auto-publish', undefined, isVi ? 'Tự xuất bản ngay khi mọi câu qua kiểm tra cấu trúc và AI kiểm tra.' : 'Publish automatically as soon as all questions pass validation and AI review.')}
        </div>
      </SettingsGroup>
    </div>
  )
}

// ---------------------------------------------------------------- batch view

const TYPE_NAMES_VI: Record<string, string> = {
  SINGLE_CHOICE: 'chọn một', MULTIPLE_CHOICE: 'chọn nhiều', TRUE_FALSE_GROUP: 'Đúng/Sai', NUMERIC: 'điền số', CLOZE: 'điền khuyết', MATCHING: 'kéo thả',
}
const TYPE_NAMES: Record<string, string> = {
  SINGLE_CHOICE: 'single choice', MULTIPLE_CHOICE: 'multiple choice', TRUE_FALSE_GROUP: 'Đúng/Sai', NUMERIC: 'typed number', CLOZE: 'fill in the blanks', MATCHING: 'drag-and-drop',
}

/** How many questions of each type a batch holds. */
function typeSummary(questions: BatchQuestion[]) {
  const counts = new Map<string, number>()
  for (const question of questions) counts.set(question.type, (counts.get(question.type) ?? 0) + 1)
  return [...counts].map(([type, count]) => `${count} ${TYPE_NAMES[type] ?? type}`).join(' · ')
}

function QuestionView({ question, figure }: { question: any; figure: (owner: string, request: string) => string | null }) {
  const blocks = (value: any[] | undefined) => <ContentBlocks blocks={toBlocks(value, (request) => figure(question.question_id, request))} attemptId="" apiVersion="v1" imageSource={(url) => url} />
  const answer = question.answer ?? {}
  const correct = new Set<string>(answer.option_id ? [answer.option_id] : answer.option_ids ?? [])
  const typedAnswers = formatBankAnswerLines({ type: question.question_type, ...(question.response_config ?? {}) }, { type: question.question_type, ...answer })
  return (
    <div lang="vi" className="grid grid-cols-[minmax(0,1fr)] gap-2 text-sm min-w-0">
      <div className="leading-relaxed">{blocks(question.content_blocks)}</div>
      {Array.isArray(question.options) && (
        <ol className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {question.options.map((option: any) => (
            <li key={option.option_id} className={`flex gap-2 border rounded-[4px] px-2.5 py-1.5 ${correct.has(option.option_id) ? 'border-ink-green bg-ink-green-wash' : 'border-rule bg-paper/40'}`}>
              <span className="font-semibold">{option.option_id}{correct.has(option.option_id) ? ' ✓' : ''}</span>
              <div className="min-w-0 flex-1">{blocks(option.content_blocks)}</div>
            </li>
          ))}
        </ol>
      )}
      {Array.isArray(question.response_config?.statements) && (
        <ol className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {question.response_config.statements.map((statement: any) => {
            const value = answer.values?.[statement.statement_id]
            return (
              <li key={statement.statement_id} className="flex gap-2 border border-rule bg-paper/40 rounded-[4px] px-2.5 py-1.5">
                <span className="font-semibold">{statement.statement_id}</span>
                <div className="min-w-0 flex-1">{blocks(statement.content_blocks)}</div>
                <span className={`font-semibold ${value ? 'text-ink-green' : 'text-pen-red'}`}>{value ? 'Đúng' : 'Sai'}</span>
              </li>
            )
          })}
        </ol>
      )}
      {typedAnswers.length > 0 && (
        <ul className="grid gap-1" data-testid="studio-typed-answer">
          {typedAnswers.map((line, index) => <li key={index} className="border border-ink-green/45 bg-ink-green-wash rounded-[4px] px-2.5 py-1.5 [overflow-wrap:anywhere]">{line}</li>)}
        </ul>
      )}
      {Array.isArray(question.explanation) && question.explanation.length > 0 && (
        <div className="text-[13px] bg-paper-recessed/70 border border-rule rounded-[4px] p-2.5"><span className="font-semibold">Lời giải. </span>{blocks(question.explanation)}</div>
      )}
    </div>
  )
}

/** The level the raters decided for a batch question, or null while it is unrated or undecided. */
const decidedLevel = (question: BatchQuestion): Level | null => question.rating?.status === 'DECIDED' ? levelOf(question.rating.level) : null
/** The writer's own label: a decided level replaces `difficulty`, so the server keeps the label as `writerLevel`. */
const writerLabel = (question: BatchQuestion): Level | null => levelOf(question.writerLevel ?? question.difficulty)

/** "Levels: EASY 2 · MEDIUM 5 · HARD 3": the decided levels, the writer's labels where nothing was decided. */
function LevelsLine({ questions }: { questions: BatchQuestion[] }) {
  const counts: Record<Level, number> = { EASY: 0, MEDIUM: 0, HARD: 0 }
  let none = 0, rated = 0, byJev = 0
  for (const question of questions) {
    const decided = decidedLevel(question)
    const level = decided ?? writerLabel(question)
    if (level) counts[level] += 1
    else none += 1
    if (decided) { rated += 1; if (question.rating?.decidedBy === 'jev') byJev += 1 }
  }
  const vi = useAdminLangValue() === 'vi'
  return (
    <p className="px-3 pt-2 text-xs text-ink-secondary" data-testid="studio-levels">
      <span className="font-semibold text-ink">{vi ? 'Mức độ:' : 'Levels:'}</span>{' '}
      {LEVELS.map((level, index) => <React.Fragment key={level}>{index ? ' · ' : ''}<LevelWord level={level} /> <span className="tabular-figures">{counts[level]}</span></React.Fragment>)}
      {none > 0 && (vi ? ` · chưa có mức ${none}` : ` · no level ${none}`)}
      {rated > 0 && <span data-testid="studio-rated">{vi ? ` · đã chấm ${rated}/${questions.length}${byJev ? `, ${byJev} do Jev tự quyết` : ''}` : <> · rated {rated} of {questions.length}{byJev ? `, ${byJev} by Jev alone` : ''}</>}</span>}
    </p>
  )
}

/** A batch question's level: the decided level ("rated"), the writer's other label struck through, and Jev's own level. */
function QuestionLevel({ question }: { question: BatchQuestion }) {
  const decided = decidedLevel(question)
  const label = writerLabel(question)
  const level = decided ?? label
  const vi = useAdminLangValue() === 'vi'
  const by = question.rating?.decidedBy
  const title = vi
    ? (decided ? `Đã chấm ${decided}, ${by === 'jev' ? 'Jev tự quyết' : by === 'decider' ? 'Perplexity Decider quyết' : 'các AI chấm thống nhất'}` : level ? 'Mức người viết gán (chưa chấm)' : 'Chưa có mức')
    : decided ? `Rated ${decided}, ${by === 'jev' ? 'decided by Jev alone' : by === 'decider' ? 'Perplexity Decider' : 'decided by the raters'}`
    : level ? 'The writer\'s label (not rated)' : 'No level'
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {decided && label && label !== decided && <s className="text-xs text-ink-secondary" title={vi ? 'Mức người viết gán' : "The writer's label"}>{label}</s>}
      <LevelBadge level={level} note={decided ? 'rated' : undefined} title={title} testId="studio-level" />
      {question.rating?.jev && <JevBadge jev={question.rating.jev} />}
    </span>
  )
}

/** Every difficulty rater of a question: role, model, level and reason. */
function RaterList({ rating }: { rating: QuestionRating }) {
  const decided = rating.status === 'DECIDED' ? levelOf(rating.level) : null
  const vi = useAdminLangValue() === 'vi'
  return (
    <div className="grid gap-1 text-xs" data-testid="studio-raters">
      <p className="text-ink-secondary">
        {decided
          ? (vi
            ? <>Độ khó <LevelWord level={decided} />, {rating.decidedBy === 'jev' ? 'Jev tự quyết' : rating.decidedBy === 'decider' ? 'Perplexity Decider quyết' : 'các AI chấm thống nhất'}{rating.confidence ? ` (độ tin cậy ${({ HIGH: 'cao', MEDIUM: 'vừa', LOW: 'thấp' } as Record<string, string>)[rating.confidence] ?? rating.confidence.toLowerCase()})` : ''}</>
            : <>Difficulty <LevelWord level={decided} />, {rating.decidedBy === 'jev' ? 'decided by Jev alone' : rating.decidedBy === 'decider' ? 'Perplexity Decider' : 'decided by the raters'}{rating.confidence ? ` (${rating.confidence.toLowerCase()} confidence)` : ''}</>)
          : vi ? 'Chưa quyết được độ khó: giữ mức người viết gán' : 'Difficulty undecided: writer label kept'}
      </p>
      <ul className="grid gap-1.5">
        {rating.raters.map((rater, index) => (
          <li key={`${raterRole(rater, index)}-${index}`} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-1">
            <span className="font-mono font-semibold text-ink" title={vi ? 'Vai trò: A và B chấm mọi câu, C phân xử khi hòa, J là Jev, D là Decider' : 'Rater role: A and B rate every question, C breaks a tie, J is Jev, D is Decider'}>{raterRole(rater, index)}</span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-ink [overflow-wrap:anywhere]">{rater.rater}</span>
                <LevelBadge level={levelOf(rater.level)} />
                {percent(rater.confidence) && <span className="tabular-figures text-ink-secondary">{percent(rater.confidence)}</span>}
              </span>
              {rater.reason && <span className="block text-ink-secondary [overflow-wrap:anywhere]">{rater.reason}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Thinking demand of a batch: blueprints, the paragraph audit, the rating note and the lint problems left. */
function ThinkingLine({ batch }: { batch: StudioBatch }) {
  const audit = Object.entries(batch.paragraphAudit ?? {})
  const vi = useAdminLangValue() === 'vi'
  if (!batch.blueprints?.length && !audit.length && !batch.lint?.length && !batch.ratingNote) return null
  return (
    <div className="px-3 pt-2 text-xs text-ink-secondary grid gap-1" data-testid="studio-thinking">
      {(batch.blueprints?.length || audit.length) ? (
        <p>{batch.blueprints?.length ? <>{vi ? 'Khung câu hỏi' : 'Blueprint'}: {batch.blueprints.join(', ')}. </> : null}
          {audit.map(([passage, count]) => <span key={passage} className={count > 2 ? 'text-pen-red font-semibold' : ''}>{vi ? 'Đoạn mở bằng ý chính' : 'Paragraphs opening with their main idea'}: {count}{count > 2 ? (vi ? ' (quá 2)' : ' (more than 2)') : ''}. </span>)}</p>
      ) : null}
      {batch.ratingNote && <p>{batch.ratingNote}</p>}
      {batch.lint?.length ? (
        <details><summary className="cursor-pointer text-pen-red">{vi ? `${batch.lint.length} lỗi yêu cầu tư duy còn lại sau vòng sửa` : `${batch.lint.length} thinking-demand problem(s) left after the fix round`}</summary>
          <ul className="mt-1 grid gap-1">{batch.lint.map((problem, index) => <li key={index}><span className="font-mono">{problem.questionId ?? (vi ? 'bài đọc' : 'passage')}</span> [{problem.code}] {problem.message}</li>)}</ul>
        </details>
      ) : null}
    </div>
  )
}

/** The batch's plan against what was accepted: per type and per level, marked where they differ by more than one. */
function PlanLine({ plan, actual }: { plan: NonNullable<StudioBatch['plan']>; actual: NonNullable<StudioBatch['planActual']> }) {
  const row = (wanted: Record<string, number>, found: Record<string, number>, names: Record<string, string>) => [...new Set([...Object.keys(wanted), ...Object.keys(found)])]
    .filter((key) => (wanted[key] ?? 0) > 0 || (found[key] ?? 0) > 0)
    .map((key) => {
      const off = Math.abs((wanted[key] ?? 0) - (found[key] ?? 0)) > 1
      return <span key={key} className={off ? 'text-pen-red font-semibold' : ''}>{names[key] ?? key.toLowerCase()} {found[key] ?? 0}/{wanted[key] ?? 0}</span>
    })
  const join = (items: React.ReactNode[]) => items.flatMap((item, index) => (index ? [' · ', item] : [item]))
  const vi = useAdminLangValue() === 'vi'
  return (
    <p className="px-3 pt-2 text-xs text-ink-secondary" data-testid="studio-plan">
      <span className="font-semibold text-ink">{vi ? (plan.gapFill ? 'Kế hoạch bù thiếu' : 'Kế hoạch chuẩn') : plan.gapFill ? 'Gap plan' : 'Standard plan'}</span> {vi ? '(đạt / dự kiến)' : '(accepted / planned)'}: {join(row(plan.types, actual.types, vi ? TYPE_NAMES_VI : TYPE_NAMES))}
      {' · '}{join(row(plan.levels, actual.levels, {}))}
    </p>
  )
}

function BatchCard({
  lang = 'en', isSubAdmin = false, liveAdmin = false, liveFreeWarning = false, session, message, busy, onPublish, onSubAdminSave, onEditQuestion,
}: {
  lang?: AdminLang; isSubAdmin?: boolean; liveAdmin?: boolean; liveFreeWarning?: boolean; session: StudioSession; message: StudioMessage; busy: boolean
  onPublish: (draftsOnly: boolean) => void
  onSubAdminSave: (messageId: string) => void
  onEditQuestion: (messageId: string, questionId: string, patch: Record<string, any>) => Promise<void>
}) {
  const isVi = lang === 'vi'
  const c = ADMIN_COPY[lang]
  const batch = message.batch as StudioBatch
  const [open, setOpen] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false)
  const [verifiedFreeCheck, setVerifiedFreeCheck] = useState(false)
  const needsFreeConfirm = liveFreeWarning || Boolean(batch.generatedViaFreeApi)
  const figureFile = (owner: string, request: string) => {
    const name = batch.figures.find((file) => file.replace(/\.[a-z]+$/i, '') === `${owner}_${request}`)
    return name ? studioFileUrl(session.id, 'figure', batch.messageId, name) : null
  }
  const byId = useMemo(() => new Map((batch.document?.questions ?? []).map((question: any) => [question.question_id, question])), [batch])
  const passages = new Map((batch.document?.passages ?? []).map((passage: any) => [passage.passage_id, passage]))
  const passed = batch.questions.filter((question) => question.review?.verdict === 'PASS').length
  const groups: { passage: string | null; questions: BatchQuestion[] }[] = []
  for (const question of batch.questions) {
    const last = groups.at(-1)
    if (last && last.passage === question.passageRef) last.questions.push(question)
    else groups.push({ passage: question.passageRef, questions: [question] })
  }
  const types = typeSummary(batch.questions)
  const status = isVi
    ? { READY: 'Sẵn sàng', SAVED: 'Đã lưu bản nháp', PUBLISHED: `Đã xuất bản · ${batch.publishedCount ?? batch.questions.length} câu`, REPLACED: 'Đã thay bằng bản mới' }[batch.status]
    : { READY: 'Ready', SAVED: 'Saved as drafts', PUBLISHED: `Published · ${batch.publishedCount ?? batch.questions.length} question(s)`, REPLACED: 'Replaced by a newer version' }[batch.status]
  const statusChip = { READY: 'text-ink bg-paper-sheet border-ink', SAVED: 'text-ochre-text bg-ochre-wash border-ochre', PUBLISHED: 'text-ink-green bg-ink-green-wash border-ink-green', REPLACED: NEUTRAL_CHIP }[batch.status] ?? NEUTRAL_CHIP
  return (
    <div className="mt-2 min-w-0 border border-rule-strong rounded-[6px] bg-paper-sheet" data-testid="studio-batch" data-status={batch.status}>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-rule bg-paper/45">
        <span className="font-mono text-xs font-semibold text-ink">{batch.batchId}</span>
        <span className="text-xs text-ink-secondary">{batch.kind === 'TRANSCRIBE' ? (isVi ? 'chép đề' : 'transcription') : (isVi ? 'câu mới' : 'new questions')} · {batch.questions.length} {isVi ? 'câu' : 'question(s)'}{Object.keys(batch.passages).length ? ` (${Object.keys(batch.passages).length} ${isVi ? 'bài đọc' : 'passage(s)'})` : ''}</span>
        <span className="text-xs text-ink-secondary">· {batch.reviewed ? `${passed}/${batch.questions.length} AI ✓` : (isVi ? 'chưa AI kiểm tra' : 'not AI-reviewed')}{batch.rounds ? ` · ${batch.rounds} ${isVi ? 'vòng sửa' : 'fix round(s)'}` : ''}</span>
        <span className={`ml-auto ${CHIP} ${statusChip}`} data-testid="studio-batch-status">{status}</span>
      </div>
      <p className="px-3 pt-2 text-xs text-ink-secondary" data-testid="studio-type-mix">
        {types}
      </p>
      {batch.questions.length > 0 && <LevelsLine questions={batch.questions} />}
      {batch.plan && batch.planActual && <PlanLine plan={batch.plan} actual={batch.planActual} />}
      <ThinkingLine batch={batch} />
      {batch.jevNote && <div className="px-3 pt-2"><Notice tone="info" testId="studio-jev-note">{batch.jevNote}</Notice></div>}
      {batch.reviewNote && <div className="px-3 pt-2"><Notice tone="info">{batch.reviewNote}</Notice></div>}
      {batch.autoNote && <div className="px-3 pt-2"><Notice tone="info">{batch.autoNote}</Notice></div>}
      {batch.dropped.length > 0 && (
        <details className="px-3 pt-2 text-xs">
          <summary className="cursor-pointer text-pen-red">{batch.dropped.length} {isVi ? 'câu bị loại' : 'question(s) dropped'}</summary>
          <ul className="mt-1 grid gap-1">{batch.dropped.map((item) => <li key={item.id}><span className="font-mono">{item.id}</span>: {item.reason}</li>)}</ul>
        </details>
      )}
      <div className="px-3 py-2.5 grid grid-cols-[minmax(0,1fr)] gap-3">
        {groups.map((group, index) => (
          <div key={`${group.passage}-${index}`} className={`min-w-0 ${group.passage ? 'border-l-[3px] border-l-ochre pl-3' : ''}`}>
            {group.passage && (
              <details className="mb-1.5">
                <summary className="cursor-pointer text-sm font-semibold">
                  {batch.passages[group.passage]?.title ? <span lang="vi">{batch.passages[group.passage].title}</span> : (isVi ? 'Đoạn văn' : 'Passage')}{' '}
                  <span className="font-normal text-xs text-ink-secondary">· {batch.passages[group.passage]?.words ?? 0} {isVi ? 'từ' : 'words'} · {group.questions.length} {isVi ? 'câu' : 'question(s)'}</span>
                </summary>
                <div lang="vi" className="mt-2 text-[14px] leading-relaxed max-h-[380px] overflow-y-auto admin-scroll">
                  <ContentBlocks blocks={toBlocks(passages.get(group.passage)?.content_blocks, (request) => figureFile(group.passage!, request))} attemptId="" apiVersion="v1" imageSource={(url) => url} />
                </div>
              </details>
            )}
            <ol className="grid grid-cols-[minmax(0,1fr)] border border-rule rounded-[4px] divide-y divide-rule overflow-hidden">
              {group.questions.map((question) => (
                <li key={question.id} className="min-w-0">
                  <button type="button" className="w-full text-left flex flex-wrap items-center gap-2 px-2.5 py-2 cursor-pointer hover:bg-paper transition-colors" aria-expanded={open === question.id}
                    onClick={() => setOpen(open === question.id ? null : question.id)}>
                    <span className="font-mono text-xs text-ink-secondary">{question.id.split('-').at(-1)}</span>
                    <span className="text-xs text-ink-secondary">{formatInteractionType(question.type)}{question.skill ? ` · ${question.skill}` : ''}</span>
                    <QuestionLevel question={question} />
                    <span lang="vi" className="text-sm flex-1 min-w-[12rem] truncate text-ink">{question.preview}</span>
                    <Verdict review={question.review} />
                  </button>
                  {open === question.id && byId.get(question.id) && (
                    <div className="px-3 pb-3 pt-2 border-t border-rule bg-paper/35 grid gap-2">
                      {editingId === question.id ? (
                        <BatchQuestionEditor
                          lang={lang}
                          question={byId.get(question.id)}
                          busy={busy || savingEdit}
                          onSave={async (patch) => {
                            setSavingEdit(true)
                            try {
                              await onEditQuestion(batch.messageId, question.id, patch)
                              setEditingId(null)
                            } finally {
                              setSavingEdit(false)
                            }
                          }}
                          onCancel={() => setEditingId(null)}
                        />
                      ) : (
                        <>
                          {batch.status === 'READY' && (
                            <div className="flex justify-end">
                              <button type="button" onClick={() => setEditingId(question.id)} data-testid="studio-edit-question"
                                className="px-2.5 py-1 text-xs font-semibold border border-rule-strong rounded-[4px] bg-paper-sheet text-ink hover:border-ink cursor-pointer">
                                {isVi ? 'Chỉnh sửa câu hỏi' : 'Edit question'}
                              </button>
                            </div>
                          )}
                          <QuestionView question={byId.get(question.id)} figure={figureFile} />
                          {question.rating?.raters?.length ? <RaterList rating={question.rating} /> : null}
                          {question.review && (question.review.issues.length > 0 || question.review.myAnswer) && (
                            <p className="text-xs text-ink-secondary">Reviewer ({question.review.reviewer}){question.review.myAnswer ? `, solved: ${question.review.myAnswer}` : ''}{question.review.issues.length ? `: ${question.review.issues.join(' ')}` : ''}</p>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      {(batch.status === 'READY' || batch.status === 'SAVED') && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-t border-rule bg-paper/45">
          {isSubAdmin ? (
            batch.status === 'READY' && (
              <button type="button" className={buttonClass.primary} disabled={busy} onClick={() => onSubAdminSave(batch.messageId)} data-testid="studio-save-drafts">
                {isVi ? 'Lưu vào bản nháp' : 'Save to drafts'}
              </button>
            )
          ) : (
            <>
              <button type="button" className={buttonClass.primary} disabled={busy}
                onClick={() => { if (liveAdmin) { onPublish(false); return } setVerifiedFreeCheck(false); setConfirmPublishOpen(true) }} data-testid="studio-publish">
                {isVi ? `Xuất bản ${batch.questions.length} câu` : `Publish ${batch.questions.length} question(s)`}
              </button>
              {batch.status === 'READY' && (
                <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => onPublish(true)} data-testid="studio-save-drafts">
                  {isVi ? 'Chỉ lưu bản nháp' : 'Save as drafts only'}
                </button>
              )}
            </>
          )}
          <span className="text-xs text-ink-secondary">
            {batch.reviewed && passed === batch.questions.length
              ? (isVi ? 'Tất cả câu đã vượt qua kiểm tra và đánh giá AI.' : 'All questions passed validation and AI review.')
              : (isVi ? 'Hãy kiểm tra kỹ các câu chưa qua đánh giá trước khi xuất bản.' : 'Check unreviewed items before publishing.')}
          </span>
        </div>
      )}
      {confirmPublishOpen && (
        <div className="px-3 py-3 border-t border-ochre bg-ochre-wash/60 space-y-2" data-testid="studio-publish-confirm">
          <p className="text-xs font-semibold text-ink">
            {isVi ? `Xác nhận xuất bản ${batch.questions.length} câu hỏi này vào ngân hàng đề?` : `Confirm publishing ${batch.questions.length} question(s) to the live Bank?`}
          </p>
          {needsFreeConfirm && (
            <label className="flex items-start gap-2 text-xs text-ink cursor-pointer">
              <input type="checkbox" checked={verifiedFreeCheck} onChange={(e) => setVerifiedFreeCheck(e.target.checked)} className="mt-0.5 shrink-0" />
              <span>{c.freeApiVerifyCheck}</span>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass.primary} disabled={busy || (needsFreeConfirm && !verifiedFreeCheck)}
              onClick={() => { setConfirmPublishOpen(false); onPublish(false) }} data-testid="studio-publish-confirm-ok">
              {c.confirmBtn}
            </button>
            <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => setConfirmPublishOpen(false)}>
              {c.cancelBtn}
            </button>
          </div>
        </div>
      )}
      {batch.status === 'PUBLISHED' && (
        <p className="px-3 py-2 border-t border-rule text-xs text-ink-secondary">
          {isVi ? 'Đã lưu vào kho đề.' : 'Saved to the Bank.'}{batch.heldBack?.length ? ` ${batch.heldBack.length} ${isVi ? 'câu giữ ở bản nháp (trùng lặp).' : 'question(s) stayed drafts (duplicate in Bank).'}` : ''}
        </p>
      )}
    </div>
  )
}

/** What the server publishes from a draft review: only passages whose every question passed. */
function publishableCount(review: DraftReview) {
  const passages = new Map<string, DraftReview['items']>()
  for (const item of review.items) {
    const key = item.stimulusVersionId ?? item.versionId
    passages.set(key, [...passages.get(key) ?? [], item])
  }
  return [...passages.values()].filter((items) => items.every((item) => item.review?.verdict === 'PASS')).flat().length
}

function DraftReviewCard({ lang = 'en', review, busy, onPublish }: { lang?: AdminLang; review: DraftReview; busy: boolean; onPublish: () => void }) {
  const passed = review.items.filter((item) => item.review?.verdict === 'PASS').length
  return (
    <div className="mt-2 min-w-0 border border-rule-strong rounded-[6px] bg-paper-sheet" data-testid="studio-draft-review">
      <div className="px-3 py-2 border-b border-rule text-xs font-semibold">{ADMIN_SECTION_LABELS[lang][review.section]} {lang === 'vi' ? 'bản nháp' : 'drafts'} · {passed}/{review.items.length} {lang === 'vi' ? 'đạt' : 'passed'}{review.status === 'PUBLISHED' ? ` · ${review.publishedCount}` : ''}</div>
      <ol className="px-3 py-1.5 grid grid-cols-[minmax(0,1fr)] divide-y divide-rule">
        {review.items.map((item) => (
          <li key={item.versionId} className="flex flex-wrap items-start gap-2 text-sm py-1.5">
            <span className="font-mono text-xs pt-0.5 text-ink-secondary">{item.displayId}</span>
            <span className="flex-1 min-w-[12rem]"><span lang="vi">{item.preview}</span>{item.review?.issues?.length ? <span className="block text-xs text-ink-secondary">{item.review.issues.join(' ')}</span> : null}</span>
            <Verdict review={item.review} />
          </li>
        ))}
      </ol>
      {review.status === 'READY' && passed > 0 && (
        <div className="px-3 py-2 border-t border-rule"><button type="button" className={buttonClass.primary} disabled={busy} onClick={onPublish} data-testid="studio-publish-passed">{lang === 'vi' ? 'Xuất bản các bài đọc đạt' : 'Publish passed passages'}</button></div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- messages

function MessageItem({
  lang = 'en', isSubAdmin = false, liveAdmin = false, liveFreeWarning = false, session, message, busy, onAction, onSubAdminSave, onEditQuestion,
}: {
  lang?: AdminLang; isSubAdmin?: boolean; liveAdmin?: boolean; liveFreeWarning?: boolean; session: StudioSession; message: StudioMessage; busy: boolean
  onAction: (action: string, message: StudioMessage, draftsOnly?: boolean) => void
  onSubAdminSave: (messageId: string) => void
  onEditQuestion: (messageId: string, questionId: string, patch: Record<string, any>) => Promise<void>
}) {
  if (message.role === 'user') {
    return (
      <li className="self-end max-w-[80%] bg-paper-recessed text-ink rounded-[18px] rounded-br-[6px] px-4 py-2.5" data-testid="studio-user-message">
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-[15px] leading-relaxed">{message.text}</p>
        {message.attachments && message.attachments.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {message.attachments.map((attachment) => attachment.kind === 'image'
              ? <img key={attachment.name} src={studioFileUrl(session.id, 'attachment', message.id, attachment.name)} alt={attachment.name} className="h-16 rounded-[8px] border border-rule" />
              : <span key={attachment.name} className="text-xs px-2 py-1 rounded-full bg-paper-sheet border border-rule">{attachment.name}</span>)}
          </div>
        )}
      </li>
    )
  }
  if (message.role === 'notice') {
    return (
      <li className="min-w-0 max-w-[92%] self-start [overflow-wrap:anywhere]" data-testid="studio-notice">
        <Notice tone={message.tone === 'error' ? 'error' : 'info'}>
          <span className="whitespace-pre-wrap">{message.text}</span>
          {message.actions && message.actions.length > 0 && (
            <span className="mt-2 flex flex-wrap gap-2">
              {message.actions.includes('retry') && <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => onAction('retry', message)}>{lang === 'vi' ? 'Thử lại' : 'Try again'}</button>}
              {message.actions.includes('fix') && message.fix && <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => onAction('fix', message)}>{lang === 'vi' ? 'Để AI viết đề sửa' : 'Let writer fix'}</button>}
              {message.actions.includes('publish') && message.messageId && <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => onAction('publish', message)} data-testid="studio-publish-again">{lang === 'vi' ? 'Xuất bản lại' : 'Publish again'}</button>}
              {message.actions.includes('settings') && <button type="button" className={buttonClass.secondary} onClick={() => onAction('settings', message)}>{lang === 'vi' ? 'Chọn AI khác' : 'Choose another agent'}</button>}
            </span>
          )}
        </Notice>
      </li>
    )
  }
  return (
    <li className="w-full min-w-0 self-start" data-testid="studio-assistant-message">
      <p className="flex items-center gap-2 text-xs font-medium text-ink-secondary mb-1.5">
        <span aria-hidden="true" className="inline-grid place-items-center size-6 rounded-full bg-ink text-paper-sheet"><IconSpark size={12} /></span>
        {message.author ?? 'AI'}
      </p>
      {message.text && <div className="text-[15px] leading-7 text-ink pl-8"><ReportText text={message.text} /></div>}
      {message.batch && <BatchCard lang={lang} isSubAdmin={isSubAdmin} liveAdmin={liveAdmin} liveFreeWarning={liveFreeWarning} session={session} message={message} busy={busy} onPublish={(draftsOnly) => onAction('publish-batch', message, draftsOnly)} onSubAdminSave={onSubAdminSave} onEditQuestion={onEditQuestion} />}
      {message.draftReview && <DraftReviewCard lang={lang} review={message.draftReview} busy={busy} onPublish={() => onAction('publish-batch', message)} />}
    </li>
  )
}

function TurnStatus({ session, onStop }: { session: StudioSession; onStop: () => void }) {
  const [, tick] = useState(0)
  useEffect(() => { const timer = setInterval(() => tick((value) => value + 1), 1000); return () => clearInterval(timer) }, [])
  const turn = session.turn!
  const seconds = Math.max(0, Math.round((Date.now() - new Date(turn.startedAt).getTime()) / 1000))
  const vi = useAdminLangValue() === 'vi'
  return (
    <li className="w-full border border-rule rounded-[14px] bg-paper px-4 py-3" role="status" data-testid="studio-working">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <PixelCat animation="study" size={40} />
        <span className="flex-1">{turn.note}</span>
        <span className="text-xs tabular-figures text-ink-secondary">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
        <button type="button" className={compactBtn + ' bg-paper-sheet text-ink border-rule-strong hover:border-ink'} onClick={onStop} data-testid="studio-stop">{vi ? 'Dừng' : 'Stop'}</button>
      </div>
      {turn.steps.length > 1 && (
        <details className="mt-1.5 text-xs text-ink-secondary"><summary className="cursor-pointer">{vi ? 'Các bước' : 'Steps'} ({turn.steps.length})</summary>
          <ol className="mt-1 grid gap-0.5 pl-2 border-l border-rule">{turn.steps.map((step, index) => <li key={index}>{new Date(step.at).toLocaleTimeString()} · {step.note}</li>)}</ol>
        </details>
      )}
    </li>
  )
}

/** The free allowance left today, or that free AI is paused (a non-zero cost or an unreadable usage file). */
function FreeCallsLeft({ lang, status }: { lang: AdminLang; status: OpenRouterFreeStatus }) {
  const paused = status.circuitTripped || Boolean(status.problem)
  const left = status.remainingToday
  return (
    <p className={`shrink-0 text-xs font-semibold tabular-figures ${paused || left === 0 ? 'text-pen-red' : 'text-ink-secondary'}`}
      title={status.circuitReason ?? status.problem ?? (lang === 'vi'
        ? 'Giới hạn riêng của trang web. OpenRouter còn giới hạn theo tài khoản, có thể hết sớm hơn.'
        : "The site's own limit. OpenRouter also limits the account, which can run out sooner.")} data-testid="studio-free-left">
      {paused
        ? (lang === 'vi' ? 'AI miễn phí đang tạm dừng' : 'Free AI is paused')
        : (lang === 'vi' ? `Còn ${left} lượt AI miễn phí hôm nay` : `${left} free AI call${left === 1 ? '' : 's'} left today`)}
    </p>
  )
}

// ---------------------------------------------------------------- the studio

const LIST_WIDTH = 1024
const SETTINGS_WIDTH = 1280
const CHATS_OPEN_KEY = 'tsa-studio-chats-open'
const SETTINGS_OPEN_KEY = 'tsa-studio-settings-open'
const wideScreen = (width: number) => typeof window !== 'undefined' && window.matchMedia(`(min-width: ${width}px)`).matches
function storedOpen(key: string): boolean {
  try { return window.localStorage.getItem(key) !== 'false' } catch { return true }
}
function storeOpen(key: string, open: boolean) {
  try { window.localStorage.setItem(key, String(open)) } catch { /* private mode: the choice lasts this visit */ }
}

export function AiStudio({ lang = 'en', overview, onError, onBankChanged, draft = null, onDraftUsed, onShowCoverage }: {
  lang?: AdminLang; overview: Overview; onError: (error: unknown) => void; onBankChanged: () => Promise<void>
  draft?: StudioDraft | null; onDraftUsed?: () => void; onShowCoverage?: () => void
}) {
  const isVi = lang === 'vi'
  const isSubAdmin = overview.role === 'SUB_ADMIN'
  const liveFreeWarning = Boolean(overview.openRouterFree?.liveWarning)
  const liveAdmin = Boolean(overview.liveAdminEnabled)
  /** A publish waiting for the live site's notice and checkbox. */
  const [heldPublish, setHeldPublish] = useState<{ action: string; message: StudioMessage } | null>(null)
  const sectionLabels = ADMIN_SECTION_LABELS[lang]
  const [providers, setProviders] = useState<AgentProvider[] | null>(null)
  const [chats, setChats] = useState<StudioSummary[]>([])
  const [session, setSession] = useState<StudioSession | null>(null)
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  // Side panels: open by default where they fit beside the conversation; the owner's choice there is remembered.
  const [chatsOpen, setChatsOpen] = useState(() => wideScreen(LIST_WIDTH) && storedOpen(CHATS_OPEN_KEY))
  const [settingsOpen, setSettingsOpen] = useState(() => wideScreen(SETTINGS_WIDTH) && storedOpen(SETTINGS_OPEN_KEY))
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [draftLimit, setDraftLimit] = useState(20)
  const listRef = useRef<HTMLOListElement>(null)
  const settingsRef = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const wasWorking = useRef(false)

  const refreshChats = useCallback(async () => { try { setChats(await loadChats()) } catch (failure) { onError(failure) } }, [onError])
  useEffect(() => {
    loadAgents().then(setProviders, onError)
    loadChats().then(async (list) => {
      setChats(list)
      if (list[0]) setSession(await loadChat(list[0].id))
    }, onError)
  }, [onError])

  useEffect(() => {
    if (!session?.turn) {
      if (wasWorking.current) { wasWorking.current = false; void onBankChanged(); void refreshChats() }
      return
    }
    wasWorking.current = true
    const timer = setTimeout(() => { loadChat(session.id).then(setSession, () => {}) }, 1500)
    return () => clearTimeout(timer)
  }, [session, onBankChanged, refreshChats])

  // The composer grows with its text up to its max height, then scrolls.
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${input.scrollHeight}px`
  }, [text, session?.id, session?.messages.length])

  useEffect(() => { listRef.current?.lastElementChild?.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'smooth' }) }, [session?.messages.length, session?.turn?.note])

  const act = async (work: () => Promise<StudioSession | void>) => {
    setProblem(null)
    try { const next = await work(); if (next) setSession(next); void refreshChats() } catch (failure) { setProblem(messageOf(failure)) }
  }

  useEffect(() => {
    if (!draft) return
    onDraftUsed?.()
    void act(async () => {
      const chat = await createChat({ section: draft.section })
      if (draft.batches) return fillChat(chat.id, draft.batches)
      setText(draft.text ?? '')
      return chat
    })
  }, [draft])

  const toggleChats = (open: boolean) => { setChatsOpen(open); if (wideScreen(LIST_WIDTH)) storeOpen(CHATS_OPEN_KEY, open) }
  const toggleSettings = (open: boolean) => { setSettingsOpen(open); if (wideScreen(SETTINGS_WIDTH)) storeOpen(SETTINGS_OPEN_KEY, open) }
  /** A tap beside a panel that covers the conversation closes it; a panel beside the conversation stays. */
  const closeOverlays = () => {
    if (!wideScreen(SETTINGS_WIDTH)) setSettingsOpen(false)
    if (!wideScreen(LIST_WIDTH)) setChatsOpen(false)
  }
  const pickChat = (id: string) => {
    if (!wideScreen(LIST_WIDTH)) setChatsOpen(false)
    void act(() => loadChat(id))
  }
  const newChat = (section?: Section) => act(async () => createChat({ section: section ?? session?.settings.section ?? 'MATH' }))
  const changeSettings = (patch: Partial<StudioSettings>) => {
    if (!session) return
    setSession({ ...session, settings: { ...session.settings, ...patch } })
    void act(() => updateChat(session.id, patch))
  }

  const addFiles = (list: FileList | null) => {
    const next = [...files]
    for (const file of Array.from(list ?? [])) {
      if (liveAdmin && !LIVE_ACCEPT.split(',').some((extension) => file.name.toLowerCase().endsWith(extension))) {
        setProblem(isVi ? `${file.name}: bản trực tuyến chỉ nhận ảnh PNG, JPEG hoặc WebP.` : `${file.name}: the live site takes only PNG, JPEG or WebP pictures.`); continue
      }
      if (file.size > (liveAdmin ? LIVE_MAX_FILE_BYTES : MAX_FILE_BYTES)) { setProblem(isVi ? `${file.name} lớn hơn ${liveAdmin ? 2 : 20} MB.` : `${file.name} is larger than ${liveAdmin ? 2 : 20} MB.`); continue }
      if (next.length >= 10) { setProblem(isVi ? 'Mỗi lần đính kèm tối đa 10 tệp.' : 'Attach at most 10 files at once.'); break }
      if (next.reduce((sum, item) => sum + item.size, 0) + file.size > (liveAdmin ? LIVE_MAX_TOTAL_BYTES : MAX_TOTAL_BYTES)) { setProblem(isVi ? `Mỗi tin nhắn đính kèm tối đa ${liveAdmin ? 4 : 24} MB; gửi phần còn lại ở tin sau.` : `Attach at most ${liveAdmin ? 4 : 24} MB in one message; send the rest in the next one.`); break }
      next.push(file)
    }
    setFiles(next)
  }

  const send = async (override?: string) => {
    let target = session
    const message = (override ?? text).trim()
    if (!message && files.length === 0) return
    setSending(true); setProblem(null)
    try {
      if (!target) target = await createChat({ section: 'MATH' })
      const attachments = await Promise.all(files.map(async (file) => ({ name: file.name, base64: await fileBase64(file) })))
      const next = await sendChat(target.id, message, attachments)
      setSession(next); setText(''); setFiles([])
      void refreshChats()
    } catch (failure) { setProblem(messageOf(failure)) } finally { setSending(false) }
  }

  const onAction = (action: string, message: StudioMessage, draftsOnly = false) => {
    const publishes = (action === 'publish' && Boolean(message.messageId)) || (action === 'publish-batch' && !draftsOnly)
    if ((liveAdmin || overview.bankSync) && publishes) setHeldPublish({ action, message })
    else runAction(action, message, draftsOnly)
  }
  const runAction = (action: string, message: StudioMessage, draftsOnly = false) => {
    if (!session) return
    if (action === 'retry') void act(() => retryChat(session.id))
    else if (action === 'fix' && message.fix) void send(message.fix)
    else if (action === 'publish' && message.messageId) void act(() => publishBatch(session.id, message.messageId!))
    else if (action === 'publish-batch') void act(async () => {
      const next = await publishBatch(session.id, message.id, draftsOnly)
      await onBankChanged()
      return next
    })
    else if (action === 'settings') { toggleSettings(true); settingsRef.current?.scrollIntoView({ block: 'nearest' }) }
  }

  const onSubAdminSave = (messageId: string) => {
    if (!session) return
    void act(async () => {
      const res = await submitDraft({ sessionId: session.id, messageId })
      await onBankChanged()
      return res.session
    })
  }

  const onEditQuestion = async (messageId: string, questionId: string, patch: Record<string, any>) => {
    if (!session) return
    const next = await editStudioQuestion(session.id, messageId, questionId, patch)
    setSession(next)
    void refreshChats()
  }

  if (!providers) return <p role="status" className="text-sm text-ink-secondary py-6">{isVi ? 'Đang tìm các AI trên máy này…' : 'Looking for AI agents on this computer…'}</p>
  const anyAgent = providers.some((provider) => provider.available)
  const busy = Boolean(session?.turn) || sending
  const section = session?.settings.section ?? 'MATH'
  // "Publish again" on a notice points at the message that holds the batch or the draft review.
  const heldMessage = heldPublish?.action === 'publish'
    ? session?.messages.find((item) => item.id === heldPublish.message.messageId)
    : heldPublish?.message
  const heldBatch = heldMessage?.batch
  const heldCount = heldBatch?.questions.length ?? (heldMessage?.draftReview ? publishableCount(heldMessage.draftReview) : 0)

  const iconBtn = 'inline-grid place-items-center size-8 shrink-0 rounded-[8px] text-ink-secondary hover:text-ink hover:bg-paper-recessed cursor-pointer transition-colors'
  const navItem = 'w-full flex items-center gap-2.5 px-2.5 h-9 rounded-[8px] text-[13px] font-medium text-ink hover:bg-paper-recessed cursor-pointer transition-colors text-left'
  const empty = !session || session.messages.length === 0

  const composer = (
    <div className="w-full">
      {problem && <div className="mb-2"><Notice tone="error">{problem}</Notice></div>}
      <div className="rounded-[22px] border border-rule-strong bg-paper-sheet shadow-[0_4px_18px_-10px_rgba(27,34,48,0.35)] focus-within:border-ink transition-colors"
        onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); addFiles(event.dataTransfer.files) }}>
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-4 pt-3">
            {files.map((file, index) => (
              <span key={`${file.name}-${index}`} className="inline-flex items-center gap-1.5 text-xs pl-2.5 pr-1.5 py-1 rounded-full border border-rule bg-paper-recessed">
                <IconPaperclip size={11} />{file.name}
                <button type="button" aria-label={isVi ? `Bỏ ${file.name}` : `Remove ${file.name}`} className="text-ink-secondary cursor-pointer hover:text-pen-red" onClick={() => setFiles(files.filter((_, other) => other !== index))}>
                  <IconX size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
        <textarea ref={inputRef} rows={empty ? 3 : 1}
          className="block w-full max-h-[240px] px-4 pt-3 pb-1 text-[15px] leading-6 bg-transparent text-ink placeholder:text-ink-muted focus:outline-none resize-none overflow-y-auto admin-scroll"
          placeholder={isVi ? `Nhắn cho AI (${sectionLabels[section]}). Ctrl+Enter để gửi, hoặc kéo thả ${liveAdmin ? 'ảnh' : 'ảnh/PDF'}.` : `Message the writer (${SECTION_NAMES[section]}). Ctrl+Enter sends, or drop files.`}
          value={text} onChange={(event) => setText(event.target.value)} data-testid="studio-input"
          onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); if (!busy) void send() } }}
          onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); addFiles(event.clipboardData.files) } }} />
        <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <input ref={fileInput} type="file" multiple accept={liveAdmin ? LIVE_ACCEPT : ACCEPT} data-testid="studio-file" className="hidden" onChange={(event) => { addFiles(event.target.files); event.target.value = '' }} />
            <button type="button" className={`${iconBtn} size-9 rounded-full border border-rule`} onClick={() => fileInput.current?.click()} data-testid="studio-attach"
              aria-label={isVi ? 'Đính kèm tệp' : 'Attach files'} title={isVi ? 'Đính kèm tệp' : 'Attach files'}>
              <IconPaperclip size={15} />
            </button>
            <span className="hidden sm:inline truncate text-xs text-ink-muted">{liveAdmin
                ? (isVi ? 'Chỉ ảnh · mỗi ảnh 2 MB, tối đa 10 ảnh / 4 MB' : 'Pictures only · 2 MB each, max 10 / 4 MB')
                : isVi ? 'Ảnh, PDF, văn bản · tối đa 10 tệp / 24 MB' : 'Images, PDF, text · max 10 files / 24 MB'}</span>
          </div>
          <button type="button" data-testid="studio-send"
            className="inline-flex items-center justify-center gap-1.5 h-9 min-w-9 px-2.5 shrink-0 rounded-full bg-ink text-paper-sheet text-xs font-semibold hover:bg-ink-secondary cursor-pointer transition-colors disabled:bg-rule-strong disabled:text-paper-sheet disabled:cursor-not-allowed"
            disabled={busy || !anyAgent || (!text.trim() && files.length === 0)} onClick={() => send()}
            aria-label={isVi ? 'Gửi' : 'Send'} title={isVi ? 'Gửi (Ctrl+Enter)' : 'Send (Ctrl+Enter)'}>
            {sending || session?.turn
              ? <span className="px-1">{sending ? (isVi ? 'Đang gửi…' : 'Sending…') : (isVi ? 'Đang tạo…' : 'Working…')}</span>
              : <IconArrowUp size={17} />}
          </button>
        </div>
      </div>
    </div>
  )

  // Like a chat app: a chat list on the left, the conversation in a centred column and the chat settings on the right.
  // Both side panels fold away; below 1024 px (the list) and 1280 px (the settings) they open over the conversation.
  // From 1024 px the studio fills the screen under the admin header (data-admin-fit), so the composer is always in view
  // and only the thread scrolls. The conversation column stays the last child (the browser check reads it there).
  return (
    <section data-admin-fit="" data-testid="admin-ai"
      className="relative flex-1 min-h-0 h-[85dvh] lg:h-auto lg:min-h-[480px] flex border border-rule-strong rounded-[12px] bg-paper-sheet overflow-hidden">
      <aside aria-label={isVi ? 'Các cuộc trò chuyện' : 'Chats'}
        className={`${chatsOpen ? 'flex' : 'hidden'} order-1 w-[264px] max-w-[85%] shrink-0 flex-col bg-paper border-r border-rule max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-30 max-lg:shadow-xl`}>
        <div className="shrink-0 flex items-center justify-between gap-2 pl-4 pr-2 h-12">
          <span className="font-display text-[15px] font-semibold text-ink truncate">{isVi ? 'Tạo đề bằng AI' : 'AI studio'}</span>
          <button type="button" className={iconBtn} onClick={() => toggleChats(false)} aria-label={isVi ? 'Ẩn danh sách trò chuyện' : 'Hide chats'} title={isVi ? 'Ẩn danh sách trò chuyện' : 'Hide chats'} data-testid="studio-chats-hide">
            <IconSidebar size={16} />
          </button>
        </div>
        <div className="shrink-0 px-2 pb-2 grid gap-0.5">
          <button type="button" className={navItem} onClick={() => newChat()} data-testid="studio-new-chat">
            <IconPlus size={15} />{isVi ? 'Cuộc trò chuyện mới' : 'New chat'}
          </button>
          {!isSubAdmin && onShowCoverage && (
            <button type="button" className={navItem} onClick={onShowCoverage} data-testid="studio-show-coverage">
              <IconChart size={15} />{isVi ? 'Xem độ phủ ngân hàng đề' : 'What is the Bank missing?'}
            </button>
          )}
        </div>
        <p className="shrink-0 px-4 pt-2 pb-1 text-xs font-semibold text-ink-muted">{isVi ? 'Gần đây' : 'Recent'}</p>
        {chats.length > 0 ? (
          <ul className="flex-1 min-h-0 overflow-y-auto admin-scroll px-2 pb-3 grid content-start gap-0.5" aria-label={isVi ? 'Các cuộc trò chuyện' : 'Chats'} data-testid="studio-chats">
            {chats.map((chat) => {
              const active = session?.id === chat.id
              const deleting = confirmDelete === chat.id
              return (
                <li key={chat.id} className={`group flex items-stretch min-w-0 rounded-[8px] transition-colors ${active ? 'bg-paper-recessed' : 'hover:bg-paper-recessed/60'}`}>
                  <button type="button" onClick={() => { setConfirmDelete(null); pickChat(chat.id) }} aria-current={active ? 'true' : undefined}
                    className="flex-1 min-w-0 text-left px-2.5 py-1.5 cursor-pointer">
                    <span className={`block truncate text-[13px] text-ink ${active ? 'font-semibold' : 'font-medium'}`}>{chat.working ? '● ' : ''}{chat.title}</span>
                    <span className="block truncate text-xs text-ink-muted">{SECTION_NAMES[chat.section] ?? chat.section} · {new Date(chat.updatedAt).toLocaleDateString()}</span>
                  </button>
                  {deleting ? (
                    <div className="shrink-0 flex items-center gap-1 pr-1.5 rounded-r-[8px] bg-pen-red-wash">
                      <button type="button" className="px-1.5 py-1 text-xs font-semibold text-pen-red hover:underline cursor-pointer"
                        onClick={() => { setConfirmDelete(null); void act(async () => { await deleteChat(chat.id); if (session?.id === chat.id) setSession(null) }) }}>
                        {isVi ? 'Xóa' : 'Delete'}
                      </button>
                      <button type="button" aria-label={isVi ? 'Hủy xóa' : 'Cancel delete'} className="p-1 text-ink-secondary hover:text-ink cursor-pointer" onClick={() => setConfirmDelete(null)}>
                        <IconX size={12} />
                      </button>
                    </div>
                  ) : (
                    <button type="button" aria-label={isVi ? `Xóa ${chat.title}` : `Delete ${chat.title}`}
                      className="shrink-0 px-2 text-ink-muted hover:text-pen-red opacity-65 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer transition-opacity"
                      onClick={() => setConfirmDelete(chat.id)}>
                      <IconTrash size={13} />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="px-4 py-2 text-xs text-ink-secondary">{isVi ? 'Chưa có cuộc trò chuyện nào.' : 'No saved chats yet.'}</p>
        )}
      </aside>

      <aside aria-label={isVi ? 'Cài đặt cuộc trò chuyện' : 'Chat settings'}
        className={`${settingsOpen ? 'flex' : 'hidden'} order-3 w-[320px] 2xl:w-[340px] max-w-[90%] shrink-0 flex-col bg-paper border-l border-rule max-xl:absolute max-xl:inset-y-0 max-xl:right-0 max-xl:z-30 max-xl:shadow-xl`}>
        <div className="shrink-0 flex items-center justify-between gap-2 pl-4 pr-2 h-12 border-b border-rule">
          <span className="text-[13px] font-semibold text-ink">{isVi ? 'Cài đặt cuộc trò chuyện' : 'Chat settings'}</span>
          <button type="button" className={iconBtn} onClick={() => toggleSettings(false)} aria-label={isVi ? 'Đóng cài đặt' : 'Close settings'} title={isVi ? 'Đóng cài đặt' : 'Close settings'}>
            <IconX size={14} />
          </button>
        </div>
        {session ? (
          <div ref={settingsRef} className="flex-1 min-h-0 overflow-y-auto admin-scroll p-3.5 space-y-3">
            <SettingsPanel lang={lang} sharedBank={Boolean(overview.bankSync)} isSubAdmin={isSubAdmin} openRouterFree={overview.openRouterFree} settings={session.settings} providers={providers} jev={overview.jev} disabled={busy} onChange={changeSettings} />
            {!isSubAdmin && overview.jobs.available && (
              <div className="pt-2.5 border-t border-rule grid grid-cols-[minmax(0,1fr)] gap-1.5 text-xs">
                <p className="font-semibold text-ink">{isVi ? 'Kiểm tra bản nháp trong kho' : 'Check drafts in Bank'}</p>
                <p className="text-xs text-ink-secondary">{isVi ? `Đánh giá các bản nháp ${sectionLabels[session.settings.section]} chưa được duyệt.` : `Review unreviewed ${SECTION_NAMES[session.settings.section]} drafts in the practice pool.`}</p>
                <div className="flex flex-wrap gap-1.5 items-center">
                  <input type="number" min={1} max={40} value={draftLimit}
                    onChange={(event) => setDraftLimit(Math.max(1, Math.min(40, Number(event.target.value) || 1)))}
                    className={`${fieldClass} w-14 tabular-figures`} aria-label={isVi ? 'Số bản nháp' : 'How many drafts'} />
                  <button type="button" className={`${compactBtn} h-8 flex-1 bg-paper-sheet text-ink border-rule-strong hover:border-ink`} disabled={busy}
                    onClick={() => act(() => reviewDrafts(session.id, session.settings.section, draftLimit))} data-testid="studio-review-drafts">
                    {isVi ? 'Duyệt bản nháp' : 'Review drafts'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="px-4 py-4 text-xs text-ink-secondary">{isVi ? 'Mở hoặc tạo một cuộc trò chuyện để chọn AI viết đề, AI kiểm tra và các bước kiểm tra.' : 'Open or start a chat to choose its writer, reviewer and checks.'}</p>
        )}
      </aside>

      {(chatsOpen || settingsOpen) && (
        <button type="button" tabIndex={-1} aria-hidden="true" onClick={closeOverlays}
          className={`absolute inset-0 z-20 bg-ink/25 cursor-default ${settingsOpen ? 'xl:hidden' : 'lg:hidden'}`} />
      )}

      <div className="order-2 flex-1 min-w-0 flex flex-col bg-paper-sheet">
        <header className="shrink-0 flex items-center gap-2 h-12 px-2.5 sm:px-3 border-b border-rule/70 min-w-0" data-testid="studio-chat-header">
          {!chatsOpen && (
            <>
              <button type="button" className={iconBtn} onClick={() => toggleChats(true)} aria-label={isVi ? 'Hiện danh sách trò chuyện' : 'Show chats'} title={isVi ? 'Hiện danh sách trò chuyện' : 'Show chats'} data-testid="studio-chats-show">
                <IconSidebar size={16} />
              </button>
              <button type="button" className={iconBtn} onClick={() => newChat()} aria-label={isVi ? 'Cuộc trò chuyện mới' : 'New chat'} title={isVi ? 'Cuộc trò chuyện mới' : 'New chat'}>
                <IconPlus size={16} />
              </button>
            </>
          )}
          <h2 className="min-w-0 flex-1 truncate px-1 text-[15px] font-semibold text-ink" title={session?.title}>{session?.title || (isVi ? 'Cuộc trò chuyện mới' : 'New chat')}</h2>
          {overview.openRouterFree?.configured && (isSubAdmin || overview.openRouterFree.circuitTripped || overview.openRouterFree.problem) && <FreeCallsLeft lang={lang} status={overview.openRouterFree} />}
          <SectionChip section={section} suffix=" chat" testId="studio-chat-section" />
          <button type="button" onClick={() => toggleSettings(!settingsOpen)} aria-pressed={settingsOpen} data-testid="studio-settings-toggle"
            title={isVi ? 'Cài đặt cuộc trò chuyện' : 'Chat settings'}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 shrink-0 rounded-[8px] text-xs font-semibold cursor-pointer transition-colors ${settingsOpen ? 'bg-paper-recessed text-ink' : 'text-ink-secondary hover:text-ink hover:bg-paper-recessed'}`}>
            <IconSliders size={15} /><span className="hidden sm:inline">{isVi ? 'Cài đặt' : 'Settings'}</span>
          </button>
        </header>

        {(!anyAgent || !overview.jobs.available || liveFreeWarning) && (
          <div className="shrink-0 px-4 pt-3">
            <div className="mx-auto w-full max-w-[860px] space-y-2">
              {liveFreeWarning && (
                <p role="status" className="border-l-[3px] border-ochre bg-ochre-wash px-3 py-1.5 text-xs" data-testid="studio-free-api-warning">
                  {FREE_API_WARNING_TEXT[lang]}
                </p>
              )}
              {!anyAgent && (
                <Notice tone="error">{isVi ? 'Không tìm thấy mô hình AI nào đang bật.' : 'No AI agent was found on this computer.'} <button type="button" className="underline cursor-pointer" onClick={() => loadAgents(true).then(setProviders, onError)}>{isVi ? 'Kiểm tra lại' : 'check again'}</button>.</Notice>
              )}
              {!overview.jobs.available && <Notice tone="info">{isVi ? 'Chế độ diễn tập: có thể viết và duyệt câu hỏi, nhưng muốn lưu cần kho đề thật (npm start).' : 'Rehearsal mode: you can write and review questions, but saving them needs the real Bank (npm start).'}</Notice>}
            </div>
          </div>
        )}

        {empty ? (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden admin-scroll flex">
            <div className="m-auto w-full max-w-[760px] px-4 sm:px-6 py-8 grid gap-5" data-testid="studio-empty">
              <div className="text-center grid gap-2">
                <h3 className="font-display text-[26px] leading-tight font-semibold text-ink">{isVi ? 'Hôm nay bạn muốn tạo câu hỏi gì?' : 'What shall we write today?'}</h3>
                <p className="text-sm text-ink-secondary">{isVi ? 'Yêu cầu AI tạo câu hỏi TSA bằng Tiếng Việt hoặc Tiếng Anh.' : 'Ask for TSA questions in Vietnamese or English.'}</p>
              </div>
              {composer}
              <p className="text-xs leading-relaxed text-ink-secondary text-center">
                {liveAdmin
                  ? (isVi
                    ? 'Hệ thống sẽ tự kiểm tra cấu trúc đề và công thức toán. Có thể đính kèm ảnh để AI chép thành câu hỏi.'
                    : 'The platform validates the structure and runs the independent reviewer. Attach photos to transcribe exams.')
                  : isVi
                    ? 'Hệ thống sẽ tự kiểm tra cấu trúc đề, công thức toán và đánh giá độ khó. Có thể đính kèm ảnh hoặc PDF để AI chép thành câu hỏi.'
                    : `The writer checks Bank style examples${session?.settings.web === false ? '' : ' and web sources'}, validates structure, runs the independent reviewer, and rates difficulty. Attach PDFs or photos to transcribe exams.`}
              </p>
              <div lang="vi" className="flex flex-wrap justify-center gap-2" data-testid="studio-quick-presets">
                {IDEAS[section].map((preset) => liveAdmin ? preset.replace('PDF', 'ảnh') : preset).map((idea) => (
                  <button key={idea} type="button" className="text-left text-xs px-3.5 py-2 rounded-full border border-rule bg-paper-sheet text-ink hover:bg-paper-recessed hover:border-rule-strong cursor-pointer transition-colors" onClick={() => { setText(idea); inputRef.current?.focus() }}>{idea}</button>
                ))}
              </div>
              {session && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs">
                  <span className="text-ink-secondary">{isVi ? 'Chọn nhanh:' : 'Quick setup:'}</span>
                  <button type="button" onClick={() => changeSettings({ questionTypes: 'MIX' })}
                    className={`px-2.5 py-1 rounded-full border cursor-pointer ${(session.settings.questionTypes ?? 'MIX') === 'MIX' ? 'border-ink bg-ink text-paper-sheet font-semibold' : 'border-rule-strong bg-paper-sheet text-ink'}`}>
                    {isVi ? 'Đủ 6 dạng TSA' : 'All 6 TSA types'}
                  </button>
                  <button type="button" onClick={() => changeSettings({ questionTypes: 'CHOICE' })}
                    className={`px-2.5 py-1 rounded-full border cursor-pointer ${session.settings.questionTypes === 'CHOICE' ? 'border-ink bg-ink text-paper-sheet font-semibold' : 'border-rule-strong bg-paper-sheet text-ink'}`}>
                    {isVi ? 'Chỉ Trắc nghiệm & Đ/S' : 'Choice & Đ/S'}
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden admin-scroll">
              <ol ref={listRef} className="mx-auto w-full max-w-[860px] px-4 sm:px-6 py-6 flex flex-col gap-6" data-testid="studio-messages">
                {session.messages.map((message) => (
                  <MessageItem key={message.id} lang={lang} isSubAdmin={isSubAdmin} liveAdmin={liveAdmin || Boolean(overview.bankSync)} liveFreeWarning={liveFreeWarning} session={session} message={message} busy={busy} onAction={onAction} onSubAdminSave={onSubAdminSave} onEditQuestion={onEditQuestion} />
                ))}
                {session.turn && <TurnStatus session={session} onStop={() => act(() => stopChat(session.id))} />}
              </ol>
            </div>
            <div className="shrink-0 px-3 sm:px-6 pb-4 pt-2">
              <div className="mx-auto w-full max-w-[860px]">{composer}</div>
            </div>
          </>
        )}
      </div>

      {heldPublish && (
        <ConfirmModal lang={lang} busy={busy} onClose={() => setHeldPublish(null)} modal={{
          title: ADMIN_COPY[lang].publish,
          body: isVi ? `Xác nhận xuất bản ${heldCount} câu hỏi này vào ngân hàng đề?` : `Confirm publishing ${heldCount} question(s) to the live Bank?`,
          confirmLabel: ADMIN_COPY[lang].confirmBtn,
          check: publishCheck(true, liveFreeWarning || Boolean(heldBatch?.generatedViaFreeApi)),
          many: heldCount > 1,
          onConfirm: async () => { setHeldPublish(null); runAction(heldPublish.action, heldPublish.message) },
        }} />
      )}
    </section>
  )
}
