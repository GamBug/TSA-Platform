import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createAdminAccounts } from '../../src/local/admin/admin-accounts.mjs';
import { createAdminAuth } from '../../src/local/admin/admin-auth.mjs';
import {
  base32Decode, base32Encode, buildOtpauthUri, decryptTotpSecret, encodeQrMatrix, encryptTotpSecret,
  generateRecoveryCodes, generateTotpSecret, renderQrSvg, totpAt, verifyRecoveryCode, verifyTotpCode,
} from '../../src/local/admin/admin-totp.mjs';

const ORIGIN = 'http://127.0.0.1:4180';
const post = (url) => new Request(url, { method: 'POST', headers: { origin: ORIGIN } });

test('RFC 6238 TOTP generation, ±1 window verification, and replay guard', () => {
  // RFC 6238 SHA-1 test seed "12345678901234567890" -> Base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
  const seedBase32 = base32Encode(Buffer.from('12345678901234567890', 'ascii'));
  assert.equal(seedBase32, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(base32Decode(seedBase32).toString('ascii'), '12345678901234567890');
  // RFC 6238 t=59s (94287082 mod 10^6 = 287082)
  assert.equal(totpAt(seedBase32, 59_000), '287082');

  const secret = generateTotpSecret();
  const t = 1_700_000_010_000;
  const code = totpAt(secret, t);
  const prevCode = totpAt(secret, t - 30_000);
  const farCode = totpAt(secret, t - 90_000);

  const okCurrent = verifyTotpCode(secret, code, { timeMs: t });
  assert.equal(okCurrent.ok, true);
  assert.equal(verifyTotpCode(secret, prevCode, { timeMs: t }).ok, true, '±1 step window accepted');
  assert.equal(verifyTotpCode(secret, farCode, { timeMs: t }).ok, false, 'older than 1 step rejected');
  assert.equal(verifyTotpCode(secret, code, { timeMs: t, lastUsedStep: okCurrent.step }).ok, false, 'replay in same step blocked');
});

test('recovery codes, AES-256-GCM secret wrapping, and QR SVG rendering', () => {
  const { codes, hashes } = generateRecoveryCodes(8);
  assert.equal(codes.length, 8);
  assert.equal(hashes.length, 8);

  const first = verifyRecoveryCode(codes[0], hashes);
  assert.equal(first.ok, true);
  assert.equal(first.remainingHashes.length, 7);
  assert.equal(verifyRecoveryCode(codes[0], first.remainingHashes).ok, false, 'recovery code is single-use');
  assert.equal(verifyRecoveryCode('WRONG-CODE', hashes).ok, false);

  const secret = generateTotpSecret();
  const wrapped = encryptTotpSecret(secret, 'wrap-secret-material');
  assert.equal(decryptTotpSecret(wrapped, 'wrap-secret-material'), secret);
  assert.throws(() => decryptTotpSecret(wrapped, 'wrong-wrap-material'));

  const uri = buildOtpauthUri({ secret, accountName: 'AdminBao', issuer: 'TSA Practice' });
  assert.match(uri, /^otpauth:\/\/totp\/TSA%20Practice:AdminBao\?secret=/);
  const matrix = encodeQrMatrix(uri);
  assert.ok(matrix.length >= 21 && matrix.length === matrix[0].length);
  const svg = renderQrSvg(uri);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg".*<\/svg>$/);
});

test('AdminBao 2FA setup, login enforcement, recovery code consumption, and disable flow', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-totp-flow-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let clock = 1_700_000_000_000;
  const store = createAdminAccounts({
    filePath: path.join(root, 'admin-accounts.json'),
    env: { DEMO_ADMIN_PASSWORD: 'owner-strong-password-123' },
    now: () => clock,
  });
  await store.ready;
  const auth = createAdminAuth({ trustedOrigin: ORIGIN, accountStore: store, now: () => clock });

  // Before enabling: password alone works.
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'AdminBao', password: 'owner-strong-password-123' }).ok, true);

  const setup = store.beginTotpSetup();
  await assert.rejects(() => store.verifyAndEnableTotp('000000'), /did not match/);
  const code1 = totpAt(setup.secret, clock);
  const enabled = await store.verifyAndEnableTotp(code1);
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.recoveryCodes.length, 8);
  assert.equal(store.isTotpEnabled(), true);

  // Login without code asks for TOTP; same step replay is rejected.
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'AdminBao', password: 'owner-strong-password-123' }).code, 'TOTP_REQUIRED');
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'AdminBao', password: 'owner-strong-password-123', totpCode: code1 }).code, 'INVALID_TOTP');

  // Next 30s window succeeds.
  clock += 30_000;
  const code2 = totpAt(setup.secret, clock);
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'AdminBao', password: 'owner-strong-password-123', totpCode: code2 }).ok, true);

  // Recovery code works once.
  const rec = enabled.recoveryCodes[0];
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'AdminBao', password: 'owner-strong-password-123', totpCode: rec }).ok, true);
  assert.equal(store.recoveryRemainingCount(), 7);
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'AdminBao', password: 'owner-strong-password-123', totpCode: rec }).code, 'INVALID_TOTP');

  // Disabling requires AdminBao's password.
  await assert.rejects(() => store.disableTotp('wrong-password'), /password is required/);
  await store.disableTotp('owner-strong-password-123');
  assert.equal(store.isTotpEnabled(), false);
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'AdminBao', password: 'owner-strong-password-123' }).ok, true);
});
