// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'

const viaRust: Array<string> = []
let sent: Headers | null = null
let answer: () => Response = () => new Response('{}')

// Installed before ../http resolves its dynamic import, so restFetch picks this
// up as the Rust-side transport.
beforeAll(() => {
  void mock.module('@tauri-apps/plugin-http', () => ({
    fetch: (input: string | URL | Request, init?: RequestInit) => {
      viaRust.push(String(input))
      sent = new Headers(init?.headers)
      return Promise.resolve(answer())
    },
  }))
})

const { restFetch } = await import('../http')

const g = globalThis as {
  window?: unknown
  fetch: typeof globalThis.fetch
}
const hadWindow = 'window' in g
const originalWindow = g.window
const originalFetch = g.fetch

afterEach(() => {
  if (hadWindow) g.window = originalWindow
  else delete g.window
  g.fetch = originalFetch
  viaRust.length = 0
  answer = () => new Response('{}')
})

function stubPlatformFetch() {
  const calls: Array<string> = []
  g.fetch = ((input: string | URL | Request) => {
    calls.push(String(input))
    return Promise.resolve(new Response('{}'))
  }) as unknown as typeof globalThis.fetch
  return calls
}

describe('restFetch', () => {
  it('uses the platform fetch in a browser', async () => {
    g.window = {}
    const calls = stubPlatformFetch()
    await restFetch('https://api.bitvavo.com/v2/BTC-EUR/candles')
    expect(calls).toEqual(['https://api.bitvavo.com/v2/BTC-EUR/candles'])
    expect(viaRust).toEqual([])
  })

  it('uses the platform fetch outside a document (CLI)', async () => {
    delete g.window
    const calls = stubPlatformFetch()
    await restFetch('https://api.bitvavo.com/v2/BTC-EUR/candles')
    expect(calls.length).toBe(1)
    expect(viaRust).toEqual([])
  })

  // In `tauri dev` the connectors emit Vite-proxy paths. Those MUST stay on the
  // webview fetch: the Rust client has no origin to resolve a relative path
  // against, and the proxy is what avoids CORS there in the first place.
  it('keeps relative proxy paths on the platform fetch even inside Tauri', async () => {
    g.window = { __TAURI_INTERNALS__: {} }
    const calls = stubPlatformFetch()
    await restFetch('/__okx-eu/api/v5/market/candles?instId=BTC-USDT')
    expect(calls).toEqual(['/__okx-eu/api/v5/market/candles?instId=BTC-USDT'])
    expect(viaRust).toEqual([])
  })

  // The whole point: a packaged desktop build emits absolute origins, and
  // several exchanges send no Access-Control-Allow-Origin, so these must not go
  // through the webview.
  it('routes absolute URLs through the Rust plugin inside Tauri', async () => {
    g.window = { __TAURI_INTERNALS__: {} }
    const calls = stubPlatformFetch()
    const res = await restFetch('https://eea.okx.com/api/v5/market/candles')
    expect(res.ok).toBe(true)
    expect(viaRust).toEqual(['https://eea.okx.com/api/v5/market/candles'])
    expect(calls).toEqual([])
  })

  it('accepts URL and Request inputs', async () => {
    g.window = { __TAURI_INTERNALS__: {} }
    stubPlatformFetch()
    await restFetch(new URL('https://api.kucoin.com/api/v1/market/candles'))
    expect(viaRust).toEqual(['https://api.kucoin.com/api/v1/market/candles'])
  })

  // Kalshi answers 403 to `Origin: tauri://localhost`, which the plugin adds
  // unless it is handed an empty one.
  it('asks the Rust plugin to send no Origin, and keeps the other headers', async () => {
    g.window = { __TAURI_INTERNALS__: {} }
    stubPlatformFetch()
    await restFetch('https://external-api.kalshi.com/trade-api/v2/events', {
      headers: { 'KALSHI-ACCESS-KEY': 'k' },
    })
    expect(sent?.get('Origin')).toBe('')
    expect(sent?.get('KALSHI-ACCESS-KEY')).toBe('k')

    await restFetch(
      new Request('https://external-api.kalshi.com/', {
        headers: { Accept: 'application/json' },
      }),
    )
    expect(sent?.get('Origin')).toBe('')
    expect(sent?.get('Accept')).toBe('application/json')
  })

  // Polymarket answers 406 to a page of more than 50 events otherwise, and the
  // Rust client neither asks for gzip nor unpacks it.
  it('asks for gzip in the desktop app and hands over the plain answer', async () => {
    g.window = { __TAURI_INTERNALS__: {} }
    stubPlatformFetch()
    const body = JSON.stringify([{ title: 'Will it?' }])
    answer = () => {
      const packed = new Response(Bun.gzipSync(body), {
        status: 203,
        headers: { 'Content-Encoding': 'gzip', 'X-Left': '9' },
      })
      Object.defineProperty(packed, 'url', { value: 'https://a.test/events' })
      return packed
    }
    const res = await restFetch('https://a.test/events')
    expect(sent?.get('Accept-Encoding')).toBe('gzip')
    expect(await res.text()).toBe(body)
    expect(res.status).toBe(203)
    expect(res.url).toBe('https://a.test/events')
    expect(res.headers.get('X-Left')).toBe('9')
    expect(res.headers.has('Content-Encoding')).toBe(false)
  })

  it('takes a plain answer as it is', async () => {
    g.window = { __TAURI_INTERNALS__: {} }
    stubPlatformFetch()
    expect(await (await restFetch('https://a.test/time')).text()).toBe('{}')
  })

  it('does not ask for gzip where an answer is written as it goes', async () => {
    g.window = { __TAURI_INTERNALS__: {} }
    stubPlatformFetch()
    await restFetch('https://a.test/responses', { method: 'POST', body: '{}' })
    expect(sent?.has('Accept-Encoding')).toBe(false)
  })

  it('has the plugin feature that honours the empty Origin', async () => {
    const manifest = await Bun.file(
      new URL('../../../../apps/desktop/src-tauri/Cargo.toml', import.meta.url),
    ).text()
    expect(manifest).toMatch(/^tauri-plugin-http = .*"unsafe-headers"/m)
  })
})
