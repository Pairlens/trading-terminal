// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Network + storage guard installed inside a worker BEFORE any untrusted code
 * is evaluated.
 *
 * Two callers, and they differ only in where the allowlist comes from: the
 * plugin sandbox takes it from the plugin's signed manifest and mutates it
 * after import, while the Python indicator worker pins a fixed list of the
 * package registries the runtime itself needs. Both run code the user did not
 * necessarily write.
 *
 * - `fetch`, `WebSocket`, `XMLHttpRequest`, `EventSource` are replaced with
 *   wrappers that enforce a host allowlist (the plugin manifest's signed
 *   `network.hosts`). The wrappers are defined non-configurable on both the
 *   global object and its prototype chain, so plugin code cannot delete them
 *   to recover the originals.
 * - Ambient storage and escape hatches are removed: `indexedDB` (blocks
 *   cross-plugin cache tampering), `caches`, `BroadcastChannel`, and nested
 *   `Worker` creation (a sub-worker would get fresh, unguarded globals).
 *
 * The allowlist is a mutable ref because the plugin sandbox needs it to be:
 * it installs the guard with an empty list (module top-level code gets zero
 * network), then sets the list from the module's own exported manifest after
 * import. A caller with a fixed list just passes a frozen one.
 */

export type MutableAllowlist = { hosts: ReadonlyArray<string> }

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'ws:', 'wss:'])

/** What the packaged app serves its own files with on macOS and Linux. On
 * Windows it is `http://tauri.localhost`. */
const APP_PROTOCOL = 'tauri:'

/**
 * Pure allowlist check — exact hostname or single leading `*.` wildcard. The
 * app's own files are the exception: they need the whole origin in the list,
 * which `workerOriginHost` puts there and no manifest can.
 */
export function isUrlAllowed(
  rawUrl: string,
  hosts: ReadonlyArray<string>,
  base?: string,
): boolean {
  let url: URL
  try {
    url = new URL(rawUrl, base)
  } catch {
    return false
  }
  if (url.protocol === APP_PROTOCOL) {
    return hosts.includes(`${APP_PROTOCOL}//${url.hostname}`)
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return false
  const hostname = url.hostname.toLowerCase()
  return hosts.some((pattern) => {
    const p = pattern.toLowerCase()
    if (p.startsWith('*.')) {
      const suffix = p.slice(1) // '.example.com'
      return hostname.endsWith(suffix) && hostname.length > suffix.length
    }
    return hostname === p
  })
}

/**
 * The hostname of a worker's OWN origin, ready to put in an allowlist.
 *
 * A worker spawned from a Blob — which is how both workers here ship, via
 * Vite's `?worker&inline` — has a location like
 * `blob:https://terminal.pairlens.finance/<uuid>`. `blob:` is not a special
 * scheme, so the parser treats everything after it as an opaque path and
 * `hostname` comes back as the EMPTY STRING; `origin` still carries the
 * creating document's origin, so that is what to read.
 *
 * Dev never shows this. Vite inlines only at build time, so a dev worker is
 * served from a real URL with a real hostname, and reading `location.hostname`
 * directly works right up until the production build, where it silently
 * allowlists nothing.
 *
 * In the desktop app on macOS and Linux that origin is `tauri://localhost`, and
 * the whole of it goes in the list. Up to 0.13.0 it did not get through, so no
 * Python ran there at all.
 */
export function workerOriginHost(location: {
  hostname: string
  origin: string
}): string {
  try {
    const { protocol, hostname } = new URL(location.origin)
    if (protocol === APP_PROTOCOL) return `${protocol}//${hostname}`
    return location.hostname || hostname
  } catch {
    // Opaque origins serialize to "null", which is not a parseable URL.
    return ''
  }
}

/**
 * `reason` names the list that refused, because the reader has to know which
 * one to go and change. A plugin author edits `network.hosts` in a manifest; a
 * Python indicator author has no manifest at all, and sending them looking for
 * one is worse than saying nothing.
 */
export class PluginNetworkDeniedError extends Error {
  constructor(
    url: string,
    reason = "not in the plugin's declared network.hosts allowlist",
  ) {
    super(`[sandbox] Network access to "${url}" denied: ${reason}`)
    this.name = 'PluginNetworkDeniedError'
  }
}

/**
 * Define `value` under `key` on the object and everywhere the property exists
 * on its prototype chain, non-configurable and non-writable, so it cannot be
 * deleted or reassigned to recover an original.
 */
function hardDefine(target: object, key: string, value: unknown): void {
  const seen: Array<object> = []
  let obj: object | null = target
  while (obj) {
    seen.push(obj)
    obj = Object.getPrototypeOf(obj) as object | null
  }
  for (const o of seen) {
    const isTarget = o === target
    if (!isTarget && !Object.prototype.hasOwnProperty.call(o, key)) continue
    try {
      Object.defineProperty(o, key, {
        value,
        configurable: false,
        writable: false,
        enumerable: true,
      })
    } catch {
      // Non-configurable already — nothing more we can do here.
    }
  }
}

/** Globals removed outright inside the sandbox. */
const BLOCKED_GLOBALS = [
  'indexedDB',
  'caches',
  'BroadcastChannel',
  'Worker',
  'SharedWorker',
  'WebTransport',
  'WebSocketStream',
  'importScripts',
] as const

export function installNetworkGuard(
  scope: typeof globalThis,
  allowlist: MutableAllowlist,
  /** Names the list that refused, for the error the author reads. */
  denyReason?: string,
): void {
  const deny = (url: string): never => {
    throw new PluginNetworkDeniedError(url, denyReason)
  }

  // ── fetch ─────────────────────────────────────────────────────────
  const realFetch = scope.fetch.bind(scope)
  const guardedFetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url
    if (!isUrlAllowed(url, allowlist.hosts)) {
      return Promise.reject(new PluginNetworkDeniedError(url, denyReason))
    }
    return realFetch(input, init)
  }
  hardDefine(scope, 'fetch', guardedFetch)

  // ── XMLHttpRequest ────────────────────────────────────────────────
  // Patch the REAL prototype method (not a subclass): subclassing leaves the
  // unguarded `open` reachable via Object.getPrototypeOf(x).__proto__.open.
  // Patching XMLHttpRequest.prototype.open non-configurably means every XHR —
  // however it is constructed — routes through the check, with no unguarded
  // `open` anywhere in the chain. `realOpen` lives only in this closure.
  const RealXhr = (scope as { XMLHttpRequest?: typeof XMLHttpRequest })
    .XMLHttpRequest
  if (RealXhr?.prototype?.open) {
    const realOpen = RealXhr.prototype.open
    const guardedOpen = function (
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      ...rest: Array<unknown>
    ): void {
      const raw = typeof url === 'string' ? url : url.href
      if (!isUrlAllowed(raw, allowlist.hosts)) deny(raw)
      ;(realOpen as (...a: Array<unknown>) => void).call(
        this,
        method,
        url,
        ...rest,
      )
    }
    hardDefine(RealXhr.prototype, 'open', guardedOpen)
  }

  // ── WebSocket / EventSource ───────────────────────────────────────
  // These take their URL in the constructor. A subclass would leave the
  // native constructor one `Object.getPrototypeOf(WebSocket)` away, so the
  // guard is a plain function that shares the native prototype instead, and
  // the prototype's own `constructor` is pinned to it. Every route back to
  // the native constructor (the global, `instance.constructor`, the
  // prototype's `constructor`, the function's own [[Prototype]]) now lands
  // on the guard. On desktop the CSP `connect-src` is a second, outer
  // boundary; on the hosted web terminal this guard is the only one.
  const guardUrlConstructor = (key: 'WebSocket' | 'EventSource'): void => {
    const Real = (scope as unknown as Record<string, unknown>)[key] as
      (new (...args: Array<unknown>) => object) | undefined
    if (typeof Real !== 'function') return
    const Guarded = function (
      this: unknown,
      url: string | URL,
      ...rest: Array<unknown>
    ): object {
      if (!new.target) {
        throw new TypeError(
          `Failed to construct '${key}': Please use the 'new' operator`,
        )
      }
      const raw = typeof url === 'string' ? url : String(url)
      if (!isUrlAllowed(raw, allowlist.hosts)) deny(raw)
      return Reflect.construct(Real, [url, ...rest], new.target) as object
    }
    for (const prop of Object.getOwnPropertyNames(Real)) {
      if (prop === 'prototype' || prop === 'length' || prop === 'name') {
        continue
      }
      const descriptor = Object.getOwnPropertyDescriptor(Real, prop)
      if (descriptor) Object.defineProperty(Guarded, prop, descriptor)
    }
    Object.defineProperty(Guarded, 'name', { value: key })
    Object.defineProperty(Guarded, 'prototype', {
      value: Real.prototype,
      writable: false,
      configurable: false,
      enumerable: false,
    })
    // Only the native prototype's OWN `constructor`: hardDefine walks the
    // chain and would rewrite EventTarget's and Object's as well.
    Object.defineProperty(Real.prototype, 'constructor', {
      value: Guarded,
      writable: false,
      configurable: false,
      enumerable: false,
    })
    hardDefine(scope, key, Guarded)
  }
  guardUrlConstructor('WebSocket')
  guardUrlConstructor('EventSource')

  // ── Remove ambient storage & escape hatches ───────────────────────
  for (const key of BLOCKED_GLOBALS) {
    if (key in scope) hardDefine(scope, key, undefined)
  }
  const nav = (scope as { navigator?: Navigator }).navigator
  if (nav) {
    if ('storage' in nav) hardDefine(nav, 'storage', undefined)
    if ('sendBeacon' in nav) hardDefine(nav, 'sendBeacon', undefined)
  }
}
