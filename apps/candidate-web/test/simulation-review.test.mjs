import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

describe('normalizeSimulationReview', () => {
  let server, normalizeSimulationReview
  before(async () => {
    server = await createServer({
      root: fileURLToPath(new URL('..', import.meta.url)),
      appType: 'custom',
      server: { middlewareMode: true },
      logLevel: 'silent',
    })
    ;({ normalizeSimulationReview } = await server.ssrLoadModule('/src/api/simulation.ts'))
  })
  after(() => server?.close())

  it('normalizes all 6 interaction types from /api/v5/attempts/{id}/result', () => {
    const result = {
      correctCount: 3,
      totalCount: 100,
      sections: [
        { sectionId: 'math', correctCount: 2, totalCount: 40 },
        { sectionId: 'reading', correctCount: 1, totalCount: 20 },
        { sectionId: 'science', correctCount: 0, totalCount: 40 },
      ],
      items: [
        {
          slotId: 's-single',
          earned: 1,
          question: {
            slotId: 's-single',
            sectionId: 'math',
            ordinal: 1,
            content: [{ type: 'text', text: '1+1=?' }],
            interaction: { type: 'SINGLE_CHOICE', options: [{ id: 'a', content: [{ type: 'text', text: '1' }] }, { id: 'b', content: [{ type: 'text', text: '2' }] }] },
          },
          response: { type: 'SINGLE_CHOICE', optionId: 'b' },
          correctAnswer: { type: 'SINGLE_CHOICE', optionId: 'b' },
          explanation: [{ type: 'text', text: 'Vì 1+1=2' }],
        },
        {
          slotId: 's-multi',
          earned: 0,
          question: {
            slotId: 's-multi',
            sectionId: 'math',
            ordinal: 2,
            content: [{ type: 'text', text: 'Số chẵn?' }],
            interaction: { type: 'MULTIPLE_CHOICE', options: [{ id: 'a', content: [] }, { id: 'b', content: [] }, { id: 'c', content: [] }], minSelections: 1, maxSelections: 3 },
          },
          response: { type: 'MULTIPLE_CHOICE', optionIds: ['a'] },
          correctAnswer: { type: 'MULTIPLE_CHOICE', optionIds: ['a', 'c'] },
          explanation: null,
        },
        {
          slotId: 's-tf',
          earned: 1,
          question: {
            slotId: 's-tf',
            sectionId: 'math',
            ordinal: 3,
            content: [{ type: 'text', text: 'Đúng sai' }],
            interaction: { type: 'TRUE_FALSE_GROUP', statements: [{ id: 'st1', text: 'M1' }, { id: 'st2', text: 'M2' }] },
          },
          response: { type: 'TRUE_FALSE_GROUP', values: { st1: true, st2: false } },
          correctAnswer: { type: 'TRUE_FALSE_GROUP', values: { st1: true, st2: false } },
          explanation: [{ type: 'text', text: 'Giải thích TF' }],
        },
        {
          slotId: 's-num',
          earned: 0,
          question: {
            slotId: 's-num',
            sectionId: 'math',
            ordinal: 4,
            content: [{ type: 'text', text: 'Điền số' }],
            interaction: { type: 'NUMERIC_RESPONSE', label: 'Đáp án' },
          },
          response: { type: 'NUMERIC_RESPONSE', value: '12' },
          correctAnswer: { type: 'NUMERIC_RESPONSE', value: '12,5' },
          explanation: [{ type: 'text', text: 'Đáp án là 12,5' }],
        },
        {
          slotId: 's-cloze',
          earned: 1,
          question: {
            slotId: 's-cloze',
            sectionId: 'reading',
            ordinal: 41,
            stimulus: { content: [{ type: 'text', text: 'Đoạn văn' }] },
            content: [{ type: 'text', text: 'Điền từ' }],
            interaction: { type: 'CLOZE', fields: [{ id: 'tu', label: 'Từ' }], maxLength: 30 },
          },
          response: { type: 'CLOZE', values: { tu: 'sông' } },
          correctAnswer: { type: 'CLOZE', acceptedValues: { tu: ['sông', 'Sông'] } },
          explanation: [{ type: 'text', text: 'Từ đúng là sông' }],
        },
        {
          slotId: 's-match',
          earned: 0,
          question: {
            slotId: 's-match',
            sectionId: 'science',
            ordinal: 61,
            content: [{ type: 'text', text: 'Ghép nối' }],
            interaction: { type: 'MATCHING', rows: [{ id: 'a', label: 'A' }], targets: [{ id: 'm1', label: 'M1', maxUses: 1 }] },
          },
          response: null,
          correctAnswer: { type: 'MATCHING', answers: { a: 'm1' } },
          explanation: [{ type: 'text', text: 'Ghép A với M1' }],
        },
      ],
    }

    const normalized = normalizeSimulationReview(result)
    assert.equal(normalized.slots.length, 6)
    assert.equal(normalized.answers.length, 5)
    assert.equal(normalized.review.length, 6)

    assert.equal(normalized.slots[4].sectionId, 'reading')
    assert.equal(normalized.slots[4].stimulus?.content?.[0]?.text, 'Đoạn văn')

    assert.equal(normalized.review[0].correctOptionId, 'b')
    assert.deepEqual(normalized.review[1].correctOptionIds, ['a', 'c'])
    assert.deepEqual(normalized.review[2].correctStatementValues, [{ statementId: 'st1', value: true }, { statementId: 'st2', value: false }])
    assert.deepEqual(normalized.review[2].statementValues, [{ statementId: 'st1', value: true }, { statementId: 'st2', value: false }])
    assert.equal(normalized.review[3].correctNumericValue, '12,5')
    assert.equal(normalized.review[3].numericResponseValue, '12')
    assert.deepEqual(normalized.review[4].clozeAcceptedValues, { tu: ['sông', 'Sông'] })
    assert.deepEqual(normalized.review[4].clozeResponseValues, { tu: 'sông' })
    assert.deepEqual(normalized.review[5].correctMatchingAnswers, { a: 'm1' })
    assert.equal(normalized.review[5].matchingAssignments, undefined)
  })

  it('handles missing or empty items gracefully', () => {
    const empty = normalizeSimulationReview({ correctCount: 0, totalCount: 100, sections: [] })
    assert.deepEqual(empty, { slots: [], answers: [], review: [] })
  })
})

describe('browser-local practice history', () => {
  let server, readPracticeHistory, recordPracticeHistory, clearPracticeHistory
  before(async () => {
    server = await createServer({
      root: fileURLToPath(new URL('..', import.meta.url)),
      appType: 'custom',
      server: { middlewareMode: true },
      logLevel: 'silent',
    })
    ;({ readPracticeHistory, recordPracticeHistory, clearPracticeHistory } = await server.ssrLoadModule('/src/attempt/history.ts'))
  })
  after(() => server?.close())

  it('deduplicates by attemptId, caps at 50 entries, and clears cleanly', () => {
    const data = new Map()
    const storage = {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => { data.set(k, v) },
      removeItem: (k) => { data.delete(k) },
    }
    recordPracticeHistory({ id: 'a1', at: '2026-12-10T01:00:00Z', mode: 'practice', title: 'Toán', correctCount: 30, totalCount: 40 }, storage)
    recordPracticeHistory({ id: 'a1', at: '2026-12-10T01:05:00Z', mode: 'practice', title: 'Toán', correctCount: 31, totalCount: 40 }, storage)
    assert.equal(readPracticeHistory(storage).length, 1)
    assert.equal(readPracticeHistory(storage)[0].correctCount, 31)

    for (let i = 0; i < 60; i += 1) {
      recordPracticeHistory({ id: `x-${i}`, at: '2026-12-10T02:00:00Z', mode: 'simulation', title: 'Full', correctCount: i, totalCount: 100 }, storage)
    }
    assert.equal(readPracticeHistory(storage).length, 50)
    clearPracticeHistory(storage)
    assert.deepEqual(readPracticeHistory(storage), [])
  })
})
