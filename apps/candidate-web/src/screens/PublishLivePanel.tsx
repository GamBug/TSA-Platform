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

  return (
    <section className="mt-6 border-t border-rule-strong pt-5 space-y-3" aria-labelledby="publish-live-title">
      <h2 id="publish-live-title" className="font-display text-xl font-semibold">Publish to the public demo</h2>
      <p className="text-sm">
        Live release {status?.live?.release ?? 'unavailable'} · Last publish {status?.lastPublish
          ? status.lastPublish.release + ' (' + status.lastPublish.result + ', ' + new Date(status.lastPublish.at).toLocaleString() + ')'
          : 'none recorded'}
      </p>
      {status?.statusError && <Notice tone="error">{status.statusError}</Notice>}
      <button className={buttonClass.secondary} type="button" disabled={!status || busy} onClick={() => void start('check')}>Check</button>
      {status && <>
        <p className="text-sm">{status.warning}</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">
            Type {status.confirmation}
            <input className="min-h-[44px] px-3 border border-rule-strong bg-paper-sheet" value={confirm}
              disabled={busy} onChange={(event) => setConfirm(event.target.value)} />
          </label>
          <button className={buttonClass.primary} type="button" disabled={busy || confirm !== status.confirmation}
            onClick={() => void start('publish')}>Publish to live</button>
        </div>
      </>}
      {status?.job && <div role="log" className="text-sm">
        <p>{status.job.state === 'running' ? 'Running…' : status.job.state === 'succeeded' ? 'Completed' : 'Failed'}</p>
        <pre className="whitespace-pre-wrap break-words">{status.job.lines.join('\n')}</pre>
      </div>}
    </section>
  )
}
