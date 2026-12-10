import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createSlidingWindowLimiter } from '../../src/http/guest-rate-limit.mjs';
import {
  createStudentFeedbackHandler,
  createStudentFeedbackStore,
  matchSnapshotQuestion,
  sanitizeFeedbackNote,
  validateFeedbackSubmission,
} from '../../src/local/student-feedback.mjs';

const ORIGIN = 'http://127.0.0.1:4180';
const ATTEMPT_ID = '00000000-0000-4000-8000-000000000001';
const SLOT_ID = '00000000-0000-4000-8000-000000000002';

test('validateFeedbackSubmission enforces choice allowlists, priority defaults, and note sanitization', () => {
  const q = validateFeedbackSubmission({
    scope: 'in_exam',
    choices: ['WRONG_KEY', 'UNCLEAR_PROMPT'],
    note: '  <b>Sai</b>   đáp án\u0007 ở bước 2  ',
    section: 'math',
    attemptId: ATTEMPT_ID,
    slotId: SLOT_ID,
    apiVersion: 'v5',
  });
  assert.equal(q.scope, 'in_exam');
  assert.deepEqual(q.choices, ['WRONG_KEY', 'UNCLEAR_PROMPT']);
  assert.equal(q.priority, 'high');
  assert.equal(q.note, 'Sai đáp án ở bước 2');
  assert.equal(q.section, 'MATH');
  assert.deepEqual(q.questionRef, { attemptId: ATTEMPT_ID, slotId: SLOT_ID, apiVersion: 'v5' });

  const g = validateFeedbackSubmission({
    scope: 'general',
    choices: ['FEATURE_REQUEST'],
    priority: 'medium',
    note: 'x'.repeat(600),
  });
  assert.equal(g.priority, 'medium');
  assert.equal(g.note.length, 500);
  assert.equal(g.questionRef, null);

  assert.equal(sanitizeFeedbackNote('  <script>alert(1)</script>   '), 'alert(1)');
  assert.equal(sanitizeFeedbackNote('   '), null);

  assert.throws(() => validateFeedbackSubmission({ scope: 'in_exam', choices: ['SLOW_SPEED'], attemptId: ATTEMPT_ID, slotId: SLOT_ID, apiVersion: 'v5' }),
    /Unsupported feedback choice code/);
  assert.throws(() => validateFeedbackSubmission({ scope: 'general', choices: [] }), /1 to 3/);
  assert.throws(() => validateFeedbackSubmission({ scope: 'in_exam', choices: ['WRONG_KEY'], attemptId: 'bad', slotId: SLOT_ID, apiVersion: 'v5' }),
    /valid attemptId/);
});

test('matchSnapshotQuestion prefers eligible APPROVED versions and resolves displayId', () => {
  const content = [{ type: 'text', text: 'Tìm nghiệm của phương trình $x^2 - 1 = 0$.' }];
  const snapshot = {
    summaries: [
      { versionId: 'v-draft', displayId: 'Q-DRAFT001', section: 'MATH', state: 'DRAFT', eligible: false, interactionType: 'SINGLE_CHOICE', preview: 'Tìm nghiệm' },
      { versionId: 'v-live', displayId: 'MATH-261207-000001', section: 'MATH', state: 'APPROVED', eligible: true, interactionType: 'SINGLE_CHOICE', preview: 'Tìm nghiệm' },
    ],
    detail: (id) => ({
      'v-draft': { versionId: 'v-draft', content, interaction: { type: 'SINGLE_CHOICE' } },
      'v-live': { versionId: 'v-live', content, interaction: { type: 'SINGLE_CHOICE' } },
    })[id],
  };
  const resolved = matchSnapshotQuestion(snapshot, { ordinal: 5, content, interaction: { type: 'SINGLE_CHOICE' } }, { section: 'MATH', apiVersion: 'v5' });
  assert.equal(resolved.versionId, 'v-live');
  assert.equal(resolved.displayId, 'MATH-261207-000001');
  assert.equal(resolved.ordinal, 5);
  assert.equal(resolved.apiVersion, 'v5');
});

test('student feedback store persists 0600 JSONL, compacts safely, and updates status', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-feedback-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const filePath = path.join(dir, 'student-feedback.jsonl');
  const store = createStudentFeedbackStore({ filePath, maxEntries: 3 });

  const a = await store.append({ scope: 'general', choices: ['SLOW_SPEED'], priority: 'medium', note: 'first' });
  const b = await store.append({ scope: 'general', choices: ['MOBILE_UX'], priority: 'medium', note: 'second' });
  const c = await store.append({ scope: 'in_exam', choices: ['WRONG_KEY'], priority: 'high', section: 'MATH', questionRef: { versionId: 'v1', displayId: 'Q-1', preview: 'p', ordinal: 1, apiVersion: 'v4' } });

  const fileStat = await stat(filePath);
  assert.equal(fileStat.mode & 0o777, 0o600);

  const updated = await store.updateStatus({ id: b.id, status: 'RESOLVED', actor: 'AdminBao' });
  assert.equal(updated.ok, true);
  assert.equal(updated.item.status, 'RESOLVED');
  assert.equal(updated.item.reviewedBy, 'AdminBao');

  // Appending 4th entry when maxEntries=3 evicts RESOLVED entry (b) before NEW entries (a, c).
  const d = await store.append({ scope: 'general', choices: ['OTHER'], priority: 'low', note: 'fourth' });
  const listed = await store.list();
  assert.equal(listed.items.length, 3);
  assert.equal(listed.items.some((item) => item.id === b.id), false);
  assert.equal(listed.items.some((item) => item.id === a.id), true);
  assert.equal(listed.items.some((item) => item.id === c.id), true);
  assert.equal(listed.items.some((item) => item.id === d.id), true);
  assert.equal(await store.newCount(), 3);

  const missing = await store.updateStatus({ id: 'missing-id', status: 'REVIEWED', actor: 'AdminBao' });
  assert.equal(missing.ok, false);
});

test('POST /local/feedback enforces origin, rate limit, body limit, attempt ownership, and zero ID leakage', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-feedback-http-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const filePath = path.join(dir, 'student-feedback.jsonl');
  const store = createStudentFeedbackStore({ filePath });
  let clock = 1_000_000;
  const limiter = createSlidingWindowLimiter({ limit: 2, windowMilliseconds: 3_600_000, now: () => clock });
  const handler = createStudentFeedbackHandler({
    store,
    trustedOrigin: ORIGIN,
    limiter,
    resolveQuestionRef: async (_req, ref) => {
      if (ref.attemptId !== ATTEMPT_ID || ref.slotId !== SLOT_ID) {
        return { ok: false, status: 404, code: 'NOT_FOUND' };
      }
      return {
        ok: true,
        questionRef: {
          versionId: 'secret-version-uuid-9999',
          displayId: 'SECRET-DISPLAY-ID-9999',
          preview: 'Câu hỏi bí mật',
          ordinal: 4,
          apiVersion: ref.apiVersion,
          section: 'READING',
        },
      };
    },
  });

  const post = (body, { origin = ORIGIN, ip = '203.0.113.10', raw } = {}) => handler(
    new Request(`${ORIGIN}/local/feedback`, {
      method: 'POST',
      headers: {
        host: new URL(ORIGIN).host,
        ...(origin ? { origin } : {}),
        'content-type': 'application/json',
      },
      body: raw ?? JSON.stringify(body),
    }),
    { clientIp: ip },
  );

  // Cross-origin rejected
  const badOrigin = await post({ scope: 'general', choices: ['OTHER'] }, { origin: 'https://evil.example' });
  assert.equal(badOrigin.status, 403);

  // Foreign attempt rejected without leaking anything
  const foreign = await post({
    scope: 'in_exam',
    choices: ['WRONG_KEY'],
    attemptId: '00000000-0000-4000-8000-000000000099',
    slotId: SLOT_ID,
    apiVersion: 'v5',
  }, { ip: '203.0.113.9' });
  assert.equal(foreign.status, 404);

  // Valid in-exam submission: returns { ok: true, id } ONLY (no internal IDs or keys)
  const okQuestion = await post({
    scope: 'in_exam',
    choices: ['WRONG_KEY'],
    note: '<script>x</script> Đáp án sai',
    attemptId: ATTEMPT_ID,
    slotId: SLOT_ID,
    apiVersion: 'v5',
    section: 'READING',
  });
  assert.equal(okQuestion.status, 201);
  const qText = await okQuestion.text();
  assert.equal(qText.includes('secret-version-uuid-9999'), false);
  assert.equal(qText.includes('SECRET-DISPLAY-ID-9999'), false);
  const qJson = JSON.parse(qText);
  assert.deepEqual(Object.keys(qJson).sort(), ['id', 'ok']);

  // Oversize body rejected with 413 (counts against limiter or separate IP)
  const huge = await post(null, { ip: '203.0.113.11', raw: JSON.stringify({ scope: 'general', choices: ['OTHER'], note: 'a'.repeat(4500) }) });
  assert.equal(huge.status, 413);

  // Valid general submission, then 3rd request from same IP hits rate limit 429
  const okGeneral = await post({ scope: 'general', choices: ['MOBILE_UX'] });
  assert.equal(okGeneral.status, 201);
  const limited = await post({ scope: 'general', choices: ['OTHER'] });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);

  const persisted = await readFile(filePath, 'utf8');
  assert.equal(persisted.includes('203.0.113.10'), false, 'zero IP/personal data persisted');
  assert.equal(persisted.includes('secret-version-uuid-9999'), true, 'admin store keeps resolved versionId');
});
