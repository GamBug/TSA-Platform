import assert from 'node:assert/strict';
import { lstat, mkdir, mkdtemp, readdir, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { planBackupRetention, pruneOldBackups } from '../../src/local/database-backup.mjs';

const DAY = 86_400_000;

test('planBackupRetention keeps newest N plus 1 per UTC day for keepDays and preserves excludeName', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const entries = [];
  // 25 backups today (2026-12-10), newest 20 will be kept by keepLast=20
  for (let i = 0; i < 25; i += 1) {
    entries.push({
      name: `before-start-today-${String(i).padStart(2, '0')}`,
      mtimeMs: now - i * 60_000,
      isDirectory: true,
      isSymbolicLink: false,
    });
  }
  // 2 backups from 2 days ago (2026-12-08) -> newest of the day kept by daily rule, older removed
  entries.push(
    { name: 'before-start-day2-new', mtimeMs: now - 2 * DAY + 3_600_000, isDirectory: true, isSymbolicLink: false },
    { name: 'before-start-day2-old', mtimeMs: now - 2 * DAY + 1_000_000, isDirectory: true, isSymbolicLink: false },
  );
  // 1 backup from 10 days ago -> outside 7-day window -> removed unless excluded
  entries.push(
    { name: 'before-start-old10', mtimeMs: now - 10 * DAY, isDirectory: true, isSymbolicLink: false },
    { name: 'pre-upload-261208', mtimeMs: now - 20 * DAY, isDirectory: true, isSymbolicLink: false },
    { name: 'before-start-symlink', mtimeMs: now - 20 * DAY, isDirectory: true, isSymbolicLink: true },
  );

  const plan = planBackupRetention(entries, { keepLast: 20, keepDays: 7, now, excludeName: 'before-start-old10' });
  assert.equal(plan.keep.includes('before-start-today-00'), true);
  assert.equal(plan.keep.includes('before-start-today-19'), true);
  assert.equal(plan.remove.includes('before-start-today-20'), true);
  assert.equal(plan.remove.includes('before-start-today-24'), true);
  assert.equal(plan.keep.includes('before-start-day2-new'), true, 'newest backup of day within 7 days is kept');
  assert.equal(plan.remove.includes('before-start-day2-old'), true, 'second backup of older day is pruned');
  assert.equal(plan.keep.includes('before-start-old10'), true, 'excludeName is never deleted');
  assert.equal(plan.keep.includes('pre-upload-261208'), false);
  assert.equal(plan.remove.includes('pre-upload-261208'), false, 'non-before-start folders are untouched');
  assert.equal(plan.remove.includes('before-start-symlink'), false, 'symlinks are ignored');
});

test('pruneOldBackups deletes expired before-start-* folders on disk and leaves non-backup entries intact', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-backup-prune-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const now = Date.now();
  for (let i = 0; i < 5; i += 1) {
    const dir = path.join(root, `before-start-n${i}`);
    await mkdir(dir);
    await writeFile(path.join(dir, 'database.dump'), 'data');
    const when = new Date(now - i * 10 * DAY);
    await utimes(dir, when, when);
  }
  await mkdir(path.join(root, 'pre-upload-keep'));
  await symlink('/nonexistent/target', path.join(root, 'before-start-link'));

  const result = await pruneOldBackups({ directory: root, keepLast: 2, keepDays: 0, now, excludeName: 'before-start-n4' });
  assert.deepEqual(result.remove.sort(), ['before-start-n2', 'before-start-n3']);

  const remaining = (await readdir(root)).sort();
  assert.deepEqual(remaining, [
    'before-start-link',
    'before-start-n0',
    'before-start-n1',
    'before-start-n4',
    'pre-upload-keep',
  ]);
  assert.equal((await lstat(path.join(root, 'before-start-link'))).isSymbolicLink(), true);
});
