import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const frames = JSON.parse(readFileSync(new URL('../src/components/pixel-cat-frames.json', import.meta.url), 'utf8'))
const waitingRoom = readFileSync(new URL('../../../infra/server/waiting-room.html', import.meta.url), 'utf8')
const component = readFileSync(new URL('../src/components/PixelCat.tsx', import.meta.url), 'utf8')

test('every pixel-cat frame fills the 32 by 20 grid with palette symbols only', () => {
  const { width, height } = frames.size
  assert.deepEqual(Object.keys(frames.animations).sort(), ['sleep', 'study', 'walk'])
  for (const [name, animation] of Object.entries(frames.animations)) {
    assert.ok(animation.length >= 2, `${name} has at least two frames`)
    for (const rows of animation) {
      assert.equal(rows.length, height, `${name} frame height`)
      for (const row of rows) {
        assert.equal(row.length, width, `${name} row width`)
        for (const symbol of row) assert.ok(symbol in frames.palette, `${name} uses unknown symbol ${symbol}`)
      }
    }
  }
  assert.equal(frames.palette['.'], null, 'the background stays transparent')
})

test('the waiting room draws the same sleeping cat, still under reduced motion', () => {
  const data = waitingRoom.match(/var F=(\[[^\]]*\]),P=(\{[^}]*\})/)
  assert.ok(data, 'the waiting room holds the frames and the palette')
  const decode = (encoded) => encoded.split('/').map((row) => row.replace(/(\d*)(\D)/g, (match, count, symbol) => symbol.repeat(Number(count) || 1)).padEnd(frames.size.width, '.'))
  assert.deepEqual(JSON.parse(data[1]).map(decode), frames.animations.sleep, 'run-length frames match the shared sleep frames')
  const palette = Object.fromEntries(Object.entries(frames.palette).filter(([, colour]) => colour))
  assert.deepEqual(JSON.parse(data[2]), palette)
  assert.match(waitingRoom, /prefers-reduced-motion: reduce/)
  assert.match(waitingRoom, /<canvas id="cat"[^>]*aria-hidden="true"/)
})

test('the component shows one still frame under reduced motion and hides the art from screen readers', () => {
  assert.match(component, /prefers-reduced-motion: reduce/)
  assert.match(component, /if \(reduced \|\| frames\.length < 2\) return/)
  assert.match(component, /aria-hidden="true"/)
})
