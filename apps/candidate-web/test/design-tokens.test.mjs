import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'

const src = new URL('../src/', import.meta.url)
const css = await readFile(new URL('index.css', src), 'utf8')

async function sourceFiles(dir = src) {
  const files = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir)
    if (entry.isDirectory()) files.push(...await sourceFiles(url))
    else if (/\.tsx?$/.test(entry.name)) files.push(url)
  }
  return files
}

const hex = (name) => {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))
  assert.ok(match, `--${name} is a hex colour`)
  return match[1]
}
const luminance = (value) => {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(value.slice(index, index + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

describe('design tokens', () => {
  it('defines the semantic roles the screens use', () => {
    for (const name of ['surface-page', 'surface-sheet', 'surface-raised', 'text', 'text-secondary', 'border', 'border-control',
      'action-primary', 'selection', 'focus', 'correct', 'wrong', 'flag', 'warning', 'danger']) {
      assert.match(css, new RegExp(`--${name}:`), name)
    }
  })

  it('gives control edges at least 3:1 against the sheet and the page (WCAG 1.4.11)', () => {
    for (const surface of ['paper-sheet', 'paper-bg']) assert.ok(contrast(hex('border-control'), hex(surface)) >= 3, surface)
    assert.ok(contrast(hex('student-ink'), hex('paper-sheet')) >= 4.5, 'student ink text')
  })

  it('keeps every text at 12 px or more, and student pages at 13 px or more', async () => {
    const studentOnly = /\/(screens\/(Attempt|Simulation|Home|Catalog|FullTestGate|About|Login)Screen|screens\/ResultView|screens\/FullTestGate|attempt\/|components\/(FeedbackWidgets|TimerChip|MagicCards)|ui\/SupportContact)/
    for (const url of await sourceFiles()) {
      const text = await readFile(url, 'utf8')
      assert.doesNotMatch(text, /text-\[(?:[0-9]|1[01])px\]/, url.pathname)
      if (studentOnly.test(url.pathname)) assert.doesNotMatch(text, /\btext-xs\b/, url.pathname)
    }
  })

  it('never shows the student\'s selection in red', async () => {
    const text = await readFile(new URL('attempt/Interactions.tsx', src), 'utf8')
    assert.doesNotMatch(text, /(bg|border)-pen-red/)
  })

  it('loops an animation only on hover, focus or while something loads', () => {
    for (const line of css.split('\n').filter((item) => /animation:[^;]*infinite/.test(item))) {
      assert.match(line, /:hover|:focus|data-state='opening'|loading|pixel-cat/, line.trim())
    }
  })
})
