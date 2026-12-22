import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { SLOW_FILE_SECONDS, shardOf, unitsOf } from '../../scripts/verify-db-shards.mjs';

const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
const source = readFileSync('scripts/verify-db.mjs', 'utf8');
const suites = [...source.match(/const SUITES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
const workflow = readFileSync('.github/workflows/contracts.yml', 'utf8');

test('the CI shards together run every file of every database suite exactly once', () => {
  const units = unitsOf(suites, scripts);
  const declared = [...workflow.match(/shard: \[([^\]]+)\]/)[1].matchAll(/\d+/g)].map((match) => Number(match[0]));
  const count = Number(workflow.match(/--shard \$\{\{ matrix\.shard \}\}\/(\d+)/)[1]);
  assert.deepEqual(declared, Array.from({ length: count }, (_, index) => index + 1));
  const run = declared.flatMap((index) => shardOf(units, index, count).map((unit) => unit.path));
  assert.equal(new Set(run).size, run.length);
  assert.deepEqual([...run].sort(), units.map((unit) => unit.path).sort());
  assert.ok(run.includes('tests/integration/database/approved-invariants/run.mjs'), 'the preflight script is a unit of its own');
});

test('files shared by suites become one unit, and a suite a shard cannot run is refused', () => {
  const expand = (pattern) => (pattern === 'none/*.test.mjs' ? [] : pattern === 'a/*.test.mjs' ? ['a/1.test.mjs', 'a/2.test.mjs'] : [pattern]);
  const units = unitsOf(['all', 'one'], { all: 'node --test a/*.test.mjs', one: 'npm run build && node --test --test-concurrency=2 a/1.test.mjs' }, expand);
  assert.deepEqual(units.map((unit) => unit.path), ['a/1.test.mjs', 'a/2.test.mjs']);
  assert.throws(() => unitsOf(['x'], { x: 'node --test none/*.test.mjs' }, expand), /no test file matches/);
  assert.throws(() => unitsOf(['x'], { x: 'bash run.sh' }, expand), /cannot run/);
  assert.throws(() => unitsOf(['x'], { x: 'npm run build' }, expand), /nothing to run/);
  assert.throws(() => unitsOf(['x'], {}, expand), /no script/);
});

test('the slow-file list names existing files', () => {
  for (const path of Object.keys(SLOW_FILE_SECONDS)) assert.ok(existsSync(path), path);
});
