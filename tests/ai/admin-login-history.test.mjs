import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createAdminAccounts } from '../../src/local/admin/admin-accounts.mjs';
import { createAdminAudit, maskIpAddress } from '../../src/local/admin/admin-audit.mjs';
import { ADMIN_USERNAME, createAdminAuth } from '../../src/local/admin/admin-auth.mjs';
import { createAdminRoutes } from '../../src/local/admin/admin-routes.mjs';
import { totpAt } from '../../src/local/admin/admin-totp.mjs';
import { READ_ONLY_SUMMARY_OPS, requestReadOnlySummary } from '../../src/local/admin/bank-channel.mjs';
import { createBankAuthority } from '../../src/local/admin/shared-bank.mjs';

const ORIGIN = 'http://127.0.0.1:4180';

function makeSnapshot() {
  return {
    readAt: '2026-12-15T00:00:00.000Z',
    total: 0,
    counts: {},
    importTaxonomyId: 'pool-1',
    summaries: [],
    detail: () => null,
    image: () => null,
  };
}

test('nginx-tsa.conf forwards Host and appends X-Forwarded-For for /local/admin/ matching trusted attribution', async () => {
  const conf = await readFile(new URL('../../infra/server/nginx-tsa.conf', import.meta.url), 'utf8');
  const adminBlock = conf.match(/location \^~ \/local\/admin\/\s*\{([\s\S]*?)\}/)?.[1] ?? '';
  assert.match(adminBlock, /proxy_pass http:\/\/127\.0\.0\.1:4180;/);
  assert.match(adminBlock, /proxy_set_header Host \$host;/);
  assert.match(adminBlock, /proxy_set_header X-Real-IP \$remote_addr;/);
  assert.match(adminBlock, /proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;/);
});

test('maskIpAddress masks IPv4 to /24, IPv6 and /64 to /48, IPv4-mapped IPv6 to /24, and is idempotent', () => {
  assert.equal(maskIpAddress('203.0.113.45'), '203.0.113.0/24');
  assert.equal(maskIpAddress('203.0.113.45:54321'), '203.0.113.0/24');
  assert.equal(maskIpAddress('::ffff:203.0.113.45'), '203.0.113.0/24');
  assert.equal(maskIpAddress('127.0.0.1'), '127.0.0.0/24');
  assert.equal(maskIpAddress('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1::/48');
  assert.equal(maskIpAddress('2001:db8:1:2::/64'), '2001:db8:1::/48');
  assert.equal(maskIpAddress('[2001:db8:1:2::9]:443'), '2001:db8:1::/48');
  assert.equal(maskIpAddress('::1'), '0:0:0::/48');
  assert.equal(maskIpAddress('local'), 'local');
  assert.equal(maskIpAddress('unknown'), 'unknown');
  assert.equal(maskIpAddress(maskIpAddress('203.0.113.45')), '203.0.113.0/24');
  assert.equal(maskIpAddress(maskIpAddress('2001:db8:1:2:aaaa:bbbb:cccc:dddd')), '2001:db8:1::/48');
});

test('login history audits every outcome, separates claimed vs verified identity, masks raw IPs after lockout, and enforces trusted attribution', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-login-history-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let clock = Date.parse('2026-12-15T03:00:00.000Z'); // 10:00 VN

  const accountStore = createAdminAccounts({
    filePath: path.join(root, 'admin-accounts.json'),
    env: { DEMO_ADMIN_PASSWORD: 'owner-strong-password-123' },
    now: () => clock,
  });
  await accountStore.ready;
  await accountStore.createAccount({ username: 'Teacher.Lan', displayName: 'Cô Lan', password: 'lan-strong-password-1' });
  await accountStore.createAccount({ username: 'DisabledUser', password: 'disabled-password-1' });
  await accountStore.setAccountActive('DisabledUser', false);

  const auditFile = path.join(root, 'admin-audit.jsonl');
  const auditLog = createAdminAudit({ filePath: auditFile, now: () => new Date(clock) });
  const auth = createAdminAuth({ trustedOrigin: ORIGIN, accountStore, now: () => clock });
  const handler = createAdminRoutes({
    auth,
    jobs: { available: false, status: () => ({ available: false, running: null }) },
    getSnapshot: makeSnapshot,
    contentMode: 'PUBLISHED',
    inboxDirectory: null,
    env: { PATH: '' },
    accountStore,
    auditLog,
    host: 'tsa.smartnovi.tech',
    source: 'live',
  });

  const postLogin = (body, { origin = ORIGIN, headers = {}, context = { remoteAddress: '127.0.0.1' } } = {}) =>
    handler(new Request(`${ORIGIN}/local/admin/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(origin !== null ? { origin } : {}),
        ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }), context);

  // 1. ORIGIN_REJECTED (cross-origin JSON and non-JSON CSRF) -> 403 and audited with actor: null
  const badOrigin = await postLogin(
    { username: 'AdminBao', password: 'owner-strong-password-123' },
    { origin: 'https://evil.example', headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.45' } },
  );
  assert.equal(badOrigin.status, 403);
  assert.equal((await badOrigin.json()).error, 'ORIGIN_REJECTED');

  clock += 1000;
  const nonJsonBadOrigin = await handler(new Request(`${ORIGIN}/local/admin/login`, {
    method: 'POST',
    headers: { origin: 'https://evil.example', 'content-type': 'text/plain', 'x-forwarded-for': '203.0.113.45' },
    body: 'username=AdminBao',
  }), { remoteAddress: '127.0.0.1' });
  assert.equal(nonJsonBadOrigin.status, 403);

  // 2. Direct non-loopback peer ignores forged X-Forwarded-For
  clock += 1000;
  const forgedPeer = await postLogin(
    { username: 'adminbao', password: 'wrong-password' },
    { headers: { 'x-forwarded-for': '198.51.100.77' }, context: { remoteAddress: '192.0.2.50' } },
  );
  assert.equal(forgedPeer.status, 401);

  // 3. Disabled account and unknown user failures record claimedUsername without verified actor
  clock += 1000;
  assert.equal((await postLogin(
    { username: 'DisabledUser', password: 'disabled-password-1' },
    { headers: { 'x-forwarded-for': '198.51.100.10, 203.0.113.45' } },
  )).status, 401);

  clock += 1000;
  assert.equal((await postLogin(
    { username: 'ghost.user', password: 'nope', totpCode: '123456' },
    { headers: { 'x-forwarded-for': '203.0.113.45' } },
  )).status, 401);

  // 4. Per-IP lockout uses raw IP (203.0.113.45) WITHOUT locking sibling IP (203.0.113.46) in same /24!
  for (let i = 0; i < 3; i += 1) {
    clock += 1000;
    assert.equal((await postLogin(
      { username: 'AdminBao', password: 'bad-password' },
      { headers: { 'x-forwarded-for': '203.0.113.45' } },
    )).status, 401);
  }
  clock += 1000;
  const lockedRes = await postLogin(
    { username: 'AdminBao', password: 'owner-strong-password-123' },
    { headers: { 'x-forwarded-for': '203.0.113.45' } },
  );
  assert.equal(lockedRes.status, 429);
  assert.equal((await lockedRes.json()).error, 'LOCKED');

  // Sibling IP in same /24 is NOT locked because lockout ran on raw IP before masking
  clock += 1000;
  const siblingLogin = await postLogin(
    { username: 'teacher.lan', password: 'lan-strong-password-1' },
    { headers: { 'x-forwarded-for': '203.0.113.46' } },
  );
  assert.equal(siblingLogin.status, 200);
  const subCookie = siblingLogin.headers.getSetCookie()[0].split(';')[0];

  // 5. Enable TOTP for AdminBao and test TOTP_REQUIRED, INVALID_TOTP, recovery code, and TOTP success
  const setup = accountStore.beginTotpSetup();
  await accountStore.verifyAndEnableTotp(totpAt(setup.secret, clock));
  const recoveryCode = (await (async () => {
    // Re-setup to capture plaintext recovery code cleanly
    await accountStore.disableTotp('owner-strong-password-123');
    const s2 = accountStore.beginTotpSetup();
    return (await accountStore.verifyAndEnableTotp(totpAt(s2.secret, clock))).recoveryCodes[0];
  })());

  // Wait out lockout window (15m+)
  clock += 16 * 60 * 1000;
  const totpReq = await postLogin(
    { username: 'adminbao', password: 'owner-strong-password-123' },
    { headers: { 'x-forwarded-for': '198.51.100.2, 2001:db8:1:2:aaaa:bbbb:cccc:dddd' } },
  );
  assert.equal(totpReq.status, 401);
  assert.equal((await totpReq.json()).error, 'TOTP_REQUIRED');

  clock += 1000;
  const totpBad = await postLogin(
    { username: 'adminbao', password: 'owner-strong-password-123', totpCode: '000000' },
    { headers: { 'x-forwarded-for': '2001:db8:1:2:aaaa:bbbb:cccc:dddd' } },
  );
  assert.equal(totpBad.status, 401);
  assert.equal((await totpBad.json()).error, 'INVALID_TOTP');

  clock += 1000;
  const recoveryOk = await postLogin(
    { username: 'adminbao', password: 'owner-strong-password-123', totpCode: recoveryCode },
    { headers: { 'x-forwarded-for': '2001:db8:1:2:aaaa:bbbb:cccc:dddd' } },
  );
  assert.equal(recoveryOk.status, 200);
  const ownerCookie = recoveryOk.headers.getSetCookie()[0].split(';')[0];

  // 6. Verify sessions and audit file on disk contain ZERO raw IP addresses or secrets
  const sessions = auth.listSessions();
  assert.ok(sessions.length >= 2);
  for (const s of sessions) {
    assert.equal(s.ip.includes('203.0.113.46'), false);
    assert.equal(s.ip.includes('aaaa:bbbb:cccc:dddd'), false);
  }
  const diskText = await readFile(auditFile, 'utf8');
  for (const rawSecretOrIp of [
    '203.0.113.45', '203.0.113.46', '198.51.100.77', '198.51.100.10', '198.51.100.2',
    '192.0.2.50', 'aaaa:bbbb:cccc:dddd', 'owner-strong-password-123', 'lan-strong-password-1', recoveryCode,
  ]) {
    assert.equal(diskText.includes(rawSecretOrIp), false, `audit disk file must not contain ${rawSecretOrIp}`);
  }

  // 7. OWNER-only access & filtering on /local/admin/audit
  assert.equal((await handler(new Request(`${ORIGIN}/local/admin/audit`))).status, 401);
  const subAuditRes = await handler(new Request(`${ORIGIN}/local/admin/audit?category=login`, { headers: { cookie: subCookie } }));
  assert.equal(subAuditRes.status, 403);
  assert.equal((await subAuditRes.json()).error, 'ROLE_FORBIDDEN');

  const ownerAuditRes = await handler(new Request(`${ORIGIN}/local/admin/audit?category=login&limit=50`, { headers: { cookie: ownerCookie } }));
  assert.equal(ownerAuditRes.status, 200);
  const body = await ownerAuditRes.json();
  assert.equal(body.source, 'live');
  assert.equal(body.host, 'tsa.smartnovi.tech');
  assert.equal(body.coverage.complete, true);
  assert.equal(body.writeStatus.failedCount, 0);

  const outcomes = new Set(body.items.map((item) => item.outcome));
  for (const expectedOutcome of ['ORIGIN_REJECTED', 'FAILED', 'LOCKED', 'TOTP_REQUIRED', 'INVALID_TOTP', 'SUCCESS']) {
    assert.ok(outcomes.has(expectedOutcome), `Expected outcome ${expectedOutcome}`);
  }

  // Claimed vs verified identity checks
  const lockedEntry = body.items.find((item) => item.outcome === 'LOCKED');
  assert.equal(lockedEntry.actor, null);
  assert.equal(lockedEntry.role, null);
  assert.equal(lockedEntry.claimedUsername, 'AdminBao');
  assert.equal(lockedEntry.ip, '203.0.113.0/24');
  assert.equal(lockedEntry.detail.lockScope, 'ip');

  const forgedEntry = body.items.find((item) => item.ip === '192.0.2.0/24');
  assert.ok(forgedEntry, 'direct non-loopback peer IP masked to 192.0.2.0/24, ignoring forged XFF');
  assert.equal(forgedEntry.actor, null);
  assert.equal(forgedEntry.claimedUsername, 'adminbao');

  const recoveryEntry = body.items.find((item) => item.outcome === 'SUCCESS' && item.actor === 'AdminBao');
  assert.equal(recoveryEntry.claimedUsername, 'adminbao');
  assert.equal(recoveryEntry.role, 'OWNER');
  assert.equal(recoveryEntry.ip, '2001:db8:1::/48');
  assert.equal(recoveryEntry.detail.secondFactor, 'recovery');

  // Filter by identityType=claimed_only, outcome, account, source, and date
  const claimedOnly = await (await handler(new Request(`${ORIGIN}/local/admin/audit?identityType=claimed_only`, { headers: { cookie: ownerCookie } }))).json();
  assert.ok(claimedOnly.items.length >= 4);
  assert.ok(claimedOnly.items.every((item) => item.actor === null && Boolean(item.claimedUsername)));

  const verifiedOnly = await (await handler(new Request(`${ORIGIN}/local/admin/audit?identityType=verified&account=AdminBao`, { headers: { cookie: ownerCookie } }))).json();
  assert.ok(verifiedOnly.items.length >= 1);
  assert.ok(verifiedOnly.items.every((item) => item.actor === 'AdminBao'));

  const localFilter = await (await handler(new Request(`${ORIGIN}/local/admin/audit?source=local`, { headers: { cookie: ownerCookie } }))).json();
  assert.equal(localFilter.items.length, 0);

  const badFilter = await handler(new Request(`${ORIGIN}/local/admin/audit?source=bogus`, { headers: { cookie: ownerCookie } }));
  assert.equal(badFilter.status, 400);

  // DENIED_AUDIT was recorded when SUB_ADMIN attempted to read audit
  const deniedAudit = await (await handler(new Request(`${ORIGIN}/local/admin/audit?category=denied`, { headers: { cookie: ownerCookie } }))).json();
  assert.ok(deniedAudit.items.some((item) => item.action === 'DENIED_AUDIT' && item.actor === 'Teacher.Lan'));
});

test('audit handles .1 rotation, masks legacy raw IPs on read, and surfaces incomplete coverage and write failures', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-audit-rotation-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditFile = path.join(root, 'admin-audit.jsonl');

  // Pre-seed a legacy raw IP line + one malformed line to prove on-read masking and malformedLines reporting
  await writeFile(auditFile, [
    JSON.stringify({ at: '2026-12-14T10:00:00.000Z', actor: 'AdminBao', role: 'OWNER', ip: '203.0.113.88', action: 'AUTH_LOGIN', outcome: 'SUCCESS', detail: { token: 'leak-me' } }),
    '{broken-json-line',
  ].join('\n') + '\n', { mode: 0o600 });

  let clock = Date.parse('2026-12-15T04:00:00.000Z');
  const auditLog = createAdminAudit({
    filePath: auditFile,
    maxBytes: 500,
    now: () => new Date(clock += 1000),
    defaultHost: '127.0.0.1:4180',
    defaultSource: 'local',
  });

  // Trigger rotation to .1
  for (let i = 0; i < 6; i += 1) {
    await auditLog.append({ actor: 'AdminBao', role: 'OWNER', ip: `198.51.100.${i + 10}`, action: 'AUTH_LOGIN', outcome: 'SUCCESS', targetId: `login-${i}` });
  }
  const rotatedExists = await readFile(`${auditFile}.1`, 'utf8').then(() => true, () => false);
  assert.equal(rotatedExists, true, '.1 rotated audit file exists');

  const res = await auditLog.query({ limit: 50 });
  assert.ok(res.items.length >= 2, 'reads entries across both active and .1 rotated files');
  assert.equal(res.coverage.hasRotatedFile, true);
  assert.equal(res.coverage.rotatedHistoryPruned, true);
  assert.equal(res.coverage.complete, false);
  assert.equal(JSON.stringify(res.items).includes('203.0.113.88'), false);
  assert.equal(JSON.stringify(res.items).includes('leak-me'), false);

  // Test write failure surfacing through both admin-audit and admin-routes
  const roDir = path.join(root, 'ro-audit');
  await mkdtemp(path.join(root, 'tmp-'));
  const failingFile = path.join(roDir, 'nested', 'admin-audit.jsonl');
  await writeFile(roDir, 'not-a-directory', { mode: 0o600 });
  const failingAudit = createAdminAudit({ filePath: failingFile });
  await assert.rejects(() => failingAudit.append({ actor: null, claimedUsername: 'AdminBao', action: 'AUTH_LOGIN', outcome: 'FAILED', ip: '203.0.113.9' }));
  const failStatus = failingAudit.status();
  assert.equal(failStatus.failedCount, 1);
  assert.ok(failStatus.lastError?.code);

  const auth = createAdminAuth({ trustedOrigin: ORIGIN, env: { DEMO_ADMIN_PASSWORD: 'owner-strong-password-123' } });
  const handler = createAdminRoutes({
    auth,
    jobs: { available: false, status: () => ({ available: false, running: null }) },
    getSnapshot: makeSnapshot,
    contentMode: 'REHEARSAL',
    inboxDirectory: null,
    readOnly: true,
    auditLog: failingAudit,
  });

  const loginRes = await handler(new Request(`${ORIGIN}/local/admin/login`, {
    method: 'POST',
    headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username: ADMIN_USERNAME, password: 'owner-strong-password-123' }),
  }), { clientIp: '203.0.113.9' });
  assert.equal(loginRes.status, 200);
  const ownerCookie = loginRes.headers.getSetCookie()[0].split(';')[0];

  // Even in readOnly mode, OWNER can inspect /local/admin/audit and sees the write failure surfaced!
  const auditView = await handler(new Request(`${ORIGIN}/local/admin/audit`, { headers: { cookie: ownerCookie } }));
  assert.equal(auditView.status, 200);
  const auditJson = await auditView.json();
  assert.ok(auditJson.writeStatus.failedCount >= 2);
  assert.ok(auditJson.writeStatus.lastError?.code);
  assert.equal(auditJson.coverage.complete, false);

  const overview = await (await handler(new Request(`${ORIGIN}/local/admin/overview`, { headers: { cookie: ownerCookie } }))).json();
  assert.ok(overview.auditWriteStatus.failedCount >= 2);

  // Verify malformedLines detection on a non-rotated file
  const malformedFile = path.join(root, 'malformed-audit.jsonl');
  await writeFile(malformedFile, '{"at":"2026-12-15T00:00:00.000Z","actor":"AdminBao","role":"OWNER","ip":"203.0.113.5","action":"AUTH_LOGIN","outcome":"SUCCESS"}\n{corrupt\n', { mode: 0o600 });
  const malformedAudit = createAdminAudit({ filePath: malformedFile });
  const malformedQuery = await malformedAudit.query({ limit: 50 });
  assert.equal(malformedQuery.items.length, 1);
  assert.equal(malformedQuery.items[0].ip, '203.0.113.0/24');
  assert.equal(malformedQuery.coverage.malformedLines, 1);
  assert.equal(malformedQuery.coverage.complete, false);
  await chmod(roDir, 0o600).catch(() => {});
});

test('sync channel (bank-channel and shared-bank) never exposes audit logs, secrets, or raw IP addresses', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-sync-isolation-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const auditLog = createAdminAudit({ filePath: path.join(root, 'admin-audit.jsonl') });
  await auditLog.append({
    actor: 'AdminBao',
    claimedUsername: 'adminbao',
    role: 'OWNER',
    ip: '203.0.113.77',
    host: 'tsa.smartnovi.tech',
    source: 'live',
    action: 'AUTH_LOGIN',
    outcome: 'SUCCESS',
  });

  const authority = createBankAuthority({
    directory: root,
    jobs: { status: () => ({ available: true, running: null }) },
    getSnapshot: makeSnapshot,
    imageStore: { read: async () => ({ bytes: Buffer.from('') }) },
    tags: { readAll: async () => [], appendTags: async () => {} },
    studio: { reviewRevision: () => 'rev-1', reviewOf: () => null },
    audit: auditLog,
    getTrafficSummary: async () => ({ schemaVersion: 'exam-traffic/1', source: 'live', totals: { starts: 1 } }),
  });

  // Verify READ_ONLY_SUMMARY_OPS includes no audit/accounts/sessions op
  assert.equal(READ_ONLY_SUMMARY_OPS.includes('audit'), false);
  assert.equal(READ_ONLY_SUMMARY_OPS.includes('accounts'), false);
  assert.equal(READ_ONLY_SUMMARY_OPS.includes('sessions'), false);
  await assert.rejects(() => requestReadOnlySummary(authority, 'audit'), /Refusing/);

  const snapshotPayload = JSON.stringify(await requestReadOnlySummary(authority, 'snapshot'));
  const trafficPayload = JSON.stringify(await requestReadOnlySummary(authority, 'trafficSummary'));
  for (const payload of [snapshotPayload, trafficPayload]) {
    for (const forbidden of ['203.0.113.77', '203.0.113.0/24', 'AUTH_LOGIN', 'claimedUsername', 'scrypt:', 'totpSecret']) {
      assert.equal(payload.includes(forbidden), false, `sync channel payload must not contain ${forbidden}`);
    }
  }
});
