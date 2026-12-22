// Explicit synthetic source Bank for rehearsing the university demo. It is built in
// its own disposable cluster and handed over as an archive, so the demo pipeline
// treats it exactly like the private Bank. Fixture approvals approve no real content.
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAllocationFixture } from '../tests/integration/assembly/fixtures.mjs';
import { bankRequest } from '../tests/integration/bank/harness.mjs';
import { backupLocalDatabase } from '../src/local/database-backup.mjs';
import { createPrivateTemplate } from '../src/local/seed.mjs';
import { createQuestionService } from '../src/modules/bank/questions.mjs';
import { createPublicationService } from '../src/modules/bank/publication.mjs';
import { jsonDigest } from '../src/modules/bank/common.mjs';
import { withTransaction } from '../src/modules/database/pool.mjs';

// Enough for one section test and one full test per synthetic student without repeating a question.
export const REHEARSAL_DEFAULT_COUNTS = Object.freeze({ MATH: 100, READING: 50, SCIENCE: 100 });
export const REHEARSAL_DEFAULT_QUEUE = Object.freeze({ inReview: 3, draft: 2 });
// Published numeric-answer Math items (question/2) for the numeric practice; the tests opt in explicitly.
export const REHEARSAL_DEFAULT_NUMERIC = 5;
// Published Math cloze and matching items (question/3), this many of each, so the mixed tests draw drag-and-drop too.
export const REHEARSAL_DEFAULT_INTERACTIONS = 15;
const MATCH_VARIANTS = Object.freeze([
  {
    rows: [{ id: 'a', label: '$y=\\sin x+\\sqrt3\\cos x$' }, { id: 'b', label: '$y=\\sqrt3\\sin x+\\cos x$' }],
    targets: [{ id: 'm1', label: 'Đồ thị $C_1$', maxUses: 1 }, { id: 'm2', label: '$-\\frac12$', maxUses: 1 }],
  },
  {
    rows: [{ id: 'a', label: 'Vectơ $\\vec u=(2;-2;1)$' }, { id: 'b', label: 'Thể tích $V$' }],
    targets: [{ id: 'm1', label: '$2\\sqrt3$', maxUses: 1 }, { id: 'm2', label: '$45\\pi\\mathrm{m}^3$', maxUses: 1 }],
  },
]);
const CLOZE_WORDS = Object.freeze(['sông', 'núi', 'biển', 'rừng', 'đồng']);
const DOMAINS = Object.freeze([
  { section: 'MATH', label: 'Toán học', skills: [['MATH_ALGEBRA', 'Đại số'], ['MATH_GEOMETRY', 'Hình học']] },
  { section: 'READING', label: 'Đọc hiểu', skills: [['READING_DETAIL', 'Tìm chi tiết'], ['READING_INFERENCE', 'Suy luận']] },
  { section: 'SCIENCE', label: 'Khoa học', skills: [['SCIENCE_PHYSICS', 'Vật lí'], ['SCIENCE_CHEMISTRY', 'Hoá học']] },
]);
const RUBRIC = Object.freeze(Object.fromEntries(
  ['correctness', 'unambiguous', 'relevant', 'language', 'explanation', 'rights'].map((key) => [key, true])));
const PARALLEL = 6;

const text = (value) => [{ type: 'text', text: value }];

async function inBatches(items, action) {
  const results = [];
  for (let start = 0; start < items.length; start += PARALLEL) {
    results.push(...await Promise.all(items.slice(start, start + PARALLEL).map(action)));
  }
  return results;
}

/**
 * One synthetic original paper, published in all three sections, for rehearsing pre-made papers: its slots take the
 * first published choice items of each section in order, and its last Math slot is a gap filled by a substitute. One
 * hand-picked full test holds its three sections.
 */
async function publishRehearsalPaper(pool) {
  const paperId = randomUUID(), actor = 'rehearsal';
  const lengths = { MATH: 40, READING: 20, SCIENCE: 40 };
  await withTransaction(pool, async (client) => {
    await client.query(`INSERT INTO tsa.original_papers(id,code,name,source_label,created_by)
      VALUES($1,'REHEARSAL-PAPER-A','Đề diễn tập A','Đề tổng hợp để diễn tập; không phải đề thi thật.',$2)`, [paperId, actor]);
    for (const [section, length] of Object.entries(lengths)) {
      await client.query('INSERT INTO tsa.original_paper_sections(paper_id,section,question_count) VALUES($1,$2,$3)', [paperId, section, length]);
      const versions = (await client.query(`SELECT v.id, v.content_hash FROM tsa.question_versions v
          JOIN tsa.question_workflow w ON w.question_version_id = v.id
         WHERE v.section::text = $1 AND v.schema_version = 'question/1' AND w.state::text = 'APPROVED'
         ORDER BY v.created_at, v.id LIMIT $2`, [section, length + 1])).rows;
      if (versions.length < length + 1) throw new Error(`The rehearsal Bank has too few ${section} items for a paper`);
      for (let ordinal = 1; ordinal <= length; ordinal += 1) {
        const gap = section === 'MATH' && ordinal === length;
        const row = versions[ordinal - 1];
        await client.query(`INSERT INTO tsa.original_paper_slots(id,paper_id,section,ordinal,source_number,question_version_id,content_hash,gap_reason,recorded_by)
          VALUES($1,$2,$3,$4,$4,$5,$6,$7,$8)`, [randomUUID(), paperId, section, ordinal, gap ? null : row.id, gap ? null : row.content_hash,
          gap ? 'MISSING' : null, actor]);
      }
      if (section === 'MATH') {
        await client.query('SELECT tsa_private.original_paper_fill($1,$2,$3,$4,$5)', [paperId, section, length, versions[length].id, actor]);
      }
    }
  });
  for (const section of Object.keys(lengths)) {
    await pool.query('SELECT tsa_private.original_paper_publish($1,$2,$3)', [paperId, section, 'rehearsal']);
  }
  await pool.query("SELECT tsa_private.original_paper_full_test_add('Full đề diễn tập 01',$1,$1,$1,'rehearsal')", [paperId]);
}

/**
 * Build the synthetic rehearsal Bank and return its archive.
 * `counts` are published items per section; `queue` adds unpublished staff-queue items; `papers` publishes one
 * synthetic original paper and one full test made of it.
 */
export async function buildRehearsalSource({ counts = REHEARSAL_DEFAULT_COUNTS, queue = REHEARSAL_DEFAULT_QUEUE, numeric = 0, interactions = 0, papers = false } = {}) {
  if (typeof papers !== 'boolean') throw new TypeError('papers must be boolean');
  for (const value of [...DOMAINS.map((domain) => counts[domain.section]), queue.inReview, queue.draft, numeric, interactions]) {
    if (!Number.isSafeInteger(value) || value < 0 || value > 200) throw new RangeError('Rehearsal counts must be integers from 0 through 200');
  }
  const directory = await mkdtemp(path.join(os.tmpdir(), 'tsa-uni-demo-rehearsal-'));
  let fixture;
  try {
    fixture = await createAllocationFixture({ questionCount: 0 });
    const taxonomyVersionId = randomUUID();
    const domains = DOMAINS.map((domain) => ({ ...domain, domainId: randomUUID(),
      skills: domain.skills.map(([code, label]) => ({ code, label, id: randomUUID() })) }));
    const definition = { schemaVersion: 'taxonomy/1', taxonomyVersionId, name: 'Synthetic rehearsal taxonomy', versionNo: 1,
      nodes: domains.flatMap((domain) => [
        { id: domain.domainId, code: domain.section, kind: 'DOMAIN', parentId: null, metadata: { label: domain.label } },
        ...domain.skills.map((skill) => ({ id: skill.id, code: skill.code, kind: 'SKILL', parentId: domain.domainId, metadata: { label: skill.label } })),
      ]) };
    await withTransaction(fixture.pool, async (client) => {
      await client.query('INSERT INTO tsa.taxonomy_versions(id,name,version_no,definition_hash) VALUES($1,$2,1,$3)',
        [taxonomyVersionId, definition.name, jsonDigest(definition)]);
      for (const node of definition.nodes) {
        await client.query(`INSERT INTO tsa.taxonomy_nodes(id,taxonomy_version_id,code,kind,parent_id,metadata)
          VALUES($1,$2,$3,$4,$5,$6::jsonb)`, [node.id, taxonomyVersionId, node.code, node.kind, node.parentId, JSON.stringify(node.metadata)]);
      }
    });

    const template = createPrivateTemplate(fixture.source);
    const createDraft = async (domain, index, lead, contentOverride = null) => {
      const key = ['a', 'b', 'c'][index % 3], label = key.toUpperCase();
      const formula = domain.section === 'MATH' && index % 5 === 0 ? ' với vectơ $\\vec u=(2;-2;1)$' : '';
      const response = await bankRequest(fixture.harness, fixture.browsers.author, '/api/v1/questions', {
        method: 'POST', key: randomUUID(), body: {
          schemaVersion: 'question/1', language: 'vi-VN', section: domain.section, taxonomyVersionId,
          domainId: domain.domainId, skillIds: [domain.skills[index % domain.skills.length].id], subskillIds: [],
          cognitiveLevel: null, targetDifficulty: 'EASY',
          content: contentOverride ?? text(`${lead} ${domain.label} số ${index + 1}${formula} (nội dung tổng hợp, không phải đề mẫu). Ghi chú tự viết nêu nhãn ${label}. Hãy chọn nhãn được nêu trong ghi chú.`),
          interaction: { type: 'SINGLE_CHOICE', options: ['a', 'b', 'c'].map((id) => ({ id, content: text(`Nhãn ${id.toUpperCase()}`) })) },
          answerKey: { type: 'SINGLE_CHOICE', optionId: key },
          explanation: text(`Ghi chú nêu nhãn ${label}. Câu hỏi tổng hợp chỉ dùng để diễn tập kỹ thuật.`),
          stimulusVersionId: null, evidenceRefs: template.evidenceRefs, origin: 'MANUAL', provenance: template.provenance,
        },
      });
      const draft = await response.json();
      if (response.status !== 201) throw new Error(`Rehearsal draft was rejected: ${draft.error?.code ?? response.status}`);
      return draft;
    };
    const publish = async (draft) => {
      const { workflow, principals } = fixture;
      await workflow.submitReview(principals.author, draft.versionId, randomUUID(), { expectedRevision: 1 });
      await workflow.confirmSingleton(principals.reviewer, draft.versionId, randomUUID(), {
        expectedRevision: 2, contentHash: draft.contentHash, reason: 'Synthetic rehearsal item; no other version exists.' });
      await workflow.review(principals.reviewer, draft.versionId, randomUUID(), {
        expectedRevision: 2, contentHash: draft.contentHash, decision: 'APPROVE', rubric: { ...RUBRIC },
        reason: 'Synthetic rehearsal fixture only; not a human review of real content.' });
    };

    for (const domain of domains) {
      await inBatches(Array.from({ length: counts[domain.section] }, (_, index) => index),
        async (index) => publish(await createDraft(domain, index, 'Câu diễn tập')));
    }
    // Numeric-answer Math items are question/2 and use the numeric services, as the numeric fixture does.
    if (numeric > 0) {
      const numericQuestions = await createQuestionService({ bankPool: fixture.bankPool, identityService: fixture.identityService, enableNumericQuestions: true });
      const numericWorkflow = await createPublicationService({ bankPool: fixture.bankPool, identityService: fixture.identityService,
        fixtureScopeId: fixture.fixtureScopeId, enableNumericQuestions: true });
      const mathDomain = domains[0];
      await inBatches(Array.from({ length: numeric }, (_, index) => index), async (index) => {
        const value = String(3 * (index + 2) + (index % 2 === 0 ? 0.5 : 0)).replace(/\.0$/u, '');
        const receipt = await numericQuestions.createQuestionDraft(fixture.principals.author, randomUUID(), {
          schemaVersion: 'question/2', language: 'vi-VN', section: 'MATH', taxonomyVersionId, domainId: mathDomain.domainId,
          skillIds: [mathDomain.skills[index % mathDomain.skills.length].id], subskillIds: [], cognitiveLevel: null, targetDifficulty: 'EASY',
          content: text(`Câu diễn tập trả lời số ${index + 1} (nội dung tổng hợp, không phải đề mẫu). Ghi chú tự viết nêu số ${value}. Hãy nhập số được nêu trong ghi chú.`),
          interaction: { type: 'NUMERIC_RESPONSE', label: index % 2 === 0 ? 'Nhập giá trị $x$ bằng số thập phân' : 'Nhập đáp án bằng số thập phân', format: 'DECIMAL' },
          answerKey: { type: 'NUMERIC_RESPONSE', value },
          explanation: text(`Ghi chú nêu số ${value}. Câu hỏi tổng hợp chỉ dùng để diễn tập kỹ thuật.`),
          stimulusVersionId: null, evidenceRefs: template.evidenceRefs, origin: 'MANUAL', provenance: template.provenance,
        });
        const draft = receipt.body;
        if (receipt.status !== 201 || !draft?.versionId) throw new Error('Rehearsal numeric draft was rejected');
        await numericWorkflow.submitReview(fixture.principals.author, draft.versionId, randomUUID(), { expectedRevision: 1 });
        await numericWorkflow.confirmSingleton(fixture.principals.reviewer, draft.versionId, randomUUID(), {
          expectedRevision: 2, contentHash: draft.contentHash, reason: 'Synthetic rehearsal item; no other version exists.' });
        await numericWorkflow.review(fixture.principals.reviewer, draft.versionId, randomUUID(), {
          expectedRevision: 2, contentHash: draft.contentHash, decision: 'APPROVE', rubric: { ...RUBRIC },
          reason: 'Synthetic rehearsal fixture only; not a human review of real content.' });
      });
    }
    // Cloze and matching Math items are question/3; each names its own answer so browser checks can answer it.
    if (interactions > 0) {
      const interactionQuestions = await createQuestionService({ bankPool: fixture.bankPool, identityService: fixture.identityService, enableClozeMatching: true });
      const interactionWorkflow = await createPublicationService({ bankPool: fixture.bankPool, identityService: fixture.identityService,
        fixtureScopeId: fixture.fixtureScopeId, enableClozeMatching: true });
      const mathDomain = domains[0];
      const items = Array.from({ length: interactions }, (_, index) => index).flatMap((index) => {
        const word = CLOZE_WORDS[index % CLOZE_WORDS.length], swapped = index % 2 === 0;
        const variant = MATCH_VARIANTS[index % MATCH_VARIANTS.length];
        return [{
          content: text(`Câu diễn tập điền khuyết ${index + 1} (nội dung tổng hợp, không phải đề mẫu). Ghi chú nêu từ cần điền: «${word}».`),
          interaction: { type: 'CLOZE', fields: [{ id: 'tu', label: index % 2 === 0 ? 'Từ cần điền cho $f(x)$' : 'Từ cần điền' }], maxLength: 40,
            normalization: { unicode: 'NFC', trim: 'OUTER', caseSensitive: true, diacritics: 'PRESERVE' } },
          answerKey: { type: 'CLOZE', acceptedValues: { tu: [word] } },
        }, {
          content: text(`Câu diễn tập ghép nối ${index + 1} (nội dung tổng hợp, không phải đề mẫu). Ghi chú nêu cách ghép: A với ${swapped ? 'Mục 2' : 'Mục 1'}, B với ${swapped ? 'Mục 1' : 'Mục 2'}.`),
          interaction: { type: 'MATCHING', rows: variant.rows.map((row) => ({ ...row })), targets: variant.targets.map((target) => ({ ...target })) },
          answerKey: { type: 'MATCHING', answers: swapped ? { a: 'm2', b: 'm1' } : { a: 'm1', b: 'm2' } },
        }];
      });
      await inBatches(items.map((item, index) => ({ ...item, index })), async ({ content, interaction, answerKey, index }) => {
        const receipt = await interactionQuestions.createQuestionDraft(fixture.principals.author, randomUUID(), {
          schemaVersion: 'question/3', language: 'vi-VN', section: 'MATH', taxonomyVersionId, domainId: mathDomain.domainId,
          skillIds: [mathDomain.skills[index % mathDomain.skills.length].id], subskillIds: [], cognitiveLevel: null, targetDifficulty: 'EASY',
          content, interaction, answerKey,
          explanation: text('Câu hỏi tổng hợp chỉ dùng để diễn tập kỹ thuật; đáp án được nêu trong ghi chú.'),
          stimulusVersionId: null, evidenceRefs: template.evidenceRefs, origin: 'MANUAL', provenance: template.provenance,
        });
        const draft = receipt.body;
        if (receipt.status !== 201 || !draft?.versionId) throw new Error(`Rehearsal ${interaction.type} draft was rejected`);
        await interactionWorkflow.submitReview(fixture.principals.author, draft.versionId, randomUUID(), { expectedRevision: 1 });
        await interactionWorkflow.confirmSingleton(fixture.principals.reviewer, draft.versionId, randomUUID(), {
          expectedRevision: 2, contentHash: draft.contentHash, reason: 'Synthetic rehearsal item; no other version exists.' });
        await interactionWorkflow.review(fixture.principals.reviewer, draft.versionId, randomUUID(), {
          expectedRevision: 2, contentHash: draft.contentHash, decision: 'APPROVE', rubric: { ...RUBRIC },
          reason: 'Synthetic rehearsal fixture only; not a human review of real content.' });
      });
    }
    // Unpublished items give the staff review queue something to show; students never receive them.
    const math = domains[0];
    await inBatches(Array.from({ length: queue.inReview }, (_, index) => index), async (index) => {
      const draft = await createDraft(math, 1_000 + index, 'Bản chờ rà soát');
      await fixture.workflow.submitReview(fixture.principals.author, draft.versionId, randomUUID(), { expectedRevision: 1 });
    });
    await inBatches(Array.from({ length: queue.draft }, (_, index) => index), (index) => {
      if (index === 0) {
        return createDraft(math, 2_000 + index, 'Bản nháp', text(
          `Bản nháp Toán học số 2001 với $\\vec u=(2;-2;1)$ ${'đều '.repeat(41)}tốc độ $4{,}5\\text{ m/s}$ (nội dung tổng hợp). Ghi chú tự viết nêu nhãn A.`,
        ));
      }
      if (index === 1) {
        return createDraft(math, 2_000 + index, 'Bản nháp', [
          { type: 'text', text: 'Bản nháp Toán học số 2002 cho đường tròn' },
          { type: 'math', tex: 'x^2+y^2+x-4y+\\frac14=0', display: false, accessibleText: 'phương trình đường tròn' },
          { type: 'text', text: '(nội dung tổng hợp). Ghi chú tự viết nêu nhãn B.' },
        ]);
      }
      return createDraft(math, 2_000 + index, 'Bản nháp');
    });

    if (papers) await publishRehearsalPaper(fixture.pool);

    const backup = await backupLocalDatabase({ connectionConfig: fixture.harness.database.connectionConfig,
      directory: path.join(directory, 'archive') });
    await fixture.close();
    fixture = null;
    let closing;
    return { archive: backup.archive, roles: backup.roles, directory, counts: { ...counts }, queue: { ...queue }, numeric,
      close() { closing ??= rm(directory, { recursive: true, force: true }); return closing; } };
  } catch (error) {
    await fixture?.close().catch(() => {});
    await rm(directory, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}
