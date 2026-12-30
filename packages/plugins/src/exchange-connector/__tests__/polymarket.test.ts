// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Polymarket through its connector: what there is to bet on, the wallets that
 * bet, and everything around an order. What an order looks like is in
 * `packages/exchange-connectors/src/__tests__/polymarket-orders.test.ts`.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isGeoRestrictedError } from '@pairlens/market-engine/errors'
import {
  createPolymarketMarketConnectorPlugin,
  polymarketMarketConnectorManifest,
} from '../polymarket'
import {
  ACCOUNT,
  FED_EVENT,
  HOLD,
  HOLD_ID,
  NOT_HOLD,
  UP,
  WALLET,
  WALLET_KEY,
  fakePolymarket,
  polymarketNo,
  polymarketWindow,
} from '../../test-utils/fake-polymarket'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { NamesStorage } from '../outcome-names'
import type { CapabilityId } from '@pairlens/plugin-system/types'
import type { PredictionEventsResponse } from '@pairlens/shared/instrument-types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const market = 'polymarket'

const memory = (kept: Record<string, string> = {}) => ({
  kept,
  getItem: (key: string) => kept[key] ?? null,
  setItem: (key: string, value: string) => void (kept[key] = value),
})

const OTHER_KEY = `0x${'22'.repeat(32)}`
const OTHER_ACCOUNT = '0x4a4c012a0da602ec81f816c5d498289315d4347d'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  {
    names = null,
    wallets = { mine: async () => WALLET_KEY },
    country = 'AR',
  }: {
    names?: NamesStorage | null
    wallets?: Record<string, () => Promise<string | null>>
    country?: string
  } = {},
) {
  const net = fakePolymarket(answers)
  const plugin = createPolymarketMarketConnectorPlugin(
    polymarketMarketConnectorManifest,
    { network: { ...net.network, isWebPage: true }, names },
  )
  over.push(() => plugin.destroy?.())
  const connect = (walletId: string, getPrivateKey: () => Promise<unknown>) =>
    plugin.initialize?.({ walletId, address: WALLET, getPrivateKey })
  for (const [id, key] of Object.entries(wallets)) await connect(id, key)
  const about = (capability: CapabilityId, params: object, pair: string) => ({
    capability,
    params: { walletId: 'mine', ...params },
    context: { pair, market, timeframe: '1m', mode: 'live' as const, country },
  })
  const ask = (capability: CapabilityId, params: object = {}, pair = HOLD) =>
    plugin.execute(about(capability, params, pair)) as Promise<any>
  return {
    ...net,
    plugin,
    about,
    ask,
    connect,
    events: (query: object = {}) =>
      ask('market-data:events', query, '') as Promise<PredictionEventsResponse>,
    order: (order: object = {}) =>
      ask('trading:orders', {
        action: 'place',
        market,
        pair: HOLD,
        mode: 'live',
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

const until = async (isSo: () => boolean) => {
  for (let i = 0; i < 200 && !isSo(); i++) await Bun.sleep(5)
  expect(isSo()).toBe(true)
}

const paths = (asked: Array<{ path: string }>) => asked.map(({ path }) => path)

describe('the board', () => {
  it('has an event with its questions, and words for keys', async () => {
    const { events } = await start()
    const { events: found } = await events({ query: 'fed' })
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({
      id: FED_EVENT.id,
      market,
      title: 'Fed decision in January?',
      // Only one of its answers can come true.
      exclusive: true,
    })
    const [hold, hike] = found[0].markets
    expect([hold.shortTitle, hike.shortTitle]).toEqual([
      'No change',
      'Increase',
    ])
    expect(hold.outcomes).toEqual([
      expect.objectContaining({ pairKey: HOLD, label: 'Yes', price: 0.4 }),
      expect.objectContaining({ pairKey: NOT_HOLD, label: 'No', price: 0.6 }),
    ])
    expect(hold.outcomes[1]).toMatchObject({ bid: 0.59, ask: 0.61 })
  })

  it('asks for all tags of a category, and shows an event once', async () => {
    const { events, asked } = await start()
    const { events: found } = await events({ category: 'geopolitics' })
    expect(found.map(({ id }) => id)).toEqual([FED_EVENT.id])
    const tags = asked.map(({ query }) => query['tag_slug'])
    expect(tags).toEqual(['geopolitics', 'world'])
  })

  it('is broken when it is empty, and a search may well be', async () => {
    const { events } = await start({
      '/events': [] as Array<object>,
      '/public-search': { events: [] },
    })
    expect((await refusal(events())).message).toContain('no events')
    expect((await events({ query: 'nobody asks' })).events).toEqual([])
  })

  it('finds an event by its number, and by one of its answers', async () => {
    const { events } = await start()
    for (const eventId of [FED_EVENT.id, NOT_HOLD]) {
      const { events: found } = await events({ eventId })
      expect(found.map(({ id }) => id)).toEqual([FED_EVENT.id])
    }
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
        horizon: 'hourly',
        referencePrice: 48_620.77,
        referenceExact: true,
        up: expect.objectContaining({ pairKey: UP }),
      }),
    ])
    const { opensMs, closesMs, settlementSource } = found[0].upDown!
    expect(closesMs - opensMs).toBe(3_600_000)
    expect(settlementSource).toContain('Chainlink')
    // Four coins, by the hour and by the day.
    expect(new Set(asked.map(({ query }) => query['series_slug'])).size).toBe(8)
  })

  it('go by the candle they began with until Polymarket says its price', async () => {
    const { events } = await start({
      '/events': ({ query }) =>
        query['series_slug'] === 'btc-up-or-down-hourly'
          ? [polymarketWindow(Date.now())]
          : [],
    })
    const { events: found } = await events({ preset: 'crypto-updown' })
    expect(found[0].upDown).toMatchObject({
      referenceBasis: 'candle-open',
      referenceExact: false,
      referenceTimeframe: '1h',
    })
    expect(found[0].upDown).not.toHaveProperty('referencePrice')
  })
})

describe('a key made of words', () => {
  const CHART = { timeframe: '1h' }
  const charted = (asked: Array<{ path: string; query: any }>) =>
    asked
      .filter(({ path }) => path === '/v2/prices-history')
      .map(({ query }) => query['token_id'])

  it('is known after its event was on screen', async () => {
    const { events, ask, asked } = await start()
    await events({})
    const before = asked.length
    await ask('market-data:history', CHART)
    expect(paths(asked.slice(before))).not.toContain('/public-search')
    expect(new Set(charted(asked))).toEqual(new Set([HOLD_ID]))
  })

  it('is searched for when this device has never seen it, and then kept', async () => {
    const names = memory()
    const nobody = () => polymarketNo(404, 'not found')
    const first = await start({ '/events': [] as Array<object> }, { names })
    await first.ask('market-data:history', CHART)
    expect(paths(first.asked)).toContain('/public-search')
    expect(JSON.stringify(names.kept)).toContain(HOLD_ID)

    const later = await start(
      { '/events': nobody, '/public-search': nobody },
      { names },
    )
    await later.ask('market-data:history', CHART)
    expect(new Set(charted(later.asked))).toEqual(new Set([HOLD_ID]))
  })

  it('that nobody lists says so', async () => {
    const { ask } = await start({
      '/events/slug/nobody-asked-this': () => polymarketNo(404, 'not found'),
      '/events': [] as Array<object>,
      '/public-search': { events: [] },
    })
    const said = await refusal(
      ask('market-data:history', CHART, 'NOBODY-ASKED-THIS-YES'),
    )
    expect(said.message).toMatch(/NOBODY-ASKED-THIS-YES|Polymarket/)
  })
})

describe('a chart', () => {
  it('says which candles there are when it is asked for others', async () => {
    const { ask, asked } = await start()
    const said = await refusal(ask('market-data:history', { timeframe: '15m' }))
    expect(said.message).toBe(
      'Polymarket has no candles of 15m. It has 1m, 5m, 1h, 1d',
    )
    expect(asked).toEqual([])
  })
})

describe('a wallet', () => {
  it('has money in USDC, and its orders', async () => {
    const { ask } = await start()
    expect(await ask('trading:balances')).toEqual([
      expect.objectContaining({ currency: 'USDC', available: '250' }),
    ])
    const { open } = await ask('trading:orders', { action: 'list' })
    expect(open).toEqual([
      expect.objectContaining({
        orderId: '0xa1',
        pair: HOLD,
        side: 'buy',
        price: '0.4',
        size: '10',
      }),
    ])
  })

  it('holds answers under the keys that are on the board', async () => {
    const { ask, asked } = await start({
      '/v2/positions': {
        data: [
          {
            token_id: HOLD_ID,
            current_size: 25,
            avg_price: 0.32,
            current_price: 0.4,
            current_value: 10,
            entry_cost_usdc: 8,
            unrealized_pnl: 2,
          },
        ],
        pagination: { next_cursor: null },
      },
    })
    const { positions } = await ask('trading:positions', {
      // The panel says it this way.
      walletId: undefined,
      credentialId: 'mine',
    })
    expect(positions).toEqual([
      expect.objectContaining({
        pairKey: HOLD,
        outcomeLabel: 'Yes',
        contracts: '25',
        avgPrice: '0.32',
        marketTitle: 'No change in Fed interest rates in January?',
      }),
    ])
    // They belong to its account there, and not to the wallet itself.
    const [{ query }] = asked.filter(({ path }) => path === '/v2/positions')
    expect(query['user']).toBe(ACCOUNT)
  })

  it('never lets its key out', async () => {
    const { ask, order, asked } = await start()
    await ask('trading:balances')
    await order()
    expect(JSON.stringify(asked)).not.toContain(WALLET_KEY.slice(2))
  })

  it('gets its own numbers and never those of another one', async () => {
    const { ask, order, asked } = await start(
      {
        '/public-profile': ({ query }) => ({
          proxyWallet: query['address'] === WALLET ? ACCOUNT : OTHER_ACCOUNT,
        }),
      },
      {
        wallets: { mine: async () => WALLET_KEY, other: async () => OTHER_KEY },
      },
    )
    const whose = async (params: object) => {
      const before = asked.length
      await ask('trading:positions', params)
      return asked.slice(before).find(({ path }) => path === '/v2/positions')!
        .query['user']
    }
    expect(await whose({ walletId: 'other' })).toBe(OTHER_ACCOUNT)
    expect(await whose({ walletId: 'mine' })).toBe(ACCOUNT)
    expect(await whose({ credentialId: 'mine', walletId: 'other' })).toBe(
      ACCOUNT,
    )
    const gone = await refusal(ask('trading:positions', { walletId: 'gone' }))
    expect(gone.message).toContain('not connected')
    expect(await order({ walletId: 'gone' })).toMatchObject({
      success: false,
      error: "Unknown wallet 'gone'",
    })
  })

  it('is unlocked once, and once more when it is handed over again', async () => {
    let times = 0
    const key = async () => {
      times++
      return WALLET_KEY
    }
    const { ask, connect } = await start({}, { wallets: { mine: key } })
    expect(times).toBe(0)
    for (let i = 0; i < 3; i++) await ask('trading:balances')
    expect(times).toBe(1)
    await connect('mine', key)
    await ask('trading:balances')
    expect(times).toBe(2)
  })

  it('that is locked says so, and works once it is open', async () => {
    let key: string | null = null
    const { ask, order } = await start(
      {},
      { wallets: { mine: async () => key } },
    )
    const said = 'This wallet is locked: unlock it to place or read orders'
    expect((await refusal(ask('trading:balances'))).message).toBe(said)
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('locked')
    key = WALLET_KEY
    expect(await ask('trading:balances')).toHaveLength(1)
  })

  it('whose vault is sealed keeps the words of the vault', async () => {
    const sealed = new Error('The vault is sealed')
    const { ask } = await start(
      {},
      {
        wallets: {
          mine: async () => {
            throw sealed
          },
        },
      },
    )
    expect(await refusal(ask('trading:balances'))).toBe(sealed)
  })
})

describe('a wallet that nobody has used at Polymarket', () => {
  const NOBODY: Record<string, ExchangeAnswer> = {
    '/public-profile': () => polymarketNo(404, 'profile not found'),
    '/deployed': { deployed: false },
  }

  // Every wallet of the terminal is asked, whatever it was connected for.
  it('has nothing, is not asked again right away, and opens nothing', async () => {
    const { ask, asked, sent } = await start(NOBODY)
    expect(await ask('trading:balances')).toEqual([])
    expect(await ask('trading:positions')).toEqual({ positions: [] })
    expect((await ask('trading:orders', { action: 'list' })).open).toEqual([])
    const profiles = paths(asked).filter((path) => path === '/public-profile')
    expect(profiles).toHaveLength(1)
    expect(sent).toEqual([])
    expect(paths(asked).some((path) => path.startsWith('/auth/'))).toBe(false)
  })

  it('says what to do when it places an order', async () => {
    const { order, sent } = await start(NOBODY)
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toMatch(/polymarket\.com/i)
    expect(sent).toEqual([])
  })

  it('has no feed to wait for', async () => {
    const { plugin, about } = await start(NOBODY)
    const heard: Array<any> = []
    const stop = plugin.subscribe!(
      about('trading:orders', {}, ''),
      (said: unknown) => heard.push(said),
    )
    over.push(stop)
    await until(() =>
      heard.some((said) => said?.type === 'feed' && said.state === 'none'),
    )
  })
})

describe('an order', () => {
  const TAKES: Record<string, ExchangeAnswer> = {
    '/order': { success: true, errorMsg: '', orderID: '0xb2', status: 'live' },
  }

  it('comes back with a number, and is told of while it waits', async () => {
    const { order, plugin, about, sockets } = await start(TAKES)
    const heard: Array<any> = []
    over.push(
      plugin.subscribe!(about('trading:orders', {}, ''), (said: unknown) =>
        heard.push(said),
      ),
    )
    await until(() => sockets.some(({ sent }) => sent.includes('PING')))
    const { success, orderId } = await order()
    expect(success).toBe(true)
    expect(orderId).toMatch(/^0x/)
    const user = sockets.find(({ url }) => url.endsWith('/ws/user'))!
    user.says({
      event_type: 'order',
      type: 'UPDATE',
      id: orderId,
      asset_id: HOLD_ID,
      side: 'BUY',
      status: 'MATCHED',
      original_size: '10',
      size_matched: '10',
      price: '0.4',
      order_type: 'GTC',
      created_at: '1798617600',
      timestamp: '1798617601000',
    })
    await until(() =>
      heard.some(
        (said) => said?.orderId === orderId && said.status === 'filled',
      ),
    )
    expect(heard.find((said) => said?.orderId === orderId).pair).toBe(HOLD)
  })

  it.each([
    ['at 53 cents written as 53', { price: '53' }, /below 1/],
    ['for nothing', { size: '0' }, /size|contracts/i],
    [
      'that waits for a price',
      { trigger: { triggerPrice: '0.3', triggerType: 'sl' } },
      /trigger|stop/i,
    ],
    ['on paper', { mode: 'paper' }, /paper|practi/i],
  ])('%s is refused before it leaves', async (_name, more, says) => {
    const { order, sent } = await start(TAKES)
    const { success, error } = await order(more)
    expect(success).toBe(false)
    expect(error).toMatch(says)
    expect(sent).toEqual([])
  })

  it('that is refused says why', async () => {
    const { order } = await start({
      '/order': () => polymarketNo(400, 'not enough balance / allowance'),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('not enough for this order')
  })

  it('opens nothing from the US, and still closes', async () => {
    const { order, sent } = await start(TAKES, { country: 'US' })
    expect(isGeoRestrictedError(await refusal(order()))).toBe(true)
    expect(sent).toEqual([])
    expect(await order({ side: 'sell' })).toMatchObject({ success: true })
  })
})
