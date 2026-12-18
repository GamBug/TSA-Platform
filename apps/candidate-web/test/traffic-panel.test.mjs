import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createExamTrafficTracker, streamCsvFromReport } from '../../../src/local/exam-traffic.mjs'
import { createAdminAccounts } from '../../../src/local/admin/admin-accounts.mjs'
import { createAdminAudit } from '../../../src/local/admin/admin-audit.mjs'
import { ADMIN_USERNAME, createAdminAuth } from '../../../src/local/admin/admin-auth.mjs'
import { createAdminRoutes } from '../../../src/local/admin/admin-routes.mjs'

const ORIGIN = 'http://127.0.0.1:4180'

function parseCsvLines(csvText) {
  const clean = csvText.replace(/^\uFEFF/, '').trim()
  return clean.split(/\r?\n/).map((line) => line.split(','))
}

function textOf(html) {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

describe('TrafficPanel and traffic helpers (Task F)', () => {
  let server
  let TrafficPanel
  let buildTrafficQueryParams
  let trafficCsvUrl
  let buildTrafficCalendarGrid
  let nextCalendarDateForKey
  let formatVnDateTime
  let formatVnGapWindow
  let cohortCompletionPercent
  let summarizeQuietAndPeakHours

  before(async () => {
    server = await createServer({
      root: fileURLToPath(new URL('..', import.meta.url)),
      appType: 'custom',
      server: { middlewareMode: true },
      logLevel: 'silent',
    })
    ;({ TrafficPanel } = await server.ssrLoadModule('/src/screens/TrafficPanel.tsx'))
    ;({ buildTrafficQueryParams, trafficCsvUrl } = await server.ssrLoadModule('/src/api/admin.ts'))
    ;({
      buildTrafficCalendarGrid,
      nextCalendarDateForKey,
      formatVnDateTime,
      formatVnGapWindow,
      cohortCompletionPercent,
      summarizeQuietAndPeakHours,
    } = await server.ssrLoadModule('/src/admin/traffic-format.ts'))
  })

  after(() => server?.close())

  const renderPanel = (props) => renderToStaticMarkup(React.createElement(TrafficPanel, props))

  it('verifies two overlapping starts across midnight VN, peak two, one submission, one expiry, and separate pending cohort against Task E', async () => {
    // 2026-12-15 08:00 VN = 2026-12-15T01:00:00.000Z
    const nowMs = Date.parse('2026-12-15T01:00:00.000Z')
    const tracker = createExamTrafficTracker({ fileDirectory: null, waitingRoomMeasured: false, now: () => nowMs })
    await tracker.init()

    const a1 = '11111111-1111-4111-8111-111111111111'
    const a2 = '22222222-2222-4222-8222-222222222222'
    // Both start on 2026-12-14 VN (23:45 and 23:50 VN) and close on 2026-12-15 VN (00:15 submit and 00:25 timeout)
    tracker.recordTransition({ attemptId: a1, transition: 'START', at: '2026-12-14T16:45:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })
    tracker.recordTransition({ attemptId: a2, transition: 'START', at: '2026-12-14T16:50:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })
    tracker.recordTransition({ attemptId: a1, transition: 'SUBMIT', at: '2026-12-14T17:15:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })
    tracker.recordTransition({ attemptId: a2, transition: 'TIMEOUT', at: '2026-12-14T17:25:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })

    // Replayed start must not inflate counts
    tracker.recordTransition({ attemptId: a1, transition: 'START', at: '2026-12-14T16:45:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })

    const reportDay14 = tracker.queryReport({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-14', nowMs })
    assert.equal(reportDay14.totals.starts, 2)
    assert.equal(reportDay14.totals.peakConcurrent, 2)
    assert.equal(reportDay14.totals.submissions, 1)
    assert.equal(reportDay14.totals.timeouts, 1)
    assert.equal(reportDay14.totals.cohort.pending, 0)

    const htmlDay14Vi = renderPanel({
      lang: 'vi',
      initialReport: reportDay14,
      canOpenReleasePreview: true,
      onOpenReleasePreview: () => {},
    })
    assert.match(htmlDay14Vi, /Asia\/Ho_Chi_Minh \(UTC\+7\)/)
    assert.match(htmlDay14Vi, /data-testid="traffic-open-attempts-note"/)
    assert.match(htmlDay14Vi, /<details[^>]*data-testid="traffic-how-to-read"[^>]*><summary[^>]*>Cách đọc số liệu<\/summary>[\s\S]*traffic-open-attempts-note[\s\S]*<\/details>/)
    assert.match(htmlDay14Vi, /data-testid="traffic-filter-from-vn"[^>]*>14\/12\/2026</)
    assert.match(htmlDay14Vi, /không chứng minh thí sinh đang trực tuyến/)
    assert.match(htmlDay14Vi, /data-testid="traffic-total-starts"[^>]*>2</)
    assert.match(htmlDay14Vi, /data-testid="traffic-total-peak"[^>]*>2</)
    assert.match(htmlDay14Vi, /data-testid="traffic-total-submissions"[^>]*>1</)
    assert.match(htmlDay14Vi, /data-testid="traffic-total-timeouts"[^>]*>1</)
    assert.match(htmlDay14Vi, /data-testid="traffic-total-waiting"[^>]*>Chưa đo</)
    assert.match(htmlDay14Vi, /<button[^>]*aria-pressed="true"[^>]*data-testid="traffic-day-2026-12-14"/)
    assert.match(htmlDay14Vi, /<button[^>]*aria-pressed="false"[^>]*data-testid="traffic-day-2026-12-15"/)
    assert.match(htmlDay14Vi, /data-testid="traffic-open-release-preview"/)

    // Hour 23:00 on 2026-12-14 VN must show 2 starts, peak 2, cohort 1 submitted / 1 expired / 0 pending
    const hour23Match = htmlDay14Vi.match(/data-testid="traffic-hour-row-23"[\s\S]*?<\/tr>/)?.[0] ?? ''
    assert.match(textOf(hour23Match), /23:00 .* 2 0 0 2 0 0 0 Chưa đo 1 \/ 1 \/ 0/)

    // Drill down into 2026-12-15 VN: 0 starts, peak 2, 1 submit, 1 expiry at 00:00
    const reportDay15 = tracker.queryReport({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-15', nowMs })
    const htmlDay15En = renderPanel({ lang: 'en', initialReport: reportDay15 })
    assert.match(htmlDay15En, /do not prove active online presence/)
    assert.match(htmlDay15En, /data-testid="traffic-total-waiting"[^>]*>Not measured</)
    assert.match(htmlDay15En, /<summary[^>]*>How to read these numbers<\/summary>/)
    assert.doesNotMatch(htmlDay15En, /traffic-filter-from-vn/, 'English mode leaves the date to the browser')
    const hour0Match = htmlDay15En.match(/data-testid="traffic-hour-row-0"[\s\S]*?<\/tr>/)?.[0] ?? ''
    assert.match(textOf(hour0Match), /00:00 Complete 0 1 1 2 0 0 0 N\/M 0 \/ 0 \/ 0/)

    // Verify zero student data leakage (no attempt UUIDs)
    assert.equal(htmlDay14Vi.includes(a1), false)
    assert.equal(htmlDay14Vi.includes(a2), false)
    assert.equal(htmlDay15En.includes(a1), false)
    assert.equal(htmlDay15En.includes(a2), false)

    // Add a 3rd open attempt and confirm cohort pending stays separate
    const a3 = '33333333-3333-4333-8333-333333333333'
    tracker.recordTransition({ attemptId: a3, transition: 'START', at: '2026-12-15T00:30:00.000Z', section: 'READING', practiceMode: 'SECTION_PRACTICE' })
    const withPending = tracker.queryReport({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-15', nowMs })
    assert.equal(cohortCompletionPercent(withPending.totals.cohort), 33)
    const htmlPending = renderPanel({ lang: 'en', initialReport: withPending })
    assert.match(htmlPending, /data-testid="traffic-cohort-pending"[^>]*>1</)
    assert.equal(htmlPending.includes(a3), false)
  })

  it('enforces filtered aggregate CSV parity and OWNER-only access without student data leakage', async (t) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-traffic-ui-csv-'))
    t.after(() => rm(dir, { recursive: true, force: true }))

    const accountStore = createAdminAccounts({ filePath: path.join(dir, 'accounts.json'), env: { DEMO_ADMIN_PASSWORD: 'owner-ui-password' } })
    await accountStore.ready
    await accountStore.createAccount({
      username: 'subviewer',
      displayName: 'Sub Viewer',
      password: 'sub-ui-password',
      permissions: { canViewBank: true, canUseAiStudio: true, canViewFeedback: true },
    })
    const auditLog = createAdminAudit({ filePath: path.join(dir, 'audit.jsonl') })
    const auth = createAdminAuth({ trustedOrigin: ORIGIN, env: { DEMO_ADMIN_PASSWORD: 'owner-ui-password' }, accountStore })

    const nowMs = Date.parse('2026-12-15T05:00:00.000Z')
    const tracker = createExamTrafficTracker({ fileDirectory: null, now: () => nowMs })
    await tracker.init()
    const mathId = '44444444-4444-4444-8444-444444444444'
    const fullId = '55555555-5555-4555-8555-555555555555'
    tracker.recordTransition({ attemptId: mathId, transition: 'RESERVE', at: '2026-12-15T02:00:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })
    tracker.recordTransition({ attemptId: mathId, transition: 'START', at: '2026-12-15T02:02:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })
    tracker.recordTransition({ attemptId: mathId, transition: 'SUBMIT', at: '2026-12-15T02:30:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })
    tracker.recordTransition({ attemptId: fullId, transition: 'START', at: '2026-12-15T02:10:00.000Z', section: 'FULL', practiceMode: 'FULL_SIMULATION' })

    const handler = createAdminRoutes({
      auth,
      jobs: { status: () => ({ available: false, running: null }) },
      getSnapshot: () => ({ readAt: '2026-12-15T05:00:00.000Z', total: 0, counts: {}, summaries: [], detail: () => null, image: () => null }),
      contentMode: 'PUBLISHED',
      inboxDirectory: null,
      accountStore,
      auditLog,
      trafficReporter: {
        getReport: async (query) => tracker.queryReport(query),
        streamCsv: async (query) => tracker.streamCsv(query),
      },
    })

    // Unauthorized role check: unauthenticated -> 401, SUB_ADMIN -> 403
    assert.equal((await handler(new Request(`${ORIGIN}/local/admin/traffic`))).status, 401)
    const subLogin = auth.login(new Request(`${ORIGIN}/local/admin/login`, { method: 'POST', headers: { origin: ORIGIN } }),
      { username: 'subviewer', password: 'sub-ui-password' })
    const subCookie = auth.cookie(subLogin.token, subLogin.expiresAt).split(';')[0]
    assert.equal((await handler(new Request(`${ORIGIN}/local/admin/traffic`, { headers: { cookie: subCookie } }))).status, 403)
    assert.equal((await handler(new Request(`${ORIGIN}/local/admin/traffic.csv`, { headers: { cookie: subCookie } }))).status, 403)

    // OWNER fetches filtered JSON and filtered CSVs
    const ownerLogin = auth.login(new Request(`${ORIGIN}/local/admin/login`, { method: 'POST', headers: { origin: ORIGIN } }),
      { username: ADMIN_USERNAME, password: 'owner-ui-password' })
    const ownerCookie = auth.cookie(ownerLogin.token, ownerLogin.expiresAt).split(';')[0]

    const qs = buildTrafficQueryParams({
      from: '2026-12-14',
      to: '2026-12-15',
      day: '2026-12-15',
      section: 'MATH',
      practiceMode: 'SECTION_PRACTICE',
    }).toString()
    const reportRes = await handler(new Request(`${ORIGIN}/local/admin/traffic?${qs}`, { headers: { cookie: ownerCookie } }))
    assert.equal(reportRes.status, 200)
    const report = await reportRes.json()
    assert.equal(report.totals.starts, 1)
    assert.equal(report.totals.submissions, 1)

    const html = renderPanel({ lang: 'en', initialReport: report })
    const dailyHref = trafficCsvUrl({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-15', section: 'MATH', practiceMode: 'SECTION_PRACTICE', granularity: 'daily' })
    const hourlyHref = trafficCsvUrl({ from: '2026-12-14', to: '2026-12-15', day: '2026-12-15', section: 'MATH', practiceMode: 'SECTION_PRACTICE', granularity: 'hourly' })
    assert.ok(html.includes(dailyHref.replaceAll('&', '&amp;')))
    assert.ok(html.includes(hourlyHref.replaceAll('&', '&amp;')))

    const dailyCsvText = await (await handler(new Request(`${ORIGIN}${dailyHref}`, { headers: { cookie: ownerCookie } }))).text()
    const hourlyCsvText = await (await handler(new Request(`${ORIGIN}${hourlyHref}`, { headers: { cookie: ownerCookie } }))).text()
    assert.equal(dailyCsvText.includes(mathId), false)
    assert.equal(dailyCsvText.includes(fullId), false)
    assert.equal(hourlyCsvText.includes(mathId), false)

    const dailyRows = parseCsvLines(dailyCsvText)
    const day15Row = dailyRows.find((cols) => cols[0] === '2026-12-15')
    assert.ok(day15Row, '2026-12-15 row in daily CSV')
    assert.equal(day15Row[1], 'MATH')
    assert.equal(day15Row[2], 'SECTION_PRACTICE')
    assert.equal(day15Row[4], '1') // reservations
    assert.equal(day15Row[5], '1') // starts
    assert.equal(day15Row[6], '1') // submissions
    assert.equal(day15Row[10], '1') // peak_concurrent_open

    const hourlyRows = parseCsvLines(hourlyCsvText)
    // 02:00 UTC = 09:00 VN
    const hour09Row = hourlyRows.find((cols) => cols[1] === '09:00')
    assert.ok(hour09Row, '09:00 VN row in hourly CSV')
    assert.equal(hour09Row[6], '1') // reservations
    assert.equal(hour09Row[7], '1') // starts
    assert.equal(hour09Row[8], '1') // submissions
    assert.equal(hour09Row[12], '1') // peak_concurrent_open

    // Verify streamCsvFromReport matches directly too
    const directCsv = await new Response(streamCsvFromReport(report, { granularity: 'daily' })).text()
    assert.equal(directCsv, dailyCsvText)
  })

  it('renders data gaps, stale notices, uncollected BEFORE_COLLECTION/FUTURE distinction, accessible tables, and keyboard calendar navigation', async (t) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'tsa-traffic-ui-gaps-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const nowMs = Date.parse('2026-12-15T05:00:00.000Z')
    const tracker = createExamTrafficTracker({
      fileDirectory: dir,
      maxPendingEvents: 1,
      flushIntervalMs: 60_000,
      persistOverride: async () => {},
      now: () => nowMs,
    })
    await tracker.init()
    // Establish collection start at 02:00Z (09:00 VN), mark 03:00Z (10:00 VN) MISSING, and shed at 04:00Z (11:00 VN)
    tracker.recordTransition({ attemptId: '65555555-5555-4555-8555-555555555555', transition: 'START', at: '2026-12-15T02:00:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })
    await tracker.flush()
    tracker.markMissingInterval(Date.parse('2026-12-15T03:00:00.000Z'), 'DOWNTIME_UNRECONCILED')
    tracker.recordTransition({ attemptId: '66666666-6666-4666-8666-666666666666', transition: 'START', at: '2026-12-15T04:00:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })
    // 2nd pending event sheds -> SHED interval at 04:00Z (11:00 VN)
    const shedRes = tracker.recordTransition({ attemptId: '77777777-7777-4777-8777-777777777777', transition: 'START', at: '2026-12-15T04:10:00.000Z', section: 'MATH', practiceMode: 'SECTION_PRACTICE' })
    assert.equal(shedRes.shed, true)
    await tracker.close()

    const report = tracker.queryReport({ from: '2026-12-13', to: '2026-12-16', day: '2026-12-15', nowMs })
    const html = renderPanel({ lang: 'en', initialReport: report })

    // Degraded notice & gaps list
    assert.match(html, /data-testid="traffic-degraded-notice"/)
    assert.match(html, /data-testid="traffic-gaps"/)
    assert.match(html, /DOWNTIME_UNRECONCILED/)
    assert.match(html, /BACKPRESSURE_SHED/)
    assert.match(html, /1 shed/)

    // Uncollected (2026-12-13) and Future (2026-12-16) show em-dash, not 0
    assert.match(html, /data-testid="traffic-day-2026-12-13"[^>]*>[\s\S]*?>—</)
    assert.match(html, /data-testid="traffic-day-2026-12-16"[^>]*>[\s\S]*?>—</)

    // Accessible table structure
    assert.match(html, /<table[^>]*data-testid="traffic-hourly-table"/)
    assert.match(html, /<caption class="sr-only">/)
    assert.match(html, /<th scope="col"/)
    assert.match(html, /<th scope="row"/)
    assert.match(html, /<table[^>]*data-testid="traffic-daily-table"/)
    assert.match(html, /overflow-x-auto/)

    // Calendar grid alignment and keyboard navigation helpers
    const grid = buildTrafficCalendarGrid(report.calendar)
    assert.ok(grid.length >= 1)
    assert.equal(grid[0].length, 7)
    assert.equal(nextCalendarDateForKey(report.calendar, '2026-12-14', 'ArrowRight'), '2026-12-15')
    assert.equal(nextCalendarDateForKey(report.calendar, '2026-12-14', 'ArrowLeft'), '2026-12-13')
    assert.equal(nextCalendarDateForKey(report.calendar, '2026-12-13', 'ArrowLeft'), null)
    assert.equal(nextCalendarDateForKey(report.calendar, '2026-12-13', 'End'), '2026-12-16')
    assert.equal(nextCalendarDateForKey(report.calendar, '2026-12-16', 'Home'), '2026-12-13')

    // VN time formatter converts UTC gap interval to +07:00
    assert.match(formatVnDateTime('2026-12-14T17:00:00.000Z', 'en'), /15\/12\/2026, 00:00/)
    assert.match(formatVnGapWindow('2026-12-15T03:00:00.000Z', '2026-12-15T04:00:00.000Z', 'en'), /10:00 → .*11:00 \(UTC\+7\)/)

    // Quiet & peak window summary (09:00 VN = 02:00Z has 1 start, peak 1; 10:00 VN is MISSING; 11:00 VN is SHED)
    const summary = summarizeQuietAndPeakHours(report)
    assert.ok(summary.quietHours.length > 0)
    assert.equal(summary.peakHours[0].hour, 9)
  })
})
