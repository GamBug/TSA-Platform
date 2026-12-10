import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createAllocationService } from '../../../src/modules/assembly/allocation.mjs';
import { appendDifficultyRating } from '../../../src/local/difficulty-store.mjs';
import { jsonDigest } from '../../../src/modules/bank/common.mjs';
import { withTransaction } from '../../../src/modules/database/pool.mjs';
import { createAllocationFixture } from './fixtures.mjs';

async function registerMathSectionBlueprint(fixture) {
  const config = structuredClone(fixture.blueprint.config);
  config.name = `Math section test shaped ${randomUUID()}`;
  config.sections = [{ id: 'math-section-test', section: 'MATH', count: 40, durationSeconds: 3600 }];
  config.quotas = [];
  const blueprintId = randomUUID();
  const versionId = randomUUID();
  const contentHash = jsonDigest(config);
  await fixture.pool.query('INSERT INTO tsa.blueprints(id,name) VALUES($1,$2)', [blueprintId, config.name]);
  await fixture.pool.query(
    `INSERT INTO tsa.blueprint_versions(id,blueprint_id,taxonomy_version_id,version_no,schema_version,config,content_hash)
     VALUES($1,$2,$3,1,'blueprint/1',$4::jsonb,$5)`,
    [versionId, blueprintId, config.taxonomyVersionId, JSON.stringify(config), contentHash],
  );
  await fixture.pool.query(
    `INSERT INTO tsa.blueprint_offerings(blueprint_version_id,enabled,available_from,available_until,start_ttl_seconds)
     VALUES($1,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day',600)`,
    [versionId],
  );
  return { versionId, contentHash, config };
}

test('ADR-012 / migration 037 shapes 40-question Math section test to exact 4:3:3 and falls back when stock is short', { timeout: 120_000 }, async (t) => {
  // 84 questions: 20 EASY, 32 MEDIUM, 32 HARD -> enough for 1 shaped 4:3:3 test (16/12/12), leaving 4 EASY for test 2 (fallback!).
  const fixture = await createAllocationFixture({ questionCount: 84 });
  t.after(() => fixture.close());
  const sectionBp = await registerMathSectionBlueprint(fixture);

  const levelsByVersion = new Map();
  await withTransaction(fixture.pool, async (client) => {
    for (let i = 0; i < fixture.questions.length; i += 1) {
      const q = fixture.questions[i];
      const level = i < 20 ? 'EASY' : i < 52 ? 'MEDIUM' : 'HARD';
      levelsByVersion.set(q.versionId, level);
      await appendDifficultyRating(client, {
        versionId: q.versionId,
        contentHash: q.contentHash,
        actor: 'test:difficulty-shaping',
        level,
        confidence: 'HIGH',
        decidedBy: 'ensemble',
        raters: [
          { role: 'A', rater: 'test-a', level: level === 'EASY' ? 'M1' : level === 'MEDIUM' ? 'M2' : 'M3' },
          { role: 'B', rater: 'test-b', level: level === 'EASY' ? 'M1' : level === 'MEDIUM' ? 'M2' : 'M3' },
        ],
      });
    }
  });

  // Verify tsa.assembly_difficulty_ratings works for tsa_exam and exposes only rated levels.
  const ratings = await withTransaction(fixture.examPool, async (client) => {
    await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [fixture.principals.studentA.userId]);
    return (await client.query('SELECT tsa.assembly_difficulty_ratings($1::uuid[]) AS r',
      [fixture.questions.map((q) => q.versionId)])).rows[0].r;
  }, { role: 'tsa_exam' });
  assert.equal(Object.keys(ratings).length, 84);
  assert.equal(ratings[fixture.questions[0].versionId], 'EASY');
  assert.equal(ratings[fixture.questions[25].versionId], 'MEDIUM');
  assert.equal(ratings[fixture.questions[60].versionId], 'HARD');

  const shapedAlloc = createAllocationService({
    examPool: fixture.examPool,
    identityService: fixture.identityService,
    enableDifficultyShaping: true,
  });

  // First test for studentA: exact 16 EASY / 12 MEDIUM / 12 HARD.
  const first = await shapedAlloc.create(fixture.principals.studentA, randomUUID(), { blueprintVersionId: sectionBp.versionId });
  assert.equal(first.status, 201);
  const firstSlots = (await fixture.pool.query('SELECT question_version_id FROM tsa.form_slots WHERE form_id=$1', [first.body.formId])).rows;
  assert.equal(firstSlots.length, 40);
  const counts1 = { EASY: 0, MEDIUM: 0, HARD: 0 };
  for (const row of firstSlots) counts1[levelsByVersion.get(row.question_version_id)] += 1;
  assert.deepEqual(counts1, { EASY: 16, MEDIUM: 12, HARD: 12 });

  // Cancel first attempt so studentA can create a second test; only 4 EASY unseen remain -> automatic unshaped fallback succeeds!
  await fixture.pool.query("UPDATE tsa.attempts SET state='CANCELLED', closed_at=clock_timestamp(), cancellation_reason='FORM_WITHDRAWN' WHERE id=$1", [first.body.attemptId]);
  const second = await shapedAlloc.create(fixture.principals.studentA, randomUUID(), { blueprintVersionId: sectionBp.versionId });
  assert.equal(second.status, 201);
  const secondSlots = (await fixture.pool.query('SELECT question_version_id FROM tsa.form_slots WHERE form_id=$1', [second.body.formId])).rows;
  assert.equal(secondSlots.length, 40);
  const overlap = secondSlots.filter((row) => firstSlots.some((f) => f.question_version_id === row.question_version_id));
  assert.equal(overlap.length, 0, 'second test must still draw 40 unseen questions');

  // Security check: narrowed manifest with a tampered rightsVersions array is rejected as STALE even with shaping enabled.
  const runRow = (await fixture.pool.query('SELECT manifest FROM tsa.assembly_runs WHERE id=(SELECT assembly_run_id FROM tsa.forms WHERE id=$1)', [first.body.formId])).rows[0];
  const tamperedPlan = {
    manifest: { ...runRow.manifest, rightsVersions: [] },
    manifestBytes: '{}',
    manifestHash: 'sha256:' + '0'.repeat(64),
    historyRevision: '1',
    offeringRevision: '1',
    result: { status: 'SUCCESS', slots: [] },
    snapshots: [],
  };
  await fixture.pool.query("UPDATE tsa.attempts SET state='CANCELLED', closed_at=clock_timestamp(), cancellation_reason='FORM_WITHDRAWN' WHERE id=$1", [second.body.attemptId]);
  const tamperedOutcome = await withTransaction(fixture.examPool, async (client) => {
    await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [fixture.principals.studentA.userId]);
    await client.query("SELECT set_config('tsa.enable_difficulty_shaping','true',true)");
    return (await client.query('SELECT tsa.assembly_commit_personal($1,$2,$3::jsonb) AS result',
      [randomUUID(), 'sha256:' + '1'.repeat(64), JSON.stringify(tamperedPlan)])).rows[0].result;
  }, { role: 'tsa_exam' });
  assert.equal(tamperedOutcome.status, 'STALE');
});
