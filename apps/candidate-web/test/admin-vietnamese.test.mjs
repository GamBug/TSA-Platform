import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

describe('admin Vietnamese mode', () => {
  let server, Pagination, AdminLangContext, useAdminLangValue
  before(async () => {
    server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', server: { middlewareMode: true }, logLevel: 'silent' })
    ;({ Pagination } = await server.ssrLoadModule('/src/admin/Pagination.tsx'))
    ;({ AdminLangContext, useAdminLangValue } = await server.ssrLoadModule('/src/admin/admin-i18n.ts'))
  })
  after(() => server?.close())

  it('names the pager in the chosen language', () => {
    const props = { page: 0, pageSize: 25, total: 200, onPage: () => {}, onPageSize: () => {} }
    assert.match(renderToStaticMarkup(React.createElement(Pagination, { ...props, lang: 'vi' })), /aria-label="Phân trang"[\s\S]*aria-label="Đến trang"/)
    assert.match(renderToStaticMarkup(React.createElement(Pagination, { ...props, lang: 'en' })), /aria-label="Pages"[\s\S]*aria-label="Go to page"/)
  })

  it('gives components deep in a panel the language their panel provides, English without one', () => {
    function Probe() { return React.createElement('span', null, useAdminLangValue()) }
    assert.equal(renderToStaticMarkup(React.createElement(Probe)), '<span>en</span>')
    assert.equal(renderToStaticMarkup(React.createElement(AdminLangContext.Provider, { value: 'vi' }, React.createElement(Probe))), '<span>vi</span>')
  })
})
