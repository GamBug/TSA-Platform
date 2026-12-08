// The refusals of the owner's single-question change command (the admin page shows them). Offline: pure checks only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { questionChangeProblem } from '../../scripts/question-change.mjs';

test('a passage question is not published alone, and the refusal names the ways that still exist', () => {
  const draft = { version_no: 1, latest_version_no: 1, state: 'DRAFT', section: 'READING' };
  assert.equal(questionChangeProblem('PUBLISH', draft), null, 'a question without a passage is published on its own');
  assert.equal(questionChangeProblem('PUBLISH', { ...draft, stimulus_version_id: 'p' }),
    'A question with a shared passage is published with its passage: use Review drafts in the AI studio, or npm run bank:owner-publish');
  assert.doesNotMatch(questionChangeProblem('PUBLISH', { ...draft, stimulus_version_id: 'p' }), /Import & publish/, 'the removed tab is not named');
});
