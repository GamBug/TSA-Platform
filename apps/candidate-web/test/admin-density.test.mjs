import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

describe('admin table density', () => {
  let server, readStoredAdminDensity
  before(async () => {
    server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', server: { middlewareMode: true }, logLevel: 'silent' })
    ;({ readStoredAdminDensity } = await server.ssrLoadModule('/src/admin/admin-density.ts'))
  })
  after(() => server?.close())

  it('starts comfortable and keeps a stored compact choice', () => {
    assert.equal(readStoredAdminDensity(null), 'comfortable')
    assert.equal(readStoredAdminDensity({ getItem: () => null }), 'comfortable')
    assert.equal(readStoredAdminDensity({ getItem: () => 'something else' }), 'comfortable')
    assert.equal(readStoredAdminDensity({ getItem: (key) => (key === 'tsa_admin_density' ? 'compact' : null) }), 'compact')
  })

  it('falls back to comfortable when the browser refuses storage', () => {
    assert.equal(readStoredAdminDensity({ getItem: () => { throw new Error('denied') } }), 'comfortable')
  })
})
