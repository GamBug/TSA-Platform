import React, { useEffect, useState } from 'react'
import { loadLivePublish, startLivePublish, type LivePublishStatus } from '@/api/admin'
import { buttonClass, Notice } from '@/ui/Shell'

export function PublishLivePanel({ onError }: { onError: (error: unknown) => void }) {
  const [status, setStatus] = useState<LivePublishStatus | null>(null)
  const [confirm, setConfirm] = useState('')
  const [starting, setStarting] = useState(false)
  const running = status?.job?.state === 'running'
  const busy = starting || running

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const update = async (refresh: boolean) => {
      try {
        const next = await loadLivePublish(refresh)
        if (!active) return
        setStatus(next)
        if (next.job?.state === 'running') timer = setTimeout(() => void update(false), 1000)
      } catch (error) {
        if (active) onError(error)
      }
    }
    void update(!running)
    return () => { active = false; clearTimeout(timer) }
  }, [running, onError])

  async function start(mode: 'check' | 'publish') {
    setStarting(true)
    try {
      await startLivePublish(mode, confirm)
      setConfirm('')
      setStatus(await loadLivePublish())
    } catch (error) {
      onError(error)
    } finally {
      setStarting(false)
    }
  }

  const jobTone = status?.job?.state === 'succeeded' ? 'text-ink-green' : status?.job?.state === 'failed' ? 'text-pen-red' : 'text-ink'
  return (
    <section className="max-w-[880px] border border-rule-strong rounded-[6px] bg-paper-sheet p-4 sm:p-6 space-y-4" aria-labelledby="publish-live-title" data-testid="admin-live">
      <div>
        <h2 id="publish-live-title" className="font-display text-xl font-semibold">Publish to the public demo</h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Live release <span className="font-mono text-ink">{status?.live?.release ?? 'unavailable'}</span> · Last publish {status?.lastPublish
            ? status.lastPublish.release + ' (' + status.lastPublish.result + ', ' + new Date(status.lastPublish.at).toLocaleString() + ')'
            : 'none recorded'}
        </p>
      </div>
      {status?.statusError && <Notice tone="error">{status.statusError}</Notice>}
      <button className={buttonClass.secondary} type="button" disabled={!status || busy} onClick={() => void start('check')}>Check</button>
      {status && <>
        <p className="text-sm border border-rule border-l-[3px] border-l-pen-red bg-pen-red-wash rounded-[3px] px-3 py-2">{status.warning}</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm font-semibold">
            <span>Type <span className="font-mono">{status.confirmation}</span></span>
            <input className="min-h-[44px] px-3 text-sm border border-rule-strong bg-paper-sheet rounded-[3px] focus:border-ink" value={confirm}
              disabled={busy} onChange={(event) => setConfirm(event.target.value)} />
          </label>
          <button className={buttonClass.primary} type="button" disabled={busy || confirm !== status.confirmation}
            onClick={() => void start('publish')}>Publish to live</button>
        </div>
      </>}
      {status?.job && <div role="log" className="text-sm">
        <p className={`font-semibold ${jobTone}`}>{status.job.state === 'running' ? 'Running…' : status.job.state === 'succeeded' ? 'Completed' : 'Failed'}</p>
        <pre className="mt-2 text-xs whitespace-pre-wrap break-words bg-paper-recessed border border-rule rounded-[3px] p-3 max-h-[24rem] overflow-y-auto">{status.job.lines.join('\n')}</pre>
      </div>}
    </section>
  )
}
