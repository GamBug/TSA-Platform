import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { createCapacityGate, WAITING_ROOM_PATH, waitingRoomContentSecurityPolicy } from '../../src/http/capacity-gate.mjs';

const waitingHtml = readFileSync(new URL('../../infra/server/waiting-room.html', import.meta.url));

test('waiting-room.html is self-contained, Vietnamese, and under 4 KB', () => {
  assert.ok(waitingHtml.byteLength < 4096, `expected <4096 bytes, got ${waitingHtml.byteLength}`);
  const text = waitingHtml.toString('utf8');
  assert.match(text, /lang="vi"/);
  assert.match(text, /Hệ thống đang có nhiều thí sinh truy cập cùng lúc/);
  assert.match(text, /Thử vào lại ngay/);
  assert.doesNotMatch(text, /https?:\/\//i, 'zero external CDN/font links');
});

test('the waiting room policy allows its own inline scripts by hash and nothing else', () => {
  const text = waitingHtml.toString('utf8');
  const scripts = [...text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, script]) => script);
  assert.ok(scripts.length >= 1, 'the room has its countdown and cat script');
  const policy = waitingRoomContentSecurityPolicy(waitingHtml);
  for (const script of scripts) {
    assert.ok(policy.includes(`'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`), 'each inline script is allowed by its hash');
  }
  assert.match(policy, /^default-src 'none'; /);
  assert.doesNotMatch(policy, /script-src[^;]*unsafe/, 'no unsafe script source');
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(waitingRoomContentSecurityPolicy(''), /script-src 'none'/, 'a room without scripts allows none');
});

test('capacity gate admits up to maxActiveDevices, protects active sessions & admin routes, and expires idle sessions', () => {
  let clock = 1_000_000;
  const gate = createCapacityGate({
    maxActiveDevices: 2,
    idleTtlMs: 60_000,
    retryAfterSeconds: 20,
    waitingRoomHtml: waitingHtml,
    now: () => clock,
  });

  const tok1 = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const tok2 = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const fakeTok = 'ccccccccccccccccccccccccccccccccccccccccccc';

  // Before saturation: new visitors allowed on HTML entry and /local-auth/guest.
  assert.equal(gate.checkRequest({ method: 'GET', url: '/student/', headers: { accept: 'text/html' } }).allow, true);
  assert.equal(gate.checkRequest({ method: 'POST', url: '/local-auth/guest' }).allow, true);

  // Two guest sessions admitted.
  gate.observeResponse({
    method: 'POST',
    pathname: '/local-auth/guest',
    status: 201,
    setCookies: [`tsa_local_session=${tok1}; Path=/; HttpOnly`],
  });
  gate.observeResponse({
    method: 'POST',
    pathname: '/local-auth/guest',
    status: 201,
    setCookies: [`tsa_local_session=${tok2}; Path=/; HttpOnly`],
  });
  assert.deepEqual(gate.stats(), { enabled: true, activeDevices: 2, maxActiveDevices: 2, waitingRoomHits: 0 });

  // Visitor 3 (no cookie or forged unknown cookie) receives 503 waiting-room.html on HTML entry and 503 JSON on guest start.
  const htmlBlock = gate.checkRequest({ method: 'GET', url: '/student/', headers: { accept: 'text/html' } });
  assert.equal(htmlBlock.allow, false);
  assert.equal(htmlBlock.status, 503);
  assert.equal(htmlBlock.headers['Retry-After'], '20');
  assert.equal(htmlBlock.headers['Cache-Control'], 'no-store');
  assert.match(htmlBlock.body.toString('utf8'), /Thử vào lại ngay/);
  assert.equal(htmlBlock.headers['Content-Security-Policy'], gate.waitingRoomCsp, 'the 503 room carries its own script policy');

  const forgedBlock = gate.checkRequest({
    method: 'POST',
    url: '/local-auth/guest',
    headers: { cookie: `tsa_local_session=${fakeTok}` },
  });
  assert.equal(forgedBlock.allow, false);
  assert.equal(forgedBlock.status, 503);
  assert.deepEqual(JSON.parse(forgedBlock.body), {
    error: 'SITE_AT_CAPACITY',
    retryAfterSeconds: 20,
    waitingRoomPath: WAITING_ROOM_PATH,
  });

  // Existing exam sessions ALWAYS bypass and refresh their sliding idle TTL.
  clock += 45_000;
  assert.equal(gate.checkRequest({
    method: 'GET',
    url: '/student/',
    headers: { accept: 'text/html', cookie: `tsa_local_session=${tok1}` },
  }).allow, true);
  assert.equal(gate.checkRequest({
    method: 'POST',
    url: '/local-auth/guest',
    headers: { cookie: `tsa_local_session=${tok1}` },
  }).allow, true);

  // Healthz, waiting-room.html, and all admin/sub-admin paths ALWAYS bypass even at capacity.
  for (const req of [
    { method: 'GET', url: '/healthz' },
    { method: 'GET', url: '/waiting-room.html', headers: { accept: 'text/html' } },
    { method: 'GET', url: '/student/?page=admin', headers: { accept: 'text/html' } },
    { method: 'GET', url: '/local/admin/overview' },
    { method: 'GET', url: '/api/admin/live/status' },
  ]) {
    assert.equal(gate.checkRequest(req).allow, true, `bypass ${req.url}`);
  }

  // Advance clock by 20s: tok2 has been idle 65s (>60s) and expires; tok1 was refreshed 20s ago and stays!
  clock += 20_000;
  assert.equal(gate.checkRequest({ method: 'GET', url: '/student/', headers: { accept: 'text/html' } }).allow, true);
  assert.deepEqual(gate.stats(), { enabled: true, activeDevices: 1, maxActiveDevices: 2, waitingRoomHits: 2 });
});

test('admissionsClosed blocks new visitors even when maxActiveDevices is null and reopens cleanly', () => {
  const gate = createCapacityGate({
    maxActiveDevices: null,
    waitingRoomHtml: waitingHtml,
  });
  const tok = 'ddddddddddddddddddddddddddddddddddddddddddd';
  gate.registerSession(tok);

  assert.equal(gate.isAdmissionsClosed(), false);
  gate.setAdmissionsClosed(true);
  assert.equal(gate.isAdmissionsClosed(), true);

  // New HTML entry and new guest start are blocked with 503 waiting-room.
  const htmlBlocked = gate.checkRequest({ method: 'GET', url: '/student/', headers: { accept: 'text/html' } });
  assert.equal(htmlBlocked.allow, false);
  assert.equal(htmlBlocked.status, 503);
  const guestBlocked = gate.checkRequest({ method: 'POST', url: '/local-auth/guest' });
  assert.equal(guestBlocked.allow, false);
  assert.equal(guestBlocked.status, 503);
  assert.equal(JSON.parse(guestBlocked.body).error, 'SITE_AT_CAPACITY');

  // Existing session, /healthz, /waiting-room.html, and admin paths stay allowed.
  assert.equal(gate.checkRequest({ method: 'GET', url: '/student/', headers: { accept: 'text/html', cookie: `tsa_local_session=${tok}` } }).allow, true);
  assert.equal(gate.checkRequest({ method: 'GET', url: '/healthz' }).allow, true);
  assert.equal(gate.checkRequest({ method: 'GET', url: '/local/admin/overview' }).allow, true);

  gate.setAdmissionsClosed(false);
  assert.equal(gate.isAdmissionsClosed(), false);
  assert.equal(gate.checkRequest({ method: 'GET', url: '/student/', headers: { accept: 'text/html' } }).allow, true);
  assert.equal(gate.checkRequest({ method: 'POST', url: '/local-auth/guest' }).allow, true);
});
