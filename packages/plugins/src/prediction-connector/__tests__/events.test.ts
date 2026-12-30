// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The event projection's category taxonomy, and the two gaps under it.
 *
 * Both gaps were visible on a fresh browser profile. Polymarket publishes no
 * `category` at all, so the discovery board's category rail rendered a single
 * "All" row and the words "This venue does not tag its events by category" —
 * while gamma was returning six tags per event the whole time. And Kalshi
 * keeps open interest inside its own payload rather than on the ccxt market
 * row, so a stat the venue does publish never reached a card footer.
 *
 * The tag arrays below are copied verbatim from live browses of
 * `https://gamma-api.polymarket.com/events?limit=100&closed=false&active=true
 * &order=volume24hr&ascending=false` on 2026-08-18 and 2026-08-20, flattened
 * to labels the way ccxt's `parseEvent` flattens them. They are the reason the
 * walk is rule-first rather than tag-first: gamma lists 'Politics' before
 * 'Elections' on half the election book, and the first tag is 'fomc',
 * 'Bitcoin', 'putin' or 'UK' about as often as it is a category. The Kalshi
 * category strings are its own closed list, read off
 * `search/tags_by_categories` on 2026-08-20.
 */
import { describe, expect, it } from 'bun:test'

import { fetchPredictionEvents } from '../events'
import { OutcomeKeyMap } from '../outcome-keys'
import { OutcomeResolver } from '../outcomes'
import { kalshiPredictionVenue } from '../venues/kalshi'
import { polymarketPredictionVenue } from '../venues/polymarket'
import { fakeExchange, memoryStorage } from './fake-exchange'

function resolver(): OutcomeResolver {
  return new OutcomeResolver(
    polymarketPredictionVenue,
    new OutcomeKeyMap('polymarket', memoryStorage()),
  )
}

describe('event projection', () => {
  const eventWith = (extra: Record<string, unknown>) => ({
    id: 'e1',
    event: 'e1',
    title: 'Fed decision in September?',
    markets: [
      {
        id: '0xcond',
        market: 'FED:YES',
        outcomes: [{ outcome: 'FED:YES', outcomeId: '1', label: 'Yes' }],
        info: { question: 'Will the Fed cut?' },
      },
    ],
    ...extra,
  })

  it('derives the category from tags when the venue publishes none', async () => {
    const exchange = fakeExchange({
      fetchEvents: async () => [
        eventWith({ tags: ['fomc', 'Economic Policy', 'Politics'] }),
      ],
    })

    const response = await fetchPredictionEvents(
      exchange,
      { venue: polymarketPredictionVenue, resolver: resolver() },
      { query: 'fed' },
    )

    expect(response.events[0]?.category).toBe('Economics')
  })

  it('keeps the venue category when there is one', async () => {
    // Kalshi publishes real categories; a derived guess must never overwrite
    // what a venue states about its own event.
    const exchange = fakeExchange({
      fetchEvents: async () => [
        eventWith({ category: 'Financials', tags: ['Crypto'] }),
      ],
    })

    const response = await fetchPredictionEvents(
      exchange,
      { venue: polymarketPredictionVenue, resolver: resolver() },
      { query: 'fed' },
    )

    expect(response.events[0]?.category).toBe('Financials')
  })

  it('leaves the key off entirely when nothing names a topic', async () => {
    const exchange = fakeExchange({
      fetchEvents: async () => [eventWith({ tags: ['Starmer', 'England'] })],
    })

    const response = await fetchPredictionEvents(
      exchange,
      { venue: polymarketPredictionVenue, resolver: resolver() },
      { query: 'uk' },
    )

    expect(response.events[0]).not.toHaveProperty('category')
  })

  it('sends the venue its own category word, not the canonical one', async () => {
    // The chip carries 'Geopolitics' because that is what the rail rendered.
    // Kalshi has never heard of it: its word is 'World', and a category that
    // resolves to no series makes ccxt throw rather than return an empty list.
    const scopes: Array<Record<string, unknown>> = []
    const exchange = fakeExchange({
      fetchEvents: async (params) => {
        scopes.push(params ?? {})
        return []
      },
    })

    await fetchPredictionEvents(
      exchange,
      { venue: kalshiPredictionVenue, resolver: resolver() },
      { category: 'Geopolitics', limit: 12 },
    )

    expect(scopes[0]).toEqual({ limit: 12, category: 'World' })
  })

  it('browses when the venue has no word for the category', async () => {
    // Kalshi files esports under Sports, so there is nothing to scope to. The
    // cold-open browse runs instead and the caller filters what it loaded,
    // which beats an `ArgumentsRequired` throw from a scope that resolved to
    // no series.
    let browsed = 0
    const exchange = fakeExchange({
      fetchEvents: async () => {
        throw new Error('fetchEvents must not be reached')
      },
    })

    await fetchPredictionEvents(
      exchange,
      {
        venue: {
          ...kalshiPredictionVenue,
          browseEvents: async () => {
            browsed++
            return [eventWith({})]
          },
        },
        resolver: resolver(),
      },
      { category: 'Esports', limit: 12 },
    )

    expect(browsed).toBe(1)
  })

  it('takes an empty front page for no answer, and an empty search for one', async () => {
    const ctx = {
      venue: { ...polymarketPredictionVenue, browseEvents: async () => [] },
      resolver: resolver(),
    }
    const exchange = fakeExchange({ fetchEvents: async () => [] })

    await expect(fetchPredictionEvents(exchange, ctx, {})).rejects.toThrow(
      'polymarket GET what is busy: answered with no events',
    )
    const search = await fetchPredictionEvents(exchange, ctx, { query: 'zzz' })
    expect(search.events).toEqual([])
  })

  it('carries open interest off the venue payload onto the market', async () => {
    const exchange = fakeExchange({
      fetchEvents: async () => [
        {
          id: 'e2',
          event: 'e2',
          title: 'CPI above 3.0% in August',
          markets: [
            {
              id: 'KXCPI-26AUG',
              market: 'KXCPI:YES',
              outcomes: [],
              info: { title: 'CPI above 3.0%?', openInterest: 41_208 },
            },
          ],
        },
      ],
    })

    const response = await fetchPredictionEvents(
      exchange,
      { venue: polymarketPredictionVenue, resolver: resolver() },
      { query: 'cpi' },
    )

    expect(response.events[0]?.markets[0]?.openInterest).toBe(41_208)
  })

  it('says when only one answer can win, in either venue own words', async () => {
    // What tells "who wins the election" from "what price will Bitcoin hit".
    // The sum of the prices is only worth reading on the first, and a trader
    // told to sell the second for its 2331% would be selling twenty winners.
    const read = async (info: Record<string, unknown>) => {
      const response = await fetchPredictionEvents(
        fakeExchange({ fetchEvents: async () => [eventWith({ info })] }),
        { venue: polymarketPredictionVenue, resolver: resolver() },
        { query: 'fed' },
      )
      return response.events[0]?.exclusive
    }

    expect(await read({ negRisk: true })).toBe(true)
    expect(await read({ mutually_exclusive: true })).toBe(true)
    expect(await read({ negRisk: false })).toBeUndefined()
    expect(await read({ mutually_exclusive: false })).toBeUndefined()
    expect(await read({})).toBeUndefined()
  })

  it('says how far a market moved today only while it trades', async () => {
    // Read off "What price will Bitcoin hit in 2026?" on 2026-12-25: levels
    // reached months ago still carried the move of their last day.
    const read = async (state: Record<string, unknown>) => {
      const response = await fetchPredictionEvents(
        fakeExchange({
          fetchEvents: async () => [
            eventWith({
              markets: [
                {
                  id: 'M',
                  ...state,
                  outcomes: [
                    { outcome: 'M:YES', label: 'Yes', price: 1 },
                    { outcome: 'M:NO', label: 'No', price: 0 },
                  ],
                  info: { oneDayPriceChange: -0.165 },
                },
              ],
            }),
          ],
        }),
        { venue: polymarketPredictionVenue, resolver: resolver() },
        { query: 'fed' },
      )
      return response.events[0]?.markets[0]?.outcomes[0]?.change24h
    }

    expect(await read({ active: true })).toBe(-0.165)
    expect(await read({ closed: true })).toBeUndefined()
    expect(await read({ resolved: true })).toBeUndefined()
  })

  it('leaves out the spare answers Polymarket keeps for later', async () => {
    // Read off "UEFA Champions League: 2027 Champion" on 2026-12-24: the
    // spares are quoted 0 to 1, so they read as 50% and led the race.
    const answer = (name: string, info: Record<string, unknown>) => ({
      id: name,
      market: name,
      outcomes: [
        { outcome: `${name}:YES`, outcomeId: `${name}-1`, label: 'Yes' },
        { outcome: `${name}:NO`, outcomeId: `${name}-2`, label: 'No' },
      ],
      info: { groupItemTitle: name, ...info },
    })
    const names = async (markets: Array<Record<string, unknown>>) => {
      const response = await fetchPredictionEvents(
        fakeExchange({ fetchEvents: async () => [eventWith({ markets })] }),
        { venue: polymarketPredictionVenue, resolver: resolver() },
        { query: 'champions' },
      )
      return response.events[0]?.markets.map((market) => market.shortTitle)
    }

    expect(
      await names([
        answer('Barcelona', { active: true, closed: false }),
        // Knocked out: it traded, so it is history rather than a spare.
        answer('Slovan Bratislava', { active: false, closed: true }),
        answer('Other', { active: false, closed: false }),
        answer('Team H', { active: false, closed: false }),
      ]),
    ).toEqual(['Barcelona', 'Slovan Bratislava'])

    // An event whose every market is still to open keeps them.
    expect(
      await names([answer('12:00', { active: false, closed: false })]),
    ).toEqual(['12:00'])
  })
})
