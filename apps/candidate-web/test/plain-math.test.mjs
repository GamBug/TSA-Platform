import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// Readable plain text for native select options and accessible names, and KaTeX rendering in interaction labels and
// matching review lines.
describe('plain math text and interaction formula rendering', () => {
  let server, plainMathText, texToPlainText, plainText, MatchingControl, NumericControl, ClozeControl, TrueFalseControl, ResultView
  before(async () => {
    server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom',
      server: { middlewareMode: true }, logLevel: 'silent' })
    ;({ plainMathText, texToPlainText } = await server.ssrLoadModule('/src/content/plain-math.ts'))
    ;({ plainText } = await server.ssrLoadModule('/src/content/ContentBlocks.tsx'))
    ;({ MatchingControl, NumericControl, ClozeControl, TrueFalseControl } = await server.ssrLoadModule('/src/attempt/Interactions.tsx'))
    ;({ ResultView } = await server.ssrLoadModule('/src/screens/ResultView.tsx'))
  })
  after(() => server?.close())

  const render = (component, props) => renderToStaticMarkup(React.createElement(component, props))
  const attrsOf = (html, name) => [...html.matchAll(new RegExp(`${name}="([^"]*)"`, 'g'))].map((m) => m[1])
  const decode = (text) => text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

  it('converts TeX formulas into readable Unicode text without dollar signs or backslash commands', () => {
    const cases = [
      ['$2\\sqrt3$', '2√3'],
      ['$6\\sqrt3$', '6√3'],
      ['$y=\\sin x+\\sqrt3\\cos x$', 'y=sin x+√3 cos x'],
      ['$y=\\sqrt3\\sin x+\\cos x$', 'y=√3 sin x+cos x'],
      ['Đồ thị $C_1$', 'Đồ thị C₁'],
      ['$45\\pi\\mathrm{m}^3$', '45π m³'],
      ['$10\\sqrt5$', '10√5'],
      ['$\\sqrt5$', '√5'],
      ['$-\\frac12$', '-1/2'],
      ['$\\frac12$', '1/2'],
      ['$\\frac{x+1}{x-2}$', '(x+1)/(x-2)'],
      ['$\\frac{\\sqrt{3}}{2}$', '√3/2'],
      ['$\\sqrt[3]{8}$', '³√8'],
      ['$\\vec u=(2;-2;1)$', 'vectơ u=(2;-2;1)'],
      ['$\\vec{AB}$', 'vectơ AB'],
      ['$\\widehat{BAC}=60^\\circ$', 'góc BAC=60°'],
      ['$\\log_2 x$', 'log₂ x'],
      ['$\\sin^2 x+\\cos^2 x=1$', 'sin² x+cos² x=1'],
      ['Tốc độ $4{,}5\\text{ m/s}$', 'Tốc độ 4,5 m/s'],
      ['$\\text{H}_2\\text{O}$ và $\\mathrm{SO}_4^{2-}$', 'H₂O và SO₄²⁻'],
      ['$\\alpha \\le \\beta \\ne \\gamma, x \\in \\mathbb{R}$', 'α ≤ β ≠ γ, x ∈ R'],
      ['\\italic{Nguồn trích dẫn}', 'Nguồn trích dẫn'],
    ]
    for (const [input, expected] of cases) {
      const actual = plainMathText(input)
      assert.equal(actual, expected, input)
      assert.doesNotMatch(actual, /\$|\\[A-Za-z]/, input)
    }

    // Unknown commands and unclosed delimiters never leave a raw `$` or `\cmd` or loop.
    for (const tricky of ['$\\unknownCmd{x}$', '$\\frac{1', '$x^2', 'Giá trị \\alpha + $1']) {
      const actual = plainMathText(tricky)
      assert.doesNotMatch(actual, /\$|\\[A-Za-z]/, tricky)
    }
    assert.equal(texToPlainText('A \\setminus B'), 'A ∖ B')
  })

  it('keeps different formulas different and never spells out command names', () => {
    const cases = [
      ['$\\frac{1}{2}a$', '(1/2)a'],
      ['$\\frac{1}{2a}$', '1/(2a)'],
      ['$\\frac{ab}{cd}$', 'ab/(cd)'],
      ['$2\\frac{1}{3}$', '2(1/3)'],
      ['$\\frac12\\pi$', '(1/2)π'],
      ['$\\frac12\\,x^2$', '(1/2) x²'],
      ['$\\left(\\frac12\\right)^2$', '(1/2)²'],
      ['$\\frac{a}{x^2}+1$', 'a/x²+1'],
      ['$\\bar z$', 'z̅'],
      ['$\\overline{AB}$', 'A̅B̅'],
      ['$\\underline{a}$', 'a̲'],
      ['$\\lvert x\\rvert$', '|x|'],
      ['$\\mid x\\mid$', '| x |'],
      ['$\\|u\\|$', '‖u‖'],
      ['$\\langle a\\rangle$', '⟨a⟩'],
      ['$x\\quad y\\qquad z$', 'x y z'],
      ['$\\binom{n}{k}$', 'tổ hợp chập k của n'],
      ['$\\begin{cases}x=1\\\\y=2\\end{cases}$', '{x=1; y=2}'],
      ['$\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$', '(1 2; 3 4)'],
      ['$\\begin{array}{cc}1&2\\end{array}$', '1 2'],
      ['$\\overset{\\frown}{AB}$', 'cung AB'],
      ['$\\overset{a}{b}$', 'b^a'],
      ['$\\ce{H2O}$', 'H2O'],
      ['$x\\not=0$', 'x≠0'],
      ['$x\\not\\in A$', 'x∉ A'],
    ]
    for (const [input, expected] of cases) assert.equal(plainMathText(input), expected, input)
    // An unclosed environment still ends, without a raw command.
    assert.doesNotMatch(plainMathText('$\\begin{cases}x=1$'), /\\|begin|cases/)
  })

  it('renders matching rows, cards, drop targets and readable select options and accessible names', () => {
    const slot = {
      slotId: 'slot-1',
      ordinal: 1,
      content: [{ type: 'text', text: 'Ghép nối' }],
      interaction: {
        type: 'MATCHING',
        rows: [
          { id: 'r1', label: '$y=\\sin x+\\sqrt3\\cos x$' },
          { id: 'r2', label: '$y=\\sqrt3\\sin x+\\cos x$' },
        ],
        targets: [
          { id: 't1', label: 'Đồ thị $C_1$', maxUses: 1 },
          { id: 't2', label: '$-\\frac12$', maxUses: 1 },
        ],
      },
    }
    const saved = { slotId: 'slot-1', type: 'MATCHING', assignments: { r1: 't1', r2: null }, revision: 1 }
    const html = render(MatchingControl, { slot, saved, disabled: false, attemptId: 'a1', apiVersion: 'v4', onSave: async () => true })

    // 2 row labels + 1 filled drop button + 2 cards = 5 rendered formulas; no raw $ or \cmd in markup.
    assert.equal((html.match(/content-math/g) ?? []).length, 5)
    assert.doesNotMatch(html, /\$|\\[A-Za-z]/)

    const options = [...html.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => decode(m[1]))
    // 2 rows × (1 placeholder + 2 target options) = 6 options
    assert.deepEqual(options, ['—', 'Đồ thị C₁', '-1/2', '—', 'Đồ thị C₁', '-1/2'])

    const ariaLabels = attrsOf(html, 'aria-label').map(decode)
    assert.ok(ariaLabels.includes('Đồ thị C₁, còn 0'))
    assert.ok(ariaLabels.includes('-1/2, còn 1'))
    assert.ok(ariaLabels.includes('Chọn mục ghép cho dòng 1: y=sin x+√3 cos x'))
    assert.ok(ariaLabels.includes('Bỏ ghép “Đồ thị C₁” khỏi dòng 1'))
    for (const label of ariaLabels) assert.doesNotMatch(label, /\$|\\[A-Za-z]/, label)
  })

  it('renders TeX in numeric, cloze and true/false interaction labels with readable accessible names', () => {
    const numeric = render(NumericControl, {
      slot: { slotId: 's-num', ordinal: 1, content: [], interaction: { type: 'NUMERIC_RESPONSE', label: 'Giá trị $x^2+\\frac12$' } },
      saved: undefined, disabled: false, attemptId: 'a1', apiVersion: 'v4', onSave: async () => true,
    })
    assert.equal((numeric.match(/content-math/g) ?? []).length, 1)
    assert.doesNotMatch(numeric, /\$|\\[A-Za-z]/)
    assert.deepEqual(attrsOf(numeric, 'aria-label').map(decode), ['Giá trị x²+1/2'])

    const cloze = render(ClozeControl, {
      slot: { slotId: 's-clz', ordinal: 1, content: [], interaction: { type: 'CLOZE', fields: [{ id: 'f1', label: 'Hệ số $\\alpha_1$' }], maxLength: 20 } },
      saved: undefined, disabled: false, attemptId: 'a1', apiVersion: 'v4', onSave: async () => true,
    })
    assert.equal((cloze.match(/content-math/g) ?? []).length, 1)
    assert.doesNotMatch(cloze, /\$|\\[A-Za-z]/)
    assert.deepEqual(attrsOf(cloze, 'aria-label').map(decode), ['(1) Hệ số α₁'])

    const tf = render(TrueFalseControl, {
      slot: {
        slotId: 's-tf', ordinal: 1, content: [],
        interaction: {
          type: 'TRUE_FALSE_GROUP',
          statements: [
            { id: 'st1', content: [{ type: 'text', text: 'Giá trị $\\frac12$' }] },
            { id: 'st2', text: 'Vectơ $\\vec u$' },
          ],
        },
      },
      saved: undefined, disabled: false, attemptId: 'a1', apiVersion: 'v4', onSave: async () => true,
    })
    const tfLabels = attrsOf(tf, 'aria-label').map(decode)
    assert.deepEqual(tfLabels, ['Mệnh đề 1: Giá trị 1/2', 'Mệnh đề 2: Vectơ vectơ u'])
    assert.equal(plainText([{ type: 'math', tex: 'x^2+\\frac14' }]), 'x²+1/4')
  })

  it('renders TeX target labels on the matching review summary', () => {
    const slot = {
      slotId: 'slot-1', ordinal: 1, content: [{ type: 'text', text: 'Ghép nối' }],
      interaction: {
        type: 'MATCHING',
        rows: [{ id: 'r1', label: '$y=\\sin x$' }],
        targets: [{ id: 't1', label: 'Đồ thị $C_1$', maxUses: 1 }, { id: 't2', label: '$-\\frac12$', maxUses: 1 }],
      },
    }
    const attempt = {
      attemptId: 'a1', formId: 'f1', domain: 'MATH', state: 'GRADED', practiceProfile: null,
      serverNow: '2026-12-08T00:00:00.000Z', startedAt: null, deadlineAt: null, closedAt: null, closureReason: null,
      gradingStatus: 'GRADED', questionCount: 1, durationSeconds: 600, slots: [slot],
      answers: [{ slotId: 'slot-1', type: 'MATCHING', assignments: { r1: 't2' }, revision: 1 }],
      answeredCount: 1, result: { label: '0/1', correctCount: 0, totalCount: 1, percentage: 0 },
    }
    const review = [{ slotId: 'slot-1', ordinal: 1, type: 'MATCHING', earned: 0,
      matchingAssignments: { r1: 't2' }, correctMatchingAnswers: { r1: 't1' }, explanation: null }]
    const html = render(ResultView, { attempt, apiVersion: 'v4', review, onOpenReview: () => {}, onExit: () => {}, message: null })
    assert.equal((html.match(/content-math/g) ?? []).length, 3, 'the row label, the student answer and the answer key all render math')
    assert.doesNotMatch(html, /\$|\\[A-Za-z]/)
  })
})
