import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseDemoNotice } from '../../practice-prototype/public/app/demo-notice.js'

describe('Task I SupportContact and Task H GeoExportShortcut', () => {
  let server
  let SupportContact
  let isGeoExportShortcut

  before(async () => {
    server = await createServer({
      root: fileURLToPath(new URL('..', import.meta.url)),
      appType: 'custom',
      server: { middlewareMode: true },
      logLevel: 'silent',
    })
    ;({ SupportContact } = await server.ssrLoadModule('/src/ui/SupportContact.tsx'))
    ;({ isGeoExportShortcut } = await server.ssrLoadModule('/src/admin/GeoExportModal.tsx'))
  })

  after(async () => {
    await server?.close()
  })

  it('renders Vietnamese email, copy button, and external Zalo link without pre-click requests or exam data', () => {
    const html = renderToStaticMarkup(
      React.createElement(SupportContact, {
        support: {
          email: 'support@example.edu.vn',
          zaloUrl: 'https://zalo.me/g/sampleinvite123',
        },
      }),
    )
    assert.ok(html.includes('Liên hệ hỗ trợ'))
    assert.ok(html.includes('Gửi email'))
    assert.ok(html.includes('Sao chép email'))
    assert.ok(html.includes('Tham gia nhóm Zalo'))
    assert.ok(html.includes('href="mailto:support@example.edu.vn"'), 'mailto must not append query/session/exam details')
    assert.ok(html.includes('href="https://zalo.me/g/sampleinvite123"'))
    assert.ok(html.includes('target="_blank"'))
    assert.ok(html.includes('rel="noopener noreferrer"'))
    assert.ok(html.includes('support@example.edu.vn'))
    assert.ok(html.includes('nhóm hỗ trợ bên ngoài trên Zalo'))

    // Removing expired Zalo invite keeps email intact without rebuilding.
    const emailOnlyHtml = renderToStaticMarkup(
      React.createElement(SupportContact, {
        support: { email: 'support@example.edu.vn', zaloUrl: null },
      }),
    )
    assert.ok(emailOnlyHtml.includes('Gửi email'))
    assert.ok(emailOnlyHtml.includes('Sao chép email'))
    assert.equal(emailOnlyHtml.includes('Tham gia nhóm Zalo'), false)

    // Missing both hides the section cleanly.
    const emptyHtml = renderToStaticMarkup(React.createElement(SupportContact, { support: null }))
    assert.equal(emptyHtml, '')
  })

  it('parseDemoNotice validates optional support fields and rejects non-Zalo URLs', () => {
    const valid = parseDemoNotice({
      schemaVersion: 'demo-notice/1',
      contentMode: 'PUBLISHED',
      sourceCredit: { vi: 'Nguồn mẫu', en: 'Sample source' },
      support: { email: 'help@example.edu.vn', zaloUrl: 'https://zalo.me/g/abc123' },
    })
    assert.equal(valid?.support?.email, 'help@example.edu.vn')
    assert.equal(valid?.support?.zaloUrl, 'https://zalo.me/g/abc123')

    const badZalo = parseDemoNotice({
      schemaVersion: 'demo-notice/1',
      contentMode: 'PUBLISHED',
      sourceCredit: { vi: 'Nguồn mẫu', en: 'Sample source' },
      support: { email: 'help@example.edu.vn', zaloUrl: 'https://evil.example/phish' },
    })
    assert.equal(badZalo?.support?.email, 'help@example.edu.vn')
    assert.equal(badZalo?.support?.zaloUrl, null)
  })

  it('isGeoExportShortcut matches Ctrl+Alt+Shift+L and ignores repeats, typing inputs, and partial modifiers', () => {
    assert.equal(isGeoExportShortcut({ ctrlKey: true, altKey: true, shiftKey: true, key: 'L', code: 'KeyL', target: { tagName: 'DIV' } }), true)
    assert.equal(isGeoExportShortcut({ ctrlKey: true, altKey: true, shiftKey: true, repeat: true, key: 'L', code: 'KeyL', target: { tagName: 'DIV' } }), false)
    assert.equal(isGeoExportShortcut({ ctrlKey: true, altKey: true, shiftKey: true, key: 'L', code: 'KeyL', target: { tagName: 'INPUT' } }), false)
    assert.equal(isGeoExportShortcut({ ctrlKey: true, altKey: true, shiftKey: true, key: 'L', code: 'KeyL', target: { tagName: 'TEXTAREA' } }), false)
    assert.equal(isGeoExportShortcut({ ctrlKey: true, altKey: true, shiftKey: true, key: 'L', code: 'KeyL', target: { tagName: 'DIV', isContentEditable: true } }), false)
    assert.equal(isGeoExportShortcut({ ctrlKey: true, altKey: false, shiftKey: true, key: 'L', code: 'KeyL', target: { tagName: 'DIV' } }), false)
    assert.equal(isGeoExportShortcut({ ctrlKey: true, altKey: true, shiftKey: true, metaKey: true, key: 'L', code: 'KeyL', target: { tagName: 'DIV' } }), false)
  })
})
