// The AI studio moves a chat to the section the owner asks for (owner request 2026-12-08): only the head of a message is
// read, and a section counts only when the head frames it as a request and names no other section.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestedSection } from '../../src/local/admin/ai-studio.mjs';

const check = (cases) => { for (const [text, section] of cases) assert.equal(requestedSection(text), section, JSON.stringify(text)); };

test('a message names a section only when it asks for exactly one', () => {
  check([
    // The examples of the owner's request.
    ['Viết 10 câu Toán về hàm số', 'MATH'],
    ['10 Math questions on probability', 'MATH'],
    ['Tư duy Toán học: 5 câu khó', 'MATH'],
    ['1 tình huống Khoa học về toán học của phân rã phóng xạ', null],
    ['a reading passage about the history of mathematics', null],
    ['10 câu hỏi về hàm số', null],
    // Every phrase, in upper and lower case, Vietnamese and English.
    ['TOÁN HỌC: 10 câu', 'MATH'],
    ['5 câu tư duy toán học', 'MATH'],
    ['Some MATHS practice', 'MATH'],
    // A section word followed by a comma is not framed; the same request with a colon is.
    ['Mathematics, 8 questions', 'MATH'],
    ['Mathematics: 8 questions', 'MATH'],
    ['Viết một bài đọc về năng lượng', 'READING'],
    ['10 câu Đọc hiểu', 'READING'],
    ['TƯ DUY ĐỌC HIỂU, 2 đoạn', 'READING'],
    ['One Reading passage', 'READING'],
    ['5 câu Khoa học về điện trở', 'SCIENCE'],
    ['Tư duy khoa học: thí nghiệm', 'SCIENCE'],
    ['Science questions on optics', 'SCIENCE'],
    // The same words inside other words, or as a word that is not the subject, name no section.
    ['the aftermath of a storm', null],
    ['đọc hiểu một bảng số liệu khoa học', null],
    ['Viết 5 câu có tính toán về điện', null],
    ['bài toán thanh toán hóa đơn', null],
    ['Viết 5 câu Khoa học có tính toán', 'SCIENCE'],
    ['toàn bộ câu hỏi', null],
    ['', null],
    [null, null],
  ]);
});

test('a section counts only when the request frames it', () => {
  check([
    // The TSA's full name of a section, wherever it stands.
    ['Luyện tư duy toán học mỗi ngày', 'MATH'],
    ['Ôn tư duy đọc hiểu trước kỳ thi', 'READING'],
    ['Bộ câu luyện tư duy khoa học', 'SCIENCE'],
    // A question noun directly before the section word.
    ['Viết 5 câu Toán', 'MATH'],
    ['Viết 5 câu hỏi Khoa học', 'SCIENCE'],
    ['Một đề Toán ngắn', 'MATH'],
    ['Một đề thi Đọc hiểu', 'READING'],
    ['Một bài thi Khoa học', 'SCIENCE'],
    ['5 bài tập Toán về xác suất', 'MATH'],
    ['Phần Đọc hiểu, 2 đoạn', 'READING'],
    ['Phần thi Khoa học, 10 câu', 'SCIENCE'],
    ['Môn Toán, mức khó', 'MATH'],
    ['Chủ đề Khoa học về ánh sáng', 'SCIENCE'],
    // An English noun directly after the section word.
    ['Write 5 Math questions', 'MATH'],
    ['Math problems on speed', 'MATH'],
    ['Science items about optics', 'SCIENCE'],
    ['two Reading passages on energy', 'READING'],
    ['Science practice for today', 'SCIENCE'],
    ['Math tests for grade 12', 'MATH'],
    ['Reading sets on climate', 'READING'],
    ['the Science section, 10 questions', 'SCIENCE'],
    ['one Math question', 'MATH'],
    // Reading material by name.
    ['Viết hai bài đọc ngắn', 'READING'],
    ['Write a reading passage about rivers', 'READING'],
    // A head that is only the section's name.
    ['Toán', 'MATH'],
    ['Khoa học.', 'SCIENCE'],
    ['Đọc hiểu: viết thêm', 'READING'],
    ['Reading', 'READING'],
    // A head that starts with the section's name and a comma or a dash.
    ['Toán, 10 câu về hàm số', 'MATH'],
    ['Khoa học - 5 câu về mạch điện', 'SCIENCE'],
    ['  Đọc hiểu — hai đoạn văn ngắn', 'READING'],
    ['Về toán, hãy viết một đoạn văn', null],
    ['Toán, rồi Đọc hiểu', null],
    // A loose mention asks for nothing.
    ['Viết 10 câu về toán', null],
    ['Toán 10 câu', null],
    ['Write questions about the history of mathematics', null],
    ['Lịch sử khoa học, 5 câu', null],
  ]);
});

test('a generic problem, calculation, payment, accounting, estimate or settlement is never the Math section', () => {
  check([
    ['Viết 5 bài toán về chuyển động', null],
    ['5 câu tính toán', null],
    ['5 câu thanh toán', null],
    ['5 câu kế toán', null],
    ['5 câu dự toán ngân sách', null],
    ['5 câu quyết toán thuế', null],
    // Nor do these words veto another section the message asks for.
    ['5 câu Khoa học về bài toán năng lượng', 'SCIENCE'],
    ['5 câu Đọc hiểu về thanh toán điện tử', 'READING'],
    ['5 câu Khoa học về kế toán môi trường', 'SCIENCE'],
    ['5 câu Đọc hiểu về dự toán', 'READING'],
    ['5 câu Khoa học về quyết toán', 'SCIENCE'],
  ]);
});

test('a mention of a second section, framed or loose, asks for none', () => {
  check([
    ['Viết 10 câu Toán về lịch sử khoa học', null],
    ['Viết 5 câu Toán và 5 câu Khoa học', null],
    ['Write 5 Reading questions about mathematics', null],
    ['Math questions and a reading passage', null],
    ['Một bài đọc về các nhà toán học', null],
  ]);
});

test('only the head of a message is read: its first line, cut at the first colon, at most 400 characters', () => {
  assert.equal(requestedSection('Viết 10 câu Toán'.normalize('NFD')), 'MATH', 'decomposed accents are read as composed');
  assert.equal(requestedSection('  tư   duy\tđọc hiểu  '), 'READING', 'any spacing between the words of a phrase');
  // Pasted material after a line break or a colon names no section the owner asks for: the writer's batch is checked instead.
  const passage = 'Các nhà khoa học đã đo nhiệt độ của nước biển trong nhiều năm. '.repeat(8);
  assert.equal(requestedSection(`Viết 5 câu hỏi cho đoạn sau:\n${passage}`), null);
  assert.equal(requestedSection(`Viết 5 câu hỏi cho đoạn sau: ${passage}`), null, 'a passage pasted on the same line, after the colon');
  assert.equal(requestedSection(`Viết 5 câu Toán\n${passage}`), 'MATH', 'the request on the first line, the material below it');
  assert.equal(requestedSection('Viết 5 câu hỏi\nmôn Toán'), null, 'a second line is never read');
  assert.equal(requestedSection('Yêu cầu: Viết 5 câu Toán'), null, 'nothing after the first colon is read');
  // A long request is still a request: only its first 400 characters are read.
  assert.equal(requestedSection(`Viết 5 câu hỏi Toán ${'x'.repeat(381)}`), 'MATH', 'over 400 characters');
  assert.equal(requestedSection(`Viết 5 câu hỏi Toán ${'x'.repeat(380)}`), 'MATH', '400 characters');
  const detailed = `Viết 10 câu Toán về hàm số bậc hai, 3 câu dễ, 4 câu trung bình, 3 câu khó; ${'mỗi câu có bốn phương án và lời giải ngắn gọn, '.repeat(10)}`;
  assert.ok(detailed.length > 400);
  assert.equal(requestedSection(detailed), 'MATH', 'a detailed one-line request');
  assert.equal(`${'x'.repeat(391)} câu Toán`.length, 400);
  assert.equal(requestedSection(`${'x'.repeat(391)} câu Toán`), 'MATH', 'a section word that ends at the 400th character is read');
  assert.equal(requestedSection(`${'x'.repeat(392)} câu Toán`), null, 'one that ends after it is not');
});
