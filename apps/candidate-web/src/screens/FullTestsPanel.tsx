import React, { useState } from 'react'
import { fullTestAction, type FullTestActionRequest, type FullTestStatus, type JobResult, type PaperSectionStatus, type Section } from '@/api/admin'
import { ADMIN_SECTION_LABELS, type AdminLang } from '@/admin/admin-i18n'
import { ConfirmModal, type ConfirmModalState } from '@/admin/ConfirmModal'

// The pre-made full tests (ADR-019): the owner names one and chooses its Math, Reading and Science papers among the
// published sections. Each change is a dry run first, then a confirmation, as for the papers.

const SECTIONS: Section[] = ['MATH', 'READING', 'SCIENCE']
const btn = 'inline-flex items-center px-3 h-8 text-xs font-semibold border rounded-[4px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
const field = 'h-8 px-2 text-xs border border-rule-strong rounded-[4px] bg-paper-sheet min-w-0'
const EMPTY = { name: '', MATH: '', READING: '', SCIENCE: '' }

/** "Full đề 04" when three are open: the next free number, so the list stays in order. */
export function nextFullTestName(tests: Pick<FullTestStatus, 'name'>[]): string {
  const used = new Set(tests.map((test) => test.name.trim().toLowerCase()))
  let number = 1
  while (used.has(`full đề ${String(number).padStart(2, '0')}`)) number += 1
  return `Full đề ${String(number).padStart(2, '0')}`
}

export function FullTestsPanel({ lang, tests, papers, canChange, onError, onChanged }: {
  lang: AdminLang
  tests: FullTestStatus[]
  papers: PaperSectionStatus[]
  canChange: boolean
  onError: (error: unknown) => void
  onChanged: () => void | Promise<void>
}) {
  const isVi = lang === 'vi'
  const [form, setForm] = useState<typeof EMPTY | null>(null)
  const [removing, setRemoving] = useState<{ id: string; reason: string } | null>(null)
  const [modal, setModal] = useState<ConfirmModalState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<JobResult | null>(null)
  const published = (section: Section) => papers.filter((row) => row.section === section && row.offeringId)
  const label = (section: Section) => ADMIN_SECTION_LABELS[lang][section] ?? section

  const run = async (request: FullTestActionRequest, title: string, body: string) => {
    setBusy(true); setResult(null)
    try {
      const preview = await fullTestAction(request)
      if (!preview.ok || !preview.confirmation) { setResult(preview); return }
      const phrase = preview.confirmation
      setModal({
        title, body, confirmLabel: title, danger: request.kind === 'remove',
        onConfirm: async () => {
          setBusy(true)
          try {
            const done = await fullTestAction({ ...request, confirm: phrase })
            setResult(done)
            setModal(null)
            if (done.ok) { setForm(null); setRemoving(null); await onChanged() }
          } catch (failure) {
            setModal(null)
            onError(failure)
          } finally { setBusy(false) }
        },
      })
    } catch (failure) { onError(failure) } finally { setBusy(false) }
  }

  return (
    <section className="border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" data-testid="full-tests-panel" aria-labelledby="full-tests-title">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-rule bg-paper/45">
        <h2 id="full-tests-title" className="font-display text-base font-semibold text-ink">{isVi ? 'Full đề soạn sẵn (ghép tay)' : 'Pre-made full tests (hand-picked)'}</h2>
        {canChange && !form && (
          <button type="button" disabled={busy} className={`${btn} border-ink bg-ink text-paper-sheet hover:opacity-90`} data-testid="full-test-new"
            onClick={() => { setRemoving(null); setResult(null); setForm({ ...EMPTY, name: nextFullTestName(tests) }) }}>{isVi ? 'Ghép đề mới' : 'New full test'}</button>
        )}
      </div>
      <p className="px-4 pt-3 text-xs text-ink-secondary">{isVi
        ? 'Chọn một đề Toán, một đề Đọc hiểu và một đề Khoa học đã đăng. Thí sinh thấy các full đề này thành danh sách để chọn.'
        : 'Choose one published Math, Reading and Science paper. Students see these full tests as a list to choose from.'}</p>
      {result && (
        <div className={`mx-4 mt-3 border rounded-[4px] px-3 py-2 text-xs space-y-1 ${result.ok ? 'border-rule-strong' : 'border-pen-red bg-pen-red-wash'}`} data-testid="full-tests-result" role="status">
          <p className="font-semibold">{result.ok ? (isVi ? 'Đã thực hiện.' : 'Done.') : (isVi ? 'Chưa thực hiện được.' : 'Not done.')}</p>
          {result.output && <pre className="font-mono whitespace-pre-wrap break-words">{result.output.trim()}</pre>}
        </div>
      )}
      {form && (
        <form className="grid gap-3 sm:grid-cols-2 px-4 py-3" data-testid="full-test-form"
          onSubmit={(event) => {
            event.preventDefault()
            const name = form.name.trim()
            void run({ kind: 'add', name, math: form.MATH, reading: form.READING, science: form.SCIENCE },
              isVi ? 'Ghép đề' : 'Put together',
              isVi ? `Ghép ${name}? Thí sinh sẽ thấy đề này khi máy chủ nhận bản cập nhật của kho đề.` : `Put ${name} together? Students see it once the server takes in the Bank change.`)
          }}>
          <label className="text-xs flex flex-col gap-1 sm:col-span-2">{isVi ? 'Tên thí sinh sẽ thấy' : 'Name students see'}
            <input className={field} value={form.name} required minLength={3} maxLength={200} data-testid="full-test-name"
              onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </label>
          {SECTIONS.map((section) => (
            <label key={section} className="text-xs flex flex-col gap-1">{label(section)}
              <select className={field} value={form[section]} required data-testid={`full-test-${section}`}
                onChange={(event) => setForm({ ...form, [section]: event.target.value })}>
                <option value="">{isVi ? 'Chọn đề đã đăng' : 'Choose a published paper'}</option>
                {published(section).map((row) => <option key={row.code} value={row.code}>{row.name}</option>)}
              </select>
            </label>
          ))}
          <div className="flex items-end gap-2">
            <button type="submit" disabled={busy} className={`${btn} border-ink bg-ink text-paper-sheet`} data-testid="full-test-submit">{isVi ? 'Kiểm tra' : 'Check'}</button>
            <button type="button" disabled={busy} className={`${btn} border-rule-strong`} onClick={() => setForm(null)}>{isVi ? 'Huỷ' : 'Cancel'}</button>
          </div>
        </form>
      )}
      {tests.length === 0 ? (
        <p className="px-4 py-3 text-sm" data-testid="full-tests-empty">{isVi ? 'Chưa có full đề nào. Thí sinh chỉ thấy full đề ngẫu nhiên.' : 'No full test yet. Students are offered the random full test only.'}</p>
      ) : (
        <ul className="mt-3 divide-y divide-rule border-t border-rule">
          {tests.map((test) => (
            <li key={test.id} className="px-4 py-3 flex flex-wrap items-start gap-x-4 gap-y-2" data-testid="full-test-row">
              <div className="min-w-0 flex-1 basis-72">
                <h3 className="text-sm font-semibold text-ink">{test.name}</h3>
                <p className="mt-0.5 text-xs text-ink-secondary">{SECTIONS.map((section) => `${label(section)}: ${test.papers[section].name}`).join(' · ')}</p>
                {test.missing.length > 0 && (
                  <p className="mt-0.5 text-xs font-semibold text-pen-red">{isVi ? 'Đang ẩn với thí sinh, chưa đăng phần ' : 'Hidden from students, not published: '}{test.missing.map(label).join(', ')}</p>
                )}
                {removing?.id === test.id && (
                  <form className="mt-2 flex flex-wrap items-end gap-2" data-testid="full-test-remove-form"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void run({ kind: 'remove', id: test.id, reason: removing.reason.trim() }, isVi ? 'Rút full đề' : 'Withdraw',
                        isVi ? `Rút ${test.name}? Thí sinh không bắt đầu được bài mới với đề này; bài đã làm vẫn xem được.` : `Withdraw ${test.name}? No new attempts start on it; past attempts stay readable.`)
                    }}>
                    <label className="text-xs flex flex-col gap-1 flex-1 min-w-[200px]">{isVi ? 'Lý do rút đề' : 'Why it is withdrawn'}
                      <input className={field} value={removing.reason} required minLength={3} maxLength={500} data-testid="full-test-reason"
                        onChange={(event) => setRemoving({ id: test.id, reason: event.target.value })} />
                    </label>
                    <button type="submit" disabled={busy} className={`${btn} border-ink bg-ink text-paper-sheet`} data-testid="full-test-remove-submit">{isVi ? 'Kiểm tra' : 'Check'}</button>
                    <button type="button" disabled={busy} className={`${btn} border-rule-strong`} onClick={() => setRemoving(null)}>{isVi ? 'Huỷ' : 'Cancel'}</button>
                  </form>
                )}
              </div>
              {canChange && removing?.id !== test.id && (
                <button type="button" disabled={busy} className={`${btn} border-pen-red text-pen-red hover:bg-pen-red-wash`} data-testid="full-test-remove"
                  onClick={() => { setForm(null); setResult(null); setRemoving({ id: test.id, reason: '' }) }}>{isVi ? 'Rút đề' : 'Withdraw'}</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {modal && <ConfirmModal lang={lang} modal={modal} busy={busy} onClose={() => setModal(null)} />}
    </section>
  )
}
