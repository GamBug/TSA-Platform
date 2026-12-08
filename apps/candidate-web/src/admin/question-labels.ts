// Pure labels and formatting helpers shared across the admin question bank and AI studio.

export const INTERACTION_LABELS: Record<string, string> = {
  SINGLE_CHOICE: 'Single choice',
  MULTIPLE_CHOICE: 'Multiple choice',
  TRUE_FALSE_GROUP: 'Đúng/Sai',
  NUMERIC: 'Typed number',
  NUMERIC_RESPONSE: 'Typed number',
  CLOZE: 'Fill in the blanks',
  MATCHING: 'Drag-and-drop',
}

/** Human-readable label for a stored interaction type code. Pure. */
export function formatInteractionType(type: string): string {
  return INTERACTION_LABELS[type] ?? type.replace(/_/g, ' ').toLowerCase()
}

/** Previous or next version id in `items` relative to `currentId`, or null at the boundary. Pure. */
export function stepQuestionId(items: { versionId: string }[], currentId: string | null, delta: -1 | 1): string | null {
  if (!currentId || items.length === 0) return null
  const index = items.findIndex((item) => item.versionId === currentId)
  if (index === -1) return null
  return items[index + delta]?.versionId ?? null
}

/** Structured, readable lines for Bank answer keys of typed/fill-in/matching questions. Pure. */
export function formatBankAnswerLines(interaction: Record<string, any> | null | undefined, answerKey: Record<string, any> | null | undefined): string[] {
  if (!interaction || !answerKey) return []
  if (answerKey.type === 'NUMERIC' || interaction.type === 'NUMERIC' || interaction.type === 'NUMERIC_RESPONSE') {
    const label = interaction.label ?? 'Đáp án'
    const unit = interaction.unit ? ` ${interaction.unit}` : ''
    const tolerance = typeof answerKey.tolerance === 'number' && answerKey.tolerance > 0 ? ` (±${answerKey.tolerance})` : ''
    return [`${label}: ${answerKey.value ?? answerKey.canonicalValue ?? '?'}${unit}${tolerance}`]
  }
  if (answerKey.type === 'CLOZE' || interaction.type === 'CLOZE') {
    const fields = Array.isArray(interaction.fields) ? interaction.fields : []
    const accepted = answerKey.acceptedValues ?? answerKey.accepted_values ?? {}
    if (fields.length > 0) {
      return fields.map((field: any) => {
        const id = field.id ?? field.field_id
        const values = Array.isArray(accepted[id]) ? accepted[id].join(' / ') : String(accepted[id] ?? '?')
        return `${field.label ?? id}: ${values}`
      })
    }
  }
  if (answerKey.type === 'MATCHING' || interaction.type === 'MATCHING') {
    const targets = new Map<string, string>(
      (Array.isArray(interaction.targets) ? interaction.targets : []).map((t: any) => [t.id ?? t.target_id, String(t.label ?? t.id ?? t.target_id)]),
    )
    const rows = Array.isArray(interaction.rows) ? interaction.rows : []
    const assignments = answerKey.assignments ?? {}
    const lines = rows.map((row: any) => {
      const id = row.id ?? row.row_id
      const targetId = assignments[id]
      return `${row.label ?? id} → ${targets.get(targetId) ?? targetId ?? '?'}`
    })
    if (targets.size > 0) lines.push(`Thẻ: ${[...targets.values()].join(' · ')}`)
    return lines
  }
  return []
}
