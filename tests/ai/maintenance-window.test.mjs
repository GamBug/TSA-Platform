import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { serveBank } from '../../src/local/admin/bank-channel.mjs';
import { createMaintenanceController } from '../../src/local/maintenance.mjs';
import { runBankActivityCli } from '../../scripts/bank-activity.mjs';

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEPLOY_SH = path.join(ROOT, 'infra', 'server', 'deploy.sh');

test('maintenance controller blocks concurrent admissions atomically, tracks in-flight starts, and reopens on timeout or cancel', async () => {
  let counts = { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0 };
  let admissionsClosed = false;
  let releaseInFlightAdmission;
  const inFlightStarted = new Promise((resolve) => { releaseInFlightAdmission = resolve; });
  let releaseAdmission;
  const admissionGate = new Promise((resolve) => { releaseAdmission = resolve; });

  const maintenance = createMaintenanceController({
    getActivityCounts: async () => ({ ...counts }),
    onAdmissionsChange: (closed) => { admissionsClosed = closed; },
  });

  // 1. In-flight admission races begin(): begin() closes new admissions immediately and waits for in-flight one.
  const racingAdmission = maintenance.runAdmission(async () => {
    releaseInFlightAdmission();
    await admissionGate;
    counts.reservations = 1;
    return 'admitted-before-lock';
  });
  await inFlightStarted;

  const beginPromise = maintenance.begin({ owner: 'test', reason: 'race-check', timeoutMs: 5_000 });
  // Immediately after begin() starts, new admissions MUST already be blocked atomically!
  const blockedDuringRace = await maintenance.runAdmission(async () => 'should-not-run');
  assert.equal(blockedDuringRace.allowed, false);
  assert.equal(blockedDuringRace.code, 'MAINTENANCE_ACTIVE');
  assert.equal(admissionsClosed, true);

  // Release the racing admission -> begin() now sees reservations === 1!
  releaseAdmission();
  const [racedResult, began] = await Promise.all([racingAdmission, beginPromise]);
  assert.equal(racedResult.allowed, true);
  assert.equal(racedResult.result, 'admitted-before-lock');
  assert.equal(began.ok, true);
  assert.equal(began.state, 'draining');
  assert.equal(began.activity.reservations, 1);

  // Second concurrent maintenance owner is rejected with 409-equivalent code.
  const second = await maintenance.begin({ owner: 'other-admin' });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'MAINTENANCE_ALREADY_ACTIVE');

  // 2. Existing reservation can still transition through start while draining; lock() waits for in-flight start and blocks new ones.
  let notifyStartInFlight;
  const startInFlightReady = new Promise((resolve) => { notifyStartInFlight = resolve; });
  let finishStart;
  const startGate = new Promise((resolve) => { finishStart = resolve; });

  counts = { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0 };
  const racingStart = maintenance.runStartTransition(async () => {
    notifyStartInFlight();
    await startGate;
    counts.activeAttempts = 1;
    return 'started-in-drain';
  });
  await startInFlightReady;

  const lockPromise = maintenance.lock({ lockToken: began.lockToken });
  const blockedStart = await maintenance.runStartTransition(async () => 'should-not-run');
  assert.equal(blockedStart.allowed, false);
  assert.equal(blockedStart.code, 'MAINTENANCE_LOCKED');

  finishStart();
  const [racedStartResult, lockedAfterRace] = await Promise.all([racingStart, lockPromise]);
  assert.equal(racedStartResult.result, 'started-in-drain');
  assert.equal(lockedAfterRace.ok, false);
  assert.equal(lockedAfterRace.code, 'ACTIVE_WORK');
  assert.equal(lockedAfterRace.state, 'draining', 'reverts back to draining when active work remains');

  // 2b. While active work remains, drainAndLock() polls stay in 'draining' and never reject reserved starts.
  let releaseQuery;
  const slowMaint = createMaintenanceController({
    getActivityCounts: async () => {
      if (releaseQuery) {
        await new Promise((resolve) => { const r = releaseQuery; releaseQuery = null; r(resolve); });
      }
      return { available: true, activeAttempts: 0, reservations: 1, ungradedJobs: 0 };
    },
  });
  const slowBegan = await slowMaint.begin({ owner: 'drain-flap-check', timeoutMs: 5_000 });
  assert.equal(slowBegan.ok, true);
  let resumeActivityQuery;
  releaseQuery = (resolve) => { resumeActivityQuery = resolve; };
  const drainPromise = slowMaint.drainAndLock({ lockToken: slowBegan.lockToken, timeoutMs: 120, pollIntervalMs: 25 });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(slowMaint.status().state, 'draining', 'drainAndLock poll must not flip to locked while totalActive > 0');
  const reservedStart = await slowMaint.runStartTransition(async () => 'reserved-ok');
  assert.equal(reservedStart.allowed, true);
  assert.equal(reservedStart.result, 'reserved-ok');
  resumeActivityQuery();
  const drainResult = await drainPromise;
  assert.equal(drainResult.ok, false);
  assert.equal(drainResult.code, 'DRAIN_TIMEOUT');
  slowMaint.dispose();

  // 3. Once activeAttempts, reservations, and ungradedJobs reach 0, lock() succeeds.
  counts = { available: true, activeAttempts: 0, reservations: 1, ungradedJobs: 0 };
  assert.equal((await maintenance.lock({ lockToken: began.lockToken })).code, 'ACTIVE_WORK');
  counts = { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 1 };
  assert.equal((await maintenance.lock({ lockToken: began.lockToken })).code, 'ACTIVE_WORK');
  counts = { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0 };
  const lockedClean = await maintenance.lock({ lockToken: began.lockToken });
  assert.equal(lockedClean.ok, true);
  assert.equal(lockedClean.state, 'locked');

  // Wrong token cannot cancel without force.
  assert.equal((await maintenance.cancel({ lockToken: 'wrong-token' })).code, 'LOCK_MISMATCH');

  // Matching token cancels and reopens admissions.
  const cancelled = await maintenance.cancel({ lockToken: began.lockToken, reason: 'restart-failed' });
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.state, 'open');
  assert.equal(admissionsClosed, false);

  // 4. Drain timeout cancels and reopens safely.
  counts = { available: true, activeAttempts: 1, reservations: 0, ungradedJobs: 0 };
  const beganTimeout = await maintenance.begin({ owner: 'timeout-test', timeoutMs: 200 });
  assert.equal(beganTimeout.ok, true);
  const drained = await maintenance.drainAndLock({ lockToken: beganTimeout.lockToken, timeoutMs: 40, pollIntervalMs: 10 });
  assert.equal(drained.ok, false);
  assert.equal(drained.code, 'DRAIN_TIMEOUT');
  assert.equal(maintenance.isOpen(), true);
  assert.equal(admissionsClosed, false);

  // 5. Missing activity data fails closed on begin and never leaves admissions closed.
  counts = { available: false, reason: 'PostgreSQL unreachable' };
  const failedBegin = await maintenance.begin({ owner: 'db-down' });
  assert.equal(failedBegin.ok, false);
  assert.equal(failedBegin.code, 'ACTIVITY_UNAVAILABLE');
  assert.equal(maintenance.isOpen(), true);
  assert.equal(admissionsClosed, false);

  maintenance.dispose();
});

test('scripts/bank-activity.mjs connects over maintenance.sock and fails closed when unreachable', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-maint-cli-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const sockPath = path.join(dir, 'maintenance.sock');

  // Unreachable socket fails closed.
  const missing = await runBankActivityCli({
    argv: [],
    env: { TSA_MAINTENANCE_SOCK: sockPath, TSA_MAINTENANCE_RPC_TIMEOUT_MS: '500' },
  });
  assert.equal(missing.exitCode, 1);
  assert.equal(missing.payload.available, false);
  assert.equal(missing.payload.code, 'MAINTENANCE_UNREACHABLE');

  let counts = { available: true, activeAttempts: 1, reservations: 0, ungradedJobs: 0 };
  const controller = createMaintenanceController({
    getActivityCounts: async () => ({ ...counts }),
  });
  const stopSock = await serveBank(sockPath, (req) => controller.handleSocketRequest(req));
  t.after(async () => {
    controller.dispose();
    await stopSock();
  });

  // Read-only activity query omits lockToken.
  const status = await runBankActivityCli({ argv: [], env: { TSA_MAINTENANCE_SOCK: sockPath } });
  assert.equal(status.exitCode, 0);
  assert.equal(status.payload.available, true);
  assert.equal(status.payload.activeAttempts, 1);
  assert.equal('lockToken' in status.payload, false);

  // Begin -> drain times out -> controller reopens automatically.
  const began = await runBankActivityCli({
    argv: ['begin', '--owner', 'cli-test', '--timeout-ms', '5000'],
    env: { TSA_MAINTENANCE_SOCK: sockPath },
  });
  assert.equal(began.exitCode, 0);
  assert.equal(began.payload.ok, true);
  const token = began.payload.lockToken;
  assert.ok(token);

  const timedOut = await runBankActivityCli({
    argv: ['drain', '--token', token, '--timeout-ms', '40', '--poll-ms', '10'],
    env: { TSA_MAINTENANCE_SOCK: sockPath },
  });
  assert.equal(timedOut.exitCode, 1);
  assert.equal(timedOut.payload.code, 'DRAIN_TIMEOUT');
  assert.equal(controller.isOpen(), true);

  // Begin -> drain succeeds once work finishes.
  const began2 = await runBankActivityCli({
    argv: ['begin', '--owner', 'cli-test', '--timeout-ms', '5000'],
    env: { TSA_MAINTENANCE_SOCK: sockPath },
  });
  assert.equal(began2.exitCode, 0);
  setTimeout(() => { counts = { available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0 }; }, 25);
  const drained = await runBankActivityCli({
    argv: ['drain', '--token', began2.payload.lockToken, '--timeout-ms', '2000', '--poll-ms', '10'],
    env: { TSA_MAINTENANCE_SOCK: sockPath },
  });
  assert.equal(drained.exitCode, 0);
  assert.equal(drained.payload.state, 'locked');

  const cancelled = await runBankActivityCli({
    argv: ['cancel', '--token', began2.payload.lockToken, '--reason', 'test-done'],
    env: { TSA_MAINTENANCE_SOCK: sockPath },
  });
  assert.equal(cancelled.exitCode, 0);
  assert.equal(controller.isOpen(), true);
});

async function setupDeployFixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-deploy-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const appRoot = path.join(dir, 'app');
  const releases = path.join(appRoot, 'releases');
  const r1 = path.join(releases, 'demo-r1');
  const r2 = path.join(releases, 'demo-r2');
  const bin = path.join(dir, 'bin');
  const archive = path.join(dir, 'release.tar.gz');
  const serviceFile = path.join(dir, 'tsa-demo.service');
  const sudoLog = path.join(dir, 'sudo.log');
  const ctlLog = path.join(dir, 'systemctl.log');

  await Promise.all([r1, r2, bin].map((p) => mkdir(p, { recursive: true })));
  await symlink(path.join(ROOT, 'scripts'), path.join(r1, 'scripts'));
  await symlink(path.join(ROOT, 'src'), path.join(r1, 'src'));
  await symlink(r1, path.join(appRoot, 'current'));
  await writeFile(path.join(r1, '.tsa-release-commit'), `${'1'.repeat(40)}\n`);
  await writeFile(path.join(r2, '.tsa-release-commit'), `${'2'.repeat(40)}\n`);
  await writeFile(archive, 'fake-tar');
  await writeFile(serviceFile, '[Service]\n');
  await writeFile(sudoLog, '');
  await writeFile(ctlLog, '');

  // Mock sudo strips `-n`, `-u tsa`, and `env KEY=VAL` before exec'ing in the test user's environment.
  await writeFile(path.join(bin, 'sudo'), `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "$TEST_SUDO_LOG"
while [ $# -gt 0 ]; do
  case "$1" in
    -n) shift ;;
    -u) shift 2 ;;
    *) break ;;
  esac
done
if [ "\${1:-}" = "env" ]; then
  shift
  while [ $# -gt 0 ]; do
    case "$1" in
      HOME=*) shift ;;
      PATH=*) shift ;;
      TSA_MAINTENANCE_SOCK=*) export "$1"; shift ;;
      *) break ;;
    esac
  done
fi
exec "$@"
`, { mode: 0o700 });

  await writeFile(path.join(bin, 'systemctl'), `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "$TEST_CTL_LOG"
if [ "\${1:-}" = "is-active" ]; then
  [ "\${TEST_SERVICE_ACTIVE:-1}" = "1" ]
  exit $?
fi
if [ "\${1:-}" = "restart" ]; then
  exit "\${TEST_RESTART_EXIT:-0}"
fi
exit 0
`, { mode: 0o700 });

  const runDeploy = (extraEnv = {}) => execFileAsync('bash', [DEPLOY_SH, 'demo-r2', archive, '2'.repeat(40)], {
    env: {
      ...process.env,
      TSA_APP_ROOT: appRoot,
      TSA_SERVICE_FILE: serviceFile,
      TSA_NODE_BIN: process.execPath,
      TSA_PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin`,
      TEST_SUDO_LOG: sudoLog,
      TEST_CTL_LOG: ctlLog,
      TEST_SERVICE_ACTIVE: '1',
      TEST_RESTART_EXIT: '0',
      ...extraEnv,
    },
  });

  return { dir, appRoot, r1, r2, archive, serviceFile, ctlLog, runDeploy };
}

test('deploy.sh fails closed on missing activity data, reopens on timeout, verifies lock token, and reopens on failed restart', async (t) => {
  // 1. Missing activity data (unreachable maintenance.sock while service is active) -> refuses BEFORE switching current.
  const f1 = await setupDeployFixture(t);
  const missingSock = path.join(f1.dir, 'missing.sock');
  await assert.rejects(f1.runDeploy({ TSA_MAINTENANCE_SOCK: missingSock }), (err) => {
    assert.match(err.stderr, /Could not enter maintenance mode|MAINTENANCE_UNREACHABLE/);
    return true;
  });
  assert.equal(await readlink(path.join(f1.appRoot, 'current')), f1.r1);
  assert.doesNotMatch(await readFile(f1.ctlLog, 'utf8'), /restart/);

  // 2. Drain timeout -> cancels maintenance and reopens admissions without switching current or restarting.
  const f2 = await setupDeployFixture(t);
  const sock2 = path.join(f2.dir, 'maintenance.sock');
  let counts2 = { available: true, activeAttempts: 1, reservations: 0, ungradedJobs: 0 };
  const ctrl2 = createMaintenanceController({ getActivityCounts: async () => ({ ...counts2 }) });
  const stop2 = await serveBank(sock2, (req) => ctrl2.handleSocketRequest(req));
  t.after(async () => { ctrl2.dispose(); await stop2(); });
  await assert.rejects(
    f2.runDeploy({ TSA_MAINTENANCE_SOCK: sock2, TSA_MAINTENANCE_DRAIN_TIMEOUT_MS: '60', TSA_MAINTENANCE_DRAIN_POLL_MS: '15' }),
    (err) => {
      assert.match(err.stderr, /DRAIN_TIMEOUT|timed out/);
      return true;
    },
  );
  assert.equal(ctrl2.isOpen(), true, 'maintenance reopened safely after drain timeout');
  assert.equal(await readlink(path.join(f2.appRoot, 'current')), f2.r1);
  assert.doesNotMatch(await readFile(f2.ctlLog, 'utf8'), /restart/);

  // 3. Failed systemctl restart -> rolls back current -> r1 AND cancels own maintenance lock so service reopens.
  const f3 = await setupDeployFixture(t);
  const sock3 = path.join(f3.dir, 'maintenance.sock');
  const ctrl3 = createMaintenanceController({
    getActivityCounts: async () => ({ available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0 }),
  });
  const stop3 = await serveBank(sock3, (req) => ctrl3.handleSocketRequest(req));
  t.after(async () => { ctrl3.dispose(); await stop3(); });
  await assert.rejects(f3.runDeploy({ TSA_MAINTENANCE_SOCK: sock3, TEST_RESTART_EXIT: '1' }));
  assert.equal(await readlink(path.join(f3.appRoot, 'current')), f3.r1, 'rolled back symlink to r1');
  assert.equal(ctrl3.isOpen(), true, 'maintenance reopened after failed restart');
  assert.match(await readFile(f3.ctlLog, 'utf8'), /restart tsa-demo/);

  // 4. Recheck under caller-held TSA_MAINTENANCE_TOKEN succeeds when 0 active and switches current -> r2.
  const f4 = await setupDeployFixture(t);
  const sock4 = path.join(f4.dir, 'maintenance.sock');
  const ctrl4 = createMaintenanceController({
    getActivityCounts: async () => ({ available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0 }),
  });
  const stop4 = await serveBank(sock4, (req) => ctrl4.handleSocketRequest(req));
  t.after(async () => { ctrl4.dispose(); await stop4(); });
  const began4 = await ctrl4.begin({ owner: 'publish-live', timeoutMs: 10_000 });
  assert.equal(began4.ok, true);
  await f4.runDeploy({ TSA_MAINTENANCE_SOCK: sock4, TSA_MAINTENANCE_TOKEN: began4.lockToken });
  assert.equal(ctrl4.isLocked(), true);
  assert.equal(await readlink(path.join(f4.appRoot, 'current')), f4.r2);
  assert.match(await readFile(f4.ctlLog, 'utf8'), /restart tsa-demo/);
});

test('deploy.sh migrates the Bank with the new release before switching, and a failed migration leaves the release unswitched', async (t) => {
  for (const exitCode of ['0', '1']) {
    const f = await setupDeployFixture(t);
    const sock = path.join(f.dir, 'maintenance.sock');
    const ctrl = createMaintenanceController({
      getActivityCounts: async () => ({ available: true, activeAttempts: 0, reservations: 0, ungradedJobs: 0 }),
    });
    const stop = await serveBank(sock, (req) => ctrl.handleSocketRequest(req));
    t.after(async () => { ctrl.dispose(); await stop(); });
    // The new release's migration step records its arguments in the service log, so the order against the restart shows.
    await mkdir(path.join(f.r2, 'scripts'));
    await writeFile(path.join(f.r2, 'scripts', 'bank-migrate.mjs'), `import { appendFileSync } from 'node:fs';
appendFileSync(process.env.TEST_CTL_LOG, 'bank-migrate ' + process.argv.slice(2).join(' ') + '\\n');
process.exit(Number(process.env.TEST_MIGRATE_EXIT));
`);
    const bankDir = path.join(f.dir, 'track-b');
    await mkdir(bankDir);
    const run = f.runDeploy({ TSA_MAINTENANCE_SOCK: sock, TSA_BANK_DIR: bankDir, TEST_MIGRATE_EXIT: exitCode });
    if (exitCode === '0') {
      await run;
      const log = await readFile(f.ctlLog, 'utf8');
      assert.match(log, new RegExp(`bank-migrate --data-directory ${bankDir}\\n(.|\\n)*restart tsa-demo`), 'the Bank is migrated before the restart');
      assert.equal(await readlink(path.join(f.appRoot, 'current')), f.r2);
    } else {
      await assert.rejects(run, (err) => { assert.match(err.stderr, /Bank migration failed; the release was not switched/); return true; });
      assert.equal(await readlink(path.join(f.appRoot, 'current')), f.r1);
      assert.doesNotMatch(await readFile(f.ctlLog, 'utf8'), /restart/);
      assert.equal(ctrl.isOpen(), true, 'maintenance reopened after the failed migration');
    }
  }
});
