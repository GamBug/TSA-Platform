import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildRehearsalSource } from '../../../scripts/uni-demo-rehearsal-source.mjs';
import { runBankActivityCli } from '../../../scripts/bank-activity.mjs';
import { startUniDemo } from '../../../src/local/uni-demo.mjs';

const PUBLIC_ORIGIN = 'https://demo.example';

function call(demo, pathname, { method = 'GET', host = 'demo.example', origin, headers = {}, body, jar } = {}) {
  const send = { host, ...headers };
  if (origin !== undefined) send.origin = origin;
  else if (method !== 'GET') send.origin = PUBLIC_ORIGIN;
  if (jar) {
    send.cookie = jar.cookies.join('; ');
    if (method !== 'GET') send['x-csrf-token'] = jar.csrf ?? '';
  }
  if (body !== undefined) send['content-type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest({ host: '127.0.0.1', port: demo.port, path: pathname, method, headers: send }, (incoming) => {
      const chunks = [];
      incoming.on('data', (chunk) => chunks.push(chunk));
      incoming.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: incoming.statusCode,
          headers: incoming.headers,
          text,
          json: () => JSON.parse(text),
          setCookies: incoming.headers['set-cookie'] ?? [],
        });
      });
    });
    outgoing.on('error', reject);
    outgoing.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

function jarFrom(response) {
  const pair = (name) => response.setCookies.find((cookie) => cookie.startsWith(`${name}=`)).split(';', 1)[0];
  const cookies = [pair('tsa_local_session'), pair('tsa_local_csrf')];
  return { cookies, csrf: cookies[1].slice('tsa_local_csrf='.length) };
}

async function newGuest(demo, options = {}) {
  const response = await call(demo, '/local-auth/guest', { method: 'POST', body: {}, ...options });
  return { response, jar: response.status === 201 ? jarFrom(response) : null };
}

async function loginOwner(demo, password) {
  const login = await call(demo, '/local/admin/login', {
    method: 'POST',
    body: { username: 'AdminBao', password },
  });
  assert.equal(login.status, 200, login.text);
  const cookie = login.setCookies.find((v) => v.startsWith('tsa_admin_session=')).split(';', 1)[0];
  return { cookie, 'x-admin-csrf': login.json().csrf };
}

function answerFor(slot) {
  if (slot.interaction.type === 'SINGLE_CHOICE') {
    return { type: 'SINGLE_CHOICE', optionId: slot.interaction.options[0].id };
  }
  if (slot.interaction.type === 'MULTIPLE_CHOICE') {
    return { type: 'MULTIPLE_CHOICE', optionIds: [slot.interaction.options[0].id] };
  }
  if (slot.interaction.type === 'TRUE_FALSE_GROUP') {
    return {
      type: 'TRUE_FALSE_GROUP',
      statementValues: slot.interaction.statements.map((s) => ({ statementId: s.id, value: true })),
    };
  }
  if (slot.interaction.type === 'NUMERIC_RESPONSE') {
    return { type: 'NUMERIC_RESPONSE', value: '1' };
  }
  if (slot.interaction.type === 'CLOZE') {
    return {
      type: 'CLOZE',
      values: Object.fromEntries(slot.interaction.fields.map((f) => [f.id, '1'])),
    };
  }
  return {
    type: 'MATCHING',
    assignments: Object.fromEntries(slot.interaction.rows.map((r) => [r.id, slot.interaction.targets[0].id])),
  };
}

async function waitUntil(fn, timeoutMs = 15_000, stepMs = 50) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await fn();
    if (val) return val;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  throw new Error('Timed out waiting for condition');
}

test('live-apply drains active exams, reservations, and grading while blocking new admissions atomically', { timeout: 180_000 }, async (t) => {
  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
  t.after(() => source.close());

  let liveApplyCalls = 0;
  const demo = await startUniDemo({
    mode: 'REHEARSAL',
    port: 0,
    sourceArchive: source,
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 10,
    guestsPerHour: 100,
    liveAdminEnabled: true,
    maintenanceDrainTimeoutMs: 30_000,
    maintenanceDrainPollMs: 50,
    adminEnv: { DEMO_ADMIN_PASSWORD: 'maint-owner-password' },
    onLiveApply: async () => {
      liveApplyCalls += 1;
      return { scheduled: true };
    },
  });
  t.after(() => demo.close());
  assert.ok(demo.maintenanceSocketPath);

  const ownerHeaders = await loginOwner(demo, 'maint-owner-password');

  // Student 1 starts an IN_PROGRESS Math attempt.
  const g1 = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.10' } });
  const cat = (await call(demo, '/api/v4/catalog?limit=100', { jar: g1.jar })).json();
  const mathId = cat.items.find((i) => i.domain === 'MATH').blueprintVersionId;
  const a1 = (await call(demo, '/api/v4/attempts', {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathId },
  })).json();
  assert.equal((await call(demo, `/api/v4/attempts/${a1.attemptId}/start`, {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);
  const view1 = (await call(demo, `/api/v4/attempts/${a1.attemptId}`, { jar: g1.jar })).json();

  // Student 2 holds a CREATED reservation (not started yet).
  const g2 = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.11' } });
  const a2 = (await call(demo, '/api/v4/attempts', {
    method: 'POST', jar: g2.jar, headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathId },
  })).json();

  // Trigger live-apply: closes admissions immediately, enters draining, does NOT fire onLiveApply yet.
  const applyRes = await call(demo, '/local/admin/live-apply', { method: 'POST', headers: ownerHeaders, body: {} });
  assert.equal(applyRes.status, 202);
  assert.equal(applyRes.json().reloading, true);
  assert.equal(applyRes.json().draining, true);
  assert.equal(applyRes.json().state, 'draining');
  assert.equal(liveApplyCalls, 0);

  // Activity CLI reports exact activeAttempts=1, reservations=1, maintenanceState=draining.
  const cli = await runBankActivityCli({
    argv: [],
    env: { TSA_MAINTENANCE_SOCK: demo.maintenanceSocketPath },
  });
  assert.equal(cli.exitCode, 0);
  assert.equal(cli.payload.available, true);
  assert.equal(cli.payload.activeAttempts, 1);
  assert.equal(cli.payload.reservations, 1);
  assert.equal(cli.payload.ungradedJobs, 0);
  assert.equal(cli.payload.maintenanceState, 'draining');

  // New visitor HTML entry & guest login are blocked (503), and existing guest g1 cannot create a second attempt (503).
  const blockedHtml = await call(demo, '/student/', { headers: { accept: 'text/html', 'x-forwarded-for': '203.0.113.12' } });
  assert.equal(blockedHtml.status, 503);
  const blockedGuest = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.12' } });
  assert.equal(blockedGuest.response.status, 503);
  assert.equal(blockedGuest.response.json().error, 'SITE_AT_CAPACITY');
  const blockedAttempt = await call(demo, '/api/v4/attempts', {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathId },
  });
  assert.equal(blockedAttempt.status, 503);
  assert.equal(blockedAttempt.json().error.code, 'TEMPORARILY_UNAVAILABLE');

  // Student 1 saves an answer and submits normally during drain.
  const slot1 = view1.slots[0];
  const save1 = await call(demo, `/api/v4/attempts/${a1.attemptId}/answers/${slot1.slotId}`, {
    method: 'PUT', jar: g1.jar, headers: { 'idempotency-key': randomUUID() },
    body: { expectedRevision: 0, value: answerFor(slot1) },
  });
  assert.equal(save1.status, 200);
  assert.equal((await call(demo, `/api/v4/attempts/${a1.attemptId}/submit`, {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);
  assert.equal(liveApplyCalls, 0, 'reservation a2 still prevents live-apply');

  // Student 2 starts their existing reservation, saves, and submits.
  assert.equal((await call(demo, `/api/v4/attempts/${a2.attemptId}/start`, {
    method: 'POST', jar: g2.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);
  const view2 = (await call(demo, `/api/v4/attempts/${a2.attemptId}`, { jar: g2.jar })).json();
  const slot2 = view2.slots[0];
  assert.equal((await call(demo, `/api/v4/attempts/${a2.attemptId}/answers/${slot2.slotId}`, {
    method: 'PUT', jar: g2.jar, headers: { 'idempotency-key': randomUUID() },
    body: { expectedRevision: 0, value: answerFor(slot2) },
  })).status, 200);
  assert.equal((await call(demo, `/api/v4/attempts/${a2.attemptId}/submit`, {
    method: 'POST', jar: g2.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);

  // Once both grade, live-apply rechecks under the lock and triggers onLiveApply!
  await waitUntil(() => liveApplyCalls === 1);
  assert.equal(demo.maintenanceStatus().state, 'locked');
});

test('simultaneous start racing maintenance lock, drain timeout, manual cancel, missing activity, and failed restart behave safely', { timeout: 180_000 }, async (t) => {
  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
  t.after(() => source.close());

  let restartBehavior = 'succeed';
  const demo = await startUniDemo({
    mode: 'REHEARSAL',
    port: 0,
    sourceArchive: source,
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 10,
    guestsPerHour: 100,
    liveAdminEnabled: true,
    maintenanceDrainTimeoutMs: 5_000,
    maintenanceDrainPollMs: 40,
    adminEnv: { DEMO_ADMIN_PASSWORD: 'race-owner-password' },
    onLiveApply: async () => {
      if (restartBehavior === 'fail') throw new Error('Simulated restart failure');
      return { scheduled: true };
    },
  });
  t.after(() => demo.close());

  const ownerHeaders = await loginOwner(demo, 'race-owner-password');
  const g1 = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.20' } });
  const cat = (await call(demo, '/api/v4/catalog?limit=100', { jar: g1.jar })).json();
  const mathId = cat.items.find((i) => i.domain === 'MATH').blueprintVersionId;

  // 1. Simultaneous start racing maintenance begin: either start is blocked (503) OR reservation is counted.
  const [raceAttempt, raceBegin] = await Promise.all([
    call(demo, '/api/v4/attempts', {
      method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() },
      body: { blueprintVersionId: mathId },
    }),
    call(demo, '/local/admin/maintenance', {
      method: 'POST', headers: ownerHeaders, body: { action: 'begin', reason: 'race-test', timeoutMs: 5_000 },
    }),
  ]);
  assert.equal(raceBegin.status, 200);
  const maintStatus = (await call(demo, '/local/admin/maintenance', { headers: ownerHeaders })).json();
  if (raceAttempt.status === 201) {
    assert.equal(maintStatus.activity.reservations, 1, 'winning start MUST be accounted for in reservations');
    // Submit/start or cancel -> let's start and submit to clear g1's attempt cleanly.
    const racedId = raceAttempt.json().attemptId;
    assert.equal((await call(demo, `/api/v4/attempts/${racedId}/start`, {
      method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
    })).status, 200);
    assert.equal((await call(demo, `/api/v4/attempts/${racedId}/submit`, {
      method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
    })).status, 200);
    await waitUntil(async () => (await demo.activity()).totalActive === 0);
  } else {
    assert.equal(raceAttempt.status, 503);
    assert.equal(maintStatus.activity.reservations, 0);
  }

  // Cancel reopens admissions safely.
  const cancelled = await call(demo, '/local/admin/maintenance', {
    method: 'POST', headers: ownerHeaders, body: { action: 'cancel', reason: 'reopen-check' },
  });
  assert.equal(cancelled.status, 200);
  assert.equal(demo.maintenanceStatus().state, 'open');

  // 2. Drain timeout safely reopens while keeping active student's exam intact.
  const gActive = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.25' } });
  assert.equal(gActive.response.status, 201);
  const activeRes = await call(demo, '/api/v4/attempts', {
    method: 'POST', jar: gActive.jar, headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: mathId },
  });
  assert.equal(activeRes.status, 201, activeRes.text);
  const activeAttempt = activeRes.json();
  assert.equal((await call(demo, `/api/v4/attempts/${activeAttempt.attemptId}/start`, {
    method: 'POST', jar: gActive.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);

  const timeoutApply = await call(demo, '/local/admin/live-apply', {
    method: 'POST', headers: ownerHeaders, body: { timeoutMs: 250 },
  });
  assert.equal(timeoutApply.status, 202);
  assert.equal(timeoutApply.json().draining, true);
  await waitUntil(() => demo.maintenanceStatus().state === 'open');
  assert.equal(demo.maintenanceStatus().lastOutcome?.action, 'TIMEOUT');

  // After timeout reopen, new guest can be admitted and active student can submit.
  const g2 = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.21' } });
  assert.equal(g2.response.status, 201);
  assert.equal((await call(demo, `/api/v4/attempts/${activeAttempt.attemptId}/submit`, {
    method: 'POST', jar: gActive.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);
  await waitUntil(async () => (await demo.activity()).totalActive === 0);

  // 3. Failed restart (onLiveApply throws) cancels maintenance and reopens admissions safely.
  restartBehavior = 'fail';
  const failedApply = await call(demo, '/local/admin/live-apply', { method: 'POST', headers: ownerHeaders, body: {} });
  assert.equal(failedApply.status, 500);
  assert.equal(failedApply.json().error, 'LIVE_APPLY_FAILED');
  assert.equal(demo.maintenanceStatus().state, 'open');
  const g3 = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.22' } });
  assert.equal(g3.response.status, 201);

  // 4. Missing activity data fails closed and never triggers restart.
  const source2 = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
  t.after(() => source2.close());
  let missingCalled = false;
  const brokenDemo = await startUniDemo({
    mode: 'REHEARSAL',
    port: 0,
    sourceArchive: source2,
    publicOrigin: PUBLIC_ORIGIN,
    liveAdminEnabled: true,
    adminEnv: { DEMO_ADMIN_PASSWORD: 'missing-owner-password' },
    getActivityCountsOverride: async () => ({ available: false, reason: 'Simulated DB failure' }),
    onLiveApply: async () => { missingCalled = true; return { scheduled: true }; },
  });
  t.after(() => brokenDemo.close());
  const brokenOwner = await loginOwner(brokenDemo, 'missing-owner-password');
  const brokenApply = await call(brokenDemo, '/local/admin/live-apply', { method: 'POST', headers: brokenOwner, body: {} });
  assert.equal(brokenApply.status, 503);
  assert.equal(brokenApply.json().error, 'ACTIVITY_UNAVAILABLE');
  assert.equal(missingCalled, false);
  assert.equal(brokenDemo.maintenanceStatus().state, 'open');
  const cliBroken = await runBankActivityCli({
    argv: [],
    env: { TSA_MAINTENANCE_SOCK: brokenDemo.maintenanceSocketPath },
  });
  assert.equal(cliBroken.exitCode, 1);
  assert.equal(cliBroken.payload.available, false);
});
