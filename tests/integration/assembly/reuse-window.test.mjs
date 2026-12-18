import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createAllocationService } from '../../../src/modules/assembly/allocation.mjs';
import { jsonDigest } from '../../../src/modules/bank/common.mjs';
import { withTransaction } from '../../../src/modules/database/pool.mjs';
import { createAllocationFixture } from './fixtures.mjs';

async function takeTest(fixture, service, principal, blueprintVersionId) {
  const created = await service.create(principal, randomUUID(), { blueprintVersionId });
  assert.equal(created.status, 201);
  const ids = (await fixture.pool.query('SELECT question_id FROM tsa.form_slots WHERE form_id=$1', [created.body.formId])).rows.map((row) => row.question_id);
  await fixture.pool.query("UPDATE tsa.attempts SET state='CANCELLED',cancellation_reason='FORM_WITHDRAWN' WHERE id=$1", [created.body.attemptId]);
  return new Set(ids);
}

const overlap = (a, b) => [...a].filter((id) => b.has(id)).length;

test('NEW_ONLY skips the last attempts only and narrows the window when unseen stock runs out', { timeout: 120_000 }, async (t) => {
  const fixture = await createAllocationFixture({ questionCount: 8, blueprintCount: 4 });
  t.after(() => fixture.close());
  const principal = fixture.principals.studentA;
  const blueprintVersionId = fixture.blueprint.versionId;
  const options = { examPool: fixture.examPool, identityService: fixture.identityService };
  const windowed = createAllocationService({ ...options, reuseWindowAttempts: 3 });

  const first = await takeTest(fixture, windowed, principal, blueprintVersionId);
  const second = await takeTest(fixture, windowed, principal, blueprintVersionId);
  assert.equal(first.size, 4);
  assert.equal(overlap(first, second), 0, 'the second test draws unseen questions');

  // Lifetime history (no window) has seen all eight questions, so a third test is refused as before.
  const lifetime = createAllocationService(options);
  await assert.rejects(lifetime.create(principal, randomUUID(), { blueprintVersionId }), (error) => error.code === 'INSUFFICIENT_UNSEEN_INVENTORY');

  // Window 3 and 2 still cover both tests; window 1 covers only the second, so the third test repeats the first.
  const third = await takeTest(fixture, windowed, principal, blueprintVersionId);
  assert.equal(overlap(third, second), 0, 'the latest test is never repeated while another choice exists');
  assert.deepEqual([...third].sort(), [...first].sort());

  // Window 0 allows any question; history keeps one row per question however often it is served.
  const anyQuestion = createAllocationService({ ...options, reuseWindowAttempts: 0 });
  assert.equal((await takeTest(fixture, anyQuestion, principal, blueprintVersionId)).size, 4);
  const history = await fixture.pool.query('SELECT count(*)::int AS rows, count(DISTINCT question_id)::int AS questions FROM tsa.student_question_history WHERE user_id=$1', [principal.userId]);
  assert.deepEqual(history.rows[0], { rows: 8, questions: 8 });

  // Another candidate's attempts never count.
  assert.equal((await takeTest(fixture, windowed, fixture.principals.studentB, blueprintVersionId)).size, 4);

  // The window setting accepts 0-99 only.
  assert.throws(() => createAllocationService({ ...options, reuseWindowAttempts: -1 }));
  const client = await fixture.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('tsa.reuse_window_attempts','all',true)");
    await assert.rejects(client.query('SELECT * FROM tsa_private.reuse_history($1)', [principal.userId]));
    await client.query('ROLLBACK');
  } finally { client.release(); }
});

const SPREAD_SUBTOPICS = [
  'MATH.NUM.NATURAL_INTEGERS', 'MATH.NUM.PRIMES_FACTORIZATION', 'MATH.NUM.FRACTIONS_DECIMALS', 'MATH.NUM.RATIONAL_REAL',
  'MATH.CALC.LIMITS_CONTINUITY', 'MATH.CALC.DERIVATIVES', 'MATH.CALC.MONOTONICITY_EXTREMA', 'MATH.CALC.EXP_LOG',
  'MATH.GEO.PLANE_GEOMETRY', 'MATH.GEO.COORDINATE_2D', 'MATH.GEO.PARALLEL_SPACE', 'MATH.GEO.COORDINATE_3D',
  'MATH.STAT.UNGROUPED_STATS', 'MATH.STAT.GROUPED_STATS', 'MATH.STAT.PROB_RULES_BAYES',
];
const topicOf = (code) => code.split('.').slice(0, 2).join('.');

async function registerMathSectionBlueprint(fixture) {
  const config = structuredClone(fixture.blueprint.config);
  config.name = `Math section test spread ${randomUUID()}`;
  config.sections = [{ id: 'math-section-test', section: 'MATH', count: 40, durationSeconds: 3600 }];
  config.quotas = [];
  const blueprintId = randomUUID(), versionId = randomUUID();
  await fixture.pool.query('INSERT INTO tsa.blueprints(id,name) VALUES($1,$2)', [blueprintId, config.name]);
  await fixture.pool.query(`INSERT INTO tsa.blueprint_versions(id,blueprint_id,taxonomy_version_id,version_no,schema_version,config,content_hash)
     VALUES($1,$2,$3,1,'blueprint/1',$4::jsonb,$5)`, [versionId, blueprintId, config.taxonomyVersionId, JSON.stringify(config), jsonDigest(config)]);
  await fixture.pool.query(`INSERT INTO tsa.blueprint_offerings(blueprint_version_id,enabled,available_from,available_until,start_ttl_seconds)
     VALUES($1,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day',600)`, [versionId]);
  return versionId;
}

test('a shaped Math test spreads handbook topics so one subtopic cannot fill it', { timeout: 180_000 }, async (t) => {
  const fixture = await createAllocationFixture({ questionCount: 60 });
  t.after(() => fixture.close());
  const blueprintVersionId = await registerMathSectionBlueprint(fixture);
  const subtopicOf = new Map();
  fixture.questions.forEach((question, index) => {
    subtopicOf.set(question.versionId, index < 30 ? 'MATH.ALG.EQUATIONS_SYSTEMS' : SPREAD_SUBTOPICS[(index - 30) % SPREAD_SUBTOPICS.length]);
  });
  for (const question of fixture.questions) {
    const code = subtopicOf.get(question.versionId);
    await fixture.pool.query(`INSERT INTO tsa.question_topic_labels(id,question_version_id,content_hash,section,topic_code,subtopic_code,labeller)
      VALUES($1,$2,$3,'MATH',$4,$5,'test:topic-spread')`, [randomUUID(), question.versionId, question.contentHash, topicOf(code), code]);
  }

  // Labels are append-only, bound to the version's content hash and readable by the exam role only through the function.
  const sample = fixture.questions[0];
  await assert.rejects(fixture.pool.query("UPDATE tsa.question_topic_labels SET labeller='x' WHERE question_version_id=$1", [sample.versionId]));
  await assert.rejects(fixture.pool.query(`INSERT INTO tsa.question_topic_labels(id,question_version_id,content_hash,section,topic_code,subtopic_code,labeller)
    VALUES($1,$2,$3,'MATH','MATH.ALG','MATH.ALG.OTHER','test')`, [randomUUID(), sample.versionId, `sha256:${'0'.repeat(64)}`]));
  await assert.rejects(fixture.pool.query(`INSERT INTO tsa.question_topic_labels(id,question_version_id,content_hash,section,topic_code,subtopic_code,labeller)
    VALUES($1,$2,$3,'READING','READING.LIT','READING.LIT.OTHER','test')`, [randomUUID(), sample.versionId, sample.contentHash]));
  await assert.rejects(fixture.examPool.query('SELECT 1 FROM tsa.question_topic_labels LIMIT 1'), (error) => error.code === '42501');
  const mapped = await withTransaction(fixture.examPool, async (client) => {
    await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [fixture.principals.studentA.userId]);
    return (await client.query('SELECT tsa.assembly_topic_labels($1::uuid[]) AS labels', [fixture.questions.map((q) => q.versionId)])).rows[0].labels;
  }, { role: 'tsa_exam' });
  assert.equal(Object.keys(mapped).length, 60);
  assert.deepEqual(mapped[sample.versionId], { topic: 'MATH.ALG', subtopic: 'MATH.ALG.EQUATIONS_SYSTEMS' });

  // Strict and subtopic-6 caps cannot fill 40 questions here (33 and 36), so the topic cap (12 per topic) applies.
  const service = createAllocationService({ examPool: fixture.examPool, identityService: fixture.identityService, enableDifficultyShaping: true });
  const created = await service.create(fixture.principals.studentA, randomUUID(), { blueprintVersionId });
  assert.equal(created.status, 201);
  const slots = (await fixture.pool.query('SELECT question_version_id FROM tsa.form_slots WHERE form_id=$1', [created.body.formId])).rows;
  assert.equal(slots.length, 40);
  const perTopic = {};
  for (const row of slots) { const topic = topicOf(subtopicOf.get(row.question_version_id)); perTopic[topic] = (perTopic[topic] ?? 0) + 1; }
  assert.ok(perTopic['MATH.ALG'] <= 12 && perTopic['MATH.ALG'] >= 10, JSON.stringify(perTopic));
  for (const count of Object.values(perTopic)) assert.ok(count <= 12, JSON.stringify(perTopic));
});
