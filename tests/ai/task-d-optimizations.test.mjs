import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {
  resolveServingPgSettingsFromEnv,
  TRANSIENT_PG_SETTINGS,
  validatePgSettings,
} from '../../src/local/postgres.mjs';
import { hasNewerServingWrites } from '../../src/local/database-backup.mjs';
import { parsePublicDemoEnvironment, startUniDemoFromEnvironment } from '../../scripts/start-uni-demo.mjs';

test('PG memory and JIT settings validation preserves safe ACID bounds', () => {
  assert.deepEqual(validatePgSettings(null), {});
  assert.deepEqual(resolveServingPgSettingsFromEnv({
    DEMO_PG_SHARED_BUFFERS: '64MB',
    DEMO_PG_WORK_MEM: '2MB',
    DEMO_PG_MAINTENANCE_WORK_MEM: '16MB',
    DEMO_PG_MAX_CONNECTIONS: '40',
    DEMO_PG_JIT: 'off',
  }), {
    shared_buffers: '64MB',
    work_mem: '2MB',
    maintenance_work_mem: '16MB',
    max_connections: 40,
    jit: 'off',
  });
  assert.equal(TRANSIENT_PG_SETTINGS.jit, 'off');
  assert.equal(TRANSIENT_PG_SETTINGS.max_connections, 16);

  assert.throws(() => validatePgSettings({ shared_buffers: '64MB; fsync=off' }), RangeError);
  assert.throws(() => validatePgSettings({ work_mem: '-1MB' }), RangeError);
  assert.throws(() => validatePgSettings({ max_connections: 9 }), RangeError);
  assert.throws(() => validatePgSettings({ max_connections: 501 }), RangeError);
  assert.throws(() => validatePgSettings({ jit: 'auto' }), RangeError);
});

test('hasNewerServingWrites detects newer committed attempts, answers, sessions, or scores', () => {
  const base = {
    attempts: 2,
    answers: 5,
    sessions: 3,
    scoreRuns: 1,
    resultReleases: 1,
    maxAttemptCreatedAt: '2026-12-14T10:00:00Z',
    maxAnswerSavedAt: '2026-12-14T10:05:00Z',
    maxSessionCreatedAt: '2026-12-14T10:00:00Z',
    maxScoreAt: '2026-12-14T10:06:00Z',
  };
  assert.equal(hasNewerServingWrites(base, base), false);
  assert.equal(hasNewerServingWrites({ ...base, answers: 6 }, base), true);
  assert.equal(hasNewerServingWrites({ ...base, attempts: 3 }, base), true);
  assert.equal(hasNewerServingWrites({ ...base, sessions: 4 }, base), true);
  assert.equal(hasNewerServingWrites({ ...base, maxAnswerSavedAt: '2026-12-14T10:05:01Z' }, base), true);
  assert.equal(hasNewerServingWrites(base, { ...base, answers: 6 }), false);
});

test('startUniDemoFromEnvironment rejects invalid persistent serving DB flags before opening PostgreSQL', async () => {
  assert.equal(parsePublicDemoEnvironment({ DEMO_PUBLIC: 'false' }), null);
  await assert.rejects(
    startUniDemoFromEnvironment({ env: { DEMO_PERSISTENT_SERVING_DB: 'maybe' } }),
    /DEMO_PERSISTENT_SERVING_DB must be true or false/,
  );
  await assert.rejects(
    startUniDemoFromEnvironment({ env: { DEMO_PERSISTENT_SERVING_DB: 'true' }, rehearsal: true }),
    /requires DEMO_SERVING_DB_DIRECTORY/,
  );
  assert.equal(path.basename('/var/lib/tsa/serving-db'), 'serving-db');
});
