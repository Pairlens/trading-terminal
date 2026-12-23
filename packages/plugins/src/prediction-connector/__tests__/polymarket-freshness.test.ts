// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Odds that are as old as they look.
 *
 * Gamma marks its listings cacheable for five minutes and says nothing about
 * their age, so the browser and the CDN both answered a refresh with odds from
 * minutes ago. Pinned against ccxt's own class: the fix sits on the transport
 * every gamma call goes through, and a ccxt that routed around it would bring
 * the old odds back with every other test still green.
 */
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test'

import {
  browsePolymarketEvents,
  polymarketPredictionVenue,
} from '../venues/polymarket'
import { fakeExchange } from './fake-exchange'

const T0 = new Date('2026-12-23T14:00:00.000Z')

/** The addresses a browse asks for at each instant, on one exchange. */
async function browseAt(...times: Array<Date>): Promise<Array<URL>> {
  const requests: Array<URL> = []
  const Exchange = await polymarketPredictionVenue.loadExchangeClass()
  const exchange = new Exchange({ enableRateLimit: false })
  exchange.fetchImplementation = async (input) => {
    requests.push(new URL(String(input)))
    return Response.json([])
  }
  for (const time of times) {
    setSystemTime(time)
    await browsePolymarketEvents(exchange, 100)
  }
  return requests
}

describe('polymarket listings are fresh', () => {
  afterEach(() => {
    setSystemTime()
  })

  it('asks a new address on every refresh, so no cache can answer it', async () => {
    const [first, second] = await browseAt(T0, new Date(T0.getTime() + 60_000))
    expect(first.hostname).toBe('gamma-api.polymarket.com')
    expect(first.pathname).toBe('/events')
    expect(second.href).not.toBe(first.href)
  })

  it('shares one address inside a step, so the venue is not asked twice', async () => {
    const [first, second] = await browseAt(T0, new Date(T0.getTime() + 20_000))
    expect(second.href).toBe(first.href)
  })
})

describe('parsing a full board', () => {
  it('lets the page draw between events, and keeps their order', async () => {
    const realNow = performance.now
    let clock = 0
    performance.now = () => clock
    let frames = 0
    const timer = setInterval(() => frames++, 0)
    try {
      const events = await browsePolymarketEvents(
        fakeExchange({
          fetchRawEventsList: async () =>
            Array.from({ length: 20 }, (_, id) => ({ id })),
          parseEventToMarkets: () => {
            // Five milliseconds of parsing per event, without spending them.
            clock += 5
            return []
          },
          parseEvent: (raw) => raw,
          populateOutcomes: () => {},
        }),
        100,
      )
      expect(events.map((e) => e['id'])).toEqual(
        Array.from({ length: 20 }, (_, id) => id),
      )
      expect(frames).toBeGreaterThan(0)
    } finally {
      clearInterval(timer)
      performance.now = realNow
    }
  })
})
