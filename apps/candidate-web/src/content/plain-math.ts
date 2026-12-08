// Readable plain-text fallback for formulas where native DOM controls (select options, aria-label) cannot render KaTeX.

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ',
}

const SUBSCRIPTS: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', i: 'ᵢ', j: 'ⱼ', n: 'ₙ',
}

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ', Theta: 'Θ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', Lambda: 'Λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', Pi: 'Π', rho: 'ρ',
  sigma: 'σ', Sigma: 'Σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', Phi: 'Φ',
  chi: 'χ', psi: 'ψ', Psi: 'Ψ', omega: 'ω', Omega: 'Ω',
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', ast: '*', star: '*',
  le: '≤', leq: '≤', leqs: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqs: '≥', geqslant: '≥',
  ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝',
  infty: '∞', circ: '°', degree: '°', prime: "'", partial: '∂', nabla: '∇',
  to: '→', rightarrow: '→', longrightarrow: '→', leftarrow: '←', leftrightarrow: '↔',
  Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔', mapsto: '↦',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
  cup: '∪', cap: '∩', setminus: '∖', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃',
  neg: '¬', land: '∧', lor: '∨', angle: '∠', measuredangle: '∡', perp: '⊥', parallel: '∥',
  triangle: '△', square: '□', cdots: '…', ldots: '…', dots: '…', sum: '∑', prod: '∏', int: '∫',
  vert: '|', lvert: '|', rvert: '|', mid: ' | ', Vert: '‖', lVert: '‖', rVert: '‖',
  langle: '⟨', rangle: '⟩', lbrace: '{', rbrace: '}', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
  quad: ' ', qquad: ' ',
  left: '', right: '', bigl: '', bigr: '', Bigl: '', Bigr: '', displaystyle: '', limits: '',
}

const FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'ln', 'log', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'gcd',
])

const TEXT_WRAPPERS = new Set([
  'text', 'textrm', 'textbf', 'mathrm', 'mathbf', 'mathit', 'mathcal', 'mathbb', 'operatorname', 'italic', 'ce',
])

const OPENING_BRACKETS = new Set(['lvert', 'lVert', 'langle', 'lbrace', 'lfloor', 'lceil'])

// Brackets drawn around a matrix or system; other environments (aligned, array) get none.
const ENVIRONMENT_BRACKETS: Record<string, [string, string]> = {
  cases: ['{', '}'], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'],
}

// What multiplies a fraction written directly before it, so the fraction needs its own parentheses.
const IMPLICIT_FACTOR = /^(?:[A-Za-z0-9({^]|\\(?:alpha|beta|gamma|delta|Delta|theta|lambda|mu|pi|rho|sigma|phi|varphi|omega|Omega|sqrt|[dt]?frac|vec|mathrm|sin|cos|tan|cot|ln|log)(?![A-Za-z]))/
const SPACING_AHEAD = /^(?:\s|\\[,;:!]|\\q?quad(?![A-Za-z]))+/
// A denominator that reads as one thing without parentheses: a number, a letter with its scripts, or a simple root.
const SINGLE_TERM = /^(?:\d+(?:[.,]\d+)?|[³⁴]?√(?:\d+|\p{L})|\p{L}[⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ₀₁₂₃₄₅₆₇₈₉']*)°?$/u

const SINGLE_CHAR_ESCAPES: Record<string, string> = {
  '\\': ' ', ',': ' ', ';': ' ', ':': ' ', ' ': ' ', '!': '',
  '{': '{', '}': '}', '|': '‖', '%': '%', '&': '&', '#': '#', _: '_', $: '',
}

function readArg(source: string, start: number): { value: string; next: number } {
  let index = start
  while (index < source.length && /\s/.test(source[index])) index += 1
  if (index >= source.length) return { value: '', next: index }
  if (source[index] === '{') {
    let depth = 1
    let cursor = index + 1
    while (cursor < source.length && depth > 0) {
      if (source[cursor] === '\\' && cursor + 1 < source.length) { cursor += 2; continue }
      if (source[cursor] === '{') depth += 1
      else if (source[cursor] === '}') depth -= 1
      cursor += 1
    }
    const end = depth === 0 ? cursor - 1 : cursor
    return { value: source.slice(index + 1, end), next: cursor }
  }
  if (source[index] === '\\') {
    const command = /^\\[A-Za-z]+/.exec(source.slice(index))
    if (command) return { value: command[0], next: index + command[0].length }
    return { value: source.slice(index, index + 2), next: Math.min(source.length, index + 2) }
  }
  return { value: source[index], next: index + 1 }
}

function mapScript(value: string, table: Record<string, string>): string | null {
  let mapped = ''
  for (const ch of value) {
    if (!table[ch]) return null
    mapped += table[ch]
  }
  return mapped || null
}

function needsParens(expr: string): boolean {
  if (expr.length <= 1) return false
  if (expr.startsWith('(') && expr.endsWith(')')) {
    let depth = 0
    for (let i = 0; i < expr.length; i += 1) {
      if (expr[i] === '(') depth += 1
      else if (expr[i] === ')') depth -= 1
      if (depth === 0 && i < expr.length - 1) return true
    }
    return false
  }
  let depth = 0
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i]
    if (ch === '(') depth += 1
    else if (ch === ')') depth -= 1
    else if (depth === 0 && (ch === ' ' || ch === '+' || ch === '/' || ch === '*' || (ch === '-' && i > 0))) {
      return true
    }
  }
  return false
}

const wrapExpr = (expr: string) => (needsParens(expr) ? `(${expr})` : expr)
const wrapDenominator = (expr: string) => (SINGLE_TERM.test(expr) || /^\([^()]*\)$/.test(expr) ? expr : `(${expr})`)
const combine = (text: string, mark: string) => Array.from(text, (ch) => (ch === ' ' ? ch : ch + mark)).join('')
const needsSpaceBeforeWord = (out: string) => /[\p{L}\p{N})√]$/u.test(out)

/** Convert a TeX math expression (without surrounding `$`) to readable Unicode plain text. Pure. */
export function texToPlainText(tex: string): string {
  let out = ''
  let index = 0
  while (index < tex.length) {
    if (tex.startsWith('{,}', index)) { out += ','; index += 3; continue }
    const ch = tex[index]
    if (ch === '$') { index += 1; continue }
    if (ch === '~' || ch === '&') { out += ' '; index += 1; continue }
    if (ch === '{') {
      const arg = readArg(tex, index)
      out += texToPlainText(arg.value)
      index = arg.next
      continue
    }
    if (ch === '^' || ch === '_') {
      const arg = readArg(tex, index + 1)
      if (ch === '^' && (arg.value === '\\circ' || arg.value === 'circ')) {
        out += '°'; index = arg.next; continue
      }
      if (ch === '^' && (arg.value === '\\prime' || arg.value === "'")) {
        out += "'"; index = arg.next; continue
      }
      const converted = texToPlainText(arg.value).trim()
      if (converted) {
        const script = mapScript(converted, ch === '^' ? SUPERSCRIPTS : SUBSCRIPTS)
        out += script ?? (converted.length === 1 ? `${ch}${converted}` : `${ch}(${converted})`)
      }
      index = arg.next
      continue
    }
    if (ch === '\\') {
      const nextChar = tex[index + 1]
      if (nextChar !== undefined && nextChar in SINGLE_CHAR_ESCAPES) {
        out += SINGLE_CHAR_ESCAPES[nextChar]
        index += 2
        continue
      }
      const commandMatch = /^\\([A-Za-z]+)/.exec(tex.slice(index))
      if (!commandMatch) { index += 1; continue }
      const cmd = commandMatch[1]
      const after = index + 1 + cmd.length
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const num = readArg(tex, after)
        const den = readArg(tex, num.next)
        const n = texToPlainText(num.value).trim()
        const d = texToPlainText(den.value).trim()
        const fraction = d ? `${wrapExpr(n)}/${wrapDenominator(d)}` : n
        const touchesFactor = /[\p{L}\p{N})]$/u.test(out) || IMPLICIT_FACTOR.test(tex.slice(den.next).replace(SPACING_AHEAD, ''))
        out += d && touchesFactor ? `(${fraction})` : fraction
        index = den.next
        continue
      }
      if (cmd === 'sqrt') {
        let cursor = after
        while (cursor < tex.length && /\s/.test(tex[cursor])) cursor += 1
        let rootPrefix = ''
        if (tex[cursor] === '[') {
          const close = tex.indexOf(']', cursor + 1)
          if (close !== -1) {
            const root = texToPlainText(tex.slice(cursor + 1, close)).trim()
            if (root) rootPrefix = mapScript(root, SUPERSCRIPTS) ?? `${root}-`
            cursor = close + 1
          }
        }
        const arg = readArg(tex, cursor)
        const body = texToPlainText(arg.value).trim()
        out += body ? `${rootPrefix}√${body.length > 1 && !/^\(.*\)$/.test(body) ? `(${body})` : body}` : `${rootPrefix}√`
        index = arg.next
        continue
      }
      if (cmd === 'vec' || cmd === 'overrightarrow') {
        const arg = readArg(tex, after)
        const body = texToPlainText(arg.value).trim()
        if (needsSpaceBeforeWord(out)) out += ' '
        out += body ? `vectơ ${body}` : 'vectơ'
        if (arg.next < tex.length && /[A-Za-z0-9\\]/.test(tex[arg.next])) out += ' '
        index = arg.next
        continue
      }
      if (cmd === 'widehat' || cmd === 'hat') {
        const arg = readArg(tex, after)
        const body = texToPlainText(arg.value).trim()
        if (needsSpaceBeforeWord(out)) out += ' '
        out += body ? `góc ${body}` : 'góc'
        index = arg.next
        continue
      }
      if (cmd === 'overline' || cmd === 'bar' || cmd === 'underline') {
        const arg = readArg(tex, after)
        out += combine(texToPlainText(arg.value).trim(), cmd === 'underline' ? '\u0332' : '\u0305')
        index = arg.next
        continue
      }
      if (cmd === 'binom' || cmd === 'dbinom' || cmd === 'tbinom') {
        const top = readArg(tex, after)
        const bottom = readArg(tex, top.next)
        if (needsSpaceBeforeWord(out)) out += ' '
        out += `tổ hợp chập ${texToPlainText(bottom.value)} của ${texToPlainText(top.value)}`
        index = bottom.next
        continue
      }
      if (cmd === 'overset' || cmd === 'underset' || cmd === 'stackrel') {
        const mark = readArg(tex, after)
        const base = readArg(tex, mark.next)
        const body = texToPlainText(base.value).trim()
        if (mark.value.trim() === '\\frown') {
          if (needsSpaceBeforeWord(out)) out += ' '
          out += `cung ${body}`
        } else {
          const note = texToPlainText(mark.value).trim()
          out += `${body}${cmd === 'underset' ? '_' : '^'}${note.length > 1 ? `(${note})` : note}`
        }
        index = base.next
        continue
      }
      if (cmd === 'begin') {
        const name = readArg(tex, after)
        const closing = `\\end{${name.value}}`
        const found = tex.indexOf(closing, name.next)
        const end = found === -1 ? tex.length : found
        // The array environment starts with its column layout, which is not content.
        const start = name.value === 'array' ? readArg(tex, name.next).next : name.next
        const rows = tex.slice(start, end).split('\\\\').map((row) => texToPlainText(row)).filter(Boolean)
        const [open, close] = ENVIRONMENT_BRACKETS[name.value] ?? ['', '']
        out += `${open}${rows.join('; ')}${close}`
        index = found === -1 ? tex.length : end + closing.length
        continue
      }
      if (cmd === 'end') { index = readArg(tex, after).next; continue }
      if (cmd === 'not') {
        const next = readArg(tex, after)
        const negated: Record<string, string> = { '=': '≠', '\\in': '∉' }
        if (negated[next.value]) { out += negated[next.value]; index = next.next; continue }
        out += 'không '
        index = after
        continue
      }
      if (TEXT_WRAPPERS.has(cmd)) {
        const arg = readArg(tex, after)
        const body = texToPlainText(arg.value)
        if (body && /^[\p{L}]/u.test(body) && /[0-9)\u0370-\u03FF]$/u.test(out)) out += ' '
        out += body
        index = arg.next
        continue
      }
      if (FUNCTIONS.has(cmd)) {
        if (needsSpaceBeforeWord(out)) out += ' '
        out += cmd
        if (after < tex.length && /[A-Za-z0-9\\]/.test(tex[after])) out += ' '
        index = after
        continue
      }
      if (cmd in SYMBOLS) {
        out += SYMBOLS[cmd]
        index = after
        // The space ending an opening bracket's command name is not part of the formula.
        if (OPENING_BRACKETS.has(cmd)) while (tex[index] === ' ') index += 1
        continue
      }
      out += cmd
      if (after < tex.length && /[A-Za-z0-9]/.test(tex[after])) out += ' '
      index = after
      continue
    }
    out += ch
    index += 1
  }
  return out.replace(/\s+/g, ' ').trim()
}

const INLINE_MARKUP = /\$(?=\S)([^$]+?)(?<=\S)\$|\\italic\{([^{}]+)\}/gu

/** Convert mixed Vietnamese text and inline `$...$` / `\italic{...}` markup into readable plain text. Pure. */
export function plainMathText(text: string): string {
  const source = String(text ?? '')
  const replaced = source.replace(INLINE_MARKUP, (_, math: string | undefined, italic: string | undefined) => {
    if (math !== undefined) return texToPlainText(math)
    return plainMathText(italic ?? '')
  })
  // If any stray `$` or TeX command remained outside balanced `$...$`, clean it so no raw markup leaks.
  return (/\$|\\[A-Za-z]/.test(replaced) ? texToPlainText(replaced) : replaced).replace(/\s+/g, ' ').trim()
}
