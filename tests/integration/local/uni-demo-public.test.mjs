import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';
import { buildRehearsalSource } from '../../../scripts/uni-demo-rehearsal-source.mjs';
import { formatDemoSummary, parsePublicDemoEnvironment } from '../../../scripts/start-uni-demo.mjs';
import { mapPublicRequest, PUBLIC_SECURITY_HEADERS } from '../../../apps/practice-prototype/server.mjs';
import { resolveClientIp } from '../../../src/http/client-ip.mjs';
import { createSlidingWindowLimiter } from '../../../src/http/guest-rate-limit.mjs';
import { GUEST_POOL_EXHAUSTED_MESSAGE } from '../../../src/http/local-auth.mjs';
import { setupPracticePool } from '../../../scripts/questions-inbox.mjs';
import { socketRequest } from '../../../src/local/admin/bank-channel.mjs';
import { createBankReplica } from '../../../src/local/admin/bank-replica.mjs';
import { restoreArchive, startUniDemo } from '../../../src/local/uni-demo.mjs';
import { cleanupInReverse } from './cleanup-order.mjs';

const PUBLIC_ORIGIN = 'https://demo.example';
const run = promisify(execFile);

/** One HTTP call to the demo's loopback listener, as the reverse proxy would make it. */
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
        resolve({ status: incoming.statusCode, headers: incoming.headers, text,
          json: () => JSON.parse(text), setCookies: incoming.headers['set-cookie'] ?? [] });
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

/** PIDs of every process below `root`, read from one process-table snapshot. */
const descendantsOf = async (root) => {
  const rows = (await run('ps', ['-e', '-o', 'pid=,ppid='])).stdout.trim().split('\n')
    .map((line) => line.trim().split(/\s+/).map(Number));
  const found = new Set([root]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [pid, ppid] of rows) if (found.has(ppid) && !found.has(pid)) { found.add(pid); grew = true; }
  }
  found.delete(root);
  return found;
};

const processesOf = async (pattern) => {
  try { return (await run('pgrep', ['-f', pattern])).stdout.split('\n').filter(Boolean); }
  catch (error) { if (error.code === 1) return []; throw error; }
};

test('public settings need DEMO_PUBLIC=true and a canonical https origin', () => {
  assert.equal(parsePublicDemoEnvironment({}), null);
  assert.equal(parsePublicDemoEnvironment({ DEMO_PUBLIC: 'false' }), null);
  assert.throws(() => parsePublicDemoEnvironment({ DEMO_PUBLIC: 'yes' }), /true or false/);
  assert.throws(() => parsePublicDemoEnvironment({ DEMO_PUBLIC: 'true' }), /https origin/);
  for (const origin of ['http://demo.example', 'https://demo.example/', 'https://demo.example/app', 'https://user@demo.example', 'demo.example', 'https://']) {
    assert.throws(() => parsePublicDemoEnvironment({ DEMO_PUBLIC: 'true', DEMO_PUBLIC_ORIGIN: origin }), /https origin/, origin);
  }
  assert.throws(() => parsePublicDemoEnvironment({ DEMO_PUBLIC_ORIGIN: PUBLIC_ORIGIN }), /only valid with DEMO_PUBLIC=true/);
  assert.deepEqual(parsePublicDemoEnvironment({ DEMO_PUBLIC: 'true', DEMO_PUBLIC_ORIGIN: PUBLIC_ORIGIN }),
    { origin: PUBLIC_ORIGIN, guestPool: 1000, guestsPerHour: 10 });
  assert.deepEqual(parsePublicDemoEnvironment({ DEMO_PUBLIC: 'true', DEMO_PUBLIC_ORIGIN: 'https://demo.example:8443', DEMO_GUEST_POOL: '25', DEMO_GUESTS_PER_HOUR: '3' }),
    { origin: 'https://demo.example:8443', guestPool: 25, guestsPerHour: 3 });
  for (const pool of ['0', '10000', '-1', 'x', '1.5']) {
    assert.throws(() => parsePublicDemoEnvironment({ DEMO_PUBLIC: 'true', DEMO_PUBLIC_ORIGIN: PUBLIC_ORIGIN, DEMO_GUEST_POOL: pool }), /DEMO_GUEST_POOL/, pool);
  }
});

test('the runtime refuses to start in public mode without an https origin', async () => {
  const unusedArchive = { archive: '/nonexistent/archive', roles: '/nonexistent/roles' };
  for (const publicOrigin of ['http://demo.example', 'demo.example', 42]) {
    await assert.rejects(startUniDemo({ mode: 'REHEARSAL', port: 0, sourceArchive: unusedArchive, publicOrigin }), /https origin/);
  }
});

test('the public edge accepts only the public Host and Origin and maps them to loopback', () => {
  const headers = (entries) => new Headers(entries);
  const mapped = mapPublicRequest({ headers: headers({ host: 'Demo.Example', origin: PUBLIC_ORIGIN, cookie: 'a=b' }), port: 4180, publicOrigin: PUBLIC_ORIGIN });
  assert.equal(mapped.internalOrigin, 'http://127.0.0.1:4180');
  assert.equal(mapped.headers.get('host'), '127.0.0.1:4180');
  assert.equal(mapped.headers.get('origin'), 'http://127.0.0.1:4180');
  assert.equal(mapped.headers.get('cookie'), 'a=b');
  assert.equal(mapPublicRequest({ headers: headers({ host: 'demo.example' }), port: 4180, publicOrigin: PUBLIC_ORIGIN }).headers.get('origin'), null);
  for (const rejected of [{}, { host: 'evil.example' }, { host: '127.0.0.1:4180' }, { host: 'demo.example', origin: 'https://evil.example' },
    { host: 'demo.example', origin: 'http://demo.example' }, { host: 'demo.example', origin: 'null' }, { host: 'demo.example', origin: 'http://127.0.0.1:4180' }]) {
    assert.equal(mapPublicRequest({ headers: headers(rejected), port: 4180, publicOrigin: PUBLIC_ORIGIN }), null, JSON.stringify(rejected));
  }
});

test('forwarded addresses count only from the local proxy, and only its own entry', () => {
  assert.equal(resolveClientIp({ remoteAddress: '127.0.0.1' }), '127.0.0.1');
  assert.equal(resolveClientIp({ remoteAddress: '127.0.0.1', forwardedFor: '203.0.113.7' }), '203.0.113.7');
  assert.equal(resolveClientIp({ remoteAddress: '::ffff:127.0.0.1', forwardedFor: '198.51.100.1, 203.0.113.7' }), '203.0.113.7');
  // IPv6 clients share one key per /64; IPv4-mapped forms equal the IPv4 address.
  assert.equal(resolveClientIp({ remoteAddress: '::1', forwardedFor: '2001:DB8::1' }), '2001:db8:0:0::/64');
  assert.equal(resolveClientIp({ remoteAddress: '::1', forwardedFor: '2001:db8:1:2:aaaa:bbbb:cccc:dddd' }), '2001:db8:1:2::/64');
  assert.equal(resolveClientIp({ remoteAddress: '::1', forwardedFor: '2001:db8:1:2::9' }), resolveClientIp({ remoteAddress: '::1', forwardedFor: '2001:db8:1:2:ffff::1' }));
  assert.equal(resolveClientIp({ remoteAddress: '::1', forwardedFor: '::ffff:203.0.113.7' }), '203.0.113.7');
  assert.equal(resolveClientIp({ remoteAddress: '127.0.0.1', forwardedFor: 'not-an-address' }), '127.0.0.1');
  assert.equal(resolveClientIp({ remoteAddress: '127.0.0.1', forwardedFor: '' }), '127.0.0.1');
  // A peer that is not this machine cannot choose its own address.
  assert.equal(resolveClientIp({ remoteAddress: '192.0.2.50', forwardedFor: '203.0.113.7' }), '192.0.2.50');
  assert.equal(resolveClientIp({ forwardedFor: '203.0.113.7' }), 'unknown');
});

test('the guest limiter slides, isolates addresses and fails closed when full', () => {
  let clock = 1_000_000;
  const limiter = createSlidingWindowLimiter({ limit: 2, windowMilliseconds: 60_000, maxKeys: 2, now: () => clock });
  assert.equal(limiter.take('a').allowed, true);
  assert.equal(limiter.take('a').allowed, true);
  const denied = limiter.take('a');
  assert.deepEqual([denied.allowed, denied.retryAfterSeconds], [false, 60]);
  assert.equal(limiter.take('b').allowed, true);
  assert.equal(limiter.take('c').allowed, false, 'a full table denies new addresses');
  clock += 60_001;
  assert.equal(limiter.take('a').allowed, true, 'the window slides');
  assert.equal(limiter.take('c').allowed, true, 'expired entries make room');
});

test('public mode serves the student app only, to one guest per browser', { timeout: 180_000 }, async (t) => {
  // Section tests have real length (Math 40), so a smaller Math stock offers no Math test to start.
  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
  t.after(() => source.close());
  const demo = await startUniDemo({ mode: 'REHEARSAL', port: 0, sourceArchive: source,
    publicOrigin: PUBLIC_ORIGIN, guestPool: 3, guestsPerHour: 100, adminEnv: { DEMO_ADMIN_PASSWORD: 'public-secret' } });
  let closed = false;
  t.after(async () => { if (!closed) await demo.close(); });

  assert.equal(demo.publicOrigin, PUBLIC_ORIGIN);
  assert.deepEqual([demo.urls.student, demo.urls.staff], [`${PUBLIC_ORIGIN}/student/`, null]);
  assert.match(formatDemoSummary(demo), /PUBLIC MODE: student app, candidate APIs and the view-only admin page/);
  assert.equal(demo.urls.admin, `${PUBLIC_ORIGIN}/student/?page=admin`);
  assert.doesNotMatch(formatDemoSummary(demo), /Staff workspace/);

  await t.test('health, notice flag and security headers', async () => {
    const health = await call(demo, '/healthz');
    assert.equal(health.status, 200);
    assert.deepEqual(health.json(), { ok: true });
    assert.deepEqual(health.setCookies, []);
    assert.equal((await call(demo, '/healthz', { host: `127.0.0.1:${demo.port}` })).status, 200, 'a local probe needs no public Host');
    assert.equal((await call(demo, '/healthz', { method: 'POST' })).status, 404);

    const notice = await call(demo, '/local/demo-notice');
    assert.equal(notice.status, 200);
    // The student app links the view-only admin page from the public demo too.
    assert.deepEqual(notice.json().publicDemo, { enabled: true, guestPath: '/local-auth/guest', adminPath: '/student/?page=admin' });
    assert.equal(notice.json().contentMode, 'REHEARSAL');

    for (const response of [health, notice, await call(demo, '/student/'), await call(demo, '/'),
      await call(demo, '/local-auth/guest', { method: 'POST', body: {}, origin: 'https://evil.example' }),
      await call(demo, '/api/v1/catalog'), await call(demo, '/api/v1/questions'), await call(demo, '/student/assets/missing.js')]) {
      for (const [name, value] of Object.entries(PUBLIC_SECURITY_HEADERS)) {
        assert.equal(response.headers[name.toLowerCase()], value, `${name} on a ${response.status} response`);
      }
    }
    assert.match(health.headers['content-security-policy'], /script-src 'self'(;|$)/);
    assert.doesNotMatch(health.headers['content-security-policy'], /script-src[^;]*unsafe-inline/);
  });

  await t.test('staff paths, the old student UI and the mock API answer 404', async () => {
    // This guest is the first of three; the next test takes the other two.
    const guest = (await newGuest(demo)).jar;
    for (const [method, pathname] of [
      ['GET', '/'], ['GET', '/index.html'], ['GET', '/?student=postgres'], ['GET', '/styles.css'], ['GET', '/app/main.js'],
      ['GET', '/app/staff.js'], ['GET', '/vendor/katex.mjs'], ['GET', '/fonts.css'], ['GET', '/mock/api'], ['POST', '/mock/api'],
      ['POST', '/'], ['GET', '/local/workspace/template'], ['GET', '/local/anything'],
      ['POST', '/local-auth/bootstrap'], ['POST', '/local-auth/login'], ['POST', '/local-auth/logout'],
      ['GET', '/api/v1/questions'], ['GET', '/api/v1/sources'], ['GET', '/api/v1/bank'], ['POST', '/api/v1/questions'],
      ['GET', '/api/v2/questions'], ['GET', '/api/v4/questions'], ['GET', '/api/v1'], ['GET', '/api/v5/anything'],
    ]) {
      const response = await call(demo, pathname, { method, jar: guest, ...(method === 'POST' ? { body: {} } : {}) });
      assert.equal(response.status, 404, `${method} ${pathname}`);
      const text = response.text;
      assert.ok(text === 'Not found.' || ['NOT_FOUND'].includes(response.json().error?.code ?? response.json().error), `${method} ${pathname}: ${text}`);
      assert.doesNotMatch(text, /staff|author|reviewer|bank|question/i, `${method} ${pathname} reveals nothing`);
    }
    const student = await call(demo, '/student/');
    assert.notEqual(student.status, 404, '/student/ is served (or reports that the app is not built)');
    assert.equal((await call(demo, '/student')).status, 308);
    assert.equal((await call(demo, '/student/../package.json')).status, 404);
  });

  await t.test('the admin signs in over https and can only view the Bank', async () => {
    const admin = (pathname, options = {}) => call(demo, `/local/admin/${pathname}`, options);
    assert.deepEqual((await admin('session')).json(), { authenticated: false });
    assert.equal((await admin('questions')).status, 401);
    assert.equal((await admin('login', { method: 'POST', body: { username: 'AdminBao', password: 'wrong' } })).status, 401);
    assert.equal((await admin('login', {
      method: 'POST',
      body: { username: 'AdminBao', password: 'public-secret' },
      origin: 'https://evil.example',
      headers: { 'x-forwarded-for': '198.51.100.9, 203.0.113.45' },
    })).status, 403);
    const login = await admin('login', { method: 'POST', body: { username: 'AdminBao', password: 'public-secret' } });
    assert.equal(login.status, 200, login.text);
    const cookie = login.setCookies.find((value) => value.startsWith('tsa_admin_session='));
    assert.match(cookie, /; Secure/, 'the session cookie is https-only');
    assert.match(cookie, /HttpOnly/);
    const headers = { cookie: cookie.split(';', 1)[0] };
    const overview = (await admin('overview', { headers })).json();
    assert.equal(overview.readOnly, true);
    assert.deepEqual(overview.generation.providers, [], 'no AI writer is offered on the server');
    assert.equal(overview.jev, undefined, 'Jev runs only beside the local studio');
    const items = (await admin('questions', { headers })).json().items;
    assert.ok(items.length > 0);
    assert.ok(items.every((item) => ['DRAFT', 'APPROVED', 'QUARANTINED'].includes(item.state) && item.displayId));
    assert.ok(items.every((item) => item.difficulty && Object.keys(item.difficulty).sort().join() === 'confidence,level,source'), 'each row carries its level');
    const detail = (await admin(`question?id=${items[0].versionId}`, { headers })).json();
    assert.ok(detail.answerKey, 'the owner sees the key');
    assert.equal(detail.displayId, items[0].displayId);
    assert.equal(detail.studioRating, null, 'the public site has no studio');

    const auditRes = await admin('audit?category=login&limit=50', { headers });
    assert.equal(auditRes.status, 200);
    const auditBody = auditRes.json();
    assert.equal(auditBody.source, 'live');
    assert.equal(auditBody.host, 'demo.example');
    assert.equal(auditRes.text.includes('203.0.113.45'), false, 'raw client IP never reaches audit view');
    assert.equal(auditRes.text.includes('198.51.100.9'), false, 'forged XFF IP never reaches audit view');
    assert.equal(auditRes.text.includes('public-secret'), false, 'password never reaches audit view');
    const edgeRejected = auditBody.items.find((entry) => entry.outcome === 'ORIGIN_REJECTED');
    assert.ok(edgeRejected, 'public-edge ORIGIN_REJECTED login attempt is audited');
    assert.equal(edgeRejected.actor, null);
    assert.equal(edgeRejected.claimedUsername, null);
    assert.equal(edgeRejected.role, null);
    assert.equal(edgeRejected.ip, '203.0.113.0/24');
    assert.equal(edgeRejected.host, 'demo.example');
    assert.equal(edgeRejected.source, 'live');
    assert.equal(edgeRejected.detail?.reason, 'PUBLIC_EDGE_ORIGIN_REJECTED');
    assert.ok(auditBody.items.some((entry) => entry.outcome === 'FAILED' && entry.actor === null && entry.claimedUsername === 'AdminBao'));
    assert.ok(auditBody.items.some((entry) => entry.outcome === 'SUCCESS' && entry.actor === 'AdminBao' && entry.role === 'OWNER'));

    const mutation = { ...headers, 'x-admin-csrf': login.json().csrf };
    assert.equal(overview.livePublish, undefined);
    for (const authHeaders of [{}, mutation]) {
      assert.equal((await call(demo, '/api/admin/live/status', { headers: authHeaders })).status, 404);
      assert.equal((await call(demo, '/api/admin/live/publish', {
        method: 'POST', headers: authHeaders, body: { mode: 'check' },
      })).status, 404);
    }
    assert.equal((await admin('inbox', { headers })).status, 404);
    assert.equal((await admin('coverage', { headers })).status, 404, 'coverage and gap planning exist only on the local demo');
    for (const route of ['inbox/run', 'inbox/file', 'inbox/figure', 'inbox/archive', 'inbox/retry', 'publish', 'pool/setup', 'refresh',
      'generate', 'question/change', 'ai/session/fill']) {
      const response = await admin(route, { method: 'POST', headers: mutation, body: { versionId: items[0].versionId, action: 'WITHHOLD', reason: 'not here', section: 'MATH' } });
      assert.equal(response.status, 404, route);
    }
    assert.equal((await admin('logout', { method: 'POST', headers: mutation, body: {} })).status, 200);
    assert.equal((await admin('questions', { headers })).status, 401, 'the session ended');
  });

  await t.test('a wrong Host or Origin is rejected', async () => {
    for (const host of ['evil.example', `127.0.0.1:${demo.port}`, 'demo.example.evil.example']) {
      assert.equal((await call(demo, '/student/', { host })).status, 403, host);
      assert.equal((await call(demo, '/api/v1/catalog', { host })).status, 403, host);
    }
    for (const origin of ['https://evil.example', 'http://demo.example', 'null', `http://127.0.0.1:${demo.port}`]) {
      assert.equal((await call(demo, '/local-auth/guest', { method: 'POST', body: {}, origin })).status, 403, origin);
    }
    // Public mode requires the Origin header on a session start, like the local handler does.
    const noOrigin = await new Promise((resolve, reject) => {
      const outgoing = httpRequest({ host: '127.0.0.1', port: demo.port, path: '/local-auth/guest', method: 'POST',
        headers: { host: 'demo.example', 'content-type': 'application/json' } }, (incoming) => { incoming.resume(); resolve(incoming.statusCode); });
      outgoing.on('error', reject);
      outgoing.end('{}');
    });
    assert.equal(noOrigin, 403);
  });

  await t.test('each browser gets its own guest and cannot reach another visitor\'s attempt', async () => {
    const first = await newGuest(demo);
    assert.equal(first.response.status, 201, first.response.text);
    const firstBody = first.response.json();
    assert.equal(firstBody.authenticated, true);
    assert.deepEqual(firstBody.principal.roles, ['CANDIDATE']);
    assert.equal(firstBody.principal.actorKey, 'guest');
    assert.equal(firstBody.csrfToken, first.jar.csrf);
    const [sessionCookie, csrfCookie] = first.response.setCookies;
    for (const cookie of [sessionCookie, csrfCookie]) assert.match(cookie, /; Secure/, cookie.split('=')[0]);
    for (const cookie of [sessionCookie, csrfCookie]) assert.match(cookie, /; SameSite=Lax/);
    assert.match(sessionCookie, /; HttpOnly/);
    assert.doesNotMatch(csrfCookie, /HttpOnly/, 'the client reads the CSRF cookie');

    const session = await call(demo, '/local-auth/session', { jar: first.jar });
    assert.equal(session.json().principal.userId, firstBody.principal.userId);

    // The same cookie keeps the same guest and consumes nothing.
    const resumed = await call(demo, '/local-auth/guest', { method: 'POST', body: {}, jar: first.jar });
    assert.equal(resumed.status, 200);
    assert.equal(resumed.json().principal.userId, firstBody.principal.userId);
    assert.deepEqual(resumed.setCookies, []);
    assert.equal((await call(demo, '/local-auth/guest', { method: 'POST', body: {}, jar: { ...first.jar, csrf: '' } })).status, 403,
      'resuming needs the CSRF header');

    const second = await newGuest(demo);
    assert.equal(second.response.status, 201);
    assert.notEqual(second.response.json().principal.userId, firstBody.principal.userId);

    const exhausted = await newGuest(demo);
    assert.equal(exhausted.response.status, 503);
    assert.deepEqual(exhausted.response.json(), { error: 'GUEST_POOL_EXHAUSTED', message: GUEST_POOL_EXHAUSTED_MESSAGE });
    assert.equal(GUEST_POOL_EXHAUSTED_MESSAGE, 'Bản demo đã đủ lượt truy cập, vui lòng thử lại sau.');
    assert.equal((await call(demo, '/local-auth/guest', { method: 'POST', body: {}, jar: first.jar })).status, 200, 'holders keep working');

    // Section tests (v4) and the full test (v5) are mixed; choice-only v1 lists nothing.
    const catalog = await call(demo, '/api/v4/catalog?limit=100', { jar: first.jar });
    assert.equal(catalog.status, 200, catalog.text);
    assert.equal((await call(demo, '/api/v5/catalog?limit=100', { jar: first.jar })).status, 200);
    assert.deepEqual((await call(demo, '/api/v1/catalog?limit=100', { jar: first.jar })).json().items, []);
    assert.equal((await call(demo, '/api/v4/catalog?limit=100')).status, 401, 'no cookie, no catalog');
    const math = demo.report.offerings.find((offering) => offering.section === 'MATH');
    const created = await call(demo, '/api/v4/attempts', { method: 'POST', jar: first.jar, headers: { 'idempotency-key': randomUUID() },
      body: { blueprintVersionId: math.blueprintVersionId } });
    assert.equal(created.status, 201, created.text);
    const { attemptId } = created.json();
    assert.equal((await call(demo, `/api/v4/attempts/${attemptId}/start`, { method: 'POST', jar: first.jar,
      headers: { 'idempotency-key': randomUUID() }, body: {} })).status, 200);
    assert.equal((await call(demo, `/api/v4/attempts/${attemptId}`, { jar: first.jar })).status, 200);
    const foreign = await call(demo, `/api/v4/attempts/${attemptId}`, { jar: second.jar });
    assert.ok([403, 404].includes(foreign.status), `another guest reads nothing (got ${foreign.status})`);
    assert.doesNotMatch(foreign.text, /slots|Câu diễn tập/);
    const foreignStart = await call(demo, `/api/v4/attempts/${attemptId}/start`, { method: 'POST', jar: second.jar,
      headers: { 'idempotency-key': randomUUID() }, body: {} });
    assert.ok([403, 404].includes(foreignStart.status), `another guest cannot act on it (got ${foreignStart.status})`);
  });

  const before = await processesOf(demo.demoDirectory);
  assert.ok(before.length > 0, 'the demo database is running before close');
  await demo.close();
  closed = true;
  assert.deepEqual(await processesOf(demo.demoDirectory), [], 'no postgres process of this demo survives close');
});

test('guest creation is limited per address, using the proxy-appended forwarded address only', { timeout: 180_000 }, async (t) => {
  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
  t.after(() => source.close());
  const demo = await startUniDemo({ mode: 'REHEARSAL', port: 0, sourceArchive: source,
    publicOrigin: PUBLIC_ORIGIN, guestPool: 10, guestsPerHour: 2 });
  t.after(() => demo.close());
  const from = (address) => ({ headers: { 'x-forwarded-for': address } });

  const one = await newGuest(demo, from('203.0.113.7'));
  assert.equal(one.response.status, 201);
  assert.equal((await newGuest(demo, from('203.0.113.7'))).response.status, 201);
  const limited = await newGuest(demo, from('203.0.113.7'));
  assert.equal(limited.response.status, 429);
  assert.deepEqual(limited.response.json(), { error: 'GUEST_RATE_LIMITED' });
  assert.ok(Number(limited.response.headers['retry-after']) >= 1);
  // A client cannot dodge the limit by prepending addresses; the proxy's own entry is the last one.
  assert.equal((await newGuest(demo, from('198.51.100.9, 203.0.113.7'))).response.status, 429);
  assert.equal((await newGuest(demo, from('198.51.100.20'))).response.status, 201, 'another address has its own allowance');
  // Resuming a guest does not use the allowance.
  assert.equal((await call(demo, '/local-auth/guest', { method: 'POST', body: {}, jar: one.jar, ...from('203.0.113.7') })).status, 200);
});

test('public mode proves its test-creation speedups and still builds a complete 40/20/40 test', { timeout: 240_000 }, async (t) => {
  const source = await buildRehearsalSource();
  t.after(() => source.close());
  const demo = await startUniDemo({ mode: 'REHEARSAL', port: 0, sourceArchive: source,
    publicOrigin: PUBLIC_ORIGIN, guestPool: 4, guestsPerHour: 100 });
  t.after(() => demo.close());

  // The start itself compared the cached source function with the original for every version, checked the
  // fallback and the execute rights, and would have refused to start on any difference.
  const { speedups } = demo.report;
  assert.ok(speedups.sourceCache.versions >= 130, `cached ${speedups.sourceCache.versions} versions`);
  assert.ok(speedups.sourceCache.rows >= 130);
  assert.deepEqual(speedups.nestedLoopsOffFor, ['tsa.assembly_standalone_stock(uuid)',
    'tsa.assembly_commit_simulation(text,text,jsonb)', 'tsa.assembly_commit_personal(text,text,jsonb)']);
  assert.equal(demo.report.fullSimulation.offered, true);

  const guest = (await newGuest(demo)).jar;
  const offers = (await call(demo, '/api/v5/catalog?limit=100', { jar: guest })).json().items;
  const started = Date.now();
  const created = await call(demo, '/api/v5/attempts', { method: 'POST', jar: guest,
    headers: { 'idempotency-key': randomUUID() }, body: { blueprintVersionId: offers[0].blueprintVersionId } });
  assert.equal(created.status, 201, created.text);
  assert.ok(Date.now() - started < 30_000, 'creation finishes in a bounded time');
  const attempt = created.json();
  assert.equal(attempt.questionCount, 100);
  await call(demo, `/api/v5/attempts/${attempt.attemptId}/start`, { method: 'POST', jar: guest, headers: { 'idempotency-key': randomUUID() }, body: {} });
  const view = (await call(demo, `/api/v5/attempts/${attempt.attemptId}`, { jar: guest })).json();
  assert.equal(view.slots.length, 40, 'the first section delivers its 40 questions');
  assert.ok(view.slots.every((slot) => slot.sectionId === view.slots[0].sectionId));
});

test('SIGTERM stops the public launcher and leaves no database process behind', { timeout: 180_000 }, async (t) => {
  const port = await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const { port: free } = probe.address(); probe.close(() => resolve(free)); });
  });
  const launcher = spawn(process.execPath, ['scripts/start-uni-demo.mjs', '--rehearsal'], {
    env: { ...process.env, DEMO_PUBLIC: 'true', DEMO_PUBLIC_ORIGIN: PUBLIC_ORIGIN, DEMO_GUEST_POOL: '5', DEMO_UNI_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => { if (launcher.exitCode === null) launcher.kill('SIGKILL'); });
  let output = '', errors = '';
  launcher.stdout.setEncoding('utf8'); launcher.stderr.setEncoding('utf8');
  launcher.stderr.on('data', (text) => { errors += text; });
  const ready = new Promise((resolve, reject) => {
    launcher.stdout.on('data', (text) => { output += text; if (output.includes('"event":"ready"')) resolve(); });
    launcher.once('close', () => reject(new Error(`the launcher stopped before it was ready: ${errors}`)));
  });
  await ready;
  const readyEvent = JSON.parse(output.split('\n').find((line) => line.includes('"event":"ready"')));
  assert.equal(readyEvent.urls.student, `${PUBLIC_ORIGIN}/student/`);
  assert.equal(readyEvent.urls.staff, null);
  assert.equal((await call({ port }, '/healthz')).status, 200);
  assert.equal((await call({ port }, '/')).status, 404);
  // Other test files run their own demo clusters at the same time, so only this launcher's descendants count.
  const descendants = await descendantsOf(launcher.pid);
  const owned = (await processesOf('tsa-uni-demo-')).filter((pid) => descendants.has(Number(pid)));
  assert.ok(owned.length > 0, 'the launcher owns a database process while running');

  launcher.kill('SIGTERM');
  const [code] = await once(launcher, 'close');
  assert.equal(code, 0, errors);
  // An orphaned postmaster keeps its PID after reparenting, so this still catches a leak.
  assert.deepEqual((await processesOf('tsa-uni-demo-')).filter((pid) => owned.includes(pid)), [], 'no postgres process of this launcher remains');
  await assert.rejects(call({ port }, '/healthz'), 'the listener is closed');
});

test('the launcher refuses public mode without a valid origin before any database work', async () => {
  const result = await run(process.execPath, ['scripts/start-uni-demo.mjs', '--rehearsal'], {
    env: { ...process.env, DEMO_PUBLIC: 'true', DEMO_UNI_PORT: '1' }, timeout: 60_000,
  }).then(() => null, (error) => error);
  assert.ok(result, 'the launcher exits with a failure');
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /DEMO_PUBLIC=true requires DEMO_PUBLIC_ORIGIN/);
});

test('writable live admin refuses startup without an explicit strong password, and enforces RBAC + strict headers when enabled', { timeout: 180_000 }, async (t) => {
  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
  t.after(() => source.close());

  await assert.rejects(
    startUniDemo({ mode: 'REHEARSAL', port: 0, sourceArchive: source, publicOrigin: PUBLIC_ORIGIN, liveAdminEnabled: true, adminEnv: {} }),
    /explicit DEMO_ADMIN_PASSWORD/,
  );
  await assert.rejects(
    startUniDemo({ mode: 'REHEARSAL', port: 0, sourceArchive: source, publicOrigin: PUBLIC_ORIGIN, liveAdminEnabled: true, adminEnv: { DEMO_ADMIN_PASSWORD: 'short' } }),
    /6-200/,
  );

  const demo = await startUniDemo({
    mode: 'REHEARSAL',
    port: 0,
    sourceArchive: source,
    publicOrigin: PUBLIC_ORIGIN,
    liveAdminEnabled: true,
    adminEnv: {
      DEMO_ADMIN_PASSWORD: 'live-owner-strong-password',
      DEMO_SUBADMIN_USERNAME: 'LiveHelper',
      DEMO_SUBADMIN_PASSWORD: 'helper-strong-password',
    },
  });
  t.after(() => demo.close());

  const adminPage = await call(demo, '/student/?page=admin');
  assert.equal(adminPage.headers['referrer-policy'], 'no-referrer');
  assert.equal(adminPage.headers['x-frame-options'], 'DENY');
  assert.ok(adminPage.headers['permissions-policy']);

  const admin = (pathname, options = {}) => call(demo, `/local/admin/${pathname}`, options);
  const subLogin = await admin('login', { method: 'POST', body: { username: 'livehelper', password: 'helper-strong-password' } });
  assert.equal(subLogin.status, 200, subLogin.text);
  const subCookie = subLogin.setCookies.find((v) => v.startsWith('tsa_admin_session=')).split(';', 1)[0];
  const subHeaders = { cookie: subCookie, 'x-admin-csrf': subLogin.json().csrf };

  // Live publish routes stay 404 on public VPS even when liveAdminEnabled is true.
  assert.equal((await call(demo, '/api/admin/live/status', { headers: subHeaders })).status, 404);
  assert.equal((await admin('accounts', { headers: subHeaders })).status, 404);
  assert.equal((await admin('accounts/create', { method: 'POST', headers: subHeaders, body: { username: 'x', password: '1234567890' } })).status, 404);

  const ownerLogin = await admin('login', { method: 'POST', body: { username: 'AdminBao', password: 'live-owner-strong-password' } });
  assert.equal(ownerLogin.status, 200);
  const ownerCookie = ownerLogin.setCookies.find((v) => v.startsWith('tsa_admin_session=')).split(';', 1)[0];
  const ownerHeaders = { cookie: ownerCookie, 'x-admin-csrf': ownerLogin.json().csrf };
  // Accounts, two-factor and sessions are managed on the local PC; the live web answers 404 even to AdminBao.
  for (const hidden of ['accounts', 'sessions', 'security/totp']) {
    assert.equal((await admin(hidden, { headers: ownerHeaders })).status, 404, hidden);
  }
  assert.equal((await admin('accounts/create', { method: 'POST', headers: ownerHeaders, body: { username: 'x', password: '123456' } })).status, 404);
  const overview = (await admin('overview', { headers: ownerHeaders })).json();
  assert.equal(overview.readOnly, false);
  assert.equal(overview.liveAdminEnabled, true);
  assert.equal(overview.role, 'OWNER');
  assert.equal(overview.jev, undefined, 'paid Jev is disabled on live public web');
  assert.equal(overview.openRouterFree?.isLiveFreeMode, true);
  assert.equal(overview.openRouterFree?.liveWarning, true);
  assert.equal(overview.openRouterFree?.configured, false);
  const catalogRes = await admin('ai/catalog', { headers: ownerHeaders });
  assert.equal(catalogRes.status, 200);
  assert.deepEqual(catalogRes.json().map((p) => p.id), ['openrouter-free']);
  assert.equal((await admin('generate', { method: 'POST', headers: ownerHeaders, body: { section: 'MATH', count: 1 } })).status, 404);

  // A largest valid studio message (two 2 MB images, base64) fits the live send body limit: an oversized
  // attachment to a missing chat is refused by the studio's own validation, never with 413, while the same
  // unauthenticated POST is stopped before its body is read (413).
  const bigSendBody = { id: 'missing-session', text: 'parity', attachments: [{ name: 'big.png', base64: 'A'.repeat(4_500_000) }] };
  const ownerBigSend = await admin('ai/session/send', { method: 'POST', headers: ownerHeaders, body: bigSendBody });
  assert.notEqual(ownerBigSend.status, 413, ownerBigSend.text);
  let unauthBigSendStatus = null;
  try {
    unauthBigSendStatus = (await admin('ai/session/send', { method: 'POST', body: bigSendBody })).status;
  } catch (error) {
    if (error?.code === 'ECONNRESET') unauthBigSendStatus = 413;
    else throw error;
  }
  assert.equal(unauthBigSendStatus, 413);
});

test('live admin writable Bank supports 2 MiB contributor drafts/submit (GPT- only), pre-body 413 gate, bulk publish, and live-apply', { timeout: 240_000 }, async (t) => {
  const cleanup = cleanupInReverse(t);
  const workDir = await mkdtemp(path.join(os.tmpdir(), 'tsa-live-writable-'));
  cleanup(() => rm(workDir, { recursive: true, force: true }));

  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
  const liveBankDir = path.join(workDir, 'track-b');
  const imageStoreDir = path.join(workDir, 'track-b-images');
  const restoreWork = path.join(workDir, 'restore-work');
  await mkdir(imageStoreDir, { recursive: true, mode: 0o700 });
  await chmod(imageStoreDir, 0o700);
  await mkdir(restoreWork, { recursive: true, mode: 0o700 });
  await restoreArchive({ archive: source.archive, roles: source.roles, clusterDirectory: liveBankDir, workDirectory: restoreWork });
  await source.close();
  await setupPracticePool({ dataDirectory: liveBankDir, confirm: 'REGISTER TAXONOMY', log: () => {} });

  let liveApplyCalls = 0;
  const demo = await startUniDemo({
    mode: 'PUBLISHED',
    sourceDataDirectory: liveBankDir,
    imageStoreDirectory: imageStoreDir,
    port: 0,
    publicOrigin: PUBLIC_ORIGIN,
    sourceCredit: 'Câu hỏi kiểm thử phi lợi nhuận.',
    liveAdminEnabled: true,
    adminEnv: {
      DEMO_BANK_SYNC: 'true',
      DEMO_ADMIN_PASSWORD: 'live-owner-strong-password',
      DEMO_SUBADMIN_USERNAME: 'LiveHelper',
      DEMO_SUBADMIN_PASSWORD: 'helper-strong-password',
    },
    onLiveApply: async () => { liveApplyCalls += 1; return { scheduled: true }; },
  });
  cleanup(() => demo.close());

  const admin = (pathname, options = {}) => call(demo, `/local/admin/${pathname}`, options);

  // Build a valid ~1.5 MiB PNG (> 1 MiB default proxy cap, within 2 MiB image + 4 MiB draft route cap).
  const pngChunk = (type, data) => {
    const typeBuf = Buffer.from(type, 'latin1');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([typeBuf, data]);
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let b = 0; b < 8; b++) crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
    return Buffer.concat([lenBuf, body, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = deflateSync(Buffer.from([0, 0, 0, 0]));
  const bigPng = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('tEXt', Buffer.concat([Buffer.from('Comment\0'), Buffer.alloc(1_550_000, 0x41)])),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
  const nowIso = new Date().toISOString();
  const manualDocument = {
    format: 'tsa-question-set/1',
    passages: [],
    questions: [{
      schema_version: 'tsa-question/1',
      question_type: 'SINGLE_CHOICE',
      subject: 'MATH',
      topic: 'ALGEBRA',
      subtopic: 'MATH.ALG.EQUATIONS_SYSTEMS',
      difficulty: 'MEDIUM',
      tags: ['manual-author'],
      content_blocks: [
        { type: 'text', content: 'Tìm giá trị lớn nhất của $x + 1$ khi $x \\in [0; 2]$.' },
        { type: 'image_request', request_id: 'NEW-IMG-001', alt: 'Biểu đồ', description: 'Đồ thị mẫu' },
      ],
      options: [
        { option_id: 'A', content_blocks: [{ type: 'text', content: '$2$' }] },
        { option_id: 'B', content_blocks: [{ type: 'text', content: '$3$' }] },
        { option_id: 'C', content_blocks: [{ type: 'text', content: '$4$' }] },
        { option_id: 'D', content_blocks: [{ type: 'text', content: '$5$' }] },
      ],
      response_config: { selection: 'SINGLE' },
      answer: { option_id: 'B' },
      answer_validation: { match: 'EXACT_SELECTION' },
      asset_refs: [],
      explanation: [{ type: 'text', content: 'Tại $x = 2$, $x + 1 = 3$.' }],
      scoring_config: { policy: 'BINARY_ALL_OR_NOTHING', points: 1 },
      metadata: { created_at: nowIso, updated_at: nowIso, status: 'DRAFT', content_version: 1 },
    }],
  };

  // Unauthenticated > 1 MiB POST to drafts/submit is rejected pre-body with 413.
  let step = 'unauthBig';
  try {
    let unauthStatus = null;
    try {
      const unauthBig = await admin('drafts/submit', {
        method: 'POST',
        body: { document: manualDocument, imageAttachment: { name: 'chart.png', base64: bigPng } },
      });
      unauthStatus = unauthBig.status;
    } catch (err) {
      if (err?.code === 'ECONNRESET') unauthStatus = 413;
      else throw err;
    }
    assert.equal(unauthStatus, 413, `unauthenticated large POST rejected before parsing: ${unauthStatus}`);

    step = 'subLogin';
    const subLogin = await admin('login', { method: 'POST', body: { username: 'livehelper', password: 'helper-strong-password' } });
    assert.equal(subLogin.status, 200);
    const subCookie = subLogin.setCookies.find((v) => v.startsWith('tsa_admin_session=')).split(';', 1)[0];
    const subHeaders = { cookie: subCookie, 'x-admin-csrf': subLogin.json().csrf };

    step = 'srcRejected';
    const srcRejected = await admin('drafts/submit', {
      method: 'POST',
      headers: subHeaders,
      body: { document: { ...manualDocument, batch_id: 'SRC-LIVE-01' } },
    });
    assert.equal(srcRejected.status, 400);

    step = 'submitted';
    const submitted = await admin('drafts/submit', {
      method: 'POST',
      headers: subHeaders,
      body: { document: manualDocument, imageAttachment: { name: 'chart.png', base64: bigPng } },
    });
    assert.equal(submitted.status, 201, submitted.text);
    const submitJson = submitted.json();
    assert.equal(submitJson.ok, true);
    assert.match(submitJson.batchId, /^GPT-/);
    assert.equal(submitJson.versionIds.length, 1);
    const newVersionId = submitJson.versionIds[0];

    step = 'myDrafts';
    const myDrafts = (await admin('drafts', { headers: subHeaders })).json();
    assert.ok(myDrafts.items.some((item) => item.versionId === newVersionId && item.author === 'livehelper'));

    step = 'subForbidden';
    assert.equal((await admin('questions/bulk-change', {
      method: 'POST', headers: subHeaders, body: { versionIds: [newVersionId], action: 'PUBLISH' },
    })).status, 403);
    assert.equal((await admin('live-apply', { method: 'POST', headers: subHeaders, body: {} })).status, 403);

    step = 'ownerLogin';
    const ownerLogin = await admin('login', { method: 'POST', body: { username: 'AdminBao', password: 'live-owner-strong-password' } });
    assert.equal(ownerLogin.status, 200);
    const ownerCookie = ownerLogin.setCookies.find((v) => v.startsWith('tsa_admin_session=')).split(';', 1)[0];
    const ownerHeaders = { cookie: ownerCookie, 'x-admin-csrf': ownerLogin.json().csrf };

    step = 'ownerOverview';
    const ownerOverviewBefore = (await admin('overview', { headers: ownerHeaders })).json();
    assert.ok(ownerOverviewBefore.pendingLiveReload.count >= 1);
    assert.equal(typeof ownerOverviewBefore.activeExamSessions, 'number');

    const connect = (request) => socketRequest(path.join(workDir, 'bank.sock'), request);
    let offline = false, loseReply = false;
    const inboxDirectory = path.join(workDir, 'pc-inbox');
    const options = { directory: path.join(workDir, 'pc'), inboxDirectory, interval: 600000,
      send: (request) => { if (offline) throw new Error('disconnected'); return connect(request).then((reply) => {
        if (loseReply && request.op === 'change') { loseReply = false; throw new Error('reply lost'); }
        return reply;
      }); } };
    let pc = await createBankReplica(options);
    cleanup(() => pc.close());
    assert.equal(pc.getSnapshot().detail(newVersionId).state, 'DRAFT');
    const hold = { versionId: newVersionId, action: 'WITHHOLD', reason: 'Test offline queue' };
    offline = true;
    const preview = await pc.jobs.change(hold);
    assert.equal(preview.confirmation, 'QUEUE');
    assert.equal((await pc.jobs.change({ ...hold, confirm: preview.confirmation })).code, 'QUEUED');
    assert.equal(pc.status().pending, 1);
    await pc.close();

    step = 'bulkPublishDry';
    const dryPub = await admin('questions/bulk-change', {
      method: 'POST', headers: ownerHeaders, body: { versionIds: [newVersionId], action: 'PUBLISH' },
    });
    assert.equal(dryPub.status, 200);
    assert.equal(dryPub.json().ok, true);
    const stale = await admin('questions/bulk-change', {
      method: 'POST', headers: ownerHeaders, body: { versionIds: [newVersionId], action: 'PUBLISH',
        confirm: dryPub.json().confirmation, expected: 'outdated' },
    });
    assert.equal(stale.json().code, 'BANK_CONFLICT');
    step = 'bulkPublishDo';
    const doPub = await admin('questions/bulk-change', {
      method: 'POST', headers: ownerHeaders, body: { versionIds: [newVersionId], action: 'PUBLISH', confirm: dryPub.json().confirmation, expected: dryPub.json().expected },
    });
    assert.equal(doPub.status, 200);
    assert.equal(doPub.json().ok, true);

    offline = false;
    pc = await createBankReplica(options);
    assert.equal(pc.status().conflicts, 1, 'offline edit cannot overwrite the new live publication');
    assert.equal(pc.getSnapshot().detail(newVersionId).state, 'APPROVED');
    await pc.refresh(pc.status().latestConflict);
    assert.equal(pc.status().conflicts, 0);
    const previewHold = await pc.jobs.change(hold);
    assert.ok(previewHold.confirmation, previewHold.output);
    loseReply = true;
    const withheld = await pc.jobs.change({ ...hold, confirm: previewHold.confirmation });
    assert.equal(withheld.code, 'QUEUED');
    await pc.refresh();
    assert.equal(pc.status().pending, 0);
    assert.equal(pc.status().conflicts, 0, 'retry returns the receipt even though the original precondition changed');
    assert.equal(pc.getSnapshot().detail(newVersionId).state, 'QUARANTINED');
    const liveDetail = (await admin('question?id=' + newVersionId, { headers: ownerHeaders })).json();
    assert.equal(liveDetail.state, 'QUARANTINED');
    assert.equal(liveDetail.liveTag.action, 'PUBLISH', 'PC changes do not masquerade as live work');
    assert.equal((await pc.tags.appendTags([{ versionId: newVersionId }])).ok, true);
    assert.equal((await admin('question?id=' + newVersionId, { headers: ownerHeaders })).json().liveTag.needsRecheck, false);
    const [imageId] = Object.keys(pc.getSnapshot().detail(newVersionId).imageCodes);
    const meta = pc.getSnapshot().image(imageId);
    assert.equal((await pc.imageStore.read(meta)).bytes.length, meta.byteSize);

    step = 'pcImport';
    const only = 'reading/example-studio.json';
    await mkdir(path.join(inboxDirectory, 'reading'), { recursive: true });
    await copyFile(new URL('../../../docs/question-bank/examples/valid/reading-passage.json', import.meta.url),
      path.join(inboxDirectory, only));
    const beforeImport = pc.getSnapshot().total;
    const imported = await pc.jobs.checkAndImportOne({ only, importIt: true });
    assert.equal(imported.imported, true, imported.output);
    assert.ok(pc.getSnapshot().total > beforeImport);
    assert.equal((await admin('overview', { headers: ownerHeaders })).json().total, pc.getSnapshot().total);
    step = 'generationFile';
    const generationFile = JSON.parse(await readFile(path.join(workDir, 'bank-generation.json'), 'utf8'));
    assert.ok(generationFile.generation >= 2, 'live bank generation bumped after writes');

    step = 'liveApply';
    const applyRes = await admin('live-apply', { method: 'POST', headers: ownerHeaders, body: {} });
    assert.equal(applyRes.status, 202);
    assert.equal(applyRes.json().reloading, true);
    assert.equal(liveApplyCalls, 1);
    assert.equal((await newGuest(demo)).response.status, 503);
    assert.equal((await admin('maintenance', { method: 'POST', headers: ownerHeaders, body: { action: 'cancel' } })).status, 200);

    step = 'studentFeedbackPublic';
    const generalFb = await call(demo, '/local/feedback', {
      method: 'POST',
      body: { scope: 'general', choices: ['MOBILE_UX'], note: 'Kiểm thử góp ý chung' },
    });
    assert.equal(generalFb.status, 201, generalFb.text);
    const generalJson = generalFb.json();
    assert.deepEqual(Object.keys(generalJson).sort(), ['id', 'ok']);

    const guest = await newGuest(demo);
    assert.equal(guest.response.status, 201);
    const catalog = (await call(demo, '/api/v4/catalog?limit=100', { jar: guest.jar })).json();
    const mathProfile = catalog.items.find((i) => i.domain === 'MATH');
    const createdAttempt = (await call(demo, '/api/v4/attempts', {
      method: 'POST',
      jar: guest.jar,
      headers: { 'idempotency-key': randomUUID() },
      body: { blueprintVersionId: mathProfile.blueprintVersionId },
    })).json();
    const startedAttempt = await call(demo, `/api/v4/attempts/${createdAttempt.attemptId}/start`, {
      method: 'POST',
      jar: guest.jar,
      headers: { 'idempotency-key': randomUUID() },
      body: {},
    });
    assert.equal(startedAttempt.status, 200);
    const readAttempt = (await call(demo, `/api/v4/attempts/${createdAttempt.attemptId}`, { jar: guest.jar })).json();
    const firstSlot = readAttempt.slots[0];

    const questionFb = await call(demo, '/local/feedback', {
      method: 'POST',
      jar: guest.jar,
      body: {
        scope: 'in_exam',
        choices: ['WRONG_KEY'],
        note: 'Nghi sai đáp án',
        attemptId: createdAttempt.attemptId,
        slotId: firstSlot.slotId,
        apiVersion: 'v4',
        section: 'MATH',
      },
    });
    assert.equal(questionFb.status, 201, questionFb.text);
    const qFbJson = questionFb.json();
    assert.deepEqual(Object.keys(qFbJson).sort(), ['id', 'ok']);

    step = 'adminFeedbackInbox';
    assert.equal((await admin('feedback', { headers: subHeaders })).status, 403);
    assert.equal((await admin('feedback/status', {
      method: 'POST', headers: subHeaders, body: { id: qFbJson.id, status: 'REVIEWED' },
    })).status, 403);

    const inbox = (await admin('feedback', { headers: ownerHeaders })).json();
    assert.equal(inbox.counts.NEW, 2);
    const reported = inbox.items.find((item) => item.id === qFbJson.id);
    assert.ok(reported?.questionRef?.versionId, 'server resolved questionVersionId for AdminBao');
    assert.ok(reported?.questionRef?.displayId, 'server resolved displayId for AdminBao');

    const markResolved = await admin('feedback/status', {
      method: 'POST',
      headers: ownerHeaders,
      body: { id: qFbJson.id, status: 'RESOLVED' },
    });
    assert.equal(markResolved.status, 200);
    assert.equal(markResolved.json().item.status, 'RESOLVED');
  } catch (err) {
    throw new Error(`Failed at step=${step}: ${err.message}`, { cause: err });
  }
});

test('public mode capacity gate admits up to maxActiveDevices, serves static waiting room to excess visitors, and never interrupts active exams or AdminBao', { timeout: 180_000 }, async (t) => {
  const source = await buildRehearsalSource({ counts: { MATH: 40, READING: 3, SCIENCE: 5 } });
  t.after(() => source.close());
  const demo = await startUniDemo({
    mode: 'REHEARSAL',
    port: 0,
    sourceArchive: source,
    publicOrigin: PUBLIC_ORIGIN,
    guestPool: 5,
    guestsPerHour: 100,
    maxActiveDevices: 2,
    adminEnv: { DEMO_ADMIN_PASSWORD: 'public-capacity-secret' },
  });
  t.after(() => demo.close());

  // Waiting room is directly reachable in public mode.
  const directWaiting = await call(demo, '/waiting-room.html', { headers: { accept: 'text/html' } });
  assert.equal(directWaiting.status, 200);
  assert.match(directWaiting.text, /Hệ thống đang có nhiều thí sinh truy cập cùng lúc/);
  // The public script policy would block the room's inline countdown and cat; the room allows exactly those by hash.
  assert.match(directWaiting.headers['content-security-policy'], /^default-src 'none'; script-src 'sha256-[A-Za-z0-9+/]+=*';/);
  assert.equal(directWaiting.headers['x-frame-options'], 'DENY');

  // Admit guests 1 and 2.
  const g1 = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.101' } });
  assert.equal(g1.response.status, 201);
  const g2 = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.102' } });
  assert.equal(g2.response.status, 201);

  // Guest 1 starts an exam.
  const cat = (await call(demo, '/api/v4/catalog?limit=100', { jar: g1.jar })).json();
  const math = cat.items.find((i) => i.domain === 'MATH');
  const attempt = (await call(demo, '/api/v4/attempts', {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() },
    body: { blueprintVersionId: math.blueprintVersionId },
  })).json();
  assert.equal((await call(demo, `/api/v4/attempts/${attempt.attemptId}/start`, {
    method: 'POST', jar: g1.jar, headers: { 'idempotency-key': randomUUID() }, body: {},
  })).status, 200);

  // Excess visitor 3 receives static 503 Vietnamese Waiting Room on HTML entry and 503 SITE_AT_CAPACITY on guest start.
  const htmlOver = await call(demo, '/student/', { headers: { accept: 'text/html', 'x-forwarded-for': '203.0.113.103' } });
  assert.equal(htmlOver.status, 503);
  assert.ok(Number(htmlOver.headers['retry-after']) >= 1);
  assert.match(htmlOver.text, /Hệ thống đang có nhiều thí sinh truy cập cùng lúc/);

  const guestOver = await newGuest(demo, { headers: { 'x-forwarded-for': '203.0.113.103' } });
  assert.equal(guestOver.response.status, 503);
  assert.equal(guestOver.response.json().error, 'SITE_AT_CAPACITY');
  assert.equal(guestOver.response.json().waitingRoomPath, '/waiting-room.html');

  // Guest 1's active exam and page reload are NEVER interrupted!
  assert.equal((await call(demo, '/student/', { jar: g1.jar, headers: { accept: 'text/html' } })).status, 200);
  assert.equal((await call(demo, `/api/v4/attempts/${attempt.attemptId}`, { jar: g1.jar })).status, 200);

  // AdminBao and /healthz bypass unconditionally even at capacity.
  assert.equal((await call(demo, '/healthz')).status, 200);
  assert.equal((await call(demo, '/student/?page=admin', { headers: { accept: 'text/html' } })).status, 200);
  const login = await call(demo, '/local/admin/login', {
    method: 'POST', body: { username: 'AdminBao', password: 'public-capacity-secret' },
  });
  assert.equal(login.status, 200);
  const adminCookie = login.setCookies.find((v) => v.startsWith('tsa_admin_session=')).split(';', 1)[0];
  const overview = (await call(demo, '/local/admin/overview', { headers: { cookie: adminCookie } })).json();
  assert.equal(overview.traffic.enabled, true);
  assert.equal(overview.traffic.activeDevices, 2);
  assert.equal(overview.traffic.maxActiveDevices, 2);
  assert.equal(overview.traffic.waitingRoomHits, 2);
});
