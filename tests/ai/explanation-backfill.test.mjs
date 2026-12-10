import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  explainConfirmationPhrase,
  extractJsonObject,
  isMissingExplanation,
  validateExplanationBlocks,
} from '../../src/local/explanation-backfill.mjs';

test('isMissingExplanation detects empty and placeholder explanations without flagging genuine Vietnamese ones', () => {
  assert.equal(isMissingExplanation(null), true);
  assert.equal(isMissingExplanation([]), true);
  assert.equal(isMissingExplanation([{ type: 'text', text: 'No explanation retained in the source capture. Owner review required.' }]), true);
  assert.equal(isMissingExplanation([{ type: 'text', text: 'Chưa có lời giải chi tiết.' }]), true);
  assert.equal(
    isMissingExplanation([{ type: 'text', text: 'Ta có $2x + 3 = 7 \\Rightarrow 2x = 4 \\Rightarrow x = 2$. Vậy chọn đáp án B.' }]),
    false,
  );
});

test('validateExplanationBlocks accepts clean Vietnamese blocks and rejects meta, English-only, or key-contradicting text', () => {
  const good = validateExplanationBlocks([
    { type: 'text', text: 'Áp dụng công thức tính đạo hàm, ta có $f\'(x) = 3x^2 - 6x$. Do đó giá trị cực trị đạt tại $x = 2$.' },
  ]);
  assert.equal(good.ok, true);
  assert.equal(good.blocks.length, 1);

  assert.equal(validateExplanationBlocks([]).ok, false);
  assert.equal(validateExplanationBlocks([{ type: 'text', text: 'Ngắn quá.' }]).ok, false);
  assert.equal(
    validateExplanationBlocks([{ type: 'text', text: 'This is purely an English explanation without any Vietnamese characters at all.' }]).ok,
    false,
  );
  assert.equal(
    validateExplanationBlocks([{ type: 'text', text: 'Theo phân tích chi tiết thì đáp án bị sai và cần sửa lại đáp án gốc của câu hỏi này.' }]).ok,
    false,
  );
  assert.equal(
    validateExplanationBlocks([{ type: 'text', text: 'No explanation retained in the source capture. Owner review required. (cần xem lại)' }]).ok,
    false,
  );
});

test('extractJsonObject parses both raw and fenced JSON replies', () => {
  assert.deepEqual(extractJsonObject('{"items":[{"versionId":"1"}]}'), { items: [{ versionId: '1' }] });
  assert.deepEqual(extractJsonObject('Here is the JSON:\n```json\n{"reviews":[{"verdict":"PASS"}]}\n```'), {
    reviews: [{ verdict: 'PASS' }],
  });
  assert.throws(() => extractJsonObject('No JSON here'));
  assert.equal(explainConfirmationPhrase(12), 'EXPLAIN 12 QUESTIONS');
});
