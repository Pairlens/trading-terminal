// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '../../security/vault/__tests__/test-globals'

const storage = installBrowserGlobals()

const {
  OPENROUTER_CALLBACK_PATH,
  OPENROUTER_PENDING_KEY,
  OpenRouterSignInError,
  beginOpenRouterSignIn,
  clearPending,
  codeChallenge,
  exchangeOpenRouterCode,
  extractCode,
  openRouterStartingModel,
  randomToken,
  readPending,
  recordCallbackCode,
} = await import('../openrouter-oauth')

/**
 * The OpenRouter sign-in, end to end minus the network. What has to hold:
 * the verifier never leaves the device before the exchange, a callback that
 * does not carry OUR state stores nothing, and a code can only be tried once.
 */

const CALLBACK = 'https://terminal.pairlens.finance/connect/openrouter'

beforeEach(() => {
  storage.clear()
})

describe('PKCE', () => {
  test('the challenge is the RFC 7636 S256 of the verifier', async () => {
    // The worked example from RFC 7636, appendix B.
    expect(
      await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    ).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })

  test('tokens are url-safe and do not repeat', () => {
    const a = randomToken(48)
    const b = randomToken(48)
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/)
    // RFC 7636 wants a verifier of 43 to 128 characters.
    expect(a.length).toBeGreaterThanOrEqual(43)
    expect(a.length).toBeLessThanOrEqual(128)
  })
})

describe('beginOpenRouterSignIn', () => {
  test('browser: the consent URL carries the challenge and our callback, never the verifier', async () => {
    const { url, pending } = await beginOpenRouterSignIn({
      callbackUrl: CALLBACK,
    })
    const consent = new URL(url)
    expect(`${consent.origin}${consent.pathname}`).toBe(
      'https://openrouter.ai/auth',
    )
    expect(consent.searchParams.get('code_challenge')).toBe(
      await codeChallenge(pending.verifier),
    )
    expect(consent.searchParams.get('code_challenge_method')).toBe('S256')
    expect(consent.searchParams.get('state')).toBe(pending.state)
    expect(url).not.toContain(pending.verifier)

    const callback = new URL(consent.searchParams.get('callback_url') ?? '')
    expect(`${callback.origin}${callback.pathname}`).toBe(CALLBACK)
    // State rides in the callback as well: that copy is the one we control.
    expect(callback.searchParams.get('state')).toBe(pending.state)

    // And it is remembered for the tab that comes back.
    expect(readPending()).toEqual(pending)
  })

  test('desktop: no callback at all, so OpenRouter shows the code to paste', async () => {
    const { url } = await beginOpenRouterSignIn({})
    const consent = new URL(url)
    expect(consent.searchParams.has('callback_url')).toBe(false)
    // PKCE is mandatory in that mode.
    expect(consent.searchParams.get('code_challenge')).toBeTruthy()
  })

  test('the callback path is the route the terminal serves', () => {
    expect(OPENROUTER_CALLBACK_PATH).toBe('/connect/openrouter')
    // The router plugin needs the path as a literal in the route file, so the
    // two are pinned together here rather than shared by import.
    const route = readFileSync(
      resolve(import.meta.dir, '../../../routes/connect.openrouter.tsx'),
      'utf8',
    )
    expect(route).toContain(`createFileRoute('${OPENROUTER_CALLBACK_PATH}')`)
  })
})

describe('recordCallbackCode', () => {
  test('stores the code only for the state this browser started', async () => {
    const { pending } = await beginOpenRouterSignIn({ callbackUrl: CALLBACK })

    expect(recordCallbackCode('code-1', 'someone-elses-state')).toBe(false)
    expect(recordCallbackCode('code-1', null)).toBe(false)
    expect(readPending()?.code).toBeUndefined()

    expect(recordCallbackCode('code-1', pending.state)).toBe(true)
    expect(readPending()).toEqual({ ...pending, code: 'code-1' })
  })

  test('with no sign-in under way, a code is ignored', () => {
    expect(recordCallbackCode('code-1', 'any')).toBe(false)
    expect(storage.getItem(OPENROUTER_PENDING_KEY)).toBeNull()
  })
})

describe('the pending record', () => {
  test('expires with the code, ten minutes after it began', async () => {
    const started = 1_000_000
    await beginOpenRouterSignIn({ callbackUrl: CALLBACK, now: started })
    expect(readPending(started + 9 * 60_000)).not.toBeNull()
    expect(readPending(started + 11 * 60_000)).toBeNull()
    // And it is gone, not just hidden.
    expect(storage.getItem(OPENROUTER_PENDING_KEY)).toBeNull()
  })

  test('a record that is not ours is dropped', () => {
    storage.setItem(OPENROUTER_PENDING_KEY, JSON.stringify({ state: 1 }))
    expect(readPending()).toBeNull()
    expect(storage.getItem(OPENROUTER_PENDING_KEY)).toBeNull()

    storage.setItem(OPENROUTER_PENDING_KEY, '{not json')
    expect(readPending()).toBeNull()
  })

  test('clearPending removes it', async () => {
    await beginOpenRouterSignIn({})
    clearPending()
    expect(readPending()).toBeNull()
  })
})

describe('extractCode', () => {
  test('takes a bare code or a whole pasted callback URL', () => {
    expect(extractCode('  abc123  ')).toBe('abc123')
    expect(extractCode(`${CALLBACK}?code=abc123&state=s`)).toBe('abc123')
    expect(extractCode(`${CALLBACK}?state=s`)).toBe('')
    expect(extractCode('')).toBe('')
  })
})

describe('exchangeOpenRouterCode', () => {
  type Sent = { url: string; body: Record<string, unknown> }

  function answering(status: number, body: unknown, sent: Array<Sent> = []) {
    return ((input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({
        url: String(input),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      })
      return Promise.resolve(new Response(JSON.stringify(body), { status }))
    }) as typeof fetch
  }

  test('sends the code with its verifier and returns the key', async () => {
    const { pending } = await beginOpenRouterSignIn({ callbackUrl: CALLBACK })
    const sent: Array<Sent> = []
    const key = await exchangeOpenRouterCode(
      'code-1',
      pending.verifier,
      answering(200, { key: ' sk-or-v1-user ' }, sent),
    )
    expect(key).toBe('sk-or-v1-user')
    expect(sent).toEqual([
      {
        url: 'https://openrouter.ai/api/v1/auth/keys',
        body: {
          code: 'code-1',
          code_verifier: pending.verifier,
          code_challenge_method: 'S256',
        },
      },
    ])
  })

  test('the record is spent the moment an exchange is attempted', async () => {
    const { pending } = await beginOpenRouterSignIn({ callbackUrl: CALLBACK })
    await exchangeOpenRouterCode(
      'code-1',
      pending.verifier,
      answering(403, {}),
    ).catch(() => {})
    expect(readPending()).toBeNull()
  })

  test('403 is an expired or used code; other refusals are rejections', async () => {
    const expired = await exchangeOpenRouterCode(
      'c',
      'v',
      answering(403, {}),
    ).catch((err: unknown) => err)
    expect(expired).toBeInstanceOf(OpenRouterSignInError)
    expect((expired as InstanceType<typeof OpenRouterSignInError>).reason).toBe(
      'expired',
    )

    const rejected = await exchangeOpenRouterCode(
      'c',
      'v',
      answering(400, {}),
    ).catch((err: unknown) => err)
    expect(
      (rejected as InstanceType<typeof OpenRouterSignInError>).reason,
    ).toBe('rejected')
  })

  test('a 200 with no key in it is a rejection, not an empty key', async () => {
    const err = await exchangeOpenRouterCode(
      'c',
      'v',
      answering(200, { nope: true }),
    ).catch((e: unknown) => e)
    expect((err as InstanceType<typeof OpenRouterSignInError>).reason).toBe(
      'rejected',
    )
  })

  test('a request that never arrives is a network error', async () => {
    const offline = (() =>
      Promise.reject(
        new TypeError('Failed to fetch'),
      )) as unknown as typeof fetch
    const err = await exchangeOpenRouterCode('c', 'v', offline).catch(
      (e: unknown) => e,
    )
    expect((err as InstanceType<typeof OpenRouterSignInError>).reason).toBe(
      'network',
    )
  })
})

describe('openRouterStartingModel', () => {
  const answering = (status: number, body: unknown) =>
    (() =>
      Promise.resolve(
        new Response(JSON.stringify(body), { status }),
      )) as unknown as typeof fetch

  test('an account that never bought credit starts on the free models', async () => {
    let asked: { url: string; auth: string | null } | null = null
    const model = await openRouterStartingModel('sk-or-v1-new', ((
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      asked = {
        url: String(input),
        auth: new Headers(init?.headers).get('Authorization'),
      }
      return Promise.resolve(
        new Response(JSON.stringify({ data: { is_free_tier: true } })),
      )
    }) as typeof fetch)
    expect(model).toBe('openrouter/free')
    expect(asked as unknown).toEqual({
      url: 'https://openrouter.ai/api/v1/key',
      auth: 'Bearer sk-or-v1-new',
    })
  })

  test('a paying account and any doubt keep the default', async () => {
    const paying = answering(200, { data: { is_free_tier: false } })
    expect(await openRouterStartingModel('k', paying)).toBeNull()
    expect(await openRouterStartingModel('k', answering(200, {}))).toBeNull()
    expect(await openRouterStartingModel('k', answering(200, null))).toBeNull()
    expect(await openRouterStartingModel('k', answering(500, {}))).toBeNull()
    const offline = (() =>
      Promise.reject(
        new TypeError('Failed to fetch'),
      )) as unknown as typeof fetch
    expect(await openRouterStartingModel('k', offline)).toBeNull()
  })
})
