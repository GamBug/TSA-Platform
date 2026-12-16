import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  computePeakConcurrent,
  createExamTrafficTracker,
  csvCell,
  streamCsvFromReport,
  toVnDateString,
  toVnHour,
  vnDateStartUtcMs,
} from '../../src/local/exam-traffic.mjs';
import { createAdminAccounts } from '../../src/local/admin/admin-accounts.mjs';
import { createAdminAudit } from '../../src/local/admin/admin-audit.mjs';
import { ADMIN_USERNAME, createAdminAuth } from '../../src/local/admin/admin-auth.mjs';
import { createAdminRoutes } from '../../src/local/admin/admin-routes.mjs';
import { READ_ONLY_SUMMARY_OPS, requestReadOnlySummary, serveBank } from '../../src/local/admin/bank-channel.mjs';
import { createBankAuthority } from '../../src/local/admin/shared-bank.mjs';

const ORIGIN = 'http://127.0.0.1:4180';

async function readStreamText(stream) {
  const reader = stream.getReader();
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

test('two overlapping attempts spanning midnight VN time, one replayed start and one timeout', async () => {
  // 2026-12-14 23:30 +07 = 2026-12-14T16:30:00.000Z
  // 2026-12-15 00:00 +07 = 2026-12-14T17:00:00.000Z
  const nowMs = Date.parse('2026-12-14T18:10:00.000Z'); // 2026-12-15 01:10 +07
  const tracker = createExamTrafficTracker({ fileDirectory: null, now: () => nowMs });
  await tracker.init();

  const a1 = '11111111-1111-4111-8111-111111111111';
  const a2 = '22222222-2222-4222-8222-222222222222';

  // Attempt 1: starts 23:30 +07, submits 00:20 +07
  assert.equal(tracker.recordTransition({
    attemptId: a1, transition: 'RESERVE', at: '2026-12-14T16:28:00.000Z',
    section: 'MATH', practiceMode: 'SECTION_PRACTICE',
  }).recorded, true);
  assert.equal(tracker.recordTransition({
    attemptId: a1, transition: 'START', at: '2026-12-14T16:30:00.000Z',
    section: 'MATH', practiceMode: 'SECTION_PRACTICE',
  }).recorded, true);

  // Attempt 2: starts 23:45 +07 (plus replayed START!), times out 00:45 +07
  tracker.recordTransition({
    attemptId: a2, transition: 'RESERVE', at: '2026-12-14T16:40:00.000Z',
    section: 'FULL', practiceMode: 'FULL_SIMULATION',
  });
  assert.equal(tracker.recordTransition({
    attemptId: a2, transition: 'START', at: '2026-12-14T16:45:00.000Z',
    section: 'FULL', practiceMode: 'FULL_SIMULATION',
  }).recorded, true);
  const replay = tracker.recordTransition({
    attemptId: a2, transition: 'START', at: '2026-12-14T16:45:05.000Z',
    section: 'FULL', practiceMode: 'FULL_SIMULATION',
  });
  assert.equal(replay.recorded, false);
  assert.equal(replay.duplicate, true);

  tracker.recordTransition({
    attemptId: a1, transition: 'SUBMIT', at: '2026-12-14T17:20:00.000Z',
    section: 'MATH', practiceMode: 'SECTION_PRACTICE', reason: 'EXPLICIT_SUBMIT',
  });
  tracker.recordTransition({
    attemptId: a2, transition: 'TIMEOUT', at: '2026-12-14T17:45:00.000Z',
    section: 'FULL', practiceMode: 'FULL_SIMULATION', reason: 'DEADLINE',
  });

  const report = tracker.queryReport({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-14' });
  assert.equal(report.timezone, 'Asia/Ho_Chi_Minh');
  assert.equal(report.totals.starts, 2);
  assert.equal(report.totals.peakConcurrent, 2);
  assert.equal(report.totals.submissions, 1);
  assert.equal(report.totals.timeouts, 1);
  assert.deepEqual(report.totals.cohort, { started: 2, submitted: 1, timedOut: 1, invalidated: 0, pending: 0 });

  // Calendar cells in VN time: Dec 14 has 2 starts, Dec 15 has 0 starts, both have peak 2.
  const dec14 = report.calendar.find((d) => d.date === '2026-12-14');
  const dec15 = report.calendar.find((d) => d.date === '2026-12-15');
  assert.equal(dec14.starts, 2);
  assert.equal(dec14.peakConcurrent, 2);
  assert.equal(dec14.submissions, 0);
  assert.equal(dec14.timeouts, 0);
  assert.deepEqual(dec14.cohort, { started: 2, submitted: 1, timedOut: 1, invalidated: 0, pending: 0 });
  assert.equal(dec15.starts, 0);
  assert.equal(dec15.peakConcurrent, 2);
  assert.equal(dec15.submissions, 1);
  assert.equal(dec15.timeouts, 1);

  // Hour 23 on Dec 14 and Hour 00 on Dec 15
  assert.equal(report.dayDetail.hours[23].starts, 2);
  assert.equal(report.dayDetail.hours[23].peakConcurrent, 2);
  const reportDay2 = tracker.queryReport({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-15' });
  assert.equal(reportDay2.dayDetail.hours[0].starts, 0);
  assert.equal(reportDay2.dayDetail.hours[0].peakConcurrent, 2);
  assert.equal(reportDay2.dayDetail.hours[0].submissions, 1);
  assert.equal(reportDay2.dayDetail.hours[0].timeouts, 1);

  // Filters by section & practiceMode
  const mathOnly = tracker.queryReport({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-14', section: 'MATH' });
  assert.equal(mathOnly.totals.starts, 1);
  assert.equal(mathOnly.totals.submissions, 1);
  assert.equal(mathOnly.totals.timeouts, 0);
  assert.equal(mathOnly.totals.peakConcurrent, 1);

  const fullOnly = tracker.queryReport({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-14', practiceMode: 'FULL_SIMULATION' });
  assert.equal(fullOnly.totals.starts, 1);
  assert.equal(fullOnly.totals.timeouts, 1);
  assert.equal(fullOnly.totals.submissions, 0);

  // Zero PII in serialized JSON & CSV
  const jsonText = JSON.stringify(report);
  assert.equal(jsonText.includes(a1), false);
  assert.equal(jsonText.includes(a2), false);
  const csvText = await readStreamText(tracker.streamCsv({ from: '2026-12-14', to: '2026-12-15', granularity: 'daily' }));
  assert.equal(csvText.includes(a1), false);
  assert.match(csvText, /2026-12-14,ALL,ALL,PARTIAL,2,2,0,0,0,0,2,/);
  assert.match(csvText, /2026-12-15,ALL,ALL,OK,0,0,1,1,0,0,2,/);
});

test('close/start ties exclude the closing instant both intra-hour and across midnight', async () => {
  const t0 = Date.parse('2026-12-14T16:30:00.000Z');
  const tTie = Date.parse('2026-12-14T17:00:00.000Z'); // exact VN midnight
  const tEnd = Date.parse('2026-12-14T17:30:00.000Z');
  assert.equal(computePeakConcurrent([
    { startMs: t0, endMs: tTie },
    { startMs: tTie, endMs: tEnd },
  ], t0, tEnd), 1);

  const tracker = createExamTrafficTracker({ fileDirectory: null, now: () => Date.parse('2026-12-14T18:00:00.000Z') });
  await tracker.init();
  const a1 = '33333333-3333-4333-8333-333333333333';
  const a2 = '44444444-4444-4444-8444-444444444444';
  const a3 = '55555555-5555-4555-8555-555555555555';

  tracker.recordTransition({ attemptId: a1, transition: 'START', at: '2026-12-14T16:30:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  tracker.recordTransition({ attemptId: a1, transition: 'SUBMIT', at: '2026-12-14T17:00:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  tracker.recordTransition({ attemptId: a2, transition: 'START', at: '2026-12-14T17:00:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  tracker.recordTransition({ attemptId: a2, transition: 'SUBMIT', at: '2026-12-14T17:15:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  tracker.recordTransition({ attemptId: a3, transition: 'START', at: '2026-12-14T17:15:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  // a3 stays open until now (18:00Z)

  const report = tracker.queryReport({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-15' });
  assert.equal(report.totals.peakConcurrent, 1);
  assert.equal(report.dayDetail.hours[0].peakConcurrent, 1);
  assert.equal(report.totals.cohort.pending, 1);
  assert.equal(report.totals.cohort.submitted, 2);
});

test('rehearsals and smoke runs are excluded by explicit origin including subsequent transitions', async () => {
  const nowMs = Date.parse('2026-12-15T05:00:00.000Z');
  const rehearsalTracker = createExamTrafficTracker({ fileDirectory: null, excludeRehearsalMode: true, now: () => nowMs });
  await rehearsalTracker.init();
  assert.equal(rehearsalTracker.recordTransition({
    attemptId: '66666666-6666-4666-8666-666666666666',
    transition: 'START',
    at: '2026-12-15T04:00:00.000Z',
    section: 'MATH',
    practiceMode: 'SECTION_PRACTICE',
  }).recorded, false);
  assert.equal(rehearsalTracker.queryReport({ from: '2026-12-15', to: '2026-12-15' }).reporting.enabled, false);

  const tracker = createExamTrafficTracker({
    fileDirectory: null,
    excludedOrigins: 'https://smoke.example, https://benchmark.local',
    excludeOriginSecret: 'smoke-secret-abc',
    now: () => nowMs,
  });
  await tracker.init();
  const smokeAttempt = '77777777-7777-4777-8777-777777777777';
  const benchmarkAttempt = '88888888-8888-4888-8888-888888888888';
  const realAttempt = '99999999-9999-4999-8999-999999999999';

  assert.equal(tracker.recordTransition({
    attemptId: smokeAttempt, transition: 'RESERVE', at: '2026-12-15T04:00:00.000Z',
    section: 'MATH', practiceMode: 'SECTION_PRACTICE', origin: 'smoke', originToken: 'smoke-secret-abc',
  }).excluded, true);
  // Later sweeper/submit transition without origin header is still excluded for smokeAttempt
  assert.equal(tracker.recordTransition({
    attemptId: smokeAttempt, transition: 'TIMEOUT', at: '2026-12-15T04:10:00.000Z',
    section: 'MATH', practiceMode: 'SECTION_PRACTICE',
  }).excluded, true);
  assert.equal(tracker.recordTransition({
    attemptId: benchmarkAttempt, transition: 'START', at: '2026-12-15T04:05:00.000Z',
    section: 'READING', practiceMode: 'SECTION_PRACTICE', origin: 'https://benchmark.local',
  }).excluded, true);
  assert.equal(tracker.recordTransition({
    attemptId: realAttempt, transition: 'START', at: '2026-12-15T04:20:00.000Z',
    section: 'SCIENCE', practiceMode: 'SECTION_PRACTICE', origin: 'https://tsa.smartnovi.tech',
  }).recorded, true);

  const report = tracker.queryReport({ from: '2026-12-15', to: '2026-12-15' });
  assert.equal(report.totals.starts, 1);
  assert.equal(report.totals.reservations, 0);
  assert.equal(report.totals.timeouts, 0);
});

test('persistence restart, DB reconciliation deduplication, and 30-day / 12-month retention enforcement', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-traffic-retention-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const baseNow = Date.parse('2026-12-15T05:00:00.000Z');
  let clock = baseNow;

  // Create events: 13 months ago (purged from hourly), 45 days ago (purged from events, kept in hourly!), and today.
  const thirteenMonthsAgo = '2025-11-10T04:00:00.000Z';
  const fortyFiveDaysAgoStart = '2026-10-31T04:10:00.000Z';
  const fortyFiveDaysAgoClose = '2026-10-31T04:40:00.000Z';
  const todayStart = '2026-12-15T04:00:00.000Z';

  const idOld13 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const idOld45 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const idOld45b = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const idToday = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  const tracker1 = createExamTrafficTracker({ fileDirectory: dir, now: () => clock });
  await tracker1.init();
  tracker1.recordTransition({ attemptId: idOld13, transition: 'START', at: thirteenMonthsAgo, section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  tracker1.recordTransition({ attemptId: idOld13, transition: 'SUBMIT', at: '2025-11-10T04:20:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  tracker1.recordTransition({ attemptId: idOld45, transition: 'START', at: fortyFiveDaysAgoStart, section: 'READING', practiceMode: 'SECTION_PRACTICE' });
  tracker1.recordTransition({ attemptId: idOld45, transition: 'SUBMIT', at: fortyFiveDaysAgoClose, section: 'READING', practiceMode: 'SECTION_PRACTICE' });
  tracker1.recordTransition({ attemptId: idOld45b, transition: 'START', at: '2026-10-31T04:20:00.000Z', section: 'READING', practiceMode: 'SECTION_PRACTICE' });
  tracker1.recordTransition({ attemptId: idOld45b, transition: 'TIMEOUT', at: '2026-10-31T04:50:00.000Z', section: 'READING', practiceMode: 'SECTION_PRACTICE' });
  tracker1.recordTransition({ attemptId: idToday, transition: 'START', at: todayStart, section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  await tracker1.pruneRetention(clock);
  await tracker1.close();

  // Verify 13-month bucket is purged, 45-day raw events purged from JSONL while hourly rollup (with peak 2!) stays, and today stays.
  const eventsText = await readFile(path.join(dir, 'exam-traffic-events.jsonl'), 'utf8');
  assert.equal(eventsText.includes(idOld13), false);
  assert.equal(eventsText.includes(idOld45), false);
  assert.equal(eventsText.includes(idToday), true);

  // Reopen tracker2 and reconcile from DB (simulating overlap / replay on restart)
  const tracker2 = createExamTrafficTracker({
    fileDirectory: dir,
    now: () => clock,
    reconcileReader: async () => ([
      {
        attemptId: idToday,
        state: 'SUBMITTED',
        createdAt: '2026-12-15T03:59:00.000Z',
        startedAt: todayStart,
        closedAt: '2026-12-15T04:30:00.000Z',
        terminalReason: 'EXPLICIT_SUBMIT',
        schemaVersion: 'blueprint/4',
        section: 'MATH',
        updatedAt: '2026-12-15T04:30:00.000Z',
      },
    ]),
  });
  await tracker2.init();
  await tracker2.reconcileFromDatabase();
  // Second reconciliation must not duplicate anything
  await tracker2.reconcileFromDatabase();

  const old45Report = tracker2.queryReport({ from: '2026-10-31', to: '2026-10-31', day: '2026-10-31', section: 'READING' });
  assert.equal(old45Report.totals.starts, 2, '12-month hourly rollup retains 45-day-old starts');
  assert.equal(old45Report.totals.peakConcurrent, 2, '12-month hourly rollup retains precomputed peakConcurrent');
  assert.equal(old45Report.totals.submissions, 1);
  assert.equal(old45Report.totals.timeouts, 1);

  const old13Report = tracker2.queryReport({ from: '2025-11-10', to: '2025-11-10', day: '2025-11-10' });
  assert.equal(old13Report.totals.starts, 0, '13-month-old hour was purged');

  const todayReport = tracker2.queryReport({ from: '2026-12-15', to: '2026-12-15', day: '2026-12-15' });
  assert.equal(todayReport.totals.starts, 1, 'no duplicate start after restart + reconcile');
  assert.equal(todayReport.totals.submissions, 1, 'DB reconcile backfills closure');

  // Verify rebuilding rollups from JSONL if rollups file is removed
  await tracker2.close();
  await unlink(path.join(dir, 'exam-traffic-rollups.json'));
  const tracker3 = createExamTrafficTracker({ fileDirectory: dir, now: () => clock });
  await tracker3.init();
  assert.equal(tracker3.queryReport({ from: '2026-12-15', to: '2026-12-15' }).totals.starts, 1);
  await tracker3.close();
});

test('backpressure shedding, storage write failure isolation, kill-switch, and gap reporting', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-traffic-fail-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  let failWrites = false;
  let dbRows = [];
  const clock = Date.parse('2026-12-15T05:00:00.000Z');
  const tracker = createExamTrafficTracker({
    fileDirectory: dir,
    maxPendingEvents: 2,
    flushIntervalMs: 60_000, // keep queued so 3rd event hits backpressure
    now: () => clock,
    persistOverride: async () => {
      if (failWrites) throw new Error('EACCES: simulated disk failure');
    },
    reconcileReader: async () => dbRows,
  });
  await tracker.init();

  const a1 = 'e1111111-1111-4111-8111-111111111111';
  const a2 = 'e2222222-2222-4222-8222-222222222222';
  const a3 = 'e3333333-3333-4333-8333-333333333333';

  assert.equal(tracker.recordTransition({ attemptId: a1, transition: 'START', at: '2026-12-15T04:10:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' }).recorded, true);
  assert.equal(tracker.recordTransition({ attemptId: a2, transition: 'START', at: '2026-12-15T04:15:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' }).recorded, true);
  // 3rd event exceeds maxPendingEvents=2 -> shed without throwing!
  const shedResult = tracker.recordTransition({ attemptId: a3, transition: 'START', at: '2026-12-15T04:20:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  assert.equal(shedResult.recorded, false);
  assert.equal(shedResult.shed, true);

  let report = tracker.queryReport({ from: '2026-12-15', to: '2026-12-15', day: '2026-12-15' });
  assert.equal(report.reporting.degraded, true);
  assert.equal(report.reporting.shedEvents, 1);
  assert.equal(report.dayDetail.hours[11].dataStatus, 'SHED'); // 04:00Z = 11:00 VN
  assert.equal(report.gaps.length, 1);
  assert.equal(report.gaps[0].status, 'SHED');

  // Reconcile recovers a3 from DB and clears SHED gap
  dbRows = [{
    attemptId: a3,
    state: 'IN_PROGRESS',
    createdAt: '2026-12-15T04:19:00.000Z',
    startedAt: '2026-12-15T04:20:00.000Z',
    closedAt: null,
    schemaVersion: 'blueprint/4',
    section: 'MATH',
    updatedAt: '2026-12-15T04:20:00.000Z',
  }];
  await tracker.reconcileFromDatabase();
  report = tracker.queryReport({ from: '2026-12-15', to: '2026-12-15', day: '2026-12-15' });
  assert.equal(report.totals.starts, 3);
  assert.equal(report.dayDetail.hours[11].dataStatus, 'OK');
  assert.equal(report.gaps.length, 0);

  // Storage failure during flush is isolated and marks interval MISSING + stale
  failWrites = true;
  tracker.recordTransition({ attemptId: a3, transition: 'SUBMIT', at: '2026-12-15T04:30:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' });
  const flushRes = await tracker.flush();
  assert.equal(flushRes.ok, false);
  report = tracker.queryReport({ from: '2026-12-15', to: '2026-12-15', day: '2026-12-15' });
  assert.equal(report.reporting.stale, true);
  assert.equal(report.reporting.staleReason, 'STORAGE_ERROR');
  assert.equal(report.dayDetail.hours[11].dataStatus, 'MISSING');

  // Kill-switch disables recording cleanly
  tracker.setEnabled(false, { reason: 'LATENCY_REGRESSION' });
  assert.equal(tracker.recordTransition({ attemptId: 'e4444444-4444-4444-8444-444444444444', transition: 'START', at: '2026-12-15T04:40:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' }).disabled, true);
  await tracker.close();
});

test('CSV formula injection protection and admin route OWNER-only access control', async (t) => {
  assert.equal(csvCell('=cmd|calc'), "'=cmd|calc");
  assert.equal(csvCell('+1+1'), "'+1+1");
  assert.equal(csvCell('-2+3'), "'-2+3");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('\t=1'), "'\t=1");

  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-traffic-routes-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const accountStore = createAdminAccounts({
    filePath: path.join(dir, 'accounts.json'),
    env: { DEMO_ADMIN_PASSWORD: 'owner-secret-password' },
  });
  await accountStore.ready;
  await accountStore.createAccount({
    username: 'subeditor',
    displayName: 'Sub Editor',
    password: 'sub-secret-password',
    permissions: {
      canUseAiStudio: true,
      canCreateManual: true,
      canViewBank: true,
      canViewAnswerKeys: true,
      canViewHiddenQuestions: true,
      canViewFeedback: true,
    },
  });
  const auditLog = createAdminAudit({ filePath: path.join(dir, 'audit.jsonl') });
  const auth = createAdminAuth({ trustedOrigin: ORIGIN, env: { DEMO_ADMIN_PASSWORD: 'owner-secret-password' }, accountStore });

  const nowMs = Date.parse('2026-12-15T05:00:00.000Z');
  const tracker = createExamTrafficTracker({ fileDirectory: null, now: () => nowMs });
  await tracker.init();
  tracker.recordTransition({
    attemptId: 'f1111111-1111-4111-8111-111111111111',
    transition: 'START',
    at: '2026-12-15T04:00:00.000Z',
    section: 'MATH',
    practiceMode: 'SECTION_PRACTICE',
  });

  const snapshot = {
    readAt: '2026-12-15T05:00:00.000Z',
    total: 0,
    counts: { MATH: {}, READING: {}, SCIENCE: {} },
    summaries: [],
    detail: () => null,
    image: () => null,
  };
  const trafficReporter = {
    getReport: async (query) => tracker.queryReport(query),
    streamCsv: async (query) => tracker.streamCsv(query),
  };

  for (const readOnly of [true, false]) {
    const handler = createAdminRoutes({
      auth,
      jobs: readOnly ? null : { status: () => ({ available: false, running: null }) },
      getSnapshot: () => snapshot,
      contentMode: 'PUBLISHED',
      inboxDirectory: null,
      readOnly,
      accountStore,
      auditLog,
      trafficReporter,
    });

    // Unauthenticated denied (401)
    assert.equal((await handler(new Request(`${ORIGIN}/local/admin/traffic`))).status, 401);
    assert.equal((await handler(new Request(`${ORIGIN}/local/admin/traffic.csv`))).status, 401);

    // SUB_ADMIN denied (403)
    const subLogin = auth.login(new Request(`${ORIGIN}/local/admin/login`, { method: 'POST', headers: { origin: ORIGIN } }),
      { username: 'subeditor', password: 'sub-secret-password' });
    const subCookie = auth.cookie(subLogin.token, subLogin.expiresAt).split(';')[0];
    assert.equal((await handler(new Request(`${ORIGIN}/local/admin/traffic`, { headers: { cookie: subCookie } }))).status, 403);
    assert.equal((await handler(new Request(`${ORIGIN}/local/admin/traffic.csv`, { headers: { cookie: subCookie } }))).status, 403);

    // OWNER allowed (200)
    const ownerLogin = auth.login(new Request(`${ORIGIN}/local/admin/login`, { method: 'POST', headers: { origin: ORIGIN } }),
      { username: ADMIN_USERNAME, password: 'owner-secret-password' });
    const ownerCookie = auth.cookie(ownerLogin.token, ownerLogin.expiresAt).split(';')[0];

    const resJson = await handler(new Request(`${ORIGIN}/local/admin/traffic?from=2026-12-15&to=2026-12-15`, { headers: { cookie: ownerCookie } }));
    assert.equal(resJson.status, 200);
    const body = await resJson.json();
    assert.equal(body.totals.starts, 1);

    const resCsv = await handler(new Request(`${ORIGIN}/local/admin/traffic.csv?from=2026-12-15&to=2026-12-15&granularity=hourly`, { headers: { cookie: ownerCookie } }));
    assert.equal(resCsv.status, 200);
    assert.match(resCsv.headers.get('content-type'), /^text\/csv/);
    assert.equal(resCsv.headers.get('cache-control'), 'no-store');
    const csvBody = await resCsv.text();
    assert.match(csvBody, /date_vn,hour_vn,hour_utc/);

    // Invalid filter -> 400
    assert.equal((await handler(new Request(`${ORIGIN}/local/admin/traffic?section=BOGUS`, { headers: { cookie: ownerCookie } }))).status, 400);
    assert.equal((await handler(new Request(`${ORIGIN}/local/admin/traffic.csv?granularity=minute`, { headers: { cookie: ownerCookie } }))).status, 400);
  }
});

test('read-only SSH summary ops in bank-channel and shared-bank enforce read-only allowlist and omit PII', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-traffic-ssh-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  assert.equal(READ_ONLY_SUMMARY_OPS.includes('trafficSummary'), true);
  await assert.rejects(
    requestReadOnlySummary(path.join(dir, 'bank.sock'), 'publish', {}),
    /Refusing non-read-only/,
  );

  const nowMs = Date.parse('2026-12-15T05:00:00.000Z');
  const tracker = createExamTrafficTracker({ fileDirectory: null, now: () => nowMs });
  await tracker.init();
  const attemptId = 'f2222222-2222-4222-8222-222222222222';
  tracker.recordTransition({
    attemptId,
    transition: 'START',
    at: '2026-12-15T04:00:00.000Z',
    section: 'MATH',
    practiceMode: 'SECTION_PRACTICE',
  });

  const snapshot = {
    readAt: '2026-12-15T05:00:00.000Z',
    counts: {},
    importTaxonomyId: 'tax-1',
    summaries: [],
    detail: () => null,
    image: () => null,
  };
  const authority = createBankAuthority({
    directory: dir,
    jobs: { status: () => ({ running: null }) },
    getSnapshot: () => snapshot,
    imageStore: { read: async () => ({ bytes: Buffer.alloc(0) }) },
    tags: { readAll: async () => [] },
    studio: { reviewRevision: () => 0, reviewOf: () => null },
    audit: null,
    getTrafficSummary: (args) => tracker.queryReport({ ...args, source: 'live' }),
  });

  const sock = path.join(dir, 'bank.sock');
  const closeSock = await serveBank(sock, authority);
  t.after(() => closeSock());

  const reply = await requestReadOnlySummary(sock, 'trafficSummary', { from: '2026-12-15', to: '2026-12-15', section: 'MATH' });
  assert.equal(reply.ok, true);
  assert.equal(reply.source, 'live');
  assert.equal(reply.summary.totals.starts, 1);
  assert.equal(JSON.stringify(reply).includes(attemptId), false);
});

test('VN timezone date helpers handle UTC+7 midnight boundaries cleanly', () => {
  assert.equal(toVnDateString(Date.parse('2026-12-14T16:59:59.999Z')), '2026-12-14');
  assert.equal(toVnHour(Date.parse('2026-12-14T16:59:59.999Z')), 23);
  assert.equal(toVnDateString(Date.parse('2026-12-14T17:00:00.000Z')), '2026-12-15');
  assert.equal(toVnHour(Date.parse('2026-12-14T17:00:00.000Z')), 0);
  assert.equal(vnDateStartUtcMs('2026-12-15'), Date.parse('2026-12-14T17:00:00.000Z'));
  assert.equal(vnDateStartUtcMs('2026-02-29'), null);
  assert.ok(streamCsvFromReport({
    filters: { section: 'ALL', practiceMode: 'ALL', day: '2026-12-15' },
    calendar: [],
    dayDetail: { date: '2026-12-15', hours: [] },
  }));
});

test('excludeOriginSecret blocks spoofed smoke header and live host serves source=live directly', async () => {
  const nowMs = Date.parse('2026-12-15T05:00:00.000Z');
  const tracker = createExamTrafficTracker({
    fileDirectory: null,
    excludeOriginSecret: 'smoke-secret-xyz',
    now: () => nowMs,
  });
  await tracker.init();

  const spoofed = tracker.recordTransition({
    attemptId: 'f3333333-3333-4333-8333-333333333331',
    transition: 'START',
    at: '2026-12-15T04:00:00.000Z',
    section: 'MATH',
    practiceMode: 'SECTION_PRACTICE',
    origin: 'smoke',
    originToken: 'wrong-token',
  });
  assert.equal(spoofed.recorded, true, 'spoofed smoke header without valid secret must not be excluded');

  const legitimate = tracker.recordTransition({
    attemptId: 'f3333333-3333-4333-8333-333333333332',
    transition: 'START',
    at: '2026-12-15T04:01:00.000Z',
    section: 'MATH',
    practiceMode: 'SECTION_PRACTICE',
    origin: 'smoke',
    originToken: 'smoke-secret-xyz',
  });
  assert.equal(legitimate.recorded, false);
  assert.equal(legitimate.excluded, true);

  const auth = createAdminAuth({
    trustedOrigin: 'http://127.0.0.1:4180',
    env: { DEMO_ADMIN_PASSWORD: 'owner-live-traffic-pass' },
  });
  const loginRes = auth.login(
    new Request('http://127.0.0.1:4180/local/admin/login', {
      method: 'POST',
      headers: { origin: 'http://127.0.0.1:4180' },
    }),
    { username: 'AdminBao', password: 'owner-live-traffic-pass' },
  );
  assert.equal(loginRes.ok, true);
  const cookie = auth.cookie(loginRes.token, loginRes.expiresAt).split(';')[0];

  const handler = createAdminRoutes({
    auth,
    readOnly: true,
    source: 'live',
    getSnapshot: () => ({ readAt: new Date(nowMs).toISOString(), total: 0, counts: {}, summaries: [], detail: () => null, image: () => null }),
    trafficReporter: {
      getReport: async (query) => tracker.queryReport({ ...query, source: 'live' }),
    },
  });

  const liveQuery = await handler(new Request('http://127.0.0.1:4180/local/admin/traffic?source=live&from=2026-12-15&to=2026-12-15&day=2026-12-15', {
    headers: { cookie },
  }));
  assert.equal(liveQuery.status, 200);
  const body = await liveQuery.json();
  assert.equal(body.source, 'live');
  assert.equal(body.totals.starts, 1);
});

test('smoke origin labels are ignored when no exclusion secret is configured', async () => {
  const nowMs = Date.parse('2026-12-15T05:00:00.000Z');
  const tracker = createExamTrafficTracker({ fileDirectory: null, now: () => nowMs });
  await tracker.init();
  for (const origin of ['smoke', 'benchmark', 'rehearsal']) {
    const result = tracker.recordTransition({
      attemptId: randomUUIDForLabel(origin), transition: 'START', at: '2026-12-15T04:00:00.000Z',
      section: 'MATH', practiceMode: 'SECTION_PRACTICE', origin, originToken: 'anything',
    });
    assert.equal(result.recorded, true, `${origin} label without a configured secret must be counted`);
  }
  assert.equal(tracker.queryReport({ from: '2026-12-15', to: '2026-12-15' }).totals.starts, 3);
});

function randomUUIDForLabel(label) {
  const digit = { smoke: '1', benchmark: '2', rehearsal: '3' }[label];
  return `${digit.repeat(8)}-${digit.repeat(4)}-4${digit.repeat(3)}-8${digit.repeat(3)}-${digit.repeat(12)}`;
}
