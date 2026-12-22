// Splits the PostgreSQL suites into shards of whole test files for `verify-db.mjs --shard i/n`.
// The suites share files (test:local alone holds most of test:admin and test:demo:public); a shard run takes every file
// of every suite exactly once. A new test file joins through the suite scripts in package.json, with no list to update.
import { globSync } from 'node:fs';

/** Seconds each slow file took alone on 2026-12-22; only the balance between shards depends on these numbers. */
export const SLOW_FILE_SECONDS = Object.freeze({
  'tests/integration/local/uni-demo-public.test.mjs': 148,
  'tests/integration/local/admin-page.test.mjs': 133,
  'tests/integration/local/shared-bank-safeguards.test.mjs': 84,
  'tests/integration/student-runtime/full-simulation.test.mjs': 64,
  'tests/integration/local/question-change.test.mjs': 42,
  'tests/integration/local/uni-demo.test.mjs': 38,
  'tests/integration/recovery/races.test.mjs': 36,
  'tests/critical/student-state-machine.test.mjs': 35,
  'tests/integration/student-runtime/process-recovery.test.mjs': 35,
  'tests/integration/student-runtime/backup-restore.test.mjs': 33,
  'tests/integration/assembly/bundles.test.mjs': 32,
  'tests/integration/grading/worker.test.mjs': 32,
  'tests/integration/local/exam-traffic.test.mjs': 32,
  'tests/integration/local/persistent-serving-db.test.mjs': 31,
  'tests/integration/grading/transactions.test.mjs': 25,
  'tests/integration/local/question-inbox.test.mjs': 25,
  'tests/integration/student-runtime/image-authorization.test.mjs': 25,
  'tests/integration/local/explanation-backfill.test.mjs': 24,
  'tests/integration/local/exchange-import.test.mjs': 23,
  'tests/integration/local/maintenance-window.test.mjs': 22,
  'tests/integration/local/workspace-cli.test.mjs': 22,
  'tests/integration/student-runtime/image-races.test.mjs': 21,
});
const OTHER_FILE_SECONDS = 6;

const secondsOf = (path) => SLOW_FILE_SECONDS[path] ?? OTHER_FILE_SECONDS;

/** Every distinct unit of work of the suites: a test file, or a plain `node script` command such as the preflight. */
export function unitsOf(suites, scripts, expand = (pattern) => globSync(pattern)) {
  const units = new Map();
  for (const suite of suites) {
    if (typeof scripts[suite] !== 'string') throw new Error(`package.json has no script ${suite}`);
    let found = 0;
    for (const command of scripts[suite].split('&&').map((part) => part.trim())) {
      // The caller builds the contracts once before the shards start.
      if (command === 'npm run build') continue;
      const words = command.split(/\s+/);
      if (words[0] !== 'node') throw new Error(`${suite}: a shard cannot run "${command}"`);
      if (words.includes('--test')) {
        const patterns = words.slice(1).filter((word) => !word.startsWith('--'));
        for (const pattern of patterns) {
          const files = expand(pattern).map((file) => file.replaceAll('\\', '/'));
          if (!files.length) throw new Error(`${suite}: no test file matches ${pattern}`);
          for (const path of files) units.set(path, { path, args: ['--experimental-strip-types', '--test', path] });
          found += files.length;
        }
      } else {
        units.set(words[1], { path: words[1], args: words.slice(1) });
        found += 1;
      }
    }
    if (!found) throw new Error(`${suite}: nothing to run`);
  }
  return [...units.values()];
}

/** Shard `index` of `count`, slowest first: each file goes to the shard with the least work so far. */
export function shardOf(units, index, count) {
  const shards = Array.from({ length: count }, () => ({ seconds: 0, units: [] }));
  const ordered = [...units].sort((a, b) => secondsOf(b.path) - secondsOf(a.path) || a.path.localeCompare(b.path));
  for (const unit of ordered) {
    const lightest = shards.reduce((best, shard) => (shard.seconds < best.seconds ? shard : best));
    lightest.units.push(unit);
    lightest.seconds += secondsOf(unit.path);
  }
  return shards[index - 1].units;
}
