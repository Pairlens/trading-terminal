// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { ALLOWED_METHODS, handleRequest } from '../router'

function req(method: string, path: string): Request {
  return new Request(`http://registry.local${path}`, { method })
}

describe('handleRequest methods', () => {
  // The registry has no write path. These used to fall through to the GET
  // handlers and answer 200, which read as a successful write in the logs.
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    test(`${method} is refused with 405 before routing`, async () => {
      for (const path of [
        '/api/plugins',
        '/api/plugins/pairlens-core',
        '/api/plugins/pairlens-core/versions',
        '/api/plugins/pairlens-core/module',
        '/static/modules/x.js',
        '/no-such-path',
      ]) {
        const res = await handleRequest(req(method, path))
        expect(res.status).toBe(405)
        expect(res.headers.get('allow')).toBe(ALLOWED_METHODS)
        expect(res.headers.get('access-control-allow-origin')).toBe('*')
        expect(await res.json()).toEqual({ error: 'Method not allowed' })
      }
    })
  }

  test('GET and HEAD still route', async () => {
    const get = await handleRequest(req('GET', '/health'))
    expect(get.status).toBe(200)
    expect(await get.json()).toMatchObject({ status: 'ok' })

    const head = await handleRequest(req('HEAD', '/health'))
    expect(head.status).toBe(200)

    const detail = await handleRequest(req('GET', '/api/plugins/pairlens-core'))
    expect(detail.status).toBe(200)

    const missing = await handleRequest(req('GET', '/no-such-path'))
    expect(missing.status).toBe(404)
  })

  test('OPTIONS preflight is unchanged', async () => {
    const res = await handleRequest(req('OPTIONS', '/api/plugins'))
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS')
  })
})
