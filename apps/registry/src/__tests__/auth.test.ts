// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { authenticate, isWellFormedToken, resetAuthState } from '../auth'
import { resetRateLimiter } from '../rate-limit'
import { handleRequest } from '../router'

const realFetch = globalThis.fetch
let verifyCalls: Array<string> = []
let validTokens = new Set<string>()

function withToken(token?: string, ip = '203.0.113.7'): Request {
  const headers: Record<string, string> = { 'x-forwarded-for': ip }
  if (token !== undefined) headers.Authorization = `Bearer ${token}`
  return new Request('http://registry.local/api/plugins/x/module', {
    headers,
  })
}

/** A well-formed session token (better-auth id + base64 signature shape). */
function sessionToken(n: number): string {
  return `${String(n).padStart(32, 'a')}.c2lnbmF0dXJl${n}%2B=`
}

beforeEach(() => {
  resetAuthState()
  resetRateLimiter()
  verifyCalls = []
  validTokens = new Set()
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (!url.endsWith('/api/internal/verify-session')) {
      throw new Error(`unexpected fetch ${url}`)
    }
    const token = (JSON.parse(String(init?.body)) as { token: string }).token
    verifyCalls.push(token)
    return new Response(JSON.stringify({ valid: validTokens.has(token) }), {
      headers: { 'Content-Type': 'application/json' },
    })
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('token shape', () => {
  test('accepts signed and URL-encoded session tokens', () => {
    expect(isWellFormedToken('abcDEF0123456789abcDEF0123456789')).toBe(true)
    expect(isWellFormedToken(sessionToken(1))).toBe(true)
    expect(isWellFormedToken('id.sig+with/slash==')).toBe(true)
  })

  test('refuses junk and oversized tokens', () => {
    expect(isWellFormedToken('<script>')).toBe(false)
    expect(isWellFormedToken('a"b')).toBe(false)
    expect(isWellFormedToken('x'.repeat(513))).toBe(false)
  })

  test('a malformed token is refused without asking the App Server', async () => {
    expect(await authenticate(withToken('{"$ne":null}'))).toBe('unauthorized')
    expect(await authenticate(withToken('y'.repeat(600)))).toBe('unauthorized')
    expect(await authenticate(withToken())).toBe('unauthorized')
    expect(verifyCalls).toEqual([])
  })
})

describe('session verification', () => {
  test('verifies once, then answers from the cache', async () => {
    const token = sessionToken(7)
    validTokens.add(token)
    const t0 = 1_000_000
    expect(await authenticate(withToken(token), t0)).toBe('ok')
    expect(await authenticate(withToken(token), t0 + 30_000)).toBe('ok')
    expect(verifyCalls).toEqual([token])
  })

  test('an unknown token is refused', async () => {
    expect(await authenticate(withToken(sessionToken(8)))).toBe('unauthorized')
    expect(verifyCalls.length).toBe(1)
  })
})

describe('verification budget', () => {
  test('a token spray stops at the per-minute budget, then refills', async () => {
    const t0 = 2_000_000
    for (let i = 0; i < 60; i++) {
      expect(await authenticate(withToken(sessionToken(i)), t0)).toBe(
        'unauthorized',
      )
    }
    expect(verifyCalls.length).toBe(60)

    // Past the budget: no round trip, and not a 401 the terminal would read
    // as "sign in".
    expect(await authenticate(withToken(sessionToken(999)), t0 + 1)).toBe(
      'busy',
    )
    expect(verifyCalls.length).toBe(60)

    expect(await authenticate(withToken(sessionToken(999)), t0 + 60_000)).toBe(
      'unauthorized',
    )
    expect(verifyCalls.length).toBe(61)
  })

  test('the hourly budget holds a slow spray under the App Server limit', async () => {
    const t0 = 3_000_000
    let n = 0
    for (let minute = 0; minute < 20; minute++) {
      for (let i = 0; i < 60; i++) {
        await authenticate(withToken(sessionToken(n++)), t0 + minute * 60_000)
      }
    }
    expect(verifyCalls.length).toBe(1200)
    expect(
      await authenticate(withToken(sessionToken(n++)), t0 + 20 * 60_000),
    ).toBe('busy')
    expect(verifyCalls.length).toBe(1200)
  })

  test('a recently verified user keeps working while the budget is spent', async () => {
    const user = sessionToken(4242)
    validTokens.add(user)
    const t0 = 4_000_000
    expect(await authenticate(withToken(user), t0)).toBe('ok')

    // The cache entry expires after a minute; meanwhile a spray drains the
    // budget for the next window.
    const later = t0 + 61_000
    for (let i = 0; i < 60; i++) {
      await authenticate(withToken(sessionToken(i)), later)
    }
    expect(verifyCalls.length).toBe(61)

    expect(await authenticate(withToken(user), later + 1)).toBe('ok')
    expect(verifyCalls.length).toBe(61)

    // Half an hour after its last check, a token needs a fresh one.
    const muchLater = t0 + 31 * 60_000
    for (let i = 100; i < 160; i++) {
      await authenticate(withToken(sessionToken(i)), muchLater)
    }
    expect(await authenticate(withToken(user), muchLater + 1)).toBe('busy')
  })
})

describe('gated routes', () => {
  test('answer 503 with Retry-After once the budget is spent', async () => {
    // Spread over several client IPs, each under the per-IP limit, the way
    // a rotating attacker would send it.
    for (let i = 0; i < 60; i++) {
      const res = await handleRequest(
        withToken(sessionToken(i), `198.51.100.${i % 5}`),
      )
      expect(res.status).toBe(401)
    }
    const res = await handleRequest(withToken(sessionToken(60), '198.51.100.9'))
    expect(res.status).toBe(503)
    expect(res.headers.get('retry-after')).toBe('60')
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(verifyCalls.length).toBe(60)
  })
})
