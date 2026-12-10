import React, { useEffect, useState } from 'react'
import { loadLivePublish, startLivePublish, type LivePublishStatus } from '@/api/admin'
import type { AdminLang } from '@/admin/admin-i18n'
import { buttonClass, Notice } from '@/ui/Shell'

export function PublishLivePanel({ lang = 'en', onError }: { lang?: AdminLang; onError: (error: unknown) => void }) {
  const isVi = lang === 'vi'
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
    <section className="max-w-[820px] border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" aria-labelledby="publish-live-title" data-testid="admin-live">
      <div className="px-5 py-4 border-b border-rule flex flex-wrap items-baseline justify-between gap-2 bg-paper/45">
        <div>
          <h2 id="publish-live-title" className="font-display text-xl font-semibold text-ink">{isVi ? 'Đưa đề lên trang web công khai' : 'Publish to public demo'}</h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Live release <span className="font-mono text-ink">{status?.live?.release ?? 'unavailable'}</span> · Last publish {status?.lastPublish
              ? `${status.lastPublish.release} (${status.lastPublish.result}, ${new Date(status.lastPublish.at).toLocaleString()})`
              : 'none recorded'}
          </p>
        </div>
        <button className="inline-flex items-center justify-center px-3.5 h-9 text-xs font-semibold border border-rule-strong bg-paper-sheet text-ink hover:border-ink rounded-[4px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          type="button" disabled={!status || busy} onClick={() => void start('check')}>{isVi ? 'Kiểm tra trước khi đưa lên' : 'Pre-flight check'}</button>
      </div>
      <div className="p-5 space-y-4">
        {status?.statusError && <Notice tone="error">{status.statusError}</Notice>}
        {status && <>
          <p className="text-sm border border-rule border-l-[3px] border-l-pen-red bg-pen-red-wash rounded-[4px] px-3.5 py-2.5">{status.warning}</p>
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
              <span>Type <span className="font-mono text-ink">{status.confirmation}</span> to confirm</span>
              <input className="h-10 px-3 text-sm border border-rule-strong bg-paper-sheet rounded-[4px] focus:border-ink text-ink" value={confirm}
                disabled={busy} onChange={(event) => setConfirm(event.target.value)} />
            </label>
            <button className={buttonClass.primary} type="button" disabled={busy || confirm !== status.confirmation}
              onClick={() => void start('publish')}>{isVi ? 'Đưa lên trang web' : 'Publish to live'}</button>
          </div>
        </>}
        {status?.job && <div role="log" className="text-sm pt-2 border-t border-rule">
          <p className={`font-semibold text-xs ${jobTone}`}>{status.job.state === 'running' ? 'Running…' : status.job.state === 'succeeded' ? 'Completed' : 'Failed'}</p>
          <pre className="mt-2 text-xs whitespace-pre-wrap break-words bg-paper-recessed border border-rule rounded-[4px] p-3 max-h-[22rem] overflow-y-auto admin-scroll">{status.job.lines.join('\n')}</pre>
        </div>}
      </div>
    </section>
  )
}
