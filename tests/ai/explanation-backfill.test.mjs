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

test('extractJsonObject repairs unescaped LaTeX backslashes without corrupting valid JSON escapes', () => {
  // Raw (invalid-JSON) reply: \frac, \sqrt, \text and \times use JSON-valid escape letters, \alpha and
  // \Rightarrow do not, and $$...$$ holds a \begin{cases} system. Every backslash must survive verbatim.
  const rawReply = '{"items":[{"versionId":"1","explanation":[{"type":"text","text":"Ta có $\\frac{1}{2} + \\sqrt{x} \\alpha \\Rightarrow \\text{đúng}$ và $3 \\times 2 = 6$. $$\\begin{cases} a &= 1 \\\\ b &= 2 \\end{cases}$$ Vậy đáp án đúng."}]}]}';
  const parsed = extractJsonObject(rawReply);
  const text = parsed.items[0].explanation[0].text;
  assert.ok(text.includes('$\\frac{1}{2} + \\sqrt{x} \\alpha \\Rightarrow \\text{đúng}$'), text);
  assert.ok(text.includes('$3 \\times 2 = 6$'), text);
  assert.ok(text.includes('$$\\begin{cases} a &= 1 \\ b &= 2 \\end{cases}$$'), text);

  // Already-valid JSON keeps its semantics: \\ stays a literal backslash, \n stays a newline, \" stays a quote.
  const validReply = '{"items":[{"versionId":"1","explanation":[{"type":"text","text":"Dòng một $\\\\frac{1}{2}$ có \\"dấu ngoặc\\" kèm theo.\\nDòng hai tiếp nối."}]}]}';
  const validText = extractJsonObject(validReply).items[0].explanation[0].text;
  assert.ok(validText.includes('$\\frac{1}{2}$'), validText);
  assert.ok(validText.includes('"dấu ngoặc"'), validText);
  assert.ok(validText.includes('.\nDòng hai'), validText);
});
