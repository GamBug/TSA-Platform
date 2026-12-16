import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAdminAccounts } from '../../src/local/admin/admin-accounts.mjs';
import { createAdminAudit } from '../../src/local/admin/admin-audit.mjs';
import { createAdminAuth } from '../../src/local/admin/admin-auth.mjs';
import {
  buildAdminGeoCsv,
  buildTestMmdbBuffer,
  createAdminGeoLookup,
  createAdminGeoStore,
} from '../../src/local/admin/admin-geoip.mjs';
import { createAdminRoutes } from '../../src/local/admin/admin-routes.mjs';
import { totpAt } from '../../src/local/admin/admin-totp.mjs';

const ORIGIN = 'http://127.0.0.1:4180';
const EMPTY_SNAPSHOT = () => ({
  readAt: '2026-12-15T10:00:00.000Z',
  total: 0,
  counts: {},
  summaries: [],
  detail: () => null,
  image: () => null,
});

function loginCookie(res) {
  const sc = res.headers.get('set-cookie') ?? '';
  return sc.split(';')[0];
}

test('lazy file-backed MMDB v2 reader supports Country+Region, Country-only fallback, IPv4/IPv6, private/local, and absent DB', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-geoip-mmdb-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const cityDbPath = path.join(dir, 'dbip-city-lite.mmdb');
  await writeFile(cityDbPath, buildTestMmdbBuffer([
    {
      ip: '203.0.113.0',
      prefixLen: 24,
      data: {
        country: { iso_code: 'VN', names: { en: 'Vietnam' } },
        subdivisions: [{ iso_code: 'SG', names: { en: 'Ho Chi Minh' } }],
      },
    },
    {
      ip: '2001:db8:abcd::',
      prefixLen: 48,
      data: {
        country: { iso_code: 'VN', names: { en: 'Vietnam' } },
        subdivisions: [{ iso_code: 'HN', names: { en: 'Hanoi' } }],
      },
    },
  ], { databaseType: 'DBIP-City-Lite', ipVersion: 6 }));

  const countryDbPath = path.join(dir, 'dbip-country-lite.mmdb');
  await writeFile(countryDbPath, buildTestMmdbBuffer([
    {
      ip: '198.51.100.0',
      prefixLen: 24,
      data: {
        country: { iso_code: 'SG', names: { en: 'Singapore' } },
      },
    },
  ], { databaseType: 'DBIP-Country-Lite', ipVersion: 6 }));

  const cityLookup = createAdminGeoLookup({ dbPath: cityDbPath, enabled: true, preferRegion: true });
  t.after(() => cityLookup.close());

  const v4 = await cityLookup.lookup('203.0.113.45');
  assert.equal(v4.geoStatus, 'RESOLVED');
  assert.equal(v4.precision, 'COUNTRY_REGION');
  assert.equal(v4.countryCode, 'VN');
  assert.equal(v4.regionName, 'Ho Chi Minh');
  assert.equal(v4.regionLabel, 'Ho Chi Minh, Vietnam (VN)');

  const v6 = await cityLookup.lookup('2001:db8:abcd:12::/64');
  assert.equal(v6.geoStatus, 'RESOLVED');
  assert.equal(v6.precision, 'COUNTRY_REGION');
  assert.equal(v6.regionName, 'Hanoi');

  assert.equal((await cityLookup.lookup('127.0.0.1')).geoStatus, 'LOCAL');
  assert.equal((await cityLookup.lookup('::1')).geoStatus, 'LOCAL');
  assert.equal((await cityLookup.lookup('192.168.1.55')).geoStatus, 'PRIVATE');
  assert.equal((await cityLookup.lookup('10.0.0.5')).geoStatus, 'PRIVATE');
  assert.equal((await cityLookup.lookup('fc00::1')).geoStatus, 'PRIVATE');
  assert.equal((await cityLookup.lookup('198.51.100.7')).geoStatus, 'UNRELIABLE');

  // Country-only fallback via Country DB and via preferRegion=false
  const countryOnly = createAdminGeoLookup({ dbPath: countryDbPath, enabled: true, preferRegion: true });
  t.after(() => countryOnly.close());
  const sg = await countryOnly.lookup('198.51.100.99');
  assert.equal(sg.geoStatus, 'RESOLVED');
  assert.equal(sg.precision, 'COUNTRY_ONLY');
  assert.equal(sg.regionName, null);
  assert.equal(sg.regionLabel, 'Singapore (SG)');

  const forcedCountry = createAdminGeoLookup({ dbPath: cityDbPath, enabled: true, preferRegion: false });
  t.after(() => forcedCountry.close());
  const vnCountryOnly = await forcedCountry.lookup('203.0.113.45');
  assert.equal(vnCountryOnly.precision, 'COUNTRY_ONLY');
  assert.equal(vnCountryOnly.regionName, null);

  // Absent DB file fails gracefully without throwing
  const missing = createAdminGeoLookup({ dbPath: path.join(dir, 'nonexistent.mmdb'), enabled: true });
  t.after(() => missing.close());
  const missRes = await missing.lookup('203.0.113.45');
  assert.equal(missRes.geoStatus, 'UNAVAILABLE');
  assert.equal((await missing.status()).dbAvailable, false);
});

test('geographic login export enforces OWNER-only, fresh re-auth + TOTP, forged XFF protection, 30d purge, formula-safe CSV, kill-switches, and audit trail', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-geo-routes-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const cityDbPath = path.join(dir, 'city.mmdb');
  await writeFile(cityDbPath, buildTestMmdbBuffer([
    {
      ip: '203.0.113.0',
      prefixLen: 24,
      data: {
        country: { iso_code: 'VN', names: { en: 'Vietnam' } },
        subdivisions: [{ iso_code: 'SG', names: { en: 'Ho Chi Minh' } }],
      },
    },
    {
      ip: '198.51.100.0',
      prefixLen: 24,
      data: {
        country: { iso_code: 'US', names: { en: 'United States' } },
        subdivisions: [{ iso_code: 'CA', names: { en: 'California' } }],
      },
    },
  ], { databaseType: 'DBIP-City-Lite', ipVersion: 6 }));

  let nowMs = Date.parse('2026-12-15T10:00:00.000Z');
  const nowFn = () => new Date(nowMs);
  const env = { DEMO_ADMIN_PASSWORD: 'owner-geo-strong-pass' };
  const accountsFile = path.join(dir, 'admin-accounts.json');
  const auditFile = path.join(dir, 'admin-audit.jsonl');
  const geoFile = path.join(dir, 'admin-geo-history.jsonl');

  const accountStore = createAdminAccounts({ filePath: accountsFile, env, now: () => nowMs });
  await accountStore.ready;
  await accountStore.createAccount({ username: 'sub1', displayName: 'Sub 1', password: 'sub1-password-123' });

  // Enable TOTP for AdminBao to verify second-factor enforcement on geo export preview.
  const totpSetup = accountStore.beginTotpSetup();
  const validTotp = totpAt(totpSetup.secret, nowMs);
  await accountStore.verifyAndEnableTotp(validTotp, nowMs);
  nowMs += 31_000;

  const auth = createAdminAuth({ trustedOrigin: ORIGIN, env, accountStore, now: () => nowMs });
  const auditLog = createAdminAudit({ filePath: auditFile, now: nowFn, defaultHost: 'tsa.smartnovi.tech', defaultSource: 'live' });
  const geoLookup = createAdminGeoLookup({ dbPath: cityDbPath, enabled: true, exportEnabled: true });
  t.after(() => geoLookup.close());
  const geoStore = createAdminGeoStore({ filePath: geoFile, now: nowFn });

  // Seed one stale (>30d) record to verify automatic 30-day purge.
  await geoStore.append({
    at: '2026-10-01T00:00:00.000Z',
    actor: 'AdminBao',
    claimedUsername: 'AdminBao',
    role: 'OWNER',
    host: 'tsa.smartnovi.tech',
    source: 'live',
    outcome: 'SUCCESS',
    geoStatus: 'RESOLVED',
    precision: 'COUNTRY_REGION',
    countryCode: 'VN',
    countryName: 'Vietnam',
    regionName: 'Hanoi',
    regionLabel: 'Hanoi, Vietnam (VN)',
  });

  const handler = createAdminRoutes({
    auth,
    readOnly: true,
    source: 'live',
    host: 'tsa.smartnovi.tech',
    getSnapshot: EMPTY_SNAPSHOT,
    accountStore,
    auditLog,
    geoLookup,
    geoStore,
  });

  // 1. Login with forged XFF ("198.51.100.9, 203.0.113.45") from loopback proxy -> must resolve proxy's 203.0.113.45 (Vietnam), NOT forged US!
  const ownerLogin = await handler(
    new Request(`${ORIGIN}/local/admin/login`, {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.9, 203.0.113.45',
      },
      body: JSON.stringify({ username: 'AdminBao', password: 'owner-geo-strong-pass', totpCode: totpAt(totpSetup.secret, nowMs) }),
    }),
    { remoteAddress: '127.0.0.1' },
  );
  assert.equal(ownerLogin.status, 200);
  const ownerBody = await ownerLogin.json();
  const ownerCookie = loginCookie(ownerLogin);

  // 2. Failed login with formula-like claimed username -> verify CSV formula neutralization and no raw IP on disk.
  const formulaFail = await handler(
    new Request(`${ORIGIN}/local/admin/login`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.45' },
      body: JSON.stringify({ username: '=HYPERLINK("http://evil")', password: 'wrong' }),
    }),
    { remoteAddress: '127.0.0.1' },
  );
  assert.equal(formulaFail.status, 401);

  const rawGeoDisk = await readFile(geoFile, 'utf8');
  assert.equal(rawGeoDisk.includes('203.0.113.45'), false, 'raw IP must never be written to geo store');
  assert.equal(rawGeoDisk.includes('owner-geo-strong-pass'), false, 'password must never be written to geo store');

  // 3. Sub-admin login -> denied access to geo-status and geo-export preview/download.
  const subLogin = await handler(
    new Request(`${ORIGIN}/local/admin/login`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'sub1', password: 'sub1-password-123' }),
    }),
    { remoteAddress: '127.0.0.1' },
  );
  assert.equal(subLogin.status, 200);
  const subBody = await subLogin.json();
  const subCookie = loginCookie(subLogin);

  const guestGeo = await handler(new Request(`${ORIGIN}/local/admin/audit/geo-status`));
  assert.equal(guestGeo.status, 401);

  const subGeo = await handler(new Request(`${ORIGIN}/local/admin/audit/geo-status`, { headers: { cookie: subCookie } }));
  assert.equal(subGeo.status, 403);

  const subPreview = await handler(new Request(`${ORIGIN}/local/admin/audit/geo-export/preview`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: subCookie, 'x-admin-csrf': subBody.csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'sub1-password-123' }),
  }));
  assert.equal(subPreview.status, 403);

  // 4. Owner preview without TOTP when TOTP is enabled -> 401 TOTP_REQUIRED.
  const missingTotpPreview = await handler(new Request(`${ORIGIN}/local/admin/audit/geo-export/preview`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: ownerCookie, 'x-admin-csrf': ownerBody.csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'owner-geo-strong-pass' }),
  }));
  assert.equal(missingTotpPreview.status, 401);
  assert.equal((await missingTotpPreview.json()).error, 'TOTP_REQUIRED');

  // 5. Owner preview with fresh password + valid TOTP -> succeeds, purges >30d record, uses Vietnam (not forged US).
  nowMs += 31_000;
  const okPreview = await handler(new Request(`${ORIGIN}/local/admin/audit/geo-export/preview`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: ownerCookie, 'x-admin-csrf': ownerBody.csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'owner-geo-strong-pass', totpCode: totpAt(totpSetup.secret, nowMs) }),
  }));
  assert.equal(okPreview.status, 200);
  const previewData = await okPreview.json();
  assert.equal(previewData.ok, true);
  assert.equal(previewData.totalRows, 3, 'stale Oct-01 entry was purged; 3 current logins remain');
  assert.equal(previewData.previewRows.some((r) => r.countryCode === 'US'), false, 'forged XFF must be ignored');
  assert.equal(previewData.previewRows.some((r) => r.regionName === 'Ho Chi Minh'), true);

  // 6. Download without explicit confirmation -> 400 CONFIRMATION_REQUIRED.
  const noConfirm = await handler(new Request(`${ORIGIN}/local/admin/audit/geo-export/download`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: ownerCookie, 'x-admin-csrf': ownerBody.csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ exportToken: previewData.exportToken, confirm: false }),
  }));
  assert.equal(noConfirm.status, 400);

  // 7. Confirmed download -> UTF-8 CSV, no-store, formula neutralized, no raw IP/secrets, one-time token consumed, audited.
  const dl = await handler(new Request(`${ORIGIN}/local/admin/audit/geo-export/download`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: ownerCookie, 'x-admin-csrf': ownerBody.csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ exportToken: previewData.exportToken, confirm: true }),
  }));
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get('cache-control'), 'no-store');
  assert.match(dl.headers.get('content-type') ?? '', /^text\/csv; charset=utf-8/i);
  const csv = await dl.text();
  assert.ok(csv.includes("'=HYPERLINK"), 'CSV must neutralize spreadsheet formula injection');
  assert.equal(csv.includes('203.0.113.45'), false, 'CSV must never include raw IP');
  assert.equal(csv.includes('owner-geo-strong-pass'), false, 'CSV must never include password');

  // Reusing one-time exportToken fails.
  const replayDl = await handler(new Request(`${ORIGIN}/local/admin/audit/geo-export/download`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: ownerCookie, 'x-admin-csrf': ownerBody.csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ exportToken: previewData.exportToken, confirm: true }),
  }));
  assert.equal(replayDl.status, 403);

  // Export action was audited.
  const auditEntries = await auditLog.list({ limit: 50 });
  assert.ok(auditEntries.some((e) => e.action === 'ADMIN_GEO_EXPORT' && e.outcome === 'SUCCESS' && e.detail?.rowCount === 3));

  // 8. Independent kill-switches: disable export while keeping core login audit working; disable enrichment while keeping core login audit working.
  geoLookup.setExportEnabled(false);
  nowMs += 31_000;
  const disabledExport = await handler(new Request(`${ORIGIN}/local/admin/audit/geo-export/preview`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: ownerCookie, 'x-admin-csrf': ownerBody.csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'owner-geo-strong-pass', totpCode: totpAt(totpSetup.secret, nowMs) }),
  }));
  assert.equal(disabledExport.status, 403);
  assert.equal((await disabledExport.json()).error, 'GEO_EXPORT_DISABLED');

  geoLookup.setEnrichmentEnabled(false);
  const loginWhileDisabled = await handler(
    new Request(`${ORIGIN}/local/admin/login`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.45' },
      body: JSON.stringify({ username: 'sub1', password: 'wrong-password' }),
    }),
    { remoteAddress: '127.0.0.1' },
  );
  assert.equal(loginWhileDisabled.status, 401);
  const latestAudit = (await auditLog.list({ limit: 5 }))[0];
  assert.equal(latestAudit.action, 'AUTH_LOGIN');
  assert.equal(latestAudit.region, undefined, 'disabled enrichment must not attach region while preserving core login audit');

  assert.ok(buildAdminGeoCsv([]).startsWith('\uFEFFtimestamp_vn,'));
});

test('geographic purge never overwrites a login appended while it runs', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-geo-purge-race-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const filePath = path.join(root, 'admin-geo-history.jsonl');
  const store = createAdminGeoStore({ filePath });
  await store.append({ at: new Date(Date.now() - 40 * 86_400_000).toISOString(), actor: 'AdminBao', outcome: 'SUCCESS' });
  const purging = store.purgeExpired();
  await new Promise((resolve) => setImmediate(resolve));
  await store.append({ at: new Date().toISOString(), actor: 'AdminBao', outcome: 'SUCCESS' });
  assert.deepEqual(await purging, { purged: 1, remaining: 0 });
  const lines = (await readFile(filePath, 'utf8')).split('\n').filter(Boolean);
  assert.equal(lines.length, 1, 'the login appended during the purge must survive');
});
