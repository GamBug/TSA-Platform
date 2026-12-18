import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// Helpers of the admin page and of the student app's addresses, loaded from their sources through Vite (no build): the
// page numbers, the question list's difficulty filter, the student page an address opens, the darker amber of MEDIUM
// and DRAFT texts, Jev's settings line and the question panel's difficulty line.
describe('admin helpers', () => {
  let server, pageItems, Pagination, filterQuestions, readMode, modeHref, LEVEL_CHIP, LEVEL_TEXT, LevelBadge, LevelWord, StateBadge, JevLine, difficultyLine
  let formatInteractionType, stepQuestionId, formatBankAnswerLines, SectionChip, SECTION_ACCENT, SECTION_DOT
  let describeAuditEntry, reverseUndoFor, latestBankChange, reloadedAfter
  let readStoredAdminLang, ADMIN_STATE_LABELS, ADMIN_SECTION_LABELS, FREE_API_WARNING_TEXT
  before(async () => {
    server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom',
      server: { middlewareMode: true }, logLevel: 'silent' })
    ;({ pageItems, Pagination } = await server.ssrLoadModule('/src/admin/Pagination.tsx'))
    ;({ filterQuestions } = await server.ssrLoadModule('/src/admin/question-filters.ts'))
    ;({ formatInteractionType, stepQuestionId, formatBankAnswerLines } = await server.ssrLoadModule('/src/admin/question-labels.ts'))
    ;({ readMode, modeHref } = await server.ssrLoadModule('/src/api/mode.ts'))
    ;({ LEVEL_CHIP, LEVEL_TEXT, LevelBadge, LevelWord } = await server.ssrLoadModule('/src/admin/DifficultyBadge.tsx'))
    ;({ StateBadge } = await server.ssrLoadModule('/src/admin/StateBadge.tsx'))
    ;({ SectionChip, SECTION_ACCENT, SECTION_DOT } = await server.ssrLoadModule('/src/admin/SectionChip.tsx'))
    ;({ JevLine } = await server.ssrLoadModule('/src/admin/JevLine.tsx'))
    ;({ difficultyLine } = await server.ssrLoadModule('/src/api/admin.ts'))
    ;({ readStoredAdminLang, ADMIN_STATE_LABELS, ADMIN_SECTION_LABELS, FREE_API_WARNING_TEXT } = await server.ssrLoadModule('/src/admin/admin-i18n.ts'))
    ;({ describeAuditEntry, reverseUndoFor, latestBankChange, reloadedAfter } = await server.ssrLoadModule('/src/admin/history-format.ts'))
  })
  after(() => server?.close())

  const render = (component, props) => renderToStaticMarkup(React.createElement(component, props))
  const classesOf = (html) => [...html.matchAll(/class="([^"]*)"/g)].flatMap((match) => match[1].split(/\s+/))
  const textOf = (html) => html.replace(/<[^>]*>/g, '')

  it('numbers the pages around the current one, with an ellipsis for a longer gap', () => {
    assert.deepEqual(pageItems(1, 1), [1], 'one page')
    assert.deepEqual(pageItems(1, 2), [1, 2], 'two pages, on the first')
    assert.deepEqual(pageItems(2, 2), [1, 2], 'two pages, on the second')
    assert.deepEqual(pageItems(3, 5), [1, 2, 3, 4, 5], 'a few pages need no ellipsis')
    assert.deepEqual(pageItems(1, 31), [1, 2, 3, null, 31], 'the first page')
    assert.deepEqual(pageItems(31, 31), [1, null, 29, 30, 31], 'the last page')
    assert.deepEqual(pageItems(6, 31), [1, null, 4, 5, 6, 7, 8, null, 31], 'a middle page has an ellipsis on each side')
    assert.deepEqual(pageItems(5, 31), [1, 2, 3, 4, 5, 6, 7, null, 31], 'a gap of a single page shows that page')
    assert.deepEqual(pageItems(27, 31), [1, null, 25, 26, 27, 28, 29, 30, 31], 'and so does one before the last page')
    assert.deepEqual(pageItems(6, 31, 1), [1, null, 5, 6, 7, null, 31], 'a narrower window')
  })

  it('prefixes every pagination test id so the copy above the list stays unique', () => {
    const props = { page: 1, pageSize: 25, total: 100, onPage: () => {}, onPageSize: () => {}, lang: 'en' }
    const plain = render(Pagination, props)
    const prefixed = render(Pagination, { ...props, testIdPrefix: 'top-' })
    assert.match(plain, /data-testid="admin-next-page"/)
    assert.match(plain, /data-testid="admin-page-range"/)
    assert.doesNotMatch(plain, /admin-top-/)
    assert.match(prefixed, /data-testid="admin-top-next-page"/)
    assert.match(prefixed, /data-testid="admin-top-page-2"/)
    assert.match(prefixed, /data-testid="admin-top-page-range"/)
    assert.doesNotMatch(prefixed, /data-testid="admin-next-page"/)
  })

  it('filters the question list by EASY, MEDIUM, HARD or UNRATED, in any case and together with the other filters', () => {
    const version = (id, difficulty, extra = {}) => ({
      versionId: `version-${id}`, questionId: `question-${id}`, versionNo: 1, section: 'MATH', state: 'APPROVED', eligible: true,
      displayId: id, imageCodes: [], interactionType: 'SINGLE_CHOICE', domainId: 'MATH', taxonomy: 'sim', taxonomyName: 'Simulation',
      exchangeId: null, hasPassage: false, hasKey: true, preview: `Câu ${id}`, createdAt: '2026-12-08T00:00:00.000Z',
      ...(difficulty === undefined ? {} : { difficulty }), ...extra,
    })
    const rated = (level) => ({ level, source: 'AI', confidence: 'HIGH' })
    const items = [
      version('E', rated('EASY')), version('M', rated('MEDIUM')), version('H', rated('HARD')), version('m', { level: 'medium', source: 'AUTHOR', confidence: null }),
      version('N', { level: null, source: null, confidence: null }), version('X', rated('VERY_HARD')), version('U', undefined),
      version('R', rated('MEDIUM'), { section: 'READING' }),
    ]
    const shown = (level, filters = {}) => filterQuestions(items, { section: '', stateName: '', level, type: '', search: '', ...filters }).map((item) => item.displayId)
    assert.deepEqual(shown(''), ['E', 'M', 'H', 'm', 'N', 'X', 'U', 'R'], 'no level filter keeps every version')
    assert.deepEqual(shown('EASY'), ['E'])
    assert.deepEqual(shown('MEDIUM'), ['M', 'm', 'R'], 'a lower-case level counts')
    assert.deepEqual(shown('HARD'), ['H'])
    assert.deepEqual(shown('UNRATED'), ['N', 'X', 'U'], 'no level, an unknown level and no difficulty at all are unrated')
    assert.deepEqual(shown('MEDIUM', { section: 'READING' }), ['R'], 'the level filter combines with the section filter')

    const withMeta = [
      version('M1', rated('MEDIUM'), { hasExplanation: false, author: 'teacher.lan', batchId: 'GPT-B1' }),
      version('M2', rated('MEDIUM'), { hasExplanation: true, author: 'adminbao', batchId: 'GPT-B2' }),
    ]
    assert.deepEqual(
      filterQuestions(withMeta, { section: '', stateName: '', level: '', type: '', search: '', missingExplanation: true }).map((i) => i.displayId),
      ['M1'],
      'missingExplanation filters to versions without an explanation',
    )
    assert.deepEqual(
      filterQuestions(withMeta, { section: '', stateName: '', level: '', type: '', search: '', authorOrBatch: 'teacher.lan' }).map((i) => i.displayId),
      ['M1'],
      'authorOrBatch matches contributor username',
    )
    assert.deepEqual(
      filterQuestions(withMeta, { section: '', stateName: '', level: '', type: '', search: '', authorOrBatch: 'gpt-b2' }).map((i) => i.displayId),
      ['M2'],
      'authorOrBatch matches batch id case-insensitively',
    )

    const liveTag = (needsRecheck, recheckedAt = null) => ({
      action: 'PUBLISH', username: 'AdminBao', at: '2026-12-11T00:00:00Z', generatedViaFreeApi: false, bulk: false,
      needsRecheck, recheckedAt, recheckedBy: recheckedAt ? 'AdminBao' : null,
    })
    const withLiveTag = [
      version('L1', rated('MEDIUM'), { liveTag: liveTag(true) }),
      version('L2', rated('MEDIUM'), { liveTag: liveTag(false, '2026-12-11T01:00:00Z') }),
      version('L3', rated('MEDIUM')),
    ]
    assert.deepEqual(
      filterQuestions(withLiveTag, { section: '', stateName: '', level: '', type: '', search: '', liveNeedsRecheck: true }).map((i) => i.displayId),
      ['L1'],
      'liveNeedsRecheck keeps only live-published versions still waiting for a PC recheck',
    )
  })

  it('defaults Admin UI language to Vietnamese and keeps plain human labels for both VI and EN', () => {
    assert.equal(readStoredAdminLang(), 'vi')
    assert.equal(ADMIN_STATE_LABELS.vi.APPROVED, 'Đang dùng')
    assert.equal(ADMIN_STATE_LABELS.en.APPROVED, 'Published')
    assert.equal(ADMIN_SECTION_LABELS.vi.MATH, 'Toán học')
    assert.match(FREE_API_WARNING_TEXT.vi, /OpenRouter Free/)
    assert.match(FREE_API_WARNING_TEXT.en, /OpenRouter Free/)
  })

  it('opens the home, the section tests or the full test from the address', () => {
    assert.equal(readMode(''), 'home')
    assert.equal(readMode('?mode='), 'home')
    assert.equal(readMode('?page=about'), 'home')
    assert.equal(readMode('?mode=practice'), 'practice')
    assert.equal(readMode('?mode=simulation'), 'simulation')
    assert.equal(readMode('?mode=numeric'), 'practice', 'a retired mode link opens the section tests')
    assert.equal(readMode('?mode=cloze'), 'practice')
    assert.equal(modeHref('practice'), '/student/?mode=practice')
    assert.equal(modeHref('simulation'), '/student/?mode=simulation')
    for (const mode of ['practice', 'simulation']) assert.equal(readMode(new URL(modeHref(mode), 'http://127.0.0.1').search), mode)
  })

  it('writes MEDIUM and DRAFT texts in the darker amber, keeping the lighter one for borders and washes', async () => {
    for (const classes of [LEVEL_CHIP.MEDIUM, LEVEL_TEXT.MEDIUM]) {
      assert.ok(classes.split(/\s+/).includes('text-ochre-text'), classes)
      assert.ok(!classes.split(/\s+/).includes('text-ochre'), classes)
    }
    assert.ok(LEVEL_CHIP.MEDIUM.split(/\s+/).includes('border-ochre'), 'the chip keeps the amber border')
    const shown = { badge: render(LevelBadge, { level: 'MEDIUM' }), word: render(LevelWord, { level: 'medium' }), draft: render(StateBadge, { state: 'DRAFT', count: 5 }) }
    for (const [name, html] of Object.entries(shown)) {
      assert.ok(classesOf(html).includes('text-ochre-text'), `${name}: ${html}`)
      assert.ok(!classesOf(html).includes('text-ochre'), `${name}: ${html}`)
    }
    const css = await readFile(new URL('../src/index.css', import.meta.url), 'utf8')
    assert.match(css, /--ink-ochre-text:\s*#8A5A12;/i, 'the darker amber token')
    assert.match(css, /--color-ochre-text:\s*var\(--ink-ochre-text\);/, 'Tailwind makes text-ochre-text from it')
  })

  it("states Jev's budget the way the rater applies it", () => {
    const line = (jev) => textOf(render(JevLine, { jev: { model: 'jev', ...jev } }))
    assert.equal(line({ configured: true, spentUsd: 0.0012, budgetUsd: 0.9 }), 'Jev: on · $0.0012 of $0.90 spent')
    assert.equal(line({ configured: true, spentUsd: 0.9, budgetUsd: 0.9 }), 'Jev: on · $0.9000 of $0.90 spent — budget reached')
    assert.equal(line({ configured: true, spentUsd: 0.002, budgetUsd: 0.0015 }), 'Jev: on · $0.0020 of $0.0015 spent — budget reached',
      'a budget below one cent keeps four decimals')
    assert.equal(line({ configured: true, spentUsd: 0, budgetUsd: 0 }), 'Jev: off — budget is $0', 'a budget of $0 rates nothing')
    assert.equal(line({ configured: true, spentUsd: 0, budgetUsd: 0.9, problem: 'JEV_BUDGET_USD is not a number.' }),
      'Jev: off — JEV_BUDGET_USD is not a number.', 'a configuration problem turns Jev off')
    assert.equal(line({ configured: false, spentUsd: 0, budgetUsd: 0.9, problem: null }), 'Jev: off — start the demo with OPENROUTER_API_KEY set')
    assert.equal(line({ configured: true, spentUsd: 0.5 }), 'Jev: on · $0.5000 spent', 'a status without a budget shows the spending alone')
  })

  it('says a version the AI studio rated is rated there, not unrated', () => {
    const studioRating = { level: 'HARD', decidedBy: 'ensemble', raters: [], at: '2026-12-08T00:00:00.000Z', batchId: 'B1' }
    assert.equal(difficultyLine({ difficulty: { target: 'HARD' }, rating: null, studioRating }), 'Target HARD · rated in the AI studio')
    assert.equal(difficultyLine({ difficulty: { target: 'HARD' }, rating: null, studioRating: null }), 'Target HARD · not rated')
    assert.equal(difficultyLine({ difficulty: null, rating: null }), 'No target · not rated')
    const rating = { level: 'HARD', confidence: 'HIGH', decidedBy: 'ensemble', rubricVersion: 'difficulty/1', at: '2026-12-08T00:00:00.000Z', raters: [] }
    assert.equal(difficultyLine({ difficulty: { target: 'MEDIUM' }, rating, studioRating }), 'Target MEDIUM · AI-rated HARD, high confidence',
      "the Bank's own rating comes first")
  })

  it('formats interaction type codes, steps adjacent question ids, and formats typed/matching keys', () => {
    assert.equal(formatInteractionType('TRUE_FALSE_GROUP'), 'Đúng/Sai')
    assert.equal(formatInteractionType('SINGLE_CHOICE'), 'Single choice')
    assert.equal(formatInteractionType('CUSTOM_TYPE'), 'custom type')

    const list = [{ versionId: 'v1' }, { versionId: 'v2' }, { versionId: 'v3' }]
    assert.equal(stepQuestionId(list, 'v1', -1), null)
    assert.equal(stepQuestionId(list, 'v1', 1), 'v2')
    assert.equal(stepQuestionId(list, 'v2', -1), 'v1')
    assert.equal(stepQuestionId(list, 'v3', 1), null)
    assert.equal(stepQuestionId(list, 'missing', 1), null)

    assert.deepEqual(formatBankAnswerLines({ type: 'NUMERIC', label: 'Kết quả', unit: 'cm' }, { type: 'NUMERIC', value: 12.5 }), ['Kết quả: 12.5 cm'])
    assert.deepEqual(
      formatBankAnswerLines(
        { type: 'CLOZE', fields: [{ id: 'b1', label: 'Ô (1)' }, { id: 'b2', label: 'Ô (2)' }] },
        { type: 'CLOZE', acceptedValues: { b1: ['10', 'mười'], b2: ['20'] } },
      ),
      ['Ô (1): 10 / mười', 'Ô (2): 20'],
    )
    assert.deepEqual(
      formatBankAnswerLines(
        { type: 'MATCHING', rows: [{ id: 'r1', label: 'Hàm số 1' }], targets: [{ id: 't1', label: 'Đồ thị A' }, { id: 't2', label: 'Đồ thị B' }] },
        { type: 'MATCHING', assignments: { r1: 't2' } },
      ),
      ['Hàm số 1 → Đồ thị B', 'Thẻ: Đồ thị A · Đồ thị B'],
    )
  })

  it('gives Science a plum/amethyst palette distinct from Reading in both card CSS and admin helpers', async () => {
    const css = await readFile(new URL('../src/index.css', import.meta.url), 'utf8')
    const readingBlock = css.match(/\.magic-card--reading\s*\{([^}]*)\}/)?.[1] ?? ''
    const scienceBlock = css.match(/\.magic-card--science\s*\{([^}]*)\}/)?.[1] ?? ''
    assert.match(readingBlock, /--magic-ink:\s*#2F6B4F;/i)
    assert.match(scienceBlock, /--magic-ink:\s*#6B3A6E;/i)
    assert.match(scienceBlock, /--magic-ink-strong:\s*#522A55;/i)
    assert.match(scienceBlock, /--magic-wash:\s*#F1E8F2;/i)
    assert.match(scienceBlock, /--magic-foil-a:\s*#6B3A6E;/i)

    const scienceChipClasses = classesOf(render(SectionChip, { section: 'SCIENCE' }))
    const readingChipClasses = classesOf(render(SectionChip, { section: 'READING' }))
    assert.ok(scienceChipClasses.includes('text-[#6B3A6E]'), scienceChipClasses.join(' '))
    assert.ok(scienceChipClasses.includes('bg-[#F1E8F2]'), scienceChipClasses.join(' '))
    assert.notEqual(SECTION_ACCENT.SCIENCE, SECTION_ACCENT.READING)
    assert.equal(SECTION_ACCENT.SCIENCE, 'border-l-[#6B3A6E]')
    assert.notEqual(SECTION_DOT.SCIENCE, SECTION_DOT.READING)
    assert.equal(SECTION_DOT.SCIENCE, 'bg-[#6B3A6E]')
    assert.ok(!readingChipClasses.includes('text-[#6B3A6E]'))
  })

  const auditBase = { at: '2026-12-11T07:02:00.000Z', actor: 'AdminBao', role: 'OWNER', ip: 'local', outcome: 'SUCCESS', detail: { displayId: 'Q-08EBF611' } }
  const auditVersionId = '12345678-1234-4234-8234-123456789abc'

  it('writes audit entries as plain sentences in both languages', () => {
    const published = { ...auditBase, action: 'QUESTION_PUBLISH', targetId: auditVersionId }
    assert.match(describeAuditEntry(published, 'vi'), /^AdminBao xuất bản câu Q-08EBF611 lúc /)
    assert.match(describeAuditEntry(published, 'en'), /^AdminBao published question Q-08EBF611 at /)
    const withheld = { ...published, action: 'QUESTION_WITHHOLD', detail: { displayId: 'Q-08EBF611', reason: 'Sai đáp án' } }
    assert.match(describeAuditEntry(withheld, 'vi'), /ẩn câu Q-08EBF611 lúc .* \(lý do: Sai đáp án\)$/)
    const bulk = { ...auditBase, action: 'QUESTIONS_BULK_PUBLISH', targetId: '3 versions', detail: { count: 3 } }
    assert.match(describeAuditEntry(bulk, 'vi'), /^AdminBao xuất bản 3 câu lúc /)
    const denied = { ...auditBase, action: 'DENIED_QUESTION/CHANGE', targetId: null, detail: null }
    assert.match(describeAuditEntry(denied, 'vi'), /^AdminBao bị từ chối thực hiện lúc /)
    const noName = { ...auditBase, action: 'QUESTION_RESTORE', targetId: auditVersionId, detail: null }
    assert.match(describeAuditEntry(noName, 'vi', { [auditVersionId]: 'Q-ABCDEF01' }), /khôi phục câu Q-ABCDEF01 lúc /)
  })

  it('offers reverse undo only where a reverse action exists, and knows the latest change and reloads', () => {
    const published = { ...auditBase, action: 'QUESTION_PUBLISH', targetId: auditVersionId }
    assert.deepEqual(reverseUndoFor(published), { versionId: auditVersionId, action: 'PUBLISH' })
    const moved = { ...auditBase, action: 'QUESTION_MOVE', targetId: auditVersionId, detail: { section: 'MATH', fromSection: 'READING' } }
    assert.deepEqual(reverseUndoFor(moved), { versionId: auditVersionId, action: 'MOVE', fromSection: 'READING' })
    assert.equal(reverseUndoFor({ ...moved, detail: { section: 'MATH' } }), null, 'a move without its old section cannot be reversed')
    assert.equal(reverseUndoFor({ ...auditBase, action: 'QUESTIONS_BULK_PUBLISH', targetId: '3 versions' }), null)
    const login = { ...auditBase, action: 'AUTH_LOGIN', targetId: null, detail: null }
    assert.equal(latestBankChange([login, published]), published)
    assert.equal(latestBankChange([login]), null)
    const reloaded = { ...auditBase, action: 'LIVE_APPLY', at: '2026-12-11T08:00:00.000Z', targetId: null, detail: null }
    assert.equal(reloadedAfter([reloaded], published), true)
    assert.equal(reloadedAfter([reloaded], reloaded), false)
  })
})
