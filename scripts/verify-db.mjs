#!/usr/bin/env node
// Runs every PostgreSQL-backed suite in sequence and prints one result line per suite.
//   node scripts/verify-db.mjs [suite ...]            only these suites
//   node scripts/verify-db.mjs --except suite ...     every suite but these
//   node scripts/verify-db.mjs --shard i/n            part i of n of every suite's files, each file once (CI runs four
//                                                     parts side by side; --shard 1/1 is the quickest full run here).
//                                                     Needs `npm run build` first.
// VERIFY_DB_STREAM=1 prints each suite's output as it runs; VERIFY_DB_SUITE_MINUTES=n stops a suite after n minutes,
// lists the processes it still ran (the test file it hangs in) and counts it as failed.
// Needs PostgreSQL 18.6 binaries on PATH or in PG_BIN. Each suite creates and removes its own disposable cluster;
// none of them touches the retained Bank in .local/track-b.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { shardOf, unitsOf } from './verify-db-shards.mjs';

const SUITES = [
  'test:db:preflight', 'test:db:foundation', 'test:auth', 'test:bank', 'test:assembly', 'test:attempts',
  'test:scoring', 'test:grading', 'test:critical:student', 'test:critical:privacy', 'test:recovery', 'test:results',
  'test:directory', 'test:student', 'test:local', 'test:media', 'test:numeric', 'test:simulation', 'test:demo:uni',
  'test:demo:public', 'test:admin', 'test:question-inbox', 'test:question-change', 'test:verification',
  'test:exchange-import', 'test:owner-twins', 'test:image-library', 'test:corpus:import',
];

const args = process.argv.slice(2);
const except = args[0] === '--except';
const shard = args[0] === '--shard' ? /^([1-9]\d?)\/([1-9]\d?)$/.exec(args[1] ?? '') : null;
if (args[0] === '--shard' && (!shard || args.length !== 2 || Number(shard[1]) > Number(shard[2]))) {
  console.error('Use --shard i/n with i from 1 through n');
  process.exit(2);
}
const names = shard ? [] : except ? args.slice(1) : args;
const unknown = names.filter((name) => !SUITES.includes(name));
if (unknown.length) {
  console.error(`Unknown suites: ${unknown.join(', ')}`);
  process.exit(2);
}
const selected = except ? SUITES.filter((name) => !names.includes(name)) : (names.length ? SUITES.filter((name) => names.includes(name)) : SUITES);
const stream = process.env.VERIFY_DB_STREAM === '1';
const limitMinutes = Number(process.env.VERIFY_DB_SUITE_MINUTES ?? 0);
if (!Number.isFinite(limitMinutes) || limitMinutes < 0) {
  console.error('VERIFY_DB_SUITE_MINUTES must be a number of minutes (0 for no limit)');
  process.exit(2);
}

// Each suite runs in its own process group so a suite past its time limit can be stopped with everything it started.
const current = new Set();
const stopGroup = (child, signal) => { try { process.kill(-child.pid, signal); } catch { /* the group is gone */ } };
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const child of current) stopGroup(child, 'SIGTERM');
    process.exit(130);
  });
}

/** The processes a suite still runs, so a suite that hangs names the test file it hangs in. */
function processesOf(group) {
  const listing = spawnSync('ps', ['-eo', 'pid=,pgid=,etimes=,args='], { encoding: 'utf8' }).stdout ?? '';
  return listing.split('\n').map((line) => line.trim().split(/\s+/)).filter((cells) => Number(cells[1]) === group)
    .map(([pid, , seconds, ...args]) => {
      const command = args.join(' ');
      return `  pid ${pid}, ${seconds}s: ${command.length > 300 ? `${command.slice(0, 100)} … ${command.slice(-180)}` : command}`;
    }).join('\n');
}

function run(name, command, commandArgs) {
  return new Promise((resolve) => {
    const child = spawn(command, commandArgs, { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    current.add(child);
    let output = '';
    const take = (chunk) => {
      const text = chunk.toString();
      output += text;
      if (stream) process.stdout.write(text);
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    let timedOut = false;
    const timer = limitMinutes > 0 ? setTimeout(() => {
      timedOut = true;
      console.log(`\n--- ${name} ran past ${limitMinutes} minutes; its processes ---\n${processesOf(child.pid)}`);
      stopGroup(child, 'SIGTERM');
      setTimeout(() => stopGroup(child, 'SIGKILL'), 10_000).unref();
    }, limitMinutes * 60_000) : null;
    child.on('close', (status) => {
      clearTimeout(timer);
      current.delete(child);
      resolve({ ok: status === 0 && !timedOut, output, timedOut });
    });
  });
}

const failed = [];
async function report(name, command, commandArgs) {
  const started = Date.now();
  if (stream) console.log(`--- ${name} started ${new Date().toISOString()}`);
  const result = await run(name, command, commandArgs);
  const count = (label) => [...result.output.matchAll(new RegExp(`^ℹ ${label} (\\d+)$`, 'gm'))]
    .reduce((sum, match) => sum + Number(match[1]), 0);
  const seconds = Math.round((Date.now() - started) / 1000);
  if (!result.ok) failed.push({ name, output: result.output });
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${name.padEnd(24)} pass ${count('pass')}  fail ${count('fail')}  ${seconds}s${result.timedOut ? '  (time limit)' : ''}`);
  return count('pass');
}

if (shard) {
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const queue = shardOf(unitsOf(SUITES, scripts), Number(shard[1]), Number(shard[2]));
  const total = queue.length;
  // As many files at once as `node --test` runs on a CI machine, and at most five clusters on a larger one.
  const workers = Math.max(1, Math.min(5, availableParallelism() - 1));
  let passed = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (queue.length) {
      const unit = queue.shift();
      const count = await report(unit.path, process.execPath, unit.args);
      passed += count;
    }
  }));
  console.log(`Shard ${shard[0]}: ${total} files, ${passed} tests passed, ${failed.length} files failed`);
} else {
  for (const name of selected) await report(name, 'npm', ['run', '--silent', name]);
}
for (const { name, output } of failed) {
  console.log(`\n--- ${name}: failing tests ---`);
  console.log(output.split('\n').filter((line) => /^✖ |not ok /.test(line)).slice(0, 20).join('\n') || output.slice(-3000));
  // A shard does not stream, so the failing file's own output is the only record of the reason.
  if (shard && !stream) console.log(output.slice(-20_000));
}
process.exitCode = failed.length ? 1 : 0;
