import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

describe('HistoryView and login history formatting (Task G)', () => {
  let server
  let HistoryView
  let buildAuditQueryParams
  let describeAuditEntry
  let formatIdentityBadge
  let formatOutcomeLabel
  let formatSourceLabel

  before(async () => {
    server = await createServer({
      root: fileURLToPath(new URL('..', import.meta.url)),
      appType: 'custom',
      server: { middlewareMode: true },
      logLevel: 'silent',
    })
    ;({ HistoryView } = await server.ssrLoadModule('/src/admin/HistoryView.tsx'))
    ;({ buildAuditQueryParams } = await server.ssrLoadModule('/src/api/admin.ts'))
    ;({ describeAuditEntry, formatIdentityBadge, formatOutcomeLabel, formatSourceLabel } = await server.ssrLoadModule('/src/admin/history-format.ts'))
  })

  after(() => server?.close())

  const overviewFixture = {
    contentMode: 'PUBLISHED',
    readAt: '2026-12-15T03:00:00.000Z',
    total: 0,
    counts: {},
    importTaxonomyId: null,
    jobs: { available: false, running: null },
    canRefresh: false,
    generation: { configured: false, model: null, providers: [] },
    readOnly: false,
    liveAdminEnabled: true,
    role: 'OWNER',
    username: 'AdminBao',
  }

  it('builds OWNER filter query params and formats verified vs claimed identities cleanly', () => {
    const qs = buildAuditQueryParams({
      limit: 100,
      account: 'adminbao',
      identityType: 'claimed_only',
      outcome: 'LOCKED',
      category: 'login',
      source: 'live',
      from: '2026-12-14',
      to: '2026-12-15',
    }).toString()
    assert.match(qs, /account=adminbao/)
    assert.match(qs, /identityType=claimed_only/)
    assert.match(qs, /outcome=LOCKED/)
    assert.match(qs, /category=login/)
    assert.match(qs, /source=live/)
    assert.match(qs, /from=2026-12-14/)
    assert.match(qs, /to=2026-12-15/)

    const verifiedLogin = {
      at: '2026-12-15T03:00:00.000Z',
      actor: 'AdminBao',
      claimedUsername: 'adminbao',
      role: 'OWNER',
      ip: '203.0.113.0/24',
      host: 'tsa.smartnovi.tech',
      source: 'live',
      action: 'AUTH_LOGIN',
      targetId: null,
      outcome: 'SUCCESS',
      detail: { secondFactor: 'totp' },
    }
    assert.deepEqual(formatIdentityBadge(verifiedLogin, 'vi'), { kind: 'verified', text: 'Đã xác thực: AdminBao' })
    assert.match(describeAuditEntry(verifiedLogin, 'vi'), /AdminBao đăng nhập lúc .* \(2FA\)/)
    assert.equal(formatSourceLabel('live', 'vi'), 'Trực tuyến (Live)')

    const claimedFail = {
      at: '2026-12-15T03:01:00.000Z',
      actor: null,
      claimedUsername: 'AdminBao',
      role: null,
      ip: '203.0.113.0/24',
      host: 'tsa.smartnovi.tech',
      source: 'live',
      action: 'AUTH_LOGIN',
      targetId: null,
      outcome: 'LOCKED',
      detail: { lockScope: 'ip', retryAfterSeconds: 900 },
    }
    assert.deepEqual(formatIdentityBadge(claimedFail, 'en'), { kind: 'claimed', text: 'Unverified · Claimed: AdminBao' })
    assert.match(describeAuditEntry(claimedFail, 'vi'), /Bị khóa đăng nhập \(tên đã nhập: AdminBao\)/)
    assert.equal(formatOutcomeLabel('ORIGIN_REJECTED', 'en'), 'Origin rejected')
  })

  it('renders host, time, identity separation, masked IP, region placeholder, coverage warning, and write errors without secrets or raw IPs', () => {
    const html = renderToStaticMarkup(React.createElement(HistoryView, {
      lang: 'vi',
      overview: overviewFixture,
      onChanged: async () => {},
      onError: () => {},
      initialResponse: {
        source: 'live',
        host: 'tsa.smartnovi.tech',
        totalMatched: 2,
        coverage: {
          complete: false,
          hasRotatedFile: true,
          rotatedHistoryPruned: true,
          truncatedByLimit: false,
          malformedLines: 1,
          readError: null,
          totalScanned: 2,
          earliestAt: '2026-12-15T02:00:00.000Z',
          latestAt: '2026-12-15T03:00:00.000Z',
        },
        writeStatus: {
          writable: true,
          failedCount: 2,
          lastError: { at: '2026-12-15T03:05:00.000Z', code: 'EACCES', message: 'Audit log persistence failed (EACCES).' },
          lastSuccessAt: '2026-12-15T03:00:00.000Z',
        },
        items: [
          {
            at: '2026-12-15T03:00:00.000Z',
            actor: 'AdminBao',
            claimedUsername: 'adminbao',
            role: 'OWNER',
            ip: '203.0.113.0/24',
            host: 'tsa.smartnovi.tech',
            source: 'live',
            region: null,
            action: 'AUTH_LOGIN',
            targetId: null,
            outcome: 'SUCCESS',
            detail: { secondFactor: 'totp' },
          },
          {
            at: '2026-12-15T02:00:00.000Z',
            actor: null,
            claimedUsername: 'attacker.guess',
            role: null,
            ip: '2001:db8:1::/48',
            host: '127.0.0.1:4180',
            source: 'local',
            region: null,
            action: 'AUTH_LOGIN',
            targetId: null,
            outcome: 'FAILED',
            detail: { reason: 'unknown_account' },
          },
        ],
      },
    }))

    assert.match(html, /data-testid="admin-history-host-banner"/)
    assert.match(html, /data-testid="admin-history-write-error"/)
    assert.match(html, /EACCES/)
    assert.match(html, /data-testid="admin-history-coverage-warning"/)
    assert.match(html, /\.1/)
    assert.match(html, /Đã xác thực: AdminBao/)
    assert.match(html, /Chưa xác thực · Tên nhập: attacker\.guess/)
    assert.match(html, /203\.0\.113\.0\/24/)
    assert.match(html, /2001:db8:1::\/48/)
    assert.match(html, /tsa\.smartnovi\.tech/)
    assert.match(html, /Trực tuyến \(Live\)/)
    assert.match(html, /Máy cá nhân \(Local\)/)
    assert.match(html, /Chưa tra cứu/)
    assert.match(html, /data-testid="admin-history-identity-filter"/)
    assert.match(html, /data-testid="admin-history-outcome-filter"/)
    assert.match(html, /data-testid="admin-history-source-filter"/)
    assert.match(html, /data-testid="admin-history-from"/)
    assert.match(html, /data-testid="admin-history-to"/)
    assert.equal(html.includes('203.0.113.45'), false)
    assert.equal(html.includes('scrypt:'), false)

    // Read-only mode hides undo controls even for Bank changes
    const readOnlyHtml = renderToStaticMarkup(React.createElement(HistoryView, {
      lang: 'en',
      overview: { ...overviewFixture, readOnly: true, liveAdminEnabled: false, historyUndo: { at: '2026-12-15T03:00:00.000Z', action: 'QUESTION_PUBLISH', backup: 'before-start-1', backupExists: true } },
      onChanged: async () => {},
      onError: () => {},
      initialResponse: {
        source: 'live',
        host: 'tsa.smartnovi.tech',
        totalMatched: 1,
        items: [
          {
            at: '2026-12-15T03:00:00.000Z',
            actor: 'AdminBao',
            claimedUsername: null,
            role: 'OWNER',
            ip: '203.0.113.0/24',
            host: 'tsa.smartnovi.tech',
            source: 'live',
            action: 'QUESTION_PUBLISH',
            targetId: '12345678-1234-4234-8234-123456789abc',
            outcome: 'SUCCESS',
            detail: { displayId: 'Q-12345678' },
          },
        ],
      },
    }))
    assert.doesNotMatch(readOnlyHtml, /admin-history-undo/)
    assert.match(readOnlyHtml, /AdminBao published question Q-12345678/)
  })
})
