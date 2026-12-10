// Usage: node scripts/verify-simulation-capacity.mjs CLOSED_BANK PRIVATE_OUTPUT_DIRECTORY
// The input stays closed. Only a fresh cp -a copy receives guest attempts and snapshots.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ensureRuntimeRoles, startPersistentPostgres } from '../src/local/postgres.mjs';
import { applyPublicDemoSpeedups } from '../src/local/public-demo-speedups.mjs';
import { seedUniDemoOfferings } from '../src/local/uni-demo-seed.mjs';
import { createAttemptService } from '../src/modules/attempts/service.mjs';
import { migrate } from '../src/modules/database/migrate.mjs';
import { createDatabasePool } from '../src/modules/database/pool.mjs';
import { createLocalSyntheticIdentityService, preparePublicGuestIdentity } from '../src/modules/identity/local-synthetic.mjs';

const [sourcePath, outputPath] = process.argv.slice(2);
if (!sourcePath || !outputPath) throw new Error('Supply a closed source Bank and a private output directory.');
const source = await realpath(sourcePath);
const output = path.resolve(outputPath);
assert(!output.startsWith(source + '/') && source !== output, 'Output must be outside the source Bank');
assert.equal((await readFile(path.join(source, '.tsa-track-b-cluster'), 'utf8')).trim(), 'track-b-local-cluster/1');
const pgBin = process.env.PG_BIN ?? execFileSync('pg_config', ['--bindir'], { encoding: 'utf8' }).trim();
const control = () => execFileSync(path.join(pgBin, 'pg_controldata'), [source],
  { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
const before = control();
assert.match(before, /^Database cluster state:\s+shut down\s*$/m);
await mkdir(output, { recursive: true, mode: 0o700 });
assert.equal(await realpath(output), output, 'Output must not contain symlinks');
assert.equal((await stat(output)).mode & 0o077, 0, 'Output directory must be private');
const run = await mkdtemp(path.join(output, 'run-'));
const dataDirectory = path.join(run, 'bank');
execFileSync('cp', ['-a', '--', source, dataDirectory]);
assert.equal(control(), before, 'Source Bank changed during cold copy');
const env = { NODE_ENV: 'test', LOCAL_SYNTHETIC_ONLY: 'true', LOCAL_AUTH_TRUSTED_ORIGIN: 'http://127.0.0.1' };
const db = await startPersistentPostgres(dataDirectory, { pgBin });
let examPool, identityPool;
try {
  await migrate(db.ownerPool);
  await ensureRuntimeRoles(db.ownerPool, { student: true });
  await preparePublicGuestIdentity(db.ownerPool, { env, guestPool: 1 });
  await applyPublicDemoSpeedups(db.ownerPool);
  const stock = await seedUniDemoOfferings(db.ownerPool);
  const offering = stock.offerings.find(({ kind }) => kind === 'FULL_SIMULATION');
  assert(offering, 'No supported full simulation offering');
  const required = { MATH: 40, READING: 20, SCIENCE: 40 };
  assert.deepEqual(stock.fullSimulation.required, required);
  const upperBound = Math.min(...Object.entries(required).map(([s, count]) => Math.floor(stock.deliverable[s] / count)));
  console.log(JSON.stringify({ deliverable: stock.deliverable, upperBound }));
  examPool = createDatabasePool({ ...db.connectionConfig, user: 'tsa_track_b_exam' });
  identityPool = createDatabasePool({ ...db.connectionConfig, user: 'tsa_track_b_identity' });
  const identityService = await createLocalSyntheticIdentityService(identityPool, { env, guestPool: 1 });
  const { principal } = await identityService.startGuestSession();
  const service = createAttemptService({ examPool, identityService, enableFullSimulation: true, enableMixedSimulation: true,
    createRate: { capacity: 100, refillPerSecond: 10 } });
  const forms = [], questionIds = new Set(), versionIds = new Set(), bundles = new Set(), stimuli = new Set();
  for (let index = 0; index < upperBound; index++) {
    const created = await service.create(principal, randomUUID(), { blueprintVersionId: offering.blueprintVersionId });
    assert.equal(created.status, 201);
    const { attemptId } = created.body;
    assert.equal((await service.start(principal, attemptId, randomUUID())).status, 200);
    for (const sectionId of ['reading', 'science']) {
      assert.equal((await service.switchSection(principal, attemptId, randomUUID(), { sectionId })).status, 200);
    }
    assert.equal((await service.submit(principal, attemptId, randomUUID())).status, 200);
    const { rows } = await db.ownerPool.query(`
      SELECT a.form_id, s.section_id, s.ordinal, s.question_id, s.question_version_id, s.bundle_id,
             bm.bundle_id AS expected_bundle, bm.ordinal AS bundle_ordinal, v.stimulus_version_id, b.stimulus_version_id AS bundle_stimulus,
             (SELECT COUNT(*)::int FROM tsa.bundle_members m WHERE m.bundle_id = bm.bundle_id) AS bundle_size
      FROM tsa.attempts a JOIN tsa.form_slots s USING (form_id)
      JOIN tsa.question_versions v ON v.id = s.question_version_id
      LEFT JOIN tsa.bundle_members bm ON bm.question_version_id = v.id LEFT JOIN tsa.bundles b ON b.id = bm.bundle_id
      WHERE a.id = $1 AND a.reuse_mode = 'NEW_ONLY' AND a.state = 'SUBMITTED' AND a.user_id = $2
        AND v.taxonomy_version_id = $3 ORDER BY s.ordinal`, [attemptId, principal.userId, offering.taxonomyVersionId]);
    const sections = {};
    for (const [section, count] of Object.entries(required)) {
      sections[section] = rows.filter(row => row.section_id === section.toLowerCase()).length;
      assert.equal(sections[section], count, 'Incorrect sealed section size');
    }
    assert.equal(rows.length, 100);
    const byBundle = new Map();
    for (const row of rows) {
      assert(!questionIds.has(row.question_id), 'Question appeared twice');
      assert(!versionIds.has(row.question_version_id), 'Version appeared twice');
      questionIds.add(row.question_id);
      versionIds.add(row.question_version_id);
      assert.equal(row.bundle_id, row.expected_bundle);
      assert.equal(row.stimulus_version_id, row.bundle_stimulus);
      if (row.bundle_id) {
        const members = byBundle.get(row.bundle_id) ?? [];
        members.push(row);
        byBundle.set(row.bundle_id, members);
      }
    }
    for (const [bundleId, members] of byBundle) {
      assert(!bundles.has(bundleId), 'Bundle appeared twice');
      bundles.add(bundleId);
      const first = members[0];
      assert(!stimuli.has(first.stimulus_version_id), 'Passage appeared twice');
      stimuli.add(first.stimulus_version_id);
      assert.equal(members.length, first.bundle_size, 'Incomplete bundle');
      assert(members.every((row, i) => row.section_id === first.section_id && row.ordinal === first.ordinal + i
        && (i === 0 || row.bundle_ordinal > members[i - 1].bundle_ordinal)), 'Bundle order or placement changed');
    }
    forms.push({ attemptId, formId: rows[0].form_id, sections, bundles: byBundle.size, slots: rows });
    console.log(JSON.stringify({ form: index + 1, sections, bundles: byBundle.size }));
  }
  const summary = { deliverable: stock.deliverable, upperBound, committedForms: forms.length, uniqueQuestions: questionIds.size,
    uniqueVersions: versionIds.size, wholeBundles: bundles.size, uniquePassages: stimuli.size };
  await writeFile(path.join(run, 'witness.json'), JSON.stringify({ summary, forms }), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(summary));
} finally {
  try { await Promise.all([examPool?.end(), identityPool?.end()]); } finally { await db.stop(); }
}
