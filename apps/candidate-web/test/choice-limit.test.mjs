import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

describe('multiple-choice selection limit', () => {
  let server
  let mod

  before(async () => {
    server = await createServer({
      root: fileURLToPath(new URL('..', import.meta.url)),
      appType: 'custom',
      server: { middlewareMode: true },
      logLevel: 'silent',
    })
    mod = await server.ssrLoadModule('/src/attempt/Interactions.tsx')
  })

  after(async () => {
    await server?.close()
  })

  const slot = (minSelections, maxSelections) => ({
    slotId: 's9',
    interaction: {
      type: 'MULTIPLE_CHOICE',
      minSelections,
      maxSelections,
      options: ['A', 'B', 'C', 'D', 'E'].map((id) => ({ id, content: [{ type: 'text', text: `Phương án ${id}` }] })),
    },
  })

  it('describes exact, ranged and open limits in Vietnamese with the current count', () => {
    assert.equal(mod.choiceSelectionHint(2, 2, 5, 1), 'Chọn đúng 2 phương án · đã chọn 1/2')
    assert.equal(mod.choiceSelectionHint(1, 3, 5, 0), 'Chọn từ 1 đến 3 phương án · đã chọn 0/3')
    assert.equal(mod.choiceSelectionHint(1, 4, 4, 2), 'Chọn ít nhất 1 phương án · đã chọn 2/4')
  })

  it('refuses a selection beyond the limit and still allows removing or swapping after a removal', () => {
    assert.equal(mod.nextChoiceSelection(['A', 'C'], 'B', true, 2), null)
    assert.deepEqual(mod.nextChoiceSelection(['A', 'C'], 'A', false, 2), ['C'])
    assert.deepEqual(mod.nextChoiceSelection(['C'], 'B', true, 2), ['C', 'B'])
    assert.deepEqual(mod.nextChoiceSelection(['A'], 'A', true, 2), ['A'])
  })

  it('shows the visible hint and keeps options at the limit focusable instead of disabled', () => {
    const html = renderToStaticMarkup(React.createElement(mod.ChoiceControl, {
      slot: slot(2, 2),
      saved: { type: 'MULTIPLE_CHOICE', optionIds: ['A', 'C'] },
      disabled: false,
      attemptId: 'a1',
      apiVersion: 'v4',
      onSave: async () => true,
    }))
    assert.match(html, /data-testid="choice-hint"[^>]*>Chọn đúng 2 phương án · đã chọn 2\/2</)
    assert.match(html, /aria-describedby="choice-hint-s9"/)
    const optionB = html.match(/<input[^>]*data-testid="option-B"[^>]*>/)[0]
    assert.doesNotMatch(optionB, /\sdisabled=""/)
    assert.match(optionB, /aria-disabled="true"/)
    assert.match(html, /role="status"/)
  })

  it('renders no count hint for single-choice questions', () => {
    const html = renderToStaticMarkup(React.createElement(mod.ChoiceControl, {
      slot: { slotId: 's1', interaction: { type: 'SINGLE_CHOICE', options: [{ id: 'A', content: [] }, { id: 'B', content: [] }] } },
      saved: undefined,
      disabled: false,
      attemptId: 'a1',
      apiVersion: 'v4',
      onSave: async () => true,
    }))
    assert.doesNotMatch(html, /choice-hint/)
  })
})
