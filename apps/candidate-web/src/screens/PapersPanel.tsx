import { SECTION_ACCENT } from '@/admin/SectionChip'
import React, { useEffect, useState } from 'react'
import { loadPapers, paperAction, SECTION_NAMES, type FullTestStatus, type JobResult, type PaperActionRequest, type PaperSectionStatus, type Section } from '@/api/admin'
import { ADMIN_SECTION_LABELS, type AdminLang } from '@/admin/admin-i18n'
import { ConfirmModal, type ConfirmModalState } from '@/admin/ConfirmModal'
import { FullTestsPanel } from '@/screens/FullTestsPanel'

// The owner's original papers (ADR-017), one card per paper and a row per section: how many slots hold a usable
// question, which ordinals are still gaps, the substitutes written for gaps and whether students see the section. Where
// the Bank is writable the owner fills a gap with an approved question, publishes a complete section or withdraws it; each
// change is a dry run first, then a confirmation, and the owner command backs the Bank up before it writes.

const ordinals = (values: number[]) => values.length > 12 ? `${values.slice(0, 12).join(', ')} …(+${values.length - 12})` : values.join(', ')
const btn = 'inline-flex items-center px-3 h-8 text-xs font-semibold border rounded-[4px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
const field = 'h-8 px-2 text-xs border border-rule-strong rounded-[4px] bg-paper-sheet'

interface PaperForm { code: string; section: Section; kind: 'fill' | 'withdraw'; ordinal: number; question: string; reason: string }

function SectionRow({ lang, row, busy, onWrite, onAction }: {
  lang: AdminLang
  row: PaperSectionStatus
  busy: boolean
  onWrite?: (section: Section, request: string) => void
  onAction?: (row: PaperSectionStatus, kind: 'fill' | 'publish' | 'withdraw') => void
}) {
  const isVi = lang === 'vi'
  const filled = row.questionCount - row.gaps.length
  const ready = row.gaps.length === 0 && row.unusable.length === 0
  const open = [...row.gaps, ...row.unusable]
  const request = isVi
    ? `Viết câu bù cho đề gốc ${row.code}, phần ${ADMIN_SECTION_LABELS.vi[row.section] ?? row.section}, các ô ${row.gaps.join(', ')}: cùng chủ đề và độ khó với câu gốc, đúng dạng câu của phần thi.`
    : `Write substitutes for original paper ${row.code}, ${row.section}, slots ${row.gaps.join(', ')}: same topic and difficulty as the original questions.`
  return (
    <tr className="border-t border-rule align-top" data-testid={`paper-${row.code}-${row.section}`}>
      <td className={`py-2 pl-3 pr-3 ${SECTION_ACCENT[row.section]} font-semibold whitespace-nowrap`}>{ADMIN_SECTION_LABELS[lang][row.section] ?? SECTION_NAMES[row.section]}</td>
      <td className="py-2 pr-3 tabular-nums whitespace-nowrap">{filled}/{row.questionCount}</td>
      <td className="py-2 pr-3 text-xs">
        {row.gaps.length ? <span className="text-pen-red font-semibold">{isVi ? 'Thiếu ô ' : 'Gaps '}{ordinals(row.gaps)}</span> : (isVi ? 'Đủ câu' : 'Complete')}
        {row.unusable.length > 0 && <div className="text-pen-red">{isVi ? 'Câu không còn dùng được ở ô ' : 'No longer servable at '}{ordinals(row.unusable)}</div>}
        {row.substitutes > 0 && <div className="text-ink-secondary">{row.substitutes} {isVi ? 'câu bù' : 'substitutes'}</div>}
      </td>
      <td className="py-2 pr-3 text-xs whitespace-nowrap" data-testid={`paper-state-${row.code}-${row.section}`}>
        {row.offeringId
          ? <span className="font-semibold text-ink">{isVi ? 'Đã đăng' : 'Published'} · {new Date(row.publishedAt ?? '').toLocaleDateString(isVi ? 'vi-VN' : 'en-GB')}</span>
          : <span className="text-ink-secondary">{ready ? (isVi ? 'Sẵn sàng, chưa đăng' : 'Ready, not published') : (isVi ? 'Chưa đăng được' : 'Cannot publish yet')}</span>}
      </td>
      <td className="py-2 pr-3">
        <div className="flex flex-wrap justify-end gap-1.5">
          {onAction && open.length > 0 && (
            <button type="button" disabled={busy} className={`${btn} border-ink hover:bg-paper-recessed`} data-testid={`paper-fill-${row.code}-${row.section}`}
              onClick={() => onAction(row, 'fill')}>{isVi ? 'Lấp ô' : 'Fill a slot'}</button>
          )}
          {onWrite && row.gaps.length > 0 && (
            <button type="button" className={`${btn} border-ink hover:bg-paper-recessed`} data-testid={`paper-write-${row.code}-${row.section}`}
              onClick={() => onWrite(row.section, request)}>{isVi ? 'Nhờ AI viết câu bù' : 'Ask the AI studio'}</button>
          )}
          {onAction && ready && !row.offeringId && (
            <button type="button" disabled={busy} className={`${btn} border-ink bg-ink text-paper-sheet hover:opacity-90`} data-testid={`paper-publish-${row.code}-${row.section}`}
              onClick={() => onAction(row, 'publish')}>{isVi ? 'Đăng' : 'Publish'}</button>
          )}
          {onAction && row.offeringId && (
            <button type="button" disabled={busy} className={`${btn} border-pen-red text-pen-red hover:bg-pen-red-wash`} data-testid={`paper-withdraw-${row.code}-${row.section}`}
              onClick={() => onAction(row, 'withdraw')}>{isVi ? 'Rút đề' : 'Withdraw'}</button>
          )}
        </div>
      </td>
    </tr>
  )
}

export function PapersPanel({ lang, onError, onWrite, canChange = false, onBankChanged }: {
  lang: AdminLang
  onError: (error: unknown) => void
  /** Opens the AI studio with a request for substitutes; absent where the studio is not offered. */
  onWrite?: (section: Section, request: string) => void
  /** The Bank behind this page can be changed (the owner's writable admin). */
  canChange?: boolean
  onBankChanged?: () => void | Promise<void>
}) {
  const isVi = lang === 'vi'
  const [data, setData] = useState<{ readAt: string; papers: PaperSectionStatus[]; fullTests?: FullTestStatus[] } | null>(null)
  const [reload, setReload] = useState(0)
  const [form, setForm] = useState<PaperForm | null>(null)
  const [modal, setModal] = useState<ConfirmModalState | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<JobResult | null>(null)
  useEffect(() => {
    let alive = true
    loadPapers().then((value) => { if (alive) setData(value) }, (error) => { if (alive) onError(error) })
    return () => { alive = false }
  }, [onError, reload])

  const title = (kind: PaperActionRequest['kind']) => (kind === 'fill' ? (isVi ? 'Lấp ô' : 'Fill a slot')
    : kind === 'publish' ? (isVi ? 'Đăng phần đề' : 'Publish the section') : (isVi ? 'Rút phần đề' : 'Withdraw the section'))
  const run = async (request: PaperActionRequest) => {
    setBusy(true); setResult(null)
    try {
      const preview = await paperAction(request)
      if (!preview.ok || !preview.confirmation) { setResult(preview); return }
      const phrase = preview.confirmation
      const where = `${request.paper} · ${ADMIN_SECTION_LABELS[lang][request.section] ?? request.section}`
      setModal({
        title: title(request.kind),
        body: request.kind === 'fill'
          ? (isVi ? `Đặt câu đã duyệt vào ô ${request.ordinal} của ${where}?` : `Put the approved question in slot ${request.ordinal} of ${where}?`)
          : request.kind === 'publish'
            ? (isVi ? `Đăng ${where}? Thí sinh sẽ thấy đề này ở "Đề soạn sẵn" khi máy chủ bật đề soạn sẵn.` : `Publish ${where}? Students see it under "Đề soạn sẵn" where pre-made tests are on.`)
            : (isVi ? `Rút ${where}? Thí sinh không bắt đầu được bài mới với đề này; bài đã làm vẫn xem được.` : `Withdraw ${where}? No new attempts start on it; past attempts stay readable.`),
        confirmLabel: title(request.kind),
        danger: request.kind === 'withdraw',
        onConfirm: async () => {
          setBusy(true)
          try {
            const done = await paperAction({ ...request, confirm: phrase })
            setResult(done)
            setModal(null)
            if (done.ok) {
              setForm(null)
              setReload((value) => value + 1)
              await onBankChanged?.()
            }
          } catch (failure) {
            setModal(null)
            onError(failure)
          } finally { setBusy(false) }
        },
      })
    } catch (failure) { onError(failure) } finally { setBusy(false) }
  }
  const onAction = canChange ? (row: PaperSectionStatus, kind: PaperActionRequest['kind']) => {
    setResult(null)
    if (kind === 'publish') { setForm(null); void run({ kind, paper: row.code, section: row.section }); return }
    setForm({ code: row.code, section: row.section, kind, ordinal: [...row.gaps, ...row.unusable][0] ?? 1, question: '', reason: '' })
  } : undefined

  if (!data) return <p className="text-sm text-ink-secondary" role="status">{isVi ? 'Đang tải đề gốc…' : 'Loading original papers…'}</p>
  const papers = [...new Set(data.papers.map((row) => row.code))]
  return (
    <div className="space-y-4" data-testid="papers-panel">
      <div className="border border-rule-strong rounded-[6px] bg-paper-sheet px-4 py-3 text-sm text-ink-secondary space-y-1.5">
        <p>{isVi
          ? 'Mỗi đề gốc giữ thứ tự câu của đề ban đầu. Một phần chỉ đăng được khi mọi ô đều có câu đã duyệt; câu bù là câu được viết thêm cho ô thiếu, viết bằng AI hoặc tay rồi duyệt như mọi câu mới.'
          : 'Each original paper keeps its questions in their original order. A section can be published only when every slot holds an approved question; a substitute is written for a gap, by the AI studio or by hand, and approved like any new question.'}</p>
        {!canChange && (
          <>
            <p>{isVi ? 'Trang này chỉ xem. Lấp ô, đăng và rút đề bằng lệnh trên máy giữ Bank (trên máy chủ cần chủ dự án duyệt):' : 'This page is view only. Fill gaps, publish and withdraw with these commands on the machine that holds the Bank (on the server, with the owner\'s approval):'}</p>
            <pre className="text-xs font-mono bg-paper-recessed rounded-[4px] px-3 py-2 overflow-x-auto">{[
              'npm run bank:papers -- status',
              'npm run bank:papers -- fill --paper <CODE> --section <MATH|READING|SCIENCE> --ordinal <n> --version <version id>',
              'npm run bank:papers -- publish --paper <CODE> --section <MATH|READING|SCIENCE>',
              'npm run bank:papers -- withdraw --paper <CODE> --section <MATH|READING|SCIENCE> --reason "…"',
              'npm run bank:papers -- full-add --name "Full đề 01" --math <CODE> --reading <CODE> --science <CODE>',
              'npm run bank:papers -- full-remove --test <full test id> --reason "…"',
            ].join('\n')}</pre>
          </>
        )}
      </div>
      {result && (
        <div className={`border rounded-[6px] px-4 py-3 text-xs space-y-1 ${result.ok ? 'border-rule-strong bg-paper-sheet' : 'border-pen-red bg-pen-red-wash'}`} data-testid="papers-result" role="status">
          <p className="font-semibold text-sm">{result.ok ? (isVi ? 'Đã thực hiện.' : 'Done.') : (isVi ? 'Chưa thực hiện được.' : 'Not done.')}</p>
          {result.output && <pre className="font-mono whitespace-pre-wrap break-words">{result.output.trim()}</pre>}
        </div>
      )}
      {papers.length > 0 && (
        <FullTestsPanel lang={lang} tests={data.fullTests ?? []} papers={data.papers} canChange={canChange} onError={onError}
          onChanged={async () => { setReload((value) => value + 1); await onBankChanged?.() }} />
      )}
      {papers.length === 0 && <p className="text-sm text-ink-secondary" data-testid="papers-empty">{isVi ? 'Chưa có đề gốc nào được đăng ký.' : 'No original papers are registered.'}</p>}
      {papers.map((code) => {
        const rows = data.papers.filter((row) => row.code === code)
        const editing = form && form.code === code ? form : null
        const editingRow = editing ? rows.find((row) => row.section === editing.section) : undefined
        return (
          <section key={code} className="border border-rule-strong rounded-[6px] bg-paper-sheet overflow-hidden" data-testid={`paper-${code}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 border-b border-rule bg-paper/45">
              <h2 className="font-display text-base font-semibold text-ink">{rows[0].name}</h2>
              <span className="text-xs font-mono text-ink-secondary">{code}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-ink-secondary text-left">
                  <tr>
                    <th className="py-2 pl-4 pr-3 font-semibold">{isVi ? 'Phần' : 'Section'}</th>
                    <th className="py-2 pr-3 font-semibold">{isVi ? 'Có câu' : 'Filled'}</th>
                    <th className="py-2 pr-3 font-semibold">{isVi ? 'Chỗ thiếu' : 'Gaps'}</th>
                    <th className="py-2 pr-3 font-semibold">{isVi ? 'Trạng thái' : 'Status'}</th>
                    <th className="py-2 pr-3" />
                  </tr>
                </thead>
                <tbody>{rows.map((row) => <SectionRow key={row.section} lang={lang} row={row} busy={busy} onWrite={onWrite} onAction={onAction} />)}</tbody>
              </table>
            </div>
            {editing && editingRow && (
              <form className="flex flex-wrap items-end gap-2 px-4 py-3 border-t border-rule bg-paper-recessed/40" data-testid="paper-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void run(editing.kind === 'fill'
                    ? { kind: 'fill', paper: editing.code, section: editing.section, ordinal: editing.ordinal, question: editing.question.trim() }
                    : { kind: 'withdraw', paper: editing.code, section: editing.section, reason: editing.reason.trim() })
                }}>
                <span className="text-xs font-semibold w-full">{title(editing.kind)} · {ADMIN_SECTION_LABELS[lang][editing.section] ?? editing.section}</span>
                {editing.kind === 'fill' ? (
                  <>
                    <label className="text-xs flex flex-col gap-1">{isVi ? 'Ô' : 'Slot'}
                      <select className={field} value={editing.ordinal} data-testid="paper-form-ordinal"
                        onChange={(event) => setForm({ ...editing, ordinal: Number(event.target.value) })}>
                        {[...editingRow.gaps, ...editingRow.unusable].map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </label>
                    <label className="text-xs flex flex-col gap-1 flex-1 min-w-[220px]">{isVi ? 'Mã câu đã duyệt (Q-…, mã nhập hoặc version id)' : 'Approved question id (Q-…, exchange id or version id)'}
                      <input className={field} value={editing.question} required maxLength={80} data-testid="paper-form-question"
                        onChange={(event) => setForm({ ...editing, question: event.target.value })} />
                    </label>
                  </>
                ) : (
                  <label className="text-xs flex flex-col gap-1 flex-1 min-w-[220px]">{isVi ? 'Lý do rút đề' : 'Why it is withdrawn'}
                    <input className={field} value={editing.reason} required minLength={3} maxLength={500} data-testid="paper-form-reason"
                      onChange={(event) => setForm({ ...editing, reason: event.target.value })} />
                  </label>
                )}
                <button type="submit" disabled={busy} className={`${btn} border-ink bg-ink text-paper-sheet`} data-testid="paper-form-submit">{isVi ? 'Kiểm tra' : 'Check'}</button>
                <button type="button" disabled={busy} className={`${btn} border-rule-strong`} onClick={() => setForm(null)}>{isVi ? 'Huỷ' : 'Cancel'}</button>
              </form>
            )}
          </section>
        )
      })}
      <p className="text-xs text-ink-secondary">{isVi ? 'Đọc lúc ' : 'Read at '}{new Date(data.readAt).toLocaleString(isVi ? 'vi-VN' : 'en-GB')}</p>
      {modal && <ConfirmModal lang={lang} modal={modal} busy={busy} onClose={() => setModal(null)} />}
    </div>
  )
}
