import React from 'react'
import { IconClock, IconLock } from './Icons'

interface TimerChipProps {
  remainingSeconds: number
  expired?: boolean
  compact?: boolean
  label?: string
}

export function formatClockMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

/**
 * The test clock. Calm while time is ample (ink on a quiet fill), amber with words under five minutes, red and locked
 * at zero; the state is said in words as well as colour.
 */
export function TimerChip({
  remainingSeconds,
  expired = false,
  compact = false,
  label,
}: TimerChipProps) {
  const isExpired = expired || remainingSeconds <= 0
  const isUnderFiveMinutes = !isExpired && remainingSeconds <= 5 * 60
  const box = 'inline-flex items-center gap-2 min-h-[44px] px-3 rounded-lg'

  if (isExpired) {
    return (
      <div role="status" aria-label="Hết thời gian làm phần thi" className={`${box} bg-danger-wash text-danger`}>
        <IconLock size={15} className="shrink-0" />
        <span className="text-sm font-semibold whitespace-nowrap">{label ? `${label} · Hết giờ` : 'Hết giờ'}</span>
        <span className="clock-figures text-base font-semibold">00:00</span>
      </div>
    )
  }

  if (isUnderFiveMinutes) {
    return (
      <div role="status" aria-label={`Sắp hết giờ: còn ${formatClockMMSS(remainingSeconds)}`} className={`${box} bg-ochre-wash text-ochre-text`}>
        <IconClock size={15} className="shrink-0" />
        <span className="text-sm font-semibold whitespace-nowrap">{label ? label : compact ? 'Dưới 5 phút' : 'Sắp hết giờ'}</span>
        <span className="clock-figures text-base font-semibold text-ink">{formatClockMMSS(remainingSeconds)}</span>
      </div>
    )
  }

  return (
    <div role="status" aria-label={`Thời gian còn lại ${formatClockMMSS(remainingSeconds)}`} className={`${box} bg-paper-recessed text-ink`}>
      <IconClock size={15} className="shrink-0 text-ink-secondary" />
      {!compact && <span className="text-sm text-ink-secondary whitespace-nowrap">{label ?? 'Còn lại'}</span>}
      <span className="clock-figures text-base font-semibold">{formatClockMMSS(remainingSeconds)}</span>
    </div>
  )
}
