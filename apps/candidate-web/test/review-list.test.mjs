import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const text = (value) => [{ type: 'text', text: value }]
const slots = [
  { slotId: 's1', sectionId: 'math', ordinal: 1, content: text('Câu chọn một'), interaction: { type: 'SINGLE_CHOICE', options: [{ id: 'a', content: text('Một') }, { id: 'b', content: text('Hai') }] } },
  { slotId: 's2', sectionId: 'math', ordinal: 2, content: text('Câu chọn nhiều'), interaction: { type: 'MULTIPLE_CHOICE', minSelections: 1, maxSelections: 3, options: [{ id: 'a', content: text('A') }, { id: 'b', content: text('B') }, { id: 'c', content: text('C') }] } },
  { slotId: 's3', sectionId: 'math', ordinal: 3, content: text('Câu đúng sai'), interaction: { type: 'TRUE_FALSE_GROUP', statements: [{ id: 't1', text: 'Mệnh đề một' }, { id: 't2', text: 'Mệnh đề hai' }] } },
  { slotId: 's4', sectionId: 'math', ordinal: 4, content: text('Câu điền số'), interaction: { type: 'NUMERIC_RESPONSE', label: 'Đáp số' } },
  { slotId: 's5', sectionId: 'reading', ordinal: 5, content: text('Câu điền khuyết'), interaction: { type: 'CLOZE', maxLength: 30, fields: [{ id: 'f1', label: 'Ô một' }] } },
  { slotId: 's6', sectionId: 'science', ordinal: 6, content: text('Câu ghép nối'), interaction: { type: 'MATCHING', rows: [{ id: 'r1', label: 'Dòng một' }], targets: [{ id: 'm1', label: 'Đích một', maxUses: 1 }, { id: 'm2', label: 'Đích hai', maxUses: 1 }] } },
]
const answers = [
  { slotId: 's1', type: 'SINGLE_CHOICE', optionId: 'a', revision: 1 },
  { slotId: 's2', type: 'MULTIPLE_CHOICE', optionIds: ['a'], revision: 1 },
  { slotId: 's3', type: 'TRUE_FALSE_GROUP', statementValues: [{ statementId: 't1', value: true }, { statementId: 't2', value: true }], revision: 1 },
  { slotId: 's4', type: 'NUMERIC_RESPONSE', value: '12', revision: 1 },
  { slotId: 's5', type: 'CLOZE', values: { f1: 'sông' }, revision: 1 },
]
const review = [
  { slotId: 's1', ordinal: 1, type: 'SINGLE_CHOICE', earned: 0, correctOptionId: 'b', explanation: text('Lời giải một') },
  { slotId: 's2', ordinal: 2, type: 'MULTIPLE_CHOICE', earned: 0, correctOptionIds: ['a', 'c'], explanation: null },
  { slotId: 's3', ordinal: 3, type: 'TRUE_FALSE_GROUP', earned: 0, correctStatementValues: [{ statementId: 't1', value: true }, { statementId: 't2', value: false }], explanation: null },
  { slotId: 's4', ordinal: 4, type: 'NUMERIC_RESPONSE', earned: 0, correctNumericValue: '12,5', explanation: null },
  { slotId: 's5', ordinal: 5, type: 'CLOZE', earned: 1, clozeAcceptedValues: { f1: ['sông', 'Sông'] }, explanation: null },
  { slotId: 's6', ordinal: 6, type: 'MATCHING', earned: 0, correctMatchingAnswers: { r1: 'm2' }, explanation: null },
]

describe('ReviewList', () => {
  let server, ReviewList
  before(async () => {
    server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', server: { middlewareMode: true }, logLevel: 'silent' })
    ;({ ReviewList } = await server.ssrLoadModule('/src/attempt/ReviewList.tsx'))
  })
  after(() => server?.close())
  const render = (items) => renderToStaticMarkup(React.createElement(ReviewList, { attemptId: 'a1', apiVersion: 'v5', slots, answers, review: items }))
  const item = (html, ordinal) => html.split(`data-testid="review-item-${ordinal}"`)[1]?.split('data-testid="review-item-')[0] ?? ''

  it('opens on the questions to fix and marks each one by shape and label', () => {
    const html = render(review)
    assert.match(html, /aria-pressed="true"[^>]*data-testid="review-filter-wrong"/, 'the filter starts on "Chưa đúng"')
    assert.doesNotMatch(html, /review-item-5"/, 'a correct question waits behind "Tất cả"')
    assert.match(item(html, 1), /Chưa đúng/)
    assert.match(item(html, 6), /Bỏ trống/, 'a question left without an answer reads "Bỏ trống", not "Chưa đúng"')
  })

  it('compares every question type with its key', () => {
    const html = render(review.map((entry) => ({ ...entry, earned: entry.ordinal === 1 ? 0 : entry.earned })))
    const single = item(html, 1)
    assert.match(single, /Bạn chọn/)
    assert.match(single, /Đáp án đúng/)
    const multiple = item(html, 2)
    assert.equal((multiple.match(/Đáp án đúng/g) ?? []).length, 2, 'both keys of a multiple choice are marked')
    assert.equal((multiple.match(/Bạn chọn/g) ?? []).length, 1)
    const trueFalse = item(html, 3)
    assert.match(trueFalse, /Mệnh đề hai/)
    assert.match(trueFalse, /Sai/)
    assert.match(item(html, 4), /12<\/dd>[\s\S]*12,5<\/dd>/, 'a number shows the answer and the key')
    const matching = item(html, 6)
    assert.match(matching, /Đích hai/, 'a matching row shows its key')
  })

  it('opens on every question when nothing is wrong', () => {
    const html = render(review.map((entry) => ({ ...entry, earned: 1 })))
    assert.match(html, /aria-pressed="true"[^>]*data-testid="review-filter-all"/)
    for (const ordinal of [1, 2, 3, 4, 5, 6]) assert.match(html, new RegExp(`review-item-${ordinal}"`))
    assert.match(item(html, 5), /Ô một/, 'a cloze field is compared row by row')
  })
})
