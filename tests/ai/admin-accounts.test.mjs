import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  createAdminAccounts, DEFAULT_OWNER_PASSWORD_HASH, DEFAULT_SUB_ADMIN_PERMISSIONS, normalizeUsername,
} from '../../src/local/admin/admin-accounts.mjs';
import { createAdminAudit } from '../../src/local/admin/admin-audit.mjs';
import { ADMIN_USERNAME, createAdminAuth, hashPassword, resolveOwnerPasswordHash } from '../../src/local/admin/admin-auth.mjs';

const ORIGIN = 'http://127.0.0.1:4180';
const post = (url, headers = {}) => new Request(url, { method: 'POST', headers: { origin: ORIGIN, ...headers } });

test('resolveOwnerPasswordHash enforces strong explicit passwords in writable live mode', () => {
  assert.throws(() => resolveOwnerPasswordHash({ env: {}, requireExplicitOwnerPassword: true }), /explicit/);
  assert.throws(() => resolveOwnerPasswordHash({ env: { DEMO_ADMIN_PASSWORD: 'too-short' }, requireExplicitOwnerPassword: true }), /12-200/);
  assert.throws(() => resolveOwnerPasswordHash({ env: { DEMO_ADMIN_PASSWORD_HASH: DEFAULT_OWNER_PASSWORD_HASH }, requireExplicitOwnerPassword: true }), /non-default/);
  assert.throws(() => resolveOwnerPasswordHash({ passwordHash: DEFAULT_OWNER_PASSWORD_HASH, requireExplicitOwnerPassword: true }), /default/);

  const strongHash = resolveOwnerPasswordHash({ env: { DEMO_ADMIN_PASSWORD: 'very-strong-owner-secret' }, requireExplicitOwnerPassword: true });
  assert.match(strongHash, /^scrypt:/);

  const customHash = hashPassword('another-strong-secret-pw');
  assert.equal(resolveOwnerPasswordHash({ env: { DEMO_ADMIN_PASSWORD_HASH: customHash }, requireExplicitOwnerPassword: true }), customHash);
});

test('admin-accounts stores 0600 roster, enforces canonical usernames, least privilege, and env seeding', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-accounts-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const filePath = path.join(root, 'admin-accounts.json');

  assert.throws(() => normalizeUsername('AdminBao'), /reserved/);
  assert.throws(() => normalizeUsername('adminbao'), /reserved/);
  assert.throws(() => normalizeUsername('ab'), /3-32/);

  const store = createAdminAccounts({
    filePath,
    env: {
      DEMO_ADMIN_PASSWORD: 'owner-strong-password-123',
      DEMO_SUBADMIN_USERNAME: 'SeedUser',
      DEMO_SUBADMIN_PASSWORD: 'seed-password-1234',
    },
  });
  await store.ready;

  const info = await stat(filePath);
  assert.equal(info.mode & 0o777, 0o600, 'accounts file is mode 0600');

  const seeded = store.getAccount('seeduser');
  assert.equal(seeded.username, 'SeedUser');
  assert.equal(seeded.canonicalUsername, 'seeduser');
  assert.deepEqual(seeded.permissions, DEFAULT_SUB_ADMIN_PERMISSIONS);
  assert.equal(seeded.permissions.canViewAnswerKeys, false);
  assert.equal(seeded.permissions.canViewHiddenQuestions, false);

  await assert.rejects(() => store.createAccount({ username: 'alice', password: 'short' }), /10-200/);
  const alice = await store.createAccount({
    username: 'Alice.Nguyen',
    displayName: 'Cô Alice',
    password: 'alice-secret-password',
  });
  assert.equal(alice.canonicalUsername, 'alice.nguyen');
  await assert.rejects(() => store.createAccount({ username: 'ALICE.NGUYEN', password: 'another-password-12' }), /ACCOUNT_EXISTS/);

  // Updating permissions and reloading preserves changes without being overwritten by env seed.
  const updated = await store.updateAccount('ALICE.NGUYEN', { permissions: { canViewAnswerKeys: true, dailyAiLimit: 35 } });
  assert.equal(updated.permissions.canViewAnswerKeys, true);
  assert.equal(updated.permissions.dailyAiLimit, 35);

  const rawText = await readFile(filePath, 'utf8');
  assert.doesNotMatch(rawText, /alice-secret-password|seed-password-1234|owner-strong-password-123/);

  const reloaded = createAdminAccounts({
    filePath,
    env: {
      DEMO_ADMIN_PASSWORD: 'owner-strong-password-123',
      DEMO_SUBADMIN_USERNAME: 'SeedUser',
      DEMO_SUBADMIN_PASSWORD: 'different-seed-ignored',
    },
  });
  await reloaded.ready;
  assert.equal(reloaded.listAccounts().length, 2);
  assert.equal(reloaded.getAccount('alice.nguyen').permissions.canViewAnswerKeys, true);
  assert.equal(reloaded.getAccount('alice.nguyen').permissions.dailyAiLimit, 35);
});

test('admin-auth enforces canonical usernames, per-IP and per-user lockouts, 5-session cap, idle timeout, and revocation', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-auth-multi-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let clock = 1_000_000;
  const store = createAdminAccounts({
    filePath: path.join(root, 'admin-accounts.json'),
    env: { DEMO_ADMIN_PASSWORD: 'owner-strong-password-123' },
    now: () => clock,
  });
  await store.ready;
  await store.createAccount({ username: 'Alice', password: 'alice-strong-password' });
  await store.createAccount({ username: 'Bob', password: 'bob-strong-password-12' });

  const auth = createAdminAuth({
    trustedOrigin: ORIGIN,
    accountStore: store,
    now: () => clock,
    liveAdminEnabled: true,
  });

  // Canonical casing works on login.
  const ownerLower = auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'adminbao', password: 'owner-strong-password-123' }, '203.0.113.1');
  assert.equal(ownerLower.ok, true);
  assert.equal(ownerLower.username, ADMIN_USERNAME);
  assert.equal(ownerLower.role, 'OWNER');

  // 10 failures for Alice across rotated IPs lock Alice only, NOT Bob or AdminBao.
  for (let i = 0; i < 10; i += 1) {
    assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: i % 2 === 0 ? 'Alice' : 'ALICE', password: 'wrong' }, `198.51.100.${i + 1}`).code, 'INVALID_CREDENTIALS');
  }
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'alice', password: 'alice-strong-password' }, '192.0.2.99').code, 'LOCKED');
  assert.equal(auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'bob', password: 'bob-strong-password-12' }, '192.0.2.99').ok, true, 'other users are not locked out');

  // 5-session cap per user evicts oldest session.
  const bobTokens = [];
  for (let i = 0; i < 6; i += 1) {
    clock += 1000;
    const res = auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'bob', password: 'bob-strong-password-12' }, '192.0.2.10');
    assert.equal(res.ok, true);
    bobTokens.push(res.token);
  }
  assert.equal(auth.session(new Request(`${ORIGIN}/local/admin/overview`, { headers: { cookie: `tsa_admin_session=${bobTokens[0]}` } })), null, 'oldest session evicted');
  assert.equal(auth.session(new Request(`${ORIGIN}/local/admin/overview`, { headers: { cookie: `tsa_admin_session=${bobTokens[5]}` } }))?.canonicalUsername, 'bob');

  // Idle timeout in live mode (2h).
  clock += 2 * 60 * 60 * 1000 + 1;
  assert.equal(auth.session(new Request(`${ORIGIN}/local/admin/overview`, { headers: { cookie: `tsa_admin_session=${bobTokens[5]}` } })), null, 'idle session expired');

  // Disabling or revoking immediately kills active sessions.
  const bobNew = auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'Bob', password: 'bob-strong-password-12' }, '192.0.2.11');
  assert.equal(bobNew.ok, true);
  assert.equal(auth.revokeUser('BOB'), 1);
  assert.equal(auth.session(new Request(`${ORIGIN}/local/admin/overview`, { headers: { cookie: `tsa_admin_session=${bobNew.token}` } })), null);

  // Listed sessions expose only masked id, never token or csrf.
  const ownerSess = auth.login(post(`${ORIGIN}/local/admin/login`), { username: 'AdminBao', password: 'owner-strong-password-123' }, '203.0.113.5');
  const listed = auth.listSessions(ownerSess.token);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].isCurrent, true);
  assert.equal('token' in listed[0], false);
  assert.equal('csrf' in listed[0], false);
});

test('admin-audit writes 0600 JSONL entries, scrubs sensitive keys, and rotates at maxBytes', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsa-audit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditFile = path.join(root, 'admin-audit.jsonl');
  const audit = createAdminAudit({ filePath: auditFile, maxBytes: 400 });

  await audit.append({ actor: 'AdminBao', role: 'OWNER', ip: '127.0.0.1', action: 'AUTH_LOGIN', outcome: 'SUCCESS', detail: { password: 'secret', note: 'ok' } });
  const info = await stat(auditFile);
  assert.equal(info.mode & 0o777, 0o600);

  for (let i = 0; i < 8; i += 1) {
    await audit.append({ actor: 'AdminBao', role: 'OWNER', ip: '127.0.0.1', action: 'ACCOUNT_UPDATE', targetId: `user-${i}`, outcome: 'SUCCESS' });
  }
  const entries = await audit.list({ limit: 50 });
  assert.ok(entries.length >= 1 && entries.length < 9, 'rotated old entries past maxBytes');
  assert.equal(JSON.stringify(entries).includes('secret'), false);
});
