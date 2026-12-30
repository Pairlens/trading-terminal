// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The read budget, over a virtual clock.
 *
 * Nothing here touches the network: what is pinned is the SHAPE of the pacing,
 * because the bug it replaces was a limiter whose window could not express the
 * ceiling it was sized against (100 a minute is 6000 an hour against a ~600
 * budget, so it never engaged and the user met OpenSea's real limit instead).
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { resetAuth, resolveKey, setUserKey } from '../auth'
import {
  BURST_BUDGET,
  HOURLY_BUDGET,
  REFRESH_BUDGET,
  createOpenSeaBudget,
  isMissingKeyError,
  isProviderThrottledError,
  openSeaFetch,
} from '../http'

/**
 * A clock that only moves when something waits, so an hour of pacing costs a
 * test nothing and the delays are readable afterwards.
 */
function virtualClock() {
  let now = 0
  const waits: Array<number> = []
  return {
    waits,
    now: () => now,
    delay: async (ms: number) => {
      waits.push(ms)
      now += ms
    },
  }
}

/** Longer than the fuse, so that only the hour counts. */
const BURST_WINDOW_MS_AND_MORE = 6_000

const settle = () => new Promise((done) => setTimeout(done, 0))

describe('the read budget', () => {
  test('is sized under the hourly ceiling, not ten times over it', () => {
    expect(HOURLY_BUDGET).toBeLessThanOrEqual(600)
    expect(HOURLY_BUDGET).toBeGreaterThanOrEqual(400)
  })

  test('a cold board opens without being paced', async () => {
    const clock = virtualClock()
    const budget = createOpenSeaBudget(clock)
    for (let i = 0; i < BURST_BUDGET; i += 1) await budget.acquire()
    expect(clock.waits).toHaveLength(0)
    expect(clock.now()).toBe(0)
  })

  test('the read past the burst is spaced, not refused', async () => {
    const clock = virtualClock()
    const budget = createOpenSeaBudget(clock)
    for (let i = 0; i < BURST_BUDGET + 1; i += 1) await budget.acquire()
    expect(clock.waits).toHaveLength(1)
    // Only until the oldest read leaves the short window, never the hour.
    expect(clock.now()).toBeLessThan(60_000)
  })

  test('the first page of Discovery fits in one go, twice over', () => {
    // The ranking, the figures of fifteen rows, the featured collection with
    // its items, and a history for each of 24 cards.
    expect(BURST_BUDGET).toBeGreaterThanOrEqual(2 * 45)
  })

  test('says so when the hour is spent, instead of loading for an hour', async () => {
    const clock = virtualClock()
    const budget = createOpenSeaBudget(clock)
    for (let i = 0; i < HOURLY_BUDGET; i += 1) await budget.acquire()
    expect(clock.now()).toBeLessThan(600_000)

    const refusal = await budget.acquire().catch((err: unknown) => err)
    expect(isProviderThrottledError(refusal)).toBe(true)
    expect(clock.now()).toBeLessThan(600_000)
  })

  test('is there again an hour later', async () => {
    const clock = virtualClock()
    const budget = createOpenSeaBudget(clock)
    for (let i = 0; i < HOURLY_BUDGET; i += 1) await budget.acquire()
    await clock.delay(3_600_000)
    await budget.acquire()
    expect(clock.now()).toBeLessThan(3_600_000 + 600_000)
  })

  test('what is only brought up to date leaves room for what is opened', async () => {
    let now = 0
    const waiting: Array<() => void> = []
    const budget = createOpenSeaBudget({
      now: () => now,
      // Nobody gets through a wait here, so what waits is what is left over.
      delay: () => new Promise<void>((go) => waiting.push(go)),
    })
    let refreshed = 0
    for (let i = 0; i < HOURLY_BUDGET; i += 1) {
      now += BURST_WINDOW_MS_AND_MORE
      void budget.acquire(true).then(() => (refreshed += 1))
      await settle()
    }
    expect(refreshed).toBe(REFRESH_BUDGET)

    // Two hundred refreshes are standing in line now. A page is not behind them.
    await budget.acquire()
  })

  test('a 429 stops both windows, it does not merely slow one', async () => {
    const clock = virtualClock()
    const budget = createOpenSeaBudget(clock)
    budget.cooldown(30_000)
    await budget.acquire()
    expect(clock.now()).toBeGreaterThanOrEqual(30_000)
  })
})

/**
 * The other half of the budget story: a key that is simply gone.
 *
 * A 401 used to be terminal, because the only key there could be was one the
 * user had pasted. It is not any more, so the shape worth pinning is that the
 * recovery is bounded: exactly one replacement, never a loop against a venue
 * that is telling us no.
 */
describe('a key that comes back rejected', () => {
  const realFetch = globalThis.fetch

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: undefined,
      configurable: true,
      writable: true,
    })
    resetAuth()
  })

  afterEach(() => {
    globalThis.fetch = realFetch
    resetAuth()
  })

  test('is retired, replaced and the read is made again', async () => {
    const sent: Array<string> = []
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/keys')) {
        return new Response(JSON.stringify({ api_key: 'fresh' }), {
          status: 200,
        })
      }
      const key = new Headers(init?.headers).get('x-api-key') ?? ''
      sent.push(key)
      return key === 'fresh'
        ? new Response('{"ok":true}', { status: 200 })
        : new Response('unauthorized', { status: 401 })
    }) as typeof globalThis.fetch

    setUserKey('revoked')
    expect(await openSeaFetch<{ ok: boolean }>('revoked', '/anything')).toEqual(
      {
        ok: true,
      },
    )
    // The dead key once, its replacement once. No third attempt.
    expect(sent).toEqual(['revoked', 'fresh'])
  })

  test('a 403 is not a dead key, and does not spend a mint proving it', async () => {
    let mints = 0
    globalThis.fetch = (async (input: unknown) => {
      if (String(input).endsWith('/auth/keys')) {
        mints += 1
        return new Response(JSON.stringify({ api_key: 'fresh' }), {
          status: 200,
        })
      }
      return new Response('forbidden', { status: 403 })
    }) as typeof globalThis.fetch

    setUserKey('good-key')
    const failure = await openSeaFetch('good-key', '/anything').catch(
      (err: unknown) => err,
    )
    expect(isMissingKeyError(failure)).toBe(true)
    // OpenSea issues two keys a day per address. A geo block, a WAF rule and a
    // free-tier endpoint all answer 403, and a new key fixes none of them.
    expect(mints).toBe(0)
    expect(await resolveKey()).toBe('good-key')
  })

  test('refuses with the typed error when there is nothing to replace it with', async () => {
    let reads = 0
    globalThis.fetch = (async (input: unknown) => {
      if (String(input).endsWith('/auth/keys')) {
        return new Response('no', {
          status: 429,
          headers: { 'retry-after': '600' },
        })
      }
      reads += 1
      return new Response('unauthorized', { status: 401 })
    }) as typeof globalThis.fetch

    setUserKey('revoked')
    const failure = await openSeaFetch('revoked', '/anything').catch(
      (err: unknown) => err,
    )
    expect(isMissingKeyError(failure)).toBe(true)
    // The read is not repeated against a key nothing replaced.
    expect(reads).toBe(1)
  })
})

describe('one read that goes wrong', () => {
  const realFetch = globalThis.fetch
  const realSetTimeout = globalThis.setTimeout

  afterEach(() => {
    globalThis.fetch = realFetch
    globalThis.setTimeout = realSetTimeout
  })

  const answering = (answer: (url: string, init?: RequestInit) => unknown) => {
    globalThis.fetch = (async (input: unknown, init?: RequestInit) =>
      answer(String(input), init)) as typeof globalThis.fetch
  }

  test('a server error holds nobody else up', async () => {
    answering((url) =>
      url.endsWith('/broken')
        ? new Response('no', { status: 503, headers: { 'retry-after': '30' } })
        : new Response('{"ok":true}'),
    )
    const failure = await openSeaFetch('key', '/broken').catch(
      (err: unknown) => err,
    )
    expect(isProviderThrottledError(failure)).toBe(true)

    const asked = performance.now()
    await openSeaFetch('key', '/fine-after-broken')
    expect(performance.now() - asked).toBeLessThan(1_000)
  })

  test('one that never answers ends, and says it is worth another try', async () => {
    answering(
      (_url, init) =>
        new Promise((_, fail) => {
          init?.signal?.addEventListener('abort', () =>
            fail(new DOMException('aborted', 'AbortError')),
          )
        }),
    )
    // Fifteen seconds, without sitting through them.
    globalThis.setTimeout = ((run: () => void, ms?: number) =>
      realSetTimeout(run, ms === 15_000 ? 1 : ms)) as typeof setTimeout
    const failure = await openSeaFetch('key', '/hangs').catch(
      (err: unknown) => err,
    )
    expect(isProviderThrottledError(failure)).toBe(true)
  })

  test('an order is never given up on', async () => {
    let signal: unknown = 'not asked'
    answering((_url, init) => {
      signal = init?.signal
      return new Response('{"ok":true}')
    })
    await openSeaFetch('key', '/orders', { method: 'POST', body: {} })
    expect(signal).toBeUndefined()
  })

  test('a failure without a reason is still an error', async () => {
    answering(() => {
      throw new Error('something else entirely')
    })
    const failure = await openSeaFetch('key', '/odd').catch(
      (err: unknown) => err,
    )
    expect(failure).toBeInstanceOf(Error)
  })
})
