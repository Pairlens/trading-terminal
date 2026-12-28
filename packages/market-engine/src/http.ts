// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * REST transport for connectors.
 *
 * A Tauri webview enforces CORS exactly like a browser — only the Rust side is
 * exempt. Several bundled exchanges send no `Access-Control-Allow-Origin` at
 * all (OKX EEA, Coinbase Advanced Trade, KuCoin, Bitfinex, MEXC, Gate, HTX), so
 * from a packaged desktop build their history/trading endpoints are unreachable
 * over webview `fetch`. `restFetch` routes those calls through
 * `@tauri-apps/plugin-http`, which performs the request in Rust.
 *
 * Only ABSOLUTE http(s) URLs are re-routed. In `tauri dev` the connectors emit
 * relative Vite-proxy paths (`/__okx-eu/...`) which must stay on webview fetch
 * so the dev server proxies them — the Rust client has no origin to resolve a
 * relative path against. See ./platform for how that choice is made.
 *
 * Reachable hosts are pinned by the `http:default` scope in the desktop app's
 * capabilities/default.json — this is not an open egress hole. The plugin
 * sandbox worker has no Tauri IPC at all, so sandboxed third-party plugins
 * cannot reach this path and remain bound by the document CSP.
 *
 * Requests through Rust carry no `Origin`. The plugin would add the app's own
 * (`tauri://localhost`), and Kalshi answers that with a 403 on every host. An
 * empty value is how the plugin is told to send none, and it only listens with
 * its `unsafe-headers` feature on (the desktop app's Cargo.toml).
 *
 * It asks for gzip and unpacks it here, which a browser does by itself and the
 * Rust client does not. Polymarket refuses a page of more than 50 events without
 * it (406), and the body crosses to the webview in pieces of a few kilobytes,
 * each a call of its own: 100 of its events are 12.6 MB in 3,000 pieces, and 1.1
 * MB packed. The plugin's own `gzip` feature unpacks on the Rust side, so all of
 * it would still have to cross.
 *
 * Connector REST modules consume it as a drop-in, keeping call sites unchanged:
 *   import { restFetch as fetch } from '@pairlens/market-engine/http'
 */

import { isTauriRuntime } from './platform'

type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

/** Resolved once and reused; null means the plugin is unavailable. */
let tauriFetch: Promise<FetchLike | null> | null = null

function loadTauriFetch(): Promise<FetchLike | null> {
  return import('@tauri-apps/plugin-http')
    .then((mod) => (mod.fetch as FetchLike | undefined) ?? null)
    .catch(() => null)
}

function isAbsoluteHttpUrl(input: string | URL | Request): boolean {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url
  return /^https?:\/\//i.test(url)
}

/** Reads only: an answer an AI writes as it goes is a POST, and stays as it is. */
function mayAskForGzip(
  input: string | URL | Request,
  init: RequestInit | undefined,
  headers: Headers,
): boolean {
  const method =
    init?.method ?? (input instanceof Request ? input.method : 'GET')
  return (
    method.toUpperCase() === 'GET' &&
    !headers.has('Accept-Encoding') &&
    // Safari has it since 16.4, so the webview of an older Mac may not.
    typeof DecompressionStream === 'function'
  )
}

/** The same answer with its body unpacked, as a browser would hand it over. */
function unpacked(response: Response): Response {
  const encoding = response.headers.get('Content-Encoding')
  if (!response.body || encoding?.trim().toLowerCase() !== 'gzip') {
    return response
  }
  const headers = new Headers(response.headers)
  headers.delete('Content-Encoding')
  headers.delete('Content-Length')
  const plain = new Response(
    response.body.pipeThrough(new DecompressionStream('gzip')),
    { status: response.status, statusText: response.statusText, headers },
  )
  Object.defineProperty(plain, 'url', { value: response.url })
  return plain
}

/**
 * `fetch` that goes through the Tauri HTTP plugin on desktop for absolute
 * URLs, and through the platform `fetch` everywhere else. Falls back to the
 * platform `fetch` if the plugin cannot be loaded, so a missing/denied plugin
 * degrades to today's behavior rather than failing the request outright.
 */
export const restFetch: FetchLike = async (input, init) => {
  if (!isTauriRuntime() || !isAbsoluteHttpUrl(input)) {
    return globalThis.fetch(input, init)
  }
  tauriFetch ??= loadTauriFetch()
  const viaRust = await tauriFetch
  if (!viaRust) return globalThis.fetch(input, init)
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined),
  )
  if (!headers.has('Origin')) headers.set('Origin', '')
  if (!mayAskForGzip(input, init, headers)) {
    return viaRust(input, { ...init, headers })
  }
  headers.set('Accept-Encoding', 'gzip')
  return unpacked(await viaRust(input, { ...init, headers }))
}
