// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Binance through its two connectors, on one key. What an order looks like is
 * in `binance-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import {
  isGeoRestrictedError,
  isPlatformRestrictedError,
} from '@pairlens/market-engine/errors'
import {
  binanceFuturesMarketConnectorManifest,
  binanceMarketConnectorManifest,
  createBinanceFuturesMarketConnectorPlugin,
  createBinanceMarketConnectorPlugin,
} from '../binance'
import {
  BINANCE_ACCOUNT,
  BINANCE_PERP,
  BINANCE_SPOT,
  binanceNo,
  fakeBinance,
} from '../../test-utils/fake-binance'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { MarketsStorage } from '../kept-markets'
import type { CapabilityId } from '@pairlens/plugin-system/types'

const T = 1_798_568_159_183

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const VENUES = {
  binance: {
    create: createBinanceMarketConnectorPlugin,
    manifest: binanceMarketConnectorManifest,
    pair: 'BTC-USDT',
  },
  'binance-futures': {
    create: createBinanceFuturesMarketConnectorPlugin,
    manifest: binanceFuturesMarketConnectorManifest,
    pair: 'BTC-USDT-USDT',
  },
}

async function start(
  market: keyof typeof VENUES,
  answers: Record<string, ExchangeAnswer> = {},
  {
    country = 'ES',
    isWebPage = false,
    storage = { read: async () => null, write: async () => {} },
  }: { country?: string; isWebPage?: boolean; storage?: MarketsStorage } = {},
) {
  const net = fakeBinance(answers)
  const { create, manifest, pair } = VENUES[market]
  const plugin = create(manifest, {
    network: { ...net.network, isWebPage },
    storage,
  })
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({
      ...BINANCE_ACCOUNT,
      credentialId: mode,
      mode,
      country,
    })
  }
  const ask = (capability: CapabilityId, params: object = {}) =>
    plugin.execute({
      capability,
      params: { credentialId: 'live', ...params },
      context: { pair, market, timeframe: '1m', mode: 'live', country },
    }) as Promise<any>
  return {
    ...net,
    ask,
    order: (order: object) =>
      ask('trading:orders', {
        action: 'place',
        market,
        pair,
        mode: 'live',
        side: 'buy',
        type: 'limit',
        size: '3',
        price: '59000',
        tgtCcy: market === 'binance' ? 'base_ccy' : 'contracts',
        ...order,
      }),
  }
}

const money = {
  balances: [{ asset: 'USDT', free: '100.00', locked: '20.00' }],
}
const row = {
  symbol: 'BTCUSDT',
  orderId: 7,
  orderListId: -1,
  clientOrderId: 'mine',
  price: '59000.00',
  origQty: '3.00',
  executedQty: '0.00',
  cummulativeQuoteQty: '0.00',
  status: 'NEW',
  type: 'LIMIT',
  side: 'BUY',
  stopPrice: '0.00',
  time: T,
  updateTime: T,
}
const hosts = (asked: Array<{ host: string }>) => [
  ...new Set(asked.map(({ host }) => host)),
]

describe('where it goes', () => {
  it.each([
    ['ES', 'api.binance.com'],
    ['', 'api.binance.com'],
    ['US', 'api.binance.us'],
    ['us', 'api.binance.us'],
  ])('coins for somebody in "%s" are at %s', async (country, host) => {
    const { ask, asked, order } = await start(
      'binance',
      { '/api/v3/account': money },
      { country },
    )
    await ask('market-data:history', { timeframe: '1h' })
    await ask('trading:balances')
    await order({})
    expect(hosts(asked)).toEqual([host])
  })

  it.each(['ES', 'US'])('a paper order from "%s" does not', async (country) => {
    const { order, sent } = await start('binance', {}, { country })
    await order({ mode: 'paper', credentialId: 'paper' })
    expect(hosts(sent)).toEqual(['demo-api.binance.com'])
  })

  it('says where a key to practise with comes from', async () => {
    const { ask } = await start('binance', {
      '/api/v3/account': binanceNo(-2015, 'Invalid API-key, IP.', 401),
    })
    const said = (credentialId: string) =>
      ask('trading:balances', { credentialId }).catch(
        ({ message }: Error) => message,
      )
    expect(await said('live')).toEndWith('Invalid API-key, IP. (-2015)')
    expect(await said('paper')).toContain('demo.binance.com')
  })

  it('has no futures for somebody in the US, not even a price', async () => {
    const { ask, asked, order } = await start(
      'binance-futures',
      {},
      { country: 'US' },
    )
    for (const question of [
      () => ask('market-data:history', { timeframe: '1h' }),
      () => ask('market-data:funding', { action: 'funding-rates' }),
      () => ask('trading:balances'),
      () => order({}),
    ]) {
      const no = await question().catch((error: unknown) => error)
      expect(isGeoRestrictedError(no)).toBe(true)
    }
    expect(asked).toEqual([])
  })

  it('knows that Binance.US lists other coins', async () => {
    let kept: any = {
      list: [{ id: 'OLDUSDT', kind: 'spot', base: 'OLD', quote: 'USDT' }],
      at: Date.now(),
      from: 'https://api.binance.com',
    }
    const storage: MarketsStorage = {
      read: async () => kept,
      write: async (_, _kind, list) => {
        kept = list
      },
    }
    const { order } = await start('binance', {}, { country: 'US', storage })
    const { error } = await order({ pair: 'OLD-USDT' })
    expect(error).toContain('does not have OLD/USDT')
    expect(kept.from).toBe('https://api.binance.us')
    expect(kept.list.map(({ id }: { id: string }) => id)).toEqual(['BTCUSDT'])
  })
})

describe('in a web page', () => {
  it.each([
    ['binance', 'Binance'],
    ['binance-futures', 'Binance Futures'],
  ] as const)('%s has prices, and no accounts', async (market, name) => {
    const { ask, asked } = await start(market, {}, { isWebPage: true })
    await ask('market-data:history', { timeframe: '1h' })
    const before = asked.length
    expect(before).toBeGreaterThan(0)
    const no = await ask('trading:balances').catch((error) => error)
    expect(isPlatformRestrictedError(no)).toBe(true)
    expect(no.message).toStartWith(
      `${name} lets no web page into its accounts.`,
    )
    expect(asked).toHaveLength(before)
  })
})

describe('the orders of an account', () => {
  const pair = [
    { ...row, orderId: 8, orderListId: 5, type: 'LIMIT_MAKER', side: 'SELL' },
    {
      ...row,
      orderId: 9,
      orderListId: 5,
      type: 'STOP_LOSS',
      side: 'SELL',
      price: '0.00',
      stopPrice: '55000.00',
    },
  ]

  it('a target says that its stop goes with it', async () => {
    const { ask } = await start('binance', {
      '/api/v3/openOrders': [row, ...pair],
    })
    const { open } = await ask('trading:orders', { action: 'list' })
    const byId = Object.fromEntries(
      open.map((each: { orderId: string }) => [each.orderId, each]),
    )
    expect(byId['7'].pairedWithStop).toBeUndefined()
    expect(byId['7'].triggerOrder).toBeUndefined()
    expect(byId['8']).toMatchObject({ type: 'limit', pairedWithStop: true })
    expect(byId['9']).toMatchObject({
      triggerOrder: true,
      triggerPrice: '55000',
    })
    expect(byId['9'].pairedWithStop).toBeUndefined()
  })

  it('that are over are asked for where somebody traded', async () => {
    const eth = { ...BINANCE_SPOT, symbol: 'ETHUSDT', baseAsset: 'ETH' }
    const { ask, asked, order } = await start('binance', {
      '/api/v3/exchangeInfo': ({ query }) => ({
        symbols: query['symbolStatus'] === 'TRADING' ? [BINANCE_SPOT, eth] : [],
      }),
      '/api/v3/openOrders': [],
      '/api/v3/allOrders': ({ query }) => [
        { ...row, symbol: query['symbol'], status: 'FILLED' },
      ],
    })
    const past = () =>
      asked
        .filter(({ path }) => path === '/api/v3/allOrders')
        .map(({ query }) => query['symbol'])
    // Nobody traded here yet, so there is nothing to ask for.
    const list = { action: 'list' }
    expect(await ask('trading:orders', list)).toEqual({ open: [], history: [] })
    expect(past()).toEqual([])

    await order({})
    const { history } = await ask('trading:orders', list)
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({ pair: 'BTC-USDT', status: 'filled' })

    // Where it traded last, and where somebody has something to catch up on.
    const missed = await ask('trading:orders', {
      ...list,
      pairs: ['ETH-USDT', 'BTC-USDT', 'GONE-USDT'],
    })
    expect(past().sort()).toEqual(['BTCUSDT', 'BTCUSDT', 'ETHUSDT'])
    expect(missed.history).toHaveLength(2)
  })

  it('that cannot be read are not none', async () => {
    const { ask, order } = await start('binance', {
      '/api/v3/openOrders': [],
      '/api/v3/allOrders': () => binanceNo(-2015, 'Invalid API-key', 401),
    })
    await order({})
    const no = await ask('trading:orders', { action: 'list' }).catch(
      (error) => error,
    )
    expect(no.message).toContain('Invalid API-key')
  })
})

describe('open interest', () => {
  const eth = { ...BINANCE_PERP, symbol: 'ETHUSDT', baseAsset: 'ETH' }
  const answers: Record<string, ExchangeAnswer> = {
    '/fapi/v1/exchangeInfo': { symbols: [BINANCE_PERP, eth] },
    '/futures/data/openInterestHist': [
      { sumOpenInterest: '100', timestamp: 0 },
      { sumOpenInterest: '150', timestamp: 86_400_000 },
    ],
  }
  const question = {
    action: 'open-interest',
    pairs: ['BTC-USDT-USDT', 'ETH-USDT-USDT', 'GONE-USDT-USDT'],
    history: true,
  }

  it('is asked for contract by contract, and once', async () => {
    const { ask, asked } = await start('binance-futures', {
      ...answers,
      '/fapi/v1/openInterest': ({ query }) =>
        query['symbol'] === 'ETHUSDT'
          ? binanceNo(-1000, 'An unknown error occurred')
          : { openInterest: '150', time: T },
    })
    const [first, second] = await Promise.all([
      ask('market-data:funding', question),
      ask('market-data:funding', question),
    ])
    expect(first.entries).toEqual([
      {
        pair: 'BTC-USDT-USDT',
        base: 'BTC',
        amount: 150,
        contractSize: 1,
        ts: T,
        change24h: 0.5,
        hourly: [100, 150],
      },
    ])
    expect(second.entries).toEqual(first.entries)
    const times = asked.filter(({ path }) => path === '/fapi/v1/openInterest')
    expect(times).toHaveLength(2)
  })

  it('that nobody would tell is not zero', async () => {
    const { ask } = await start('binance-futures', {
      ...answers,
      '/fapi/v1/openInterest': () =>
        binanceNo(-1000, 'An unknown error occurred'),
    })
    const no = await ask('market-data:funding', question).catch(
      (error) => error,
    )
    expect(no.message).toContain('An unknown error occurred')
  })
})
