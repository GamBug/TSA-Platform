// The owner command bank:rate-difficulty on a disposable Bank: export, apply and set with a backup; the rows survive a restore.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { runApply, runExport, runSet } from '../../../scripts/difficulty-rate.mjs';
import { readLatestRatings } from '../../../src/local/difficulty-store.mjs';
import { startPersistentPostgres } from '../../../src/local/postgres.mjs';
import { startDisposablePostgres } from '../database/foundation/postgres.mjs';
import { buildPublishedBank, choice, silent } from './published-bank-fixture.mjs';

const exec = promisify(execFile);

test('bank:rate-difficulty export, apply and set work on a Bank with a backup, and the rows survive a restore', { timeout: 240_000 }, async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-difficulty-command-'));
  await chmod(root, 0o700);
  let restore;
  t.after(async () => { await restore?.stop(); await rm(root, { recursive: true, force: true }); });
  const dataDirectory = path.join(root, 'bank'), outDir = path.join(root, 'out');
  const versions = await buildPublishedBank(dataDirectory, [choice('Stem one', 'a'), choice('Stem two', 'b'), choice('Stem three', 'c')]);
  const { records } = await runExport({ dataDirectory, outDir, log: silent });
  assert.deepEqual(records.map((record) => record.versionId).sort(), [...versions].sort());
  assert.ok(records.every((record) => record.view.key.optionId && record.view.prompt.startsWith('Stem')));
  assert.equal((await readFile(path.join(outDir, 'questions.jsonl'), 'utf8')).trim().split('\n').length, 3);
  const rating = (record, role, level) => ({ versionId: record.versionId, contentHash: record.contentHash, role, rater: role, level, steps: level === 'M3' ? 4 : 2,
    sources: 1, transformation: 'INFERENCE', familiarity: 'VARIATION', lures: 1, seconds: 60, reason: 'r' });
  const [one, two, three] = records;
  await writeFile(path.join(outDir, 'ratings.jsonl'), [rating(one, 'A', 'M3'), rating(one, 'B', 'M3'), rating(two, 'A', 'M2'), rating(two, 'B', 'M2'),
    rating(three, 'A', 'M1'), rating(three, 'B', 'M3')].map((line) => JSON.stringify(line)).join('\n') + '\n');
  const dry = await runApply({ dataDirectory, outDir, log: silent });
  assert.equal(dry.applied, 0);
  assert.equal(dry.phrase, 'APPLY 2 RATINGS');
  assert.deepEqual(dry.plan.needsOwner.map((item) => item.versionId), [three.versionId]);
  await assert.rejects(runApply({ dataDirectory, outDir, confirm: 'APPLY 3 RATINGS', log: silent }), /does not match/);
  const done = await runApply({ dataDirectory, outDir, confirm: 'APPLY 2 RATINGS', log: silent });
  assert.equal(done.applied, 2);
  assert.match(done.backup, /bank-backups/);
  assert.equal((await runApply({ dataDirectory, outDir, log: silent })).phrase, 'APPLY 0 RATINGS', 'a second apply writes nothing');
  // The owner settles the EASY-against-HARD question.
  const phrase = (await runSet({ dataDirectory, outDir, versionId: three.versionId, level: 'M2', log: silent })).phrase;
  await assert.rejects(runSet({ dataDirectory, outDir, versionId: three.versionId, level: 'M2', confirm: 'SET M3 x', log: silent }), /does not match/);
  const set = await runSet({ dataDirectory, outDir, versionId: three.versionId, level: 'M2', confirm: phrase, log: silent });
  assert.equal(set.applied, 1);
  const database = await startPersistentPostgres(dataDirectory);
  let latest;
  try { latest = await readLatestRatings(database.ownerPool); } finally { await database.stop(); }
  assert.deepEqual(Object.fromEntries([...latest].map(([id, value]) => [id, [value.level, value.confidence, value.decidedBy]])), {
    [one.versionId]: ['HARD', 'HIGH', 'ensemble'], [two.versionId]: ['MEDIUM', 'HIGH', 'ensemble'], [three.versionId]: ['MEDIUM', 'OWNER', 'owner'] });
  assert.deepEqual(latest.get(three.versionId).raters.map((rater) => rater.level), ['M1', 'M3'], 'the owner row keeps the raters\' evidence');
  // Restore the backup the set command took (it holds the two applied ratings) into a fresh cluster.
  restore = await startDisposablePostgres();
  const { stdout: bindir } = await exec('pg_config', ['--bindir']);
  const c = restore.connectionConfig;
  await exec(path.join(bindir.trim(), 'psql'), ['--host', c.host, '--port', String(c.port), '--username', c.user, '--dbname', c.database, '--quiet',
    '--file', path.join(set.backup, 'roles.sql')], { env: { PATH: process.env.PATH, LANG: 'C.UTF-8' } }).catch(() => {});
  await exec(path.join(bindir.trim(), 'pg_restore'), ['--host', c.host, '--port', String(c.port), '--username', c.user, '--dbname', c.database,
    '--exit-on-error', path.join(set.backup, 'database.dump')], { env: { PATH: process.env.PATH, LANG: 'C.UTF-8' } });
  const restored = await readLatestRatings(restore.pool);
  assert.deepEqual([...restored.keys()].sort(), [one.versionId, two.versionId].sort());
  assert.equal(restored.get(one.versionId).level, 'HARD');
});
