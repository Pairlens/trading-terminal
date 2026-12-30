// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Kalshi through its connector: what there is to bet on, and everything around
 * an order. What an order looks like is in `kalshi-same-as-ccxt.test.ts`.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isPlatformRestrictedError } from '@pairlens/market-engine/errors'
import {
  createKalshiMarketConnectorPlugin,
  kalshiMarketConnectorManifest,
} from '../kalshi'
import {
  FED,
  HOLD,
  KALSHI_ACCOUNT,
  KALSHI_NEW_KEY,
  UP,
  fakeKalshi,
  kalshiNo,
} from '../../test-utils/fake-kalshi'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'
import type { PredictionEventsResponse } from '@pairlens/shared/instrument-types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const market = 'kalshi'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  {
    isWebPage = false,
    country = 'US',
    mode = 'live',
    keys = KALSHI_ACCOUNT,
  } = {},
) {
  const net = fakeKalshi(answers)
  const plugin = createKalshiMarketConnectorPlugin(
    kalshiMarketConnectorManifest,
    { network: { ...net.network, isWebPage } },
  )
  over.push(() => plugin.destroy?.())
  await plugin.initialize?.({ ...keys, credentialId: 'mine', mode, country })
  const about = (capability: CapabilityId, params: object, pair: string) => ({
    capability,
    params: { credentialId: 'mine', ...params },
    context: { pair, market, timeframe: '1m', mode: 'live' as const, country },
  })
  const ask = (capability: CapabilityId, params: object = {}, pair = HOLD) =>
    plugin.execute(about(capability, params, pair)) as Promise<any>
  return {
    ...net,
    plugin,
    about,
    ask,
    events: (query: object = {}) =>
      ask('market-data:events', query, '') as Promise<PredictionEventsResponse>,
    order: (order: object = {}) =>
      ask('trading:orders', {
        action: 'place',
        market,
        pair: HOLD,
        mode,
        side: 'buy',
        type: 'limit',
        size: '10',
        price: '0.4',
        tgtCcy: 'contracts',
        ...order,
      }),
  }
}

const refusal = (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error('it was not refused')
    },
    (error: Error) => error,
  )

const searched = (asked: Array<{ path: string; query: any }>) =>
  asked.flatMap(({ path, query }) => (/search/.test(path) ? [query] : []))

describe('the board', () => {
  it('has an event with its questions and what their answers cost', async () => {
    const { events } = await start()
    const { events: found, ...rest } = await events({ query: 'fed' })
    expect(rest).toMatchObject({ market })
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({
      id: FED,
      market,
      title: 'Fed decision in January?',
      category: 'Economics',
    })
    const [hold, hike] = found[0].markets
    expect([hold.shortTitle, hike.shortTitle]).toEqual(['Hold', 'Hike 25bps'])
    expect(hold).toMatchObject({
      id: HOLD,
      title: 'Will the Fed hold rates in January?',
      status: 'open',
    })
    expect(hold.outcomes).toEqual([
      expect.objectContaining({ pairKey: HOLD, label: 'Yes', price: 0.4 }),
      expect.objectContaining({
        pairKey: `${HOLD}-NO`,
        label: 'No',
        price: 0.6,
      }),
    ])
    expect(hold.outcomes[1]).toMatchObject({ bid: 0.59, ask: 0.61 })
  })

  it('asks for a category in the words of Kalshi', async () => {
    const { events, asked } = await start()
    await events({ category: 'economics' })
    expect(searched(asked)).toEqual([
      expect.objectContaining({ category: 'Economics' }),
    ])
  })

  it('shows what is busy where Kalshi has no such category', async () => {
    const { events, asked } = await start()
    await events({ category: 'no such thing at all' })
    await events({})
    const [exact, ...all] = searched(asked).map(({ category }) => category)
    expect(exact).toBe('no such thing at all')
    expect(new Set(all).size).toBeGreaterThan(10)
  })

  it('is broken when it is empty, and a search may well be', async () => {
    const { events } = await start({
      '/v1/search/series': { current_page: [], next_cursor: '' },
    })
    expect((await refusal(events())).message).toContain('no events')
    expect((await events({ query: 'nobody asks' })).events).toEqual([])
  })

  it('finds an event by its name, and by one of its answers', async () => {
    const { events } = await start({
      [`/events/${HOLD}-NO`]: () => kalshiNo(404, 'not_found', 'not found'),
      [`/markets/${HOLD}-NO`]: () => kalshiNo(404, 'not_found', 'not found'),
    })
    for (const eventId of [FED, `${HOLD}-NO`]) {
      const { events: found } = await events({ eventId })
      expect(found.map(({ id }) => id)).toEqual([FED])
      // Only one of its answers can come true.
      expect(found[0].exclusive).toBe(true)
    }
  })

  it('has no event for a name nobody knows', async () => {
    const nothing = () => kalshiNo(404, 'not_found', 'not found')
    const { events } = await start({
      '/events/KXNONE': nothing,
      '/markets/KXNONE': nothing,
      '/historical/markets': { markets: [], cursor: '' },
    })
    expect((await events({ eventId: 'KXNONE' })).events).toEqual([])
  })
})

describe('the crypto windows', () => {
  it('say what to beat, when they end and what they are settled on', async () => {
    const { events, asked } = await start()
    const { events: found } = await events({ preset: 'crypto-updown' })
    expect(found.map(({ upDown }) => upDown)).toEqual([
      expect.objectContaining({
        asset: 'BTC',
        spotPair: 'BTC-USD',
        horizon: '15m',
        settlementSource: 'CF Benchmarks RTI',
        referencePrice: 48_539.68,
        referenceExact: true,
        marketId: UP,
        up: expect.objectContaining({ pairKey: UP }),
        down: expect.objectContaining({ pairKey: `${UP}-NO` }),
      }),
    ])
    const { opensMs, closesMs } = found[0].upDown!
    expect(closesMs - opensMs).toBe(15 * 60_000)
    expect(asked.map(({ query }) => query['series_ticker'])).toEqual(
      ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE'].map((coin) => `KX${coin}15M`),
    )
  })

  it('are there while one coin does not answer, and an error when none does', async () => {
    const broken = () => kalshiNo(503, 'unavailable')
    const one = await start({
      '/events': ({ query }) =>
        query['series_ticker'] === 'KXETH15M'
          ? broken()
          : { events: [], cursor: '' },
    })
    expect((await one.events({ preset: 'crypto-updown' })).events).toEqual([])
    const all = await start({ '/events': broken })
    const said = await refusal(all.events({ preset: 'crypto-updown' }))
    expect(said.message).toContain('Kalshi')
  })
})

describe('a search', () => {
  it('has a row for each answer, with its name and its question', async () => {
    const { ask } = await start()
    const search = (params: object) =>
      ask('market-data:discovery:search', params, '')
    const { items, hasMore } = await search({ query: 'fed', limit: 3 })
    expect(items).toHaveLength(3)
    expect(hasMore).toBe(true)
    expect(items[1]).toMatchObject({
      id: `kalshi:${HOLD}-NO`,
      kind: 'prediction',
      symbol: `${HOLD}-NO`,
      name: 'Will the Fed hold rates in January? - No',
      quote: 'USD',
      eventId: FED,
      rank: 2,
    })
    expect(await search({ query: '  ' })).toMatchObject({ items: [] })
  })
})

describe('in a web page', () => {
  it('refuses before anything is asked, and says where it works', async () => {
    const { ask, asked } = await start({}, { isWebPage: true })
    for (const capability of [
      'market-data:events',
      'market-data:history',
      'trading:balances',
    ] as const) {
      const said = await refusal(ask(capability, { timeframe: '1h' }))
      expect(isPlatformRestrictedError(said)).toBe(true)
    }
    expect(asked).toEqual([])
  })
})

describe('a chart', () => {
  it('says which candles there are when it is asked for others', async () => {
    const { ask, asked } = await start()
    const said = await refusal(ask('market-data:history', { timeframe: '15m' }))
    expect(said.message).toBe('Kalshi has no candles of 15m. It has 1m, 1h, 1d')
    expect(asked).toEqual([])
  })
})

describe('an account', () => {
  it('has money in dollars, and its orders', async () => {
    const { ask } = await start()
    expect(await ask('trading:balances')).toEqual([
      expect.objectContaining({ currency: 'USD', available: '250' }),
    ])
    const { open } = await ask('trading:orders', { action: 'list' })
    expect(open).toEqual([
      expect.objectContaining({
        orderId: 'o-1',
        pair: HOLD,
        side: 'buy',
        price: '0.4',
        size: '10',
      }),
    ])
  })

  it('holds answers, each with its question and what was paid', async () => {
    const { ask } = await start({
      '/portfolio/positions': {
        market_positions: [
          {
            ticker: HOLD,
            position_fp: '-10.00',
            market_exposure_dollars: '4.0000',
          },
        ],
        cursor: '',
      },
    })
    expect(await ask('trading:positions')).toEqual({
      positions: [
        {
          pairKey: `${HOLD}-NO`,
          outcomeLabel: 'No',
          contracts: '10',
          side: 'long',
          marketTitle: 'Will the Fed hold rates in January?',
          avgPrice: '0.4',
          endMs: Date.parse('2099-12-31T00:00:00Z'),
        },
      ],
    })
  })

  // An empty list would read as "you hold nothing".
  it('that cannot be read is an error and no empty list', async () => {
    const { ask } = await start({
      '/portfolio/positions': () => kalshiNo(503, 'unavailable'),
    })
    expect((await refusal(ask('trading:positions'))).message).toContain(
      'Kalshi',
    )
  })

  it('is on another site on paper', async () => {
    const { ask, asked } = await start({}, { mode: 'paper' })
    await ask('trading:balances', { mode: 'paper' })
    expect(asked.map(({ host }) => host)).toEqual([
      'external-api-read.demo.kalshi.co',
    ])
  })
})

describe('a key', () => {
  it('may be of either kind', async () => {
    for (const keys of [KALSHI_ACCOUNT, KALSHI_NEW_KEY]) {
      const { ask, asked } = await start({}, { keys })
      expect(await ask('trading:balances')).toHaveLength(1)
      const [{ headers }] = asked
      expect(headers['kalshi-access-signature']).toBeTruthy()
      // The key itself stays here.
      expect(JSON.stringify(asked)).not.toContain('PRIVATE')
    }
  })

  it('that is none says what one looks like, and never leaves', async () => {
    const keys = { ...KALSHI_ACCOUNT, apiSecret: 'my-secret-phrase' }
    const { ask, order, asked } = await start({}, { keys })
    const said = await refusal(ask('trading:balances'))
    expect(said.message).toContain('BEGIN PRIVATE KEY')
    expect(said.message).not.toContain('my-secret-phrase')
    expect(await order()).toMatchObject({ success: false })
    expect(
      asked.filter(({ headers }) => 'kalshi-access-key' in headers),
    ).toEqual([])
  })

  it.each([
    ['NOT_FOUND', 'practice site and for real money are not the same'],
    ['INCORRECT_API_KEY_SIGNATURE', 'not the one of this key ID'],
  ])('that Kalshi refuses with %s says what to do', async (details, what) => {
    const { ask } = await start({
      '/portfolio/balance': () =>
        kalshiNo(401, 'authentication_error', 'no', details),
    })
    expect((await refusal(ask('trading:balances'))).message).toContain(what)
  })

  it('needs both of its halves', async () => {
    const { ask } = await start(
      {},
      { keys: { apiKey: 'only-the-id', apiSecret: '' } },
    )
    expect((await refusal(ask('trading:balances'))).message).toMatch(
      /account|credential/i,
    )
  })
})

describe('an order', () => {
  const TAKES = {
    '/portfolio/events/orders': {
      order_id: 'o-9',
      fill_count: '0.00',
      remaining_count: '10.00',
    },
  }

  it('comes back with its number', async () => {
    const { order } = await start(TAKES)
    expect(await order()).toMatchObject({ success: true, orderId: 'o-9' })
  })

  it.each([
    ['at the market', { type: 'market', price: undefined }, /limit/i],
    ['at 53 cents written as 53', { price: '53' }, /below 1/],
    ['for nothing', { size: '0' }, /size|contracts/i],
    [
      'that waits for a price',
      { trigger: { triggerPrice: '0.3', triggerType: 'sl' } },
      /trigger|stop/i,
    ],
    ['in money', { tgtCcy: 'quote_ccy' }, /contracts/i],
  ])('%s is refused before it leaves', async (_name, more, says) => {
    const { order, sent } = await start(TAKES)
    const { success, error } = await order(more)
    expect(success).toBe(false)
    expect(error).toMatch(says)
    expect(sent).toEqual([])
  })

  it('that is refused keeps the words of Kalshi', async () => {
    const { order } = await start({
      '/portfolio/events/orders': () =>
        kalshiNo(400, 'insufficient_balance', 'insufficient balance'),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('insufficient balance')
  })
})

describe('what it does not have', () => {
  it('is named', async () => {
    const { ask } = await start()
    const said = await refusal(ask('market-data:funding'))
    expect(said.message).toMatch(/kalshi/i)
  })
})
