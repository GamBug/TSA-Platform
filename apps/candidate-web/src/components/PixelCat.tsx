import { useEffect, useState } from 'react'
import catFrames from './pixel-cat-frames.json'

export type PixelCatAnimation = 'walk' | 'sleep' | 'study'

type Run = { x: number; y: number; width: number; fill: string }

/** How long each frame shows: a brisk walk, a slow pencil, slower breathing in sleep. */
const FRAME_MS: Record<PixelCatAnimation, number> = { walk: 170, study: 340, sleep: 800 }
const PALETTE = catFrames.palette as Record<string, string | null>
const runsByAnimation = new Map<PixelCatAnimation, Run[][]>()

/** Each frame as horizontal runs of one colour, so a frame is a few dozen rectangles instead of 640 pixels. */
function framesOf(animation: PixelCatAnimation): Run[][] {
  const cached = runsByAnimation.get(animation)
  if (cached) return cached
  const frames = (catFrames.animations[animation] as string[][]).map((rows) => rows.flatMap((row, y) => {
    const runs: Run[] = []
    for (let x = 0; x < row.length;) {
      let end = x + 1
      while (end < row.length && row[end] === row[x]) end += 1
      const fill = PALETTE[row[x]]
      if (fill) runs.push({ x, y, width: end - x, fill })
      x = end
    }
    return runs
  }))
  runsByAnimation.set(animation, frames)
  return frames
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(REDUCED_MOTION)
    const change = () => setReduced(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return reduced
}

/**
 * The pixel cat that keeps a student company while they wait: walking while a page or a test loads, studying while a
 * test is prepared or graded, asleep in the waiting room. Decorative only; the caller's status text says what happens.
 * With reduced motion it shows one still frame.
 */
export function PixelCat({ animation = 'walk', caption, size = 96, className = '', still = false }: {
  animation?: PixelCatAnimation
  caption?: string
  still?: boolean
  size?: number
  className?: string
}) {
  const frames = framesOf(animation)
  const reduced = usePrefersReducedMotion() || still
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    setFrame(0)
    if (reduced || frames.length < 2) return
    const timer = setInterval(() => setFrame((current) => (current + 1) % frames.length), FRAME_MS[animation])
    return () => clearInterval(timer)
  }, [animation, frames.length, reduced])
  const { width, height } = catFrames.size
  const art = (
    <svg viewBox={`0 0 ${width} ${height}`} width={size} height={Math.round((size * height) / width)} shapeRendering="crispEdges"
      aria-hidden="true" focusable="false" className="block shrink-0" data-testid="pixel-cat" data-animation={animation}>
      {frames[frame % frames.length].map((run) => <rect key={`${run.x}-${run.y}`} x={run.x} y={run.y} width={run.width} height={1} fill={run.fill} />)}
    </svg>
  )
  if (!caption) return <span className={`inline-block ${className}`}>{art}</span>
  return (
    <figure className={`m-0 flex flex-col items-center gap-2 ${className}`}>
      {art}
      <figcaption className="text-[13px] text-ink-secondary text-center">{caption}</figcaption>
    </figure>
  )
}
