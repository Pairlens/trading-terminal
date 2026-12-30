// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterAll, describe, expect, it } from 'bun:test'
import {
  defaultFuturesMarketsStorage,
  futuresMarketsCacheKey,
} from '@pairlens/plugins/ccxt-futures-connector/listings'
import { orderWorthUsd } from '../order-worth'
import type { OrderTerms } from '../order-worth'
import type { CachedFuturesMarkets } from '@pairlens/plugins/ccxt-futures-connector/listings'
import type { PluginManager } from '@pairlens/plugin-system/manager'

/** An exchange that knows these last prices and refuses any other pair. */
function exchange(prices: Record<string, number>): PluginManager {
  const execute = (_capability: string, { pair }: { pair: string }) =>
    pair in prices
      ? Promise.resolve([{ close: prices[pair] }])
      : Promise.reject(new Error(`no market ${pair}`))
  return { execute } as unknown as PluginManager
}

const worth = (
  prices: Record<string, number>,
  order: Partial<OrderTerms>,
  kind: 'spot' | 'futures' | 'stocks' | 'predictions' = 'spot',
) =>
  orderWorthUsd(
    exchange(prices),
    { market: 'kucoin-futures', kind },
    { pair: 'BTC-USDT', side: 'buy', type: 'market', size: '2', ...order },
  )

const storage = defaultFuturesMarketsStorage()
const table = futuresMarketsCacheKey('kucoin-futures')

// The tables are kept for the whole process, so the next file would read ours.
afterAll(() => storage.set(table, { savedAt: 0, markets: [] }))

describe('orderWorthUsd', () => {
  it('takes a buy limit at its price and the rest at the market', async () => {
    const prices = { 'BTC-USDT': 100 }
    const limit = { type: 'limit', price: '90' } as const
    expect(await worth(prices, limit)).toBe(180)
    expect(await worth(prices, { ...limit, side: 'sell' })).toBe(200)
    expect(await worth(prices, { ...limit, side: 'sell', price: '150' })).toBe(
      300,
    )
    expect(await worth(prices, {})).toBe(200)
  })

  it('turns other money into dollars, whichever way it is listed', async () => {
    const euros = { pair: 'btc/eur' }
    expect(await worth({ 'BTC-EUR': 100, 'EUR-USDC': 1.25 }, euros)).toBe(250)
    expect(await worth({ 'BTC-EUR': 100, 'USDT-EUR': 0.8 }, euros)).toBe(250)
    expect(
      await worth({ 'SOL-BTC': 0.01, 'BTC-USDT': 50_000 }, { pair: 'SOL-BTC' }),
    ).toBe(1000)
  })

  it('counts a futures contract as the coins in it', async () => {
    await storage.set(table, {
      savedAt: Date.now(),
      markets: [
        {
          id: 'DOGEUSDTM',
          symbol: 'DOGE/USDT:USDT',
          base: 'DOGE',
          quote: 'USDT',
          settle: 'USDT',
          contractSize: 1000,
        } as CachedFuturesMarkets['markets'][number],
      ],
    })
    const pair = 'DOGE-USDT-USDT'
    expect(await worth({ [pair]: 0.25 }, { pair }, 'futures')).toBe(500)
    // Not in the table: a guess of one coin would be a thousand times too low.
    const other = 'PEPE-USDT-USDT'
    expect(
      worth({ [other]: 0.25 }, { pair: other }, 'futures'),
    ).rejects.toThrow('how big a contract')
  })

  it('takes a prediction at a dollar at most, and a share in dollars', async () => {
    const pair = 'KXBTC-T1'
    const limit = { pair, type: 'limit', price: '0.4' } as const
    expect(await worth({}, limit, 'predictions')).toBe(0.8)
    expect(await worth({}, { pair }, 'predictions')).toBe(2)
    expect(await worth({ AAPL: 190 }, { pair: 'AAPL' }, 'stocks')).toBe(380)
  })

  it('refuses what it cannot price, and never calls it nothing', () => {
    expect(worth({}, {})).rejects.toThrow('gave no price')
    expect(worth({ 'BTC-USDT': 0 }, {})).rejects.toThrow('gave no price')
    expect(worth({ 'BTC-XYZ': 5 }, { pair: 'BTC-XYZ' })).rejects.toThrow(
      'no dollar price for XYZ',
    )
  })
})
