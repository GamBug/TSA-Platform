#!/usr/bin/env node
// Runs every PostgreSQL-backed suite in sequence and prints one result line per suite.
//   node scripts/verify-db.mjs [suite ...]            only these suites
//   node scripts/verify-db.mjs --except suite ...     every suite but these (CI splits the run in two groups this way)
// Needs PostgreSQL 18.6 binaries on PATH or in PG_BIN. Each suite creates and removes its own disposable cluster;
// none of them touches the retained Bank in .local/track-b.
import { spawnSync } from 'node:child_process';

const SUITES = [
  'test:db:preflight', 'test:db:foundation', 'test:auth', 'test:bank', 'test:assembly', 'test:attempts',
  'test:scoring', 'test:grading', 'test:critical:student', 'test:critical:privacy', 'test:recovery', 'test:results',
  'test:directory', 'test:student', 'test:local', 'test:media', 'test:numeric', 'test:simulation', 'test:demo:uni',
  'test:demo:public', 'test:admin', 'test:question-inbox', 'test:question-change', 'test:verification',
  'test:exchange-import', 'test:owner-twins', 'test:image-library', 'test:corpus:import',
];

const args = process.argv.slice(2);
const except = args[0] === '--except';
const names = except ? args.slice(1) : args;
const unknown = names.filter((name) => !SUITES.includes(name));
if (unknown.length) {
  console.error(`Unknown suites: ${unknown.join(', ')}`);
  process.exit(2);
}
const selected = except ? SUITES.filter((name) => !names.includes(name)) : (names.length ? SUITES.filter((name) => names.includes(name)) : SUITES);
const failed = [];
for (const name of selected) {
  const started = Date.now();
  const run = spawnSync('npm', ['run', '--silent', name], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  const count = (label) => [...output.matchAll(new RegExp(`^ℹ ${label} (\\d+)$`, 'gm'))]
    .reduce((sum, match) => sum + Number(match[1]), 0);
  const seconds = Math.round((Date.now() - started) / 1000);
  const ok = run.status === 0;
  if (!ok) failed.push({ name, output });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(24)} pass ${count('pass')}  fail ${count('fail')}  ${seconds}s`);
}
for (const { name, output } of failed) {
  console.log(`\n--- ${name}: failing tests ---`);
  console.log(output.split('\n').filter((line) => /^✖ |not ok /.test(line)).slice(0, 20).join('\n') || output.slice(-3000));
}
process.exitCode = failed.length ? 1 : 0;
