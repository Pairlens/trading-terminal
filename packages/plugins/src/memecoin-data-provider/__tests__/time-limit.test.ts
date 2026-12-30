// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A request that is never answered ends by itself.
 *
 * The desktop app has no time limit of its own, and three columns wait for the
 * same request. Without an end to it none of them asked again until a restart.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { isProviderThrottledError } from '@pairlens/market-engine/errors'
import { createRequestLimiter } from '@pairlens/market-engine/request-limiter'

import { createLimitedFetch } from '../rate-limiter'

const URL_HERE = 'https://datapi.jup.ag/v1/pools/gems'

let realFetch: typeof globalThis.fetch
let signals: Array<AbortSignal | null | undefined>

beforeEach(() => {
  realFetch = globalThis.fetch
  signals = []
})
afterEach(() => {
  globalThis.fetch = realFetch
})

function answering(reply: () => Response | Promise<Response>) {
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    signals.push(init?.signal)
    return reply()
  }) as typeof globalThis.fetch
}

function limited(timeLimitMs: number) {
  const limiter = createRequestLimiter({ capacity: 10, windowMs: 1_000 })
  return createLimitedFetch(limiter, 'Jupiter', timeLimitMs)
}

async function failureOf(read: Promise<unknown>): Promise<Error> {
  try {
    await read
  } catch (error) {
    return error as Error
  }
  throw new Error('the read was answered')
}

describe('the time limit on a read', () => {
  test('ends one that is never answered, and lets the next one through', async () => {
    let calls = 0
    answering(() =>
      ++calls === 1 ? new Promise<Response>(() => {}) : new Response('fresh'),
    )
    const read = limited(30)
    const error = await failureOf(read(URL_HERE))
    expect(error.message).toContain('did not answer')
    // Not a throttle: nothing told us to wait, so nothing holds the queue.
    expect(isProviderThrottledError(error)).toBe(false)
    expect(signals[0]?.aborted).toBe(true)
    expect(await (await read(URL_HERE)).text()).toBe('fresh')
  })

  test('ends one that stops halfway through its body', async () => {
    answering(
      () =>
        new Response(
          new ReadableStream({
            start(body) {
              body.enqueue(new TextEncoder().encode('{"recent":'))
            },
          }),
        ),
    )
    const error = await failureOf(limited(30)(URL_HERE))
    expect(error.message).toContain('did not answer')
  })

  test('hands over a whole answer as it came', async () => {
    answering(
      () =>
        new Response('{"a":1}', { status: 404, headers: { 'x-from': 'them' } }),
    )
    const res = await limited(1_000)(URL_HERE)
    expect([res.status, res.headers.get('x-from')]).toEqual([404, 'them'])
    expect(await res.json()).toEqual({ a: 1 })
    expect(signals[0]?.aborted).toBe(false)
  })
})
