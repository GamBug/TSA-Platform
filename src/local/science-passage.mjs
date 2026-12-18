// Every Science question a student sees comes with its reading passage (owner decision of 2026-12-18): a scenario,
// experiment, table or text the question is about. New Science questions without one are rejected, and served ones
// whose source has no passage are withheld from the test pool.

export const SCIENCE_PASSAGE_REQUIRED = 'SCIENCE_PASSAGE_REQUIRED';
export const SCIENCE_PASSAGE_MESSAGE = 'Every SCIENCE question needs a reading passage: set passage_ref to a passage of this batch '
  + '(the scenario, experiment, data table or text the question is about), never a standalone question.';

/** True for an exchange-format Science question that names no passage. Pure. */
export function needsSciencePassage(question) {
  return question?.subject === 'SCIENCE' && !(typeof question?.passage_ref === 'string' && question.passage_ref.trim() !== '');
}

/** Served Science versions without a stimulus, from admin-snapshot details, in display-id order. Pure. */
export function servedScienceWithoutPassage(details) {
  return (Array.isArray(details) ? details : [])
    .filter((detail) => detail?.section === 'SCIENCE' && detail.eligible === true && !detail.stimulusVersionId)
    .sort((left, right) => String(left.displayId).localeCompare(String(right.displayId)));
}

/** A `bank:correct` WITHHOLD specification for those versions. Pure. */
export function sciencePassageWithholdSpec(rows) {
  if (!rows.length) return null;
  return {
    reason: 'Owner decision of 2026-12-18: every served Science question has a reading passage; these have none and their source has none.',
    items: rows.map((row) => ({
      versionId: row.versionId,
      action: 'WITHHOLD',
      classification: 'MISSING_PASSAGE',
      note: `${row.displayId}: a standalone Science question (${(row.sources ?? []).join(', ') || 'unknown source'}) with no reading passage.`,
    })),
  };
}
