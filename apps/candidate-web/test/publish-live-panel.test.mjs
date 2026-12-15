import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

describe('PublishLivePreview', () => {
  let server, PublishLivePreview, summarizeQuietAndPeakHours, formatQuietWindowLine

  before(async () => {
    server = await createServer({
      root: fileURLToPath(new URL('..', import.meta.url)),
      appType: 'custom',
      server: { middlewareMode: true },
      logLevel: 'silent',
    })
    ;({ PublishLivePreview } = await server.ssrLoadModule('/src/screens/PublishLivePanel.tsx'))
    ;({ summarizeQuietAndPeakHours, formatQuietWindowLine } = await server.ssrLoadModule('/src/admin/traffic-format.ts'))
  })

  after(() => server?.close())

  const render = (props) => renderToStaticMarkup(React.createElement(PublishLivePreview, props))

  const baseStatus = {
    target: { sshTarget: 'vps', origin: 'https://tsa.smartnovi.tech', bankPath: '/var/lib/tsa/track-b', valid: true, error: null },
    live: { release: 'demo-261213-rc2', commit: 'a74b275000000000000000000000000000000000' },
    planned: { commit: 'b85c386000000000000000000000000000000000', release: 'demo-261214-rc1', codeChanged: true },
    lastPublish: null,
    authority: {
      mode: 'shared',
      localMode: 'shared',
      remoteMode: 'shared',
      localMarkerPresent: true,
      remoteMarkerPresent: true,
      remoteSocketPresent: true,
      consistent: true,
      reason: null,
    },
    sync: {
      lastRefreshAt: '2026-12-14T14:00:00.000Z',
      pendingQueue: 0,
      conflicts: 0,
      affected: [],
      revision: 'rev-1',
      localGeneration: null,
      remoteGeneration: 5,
      stale: false,
      reason: null,
    },
    backup: {
      available: true,
      latestName: 'before-start-abc123',
      latestAt: '2026-12-14T13:00:00.000Z',
      ageSeconds: 3600,
      maxAgeSeconds: null,
      stale: false,
      reason: null,
    },
    activity: {
      available: true,
      reliable: true,
      activeAttempts: 0,
      reservations: 0,
      ungradedJobs: 0,
      totalActive: 0,
      maintenanceState: 'open',
      measuredAt: '2026-12-14T14:05:00.000Z',
      persistentServingDb: false,
      source: 'tsa-demo',
      reason: null,
    },
    restartImpact: {
      mode: 'shared',
      bankReplaced: false,
      restartsService: true,
      clearsGuestAttempts: true,
      summary: 'Code-only release restarts tsa-demo.service; shared Bank, images and receipts stay on server.',
    },
    blockers: [],
    canPublish: true,
    statusError: null,
    job: null,
    confirmation: 'PUBLISH TO LIVE',
    warning: 'Publishing restarts the public demo and clears all guest attempts in progress.',
  }

  it('renders all 8 release preview fields in English and Vietnamese without blockers when safe', () => {
    const enHtml = render({ status: baseStatus, lang: 'en' })
    for (const id of [
      'publish-preview-target', 'publish-preview-release', 'publish-preview-authority',
      'publish-preview-refresh', 'publish-preview-queue', 'publish-preview-backup',
      'publish-preview-activity', 'publish-preview-restart',
    ]) {
      assert.match(enHtml, new RegExp(`data-testid="${id}"`), `missing ${id}`)
    }
    assert.doesNotMatch(enHtml, /data-testid="publish-preview-blockers"/)
    assert.match(enHtml, /vps · https:\/\/tsa\.smartnovi\.tech · \/var\/lib\/tsa\/track-b/)
    assert.match(enHtml, /demo-261213-rc2/)
    assert.match(enHtml, /demo-261214-rc1/)
    assert.match(enHtml, /Shared Bank/)
    assert.match(enHtml, /Pending: 0 · Conflicts: 0/)
    assert.match(enHtml, /before-start-abc123 \(1h ago\)/)
    assert.match(enHtml, /0 active · 0 reserved · 0 ungraded/)

    const viHtml = render({ status: baseStatus, lang: 'vi' })
    assert.match(viHtml, /Kho dùng chung/)
    assert.match(viHtml, /before-start-abc123 \(1 giờ trước\)/)
    assert.match(viHtml, /0 đang làm · 0 giữ chỗ · 0 chờ chấm/)
  })

  it('renders every blocker for unsafe authority, missing backup, unavailable/active attempts, and sync conflicts', () => {
    const blockedStatus = {
      ...baseStatus,
      authority: {
        ...baseStatus.authority,
        mode: 'conflict',
        consistent: false,
        reason: 'Local PC expects shared Bank mode, but remote marker is missing.',
      },
      sync: { ...baseStatus.sync, pendingQueue: 1, conflicts: 2, affected: ['Q-001'] },
      backup: { available: false, latestName: null, latestAt: null, ageSeconds: null, maxAgeSeconds: null, stale: false, reason: 'No backup found.' },
      activity: { ...baseStatus.activity, available: false, reliable: false, activeAttempts: null, reservations: null, ungradedJobs: null, totalActive: null, reason: 'Signal missing' },
      blockers: [
        { code: 'AUTHORITY_INCONSISTENT', message: 'Local PC expects shared Bank mode, but remote marker is missing.' },
        { code: 'BACKUP_MISSING', message: 'No backup found.' },
        { code: 'ACTIVITY_UNAVAILABLE', message: 'Signal missing' },
      ],
      canPublish: false,
    }
    const html = render({ status: blockedStatus, lang: 'en' })
    assert.match(html, /data-testid="publish-preview-blockers"/)
    assert.match(html, /AUTHORITY_INCONSISTENT/)
    assert.match(html, /BACKUP_MISSING/)
    assert.match(html, /ACTIVITY_UNAVAILABLE/)
    assert.match(html, /Pending: 1 · Conflicts: 2 \(Q-001\)/)
  })

  it('stays compatible with the minimal rehearsal LIVE_STATUS fixture', () => {
    const minimal = {
      live: { release: 'rehearsal-canned-release', commit: null },
      lastPublish: null,
      statusError: null,
      job: null,
      confirmation: 'PUBLISH REHEARSAL',
      warning: 'Canned answer',
    }
    const html = render({ status: minimal, lang: 'en' })
    assert.match(html, /rehearsal-canned-release/)
    assert.doesNotMatch(html, /data-testid="publish-preview-blockers"/)
  })

  it('connects quiet periods and peak open-attempt hours in Vietnam time without triggering releases', () => {
    const quietWindows = summarizeQuietAndPeakHours({
      timezone: 'Asia/Ho_Chi_Minh',
      dayDetail: {
        date: '2026-12-15',
        quietHours: [
          { hour: 2, label: '02:00', peakConcurrent: 0, starts: 0 },
          { hour: 3, label: '03:00', peakConcurrent: 0, starts: 0 },
        ],
        hours: [
          { hour: 2, label: '02:00', dataStatus: 'OK', peakConcurrent: 0, starts: 0 },
          { hour: 3, label: '03:00', dataStatus: 'OK', peakConcurrent: 0, starts: 0 },
          { hour: 20, label: '20:00', dataStatus: 'OK', peakConcurrent: 14, starts: 9 },
        ],
      },
    })
    assert.match(formatQuietWindowLine(quietWindows, 'en'), /02:00 \(0\), 03:00 \(0\).*20:00 \(14\)/)
    const enHtml = render({ status: baseStatus, lang: 'en', quietWindows, onOpenTraffic: () => {} })
    assert.match(enHtml, /data-testid="publish-preview-quiet"/)
    assert.match(enHtml, /data-testid="publish-preview-open-traffic"/)
    assert.match(enHtml, /02:00 \(0\)/)
    assert.match(enHtml, /20:00 \(14\)/)

    const viHtml = render({ status: baseStatus, lang: 'vi', quietWindows, onOpenTraffic: () => {} })
    assert.match(viHtml, /Khung giờ êm/)
    assert.match(viHtml, /Mở lịch lưu lượng/)
  })
})
