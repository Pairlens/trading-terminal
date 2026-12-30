// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What search, contract sizes and the command line read from the lists. */
import { afterAll, describe, expect, it } from 'bun:test'
import * as shipped from '../..'
import {
  FUTURES_VENUES,
  SPOT_VENUES,
  futuresMarketsCacheKey,
  readCachedFuturesListings,
  readCachedVenueListings,
  spotMarketsCacheKey,
  writeKept,
} from '../market-lists'
import type { PluginManifest } from '@pairlens/plugin-system/types'

// Every test file shares the memory these lie in.
const KEYS = [
  ...['one', 'two', 'three'].map(spotMarketsCacheKey),
  futuresMarketsCacheKey('one'),
]
afterAll(async () => {
  for (const key of KEYS) await writeKept(key, null)
})

const BTC = { id: 'BTCUSDT', base: 'BTC', quote: 'USDT', active: true }

describe('the pairs an exchange lists', () => {
  it('have our name and its own, without those it has closed', async () => {
    await writeKept(spotMarketsCacheKey('one'), {
      savedAt: 1_000,
      markets: [BTC, { ...BTC, id: 'DEADUSDT', base: 'DEAD', active: false }],
    })
    expect(await readCachedVenueListings(['one'])).toEqual([
      {
        venue: 'one',
        savedAt: 1_000,
        listings: [
          {
            symbol: 'BTC-USDT',
            base: 'BTC',
            quote: 'USDT',
            marketId: 'BTCUSDT',
          },
        ],
      },
    ])
  })

  it('are missing where we do not know them, and not none', async () => {
    await writeKept(spotMarketsCacheKey('two'), { savedAt: 5, markets: [] })
    await writeKept(spotMarketsCacheKey('three'), 'something else')
    expect(await readCachedVenueListings(['two', 'three', 'four'])).toEqual([])
  })

  it('have three parts and a size when they are contracts', async () => {
    const perp = { ...BTC, id: 'XBTUSDTM', settle: 'USDT', contractSize: 0.001 }
    // Without what it is settled in it would be taken for a pair of coins.
    const spot = { ...BTC, id: 'NOT-A-PERP' }
    await writeKept(futuresMarketsCacheKey('one'), {
      savedAt: 1_000,
      markets: [perp, spot],
    })
    const [{ venue, listings }] = await readCachedFuturesListings([
      { exchangeId: 'one', marketId: 'one-futures' },
    ])
    expect(venue).toBe('one-futures')
    expect(listings).toEqual([
      {
        symbol: 'BTC-USDT-USDT',
        base: 'BTC',
        quote: 'USDT',
        settle: 'USDT',
        marketId: 'XBTUSDTM',
        contractSize: 0.001,
      },
    ])
    // OKX has one name for both, so they may never lie in the same place.
    expect(futuresMarketsCacheKey('okx')).not.toBe(spotMarketsCacheKey('okx'))
  })
})

describe('the exchanges whose lists are read', () => {
  /** What the manifests of a family call their markets. */
  const marketsOf = (family: string): Array<string> =>
    Object.values(shipped as Record<string, unknown>)
      .filter(
        (each): each is PluginManifest =>
          (each as PluginManifest | null)?.metadata?.family === family,
      )
      .flatMap(({ capabilities }) => capabilities)
      .filter(({ id }) => id === 'market-data:candles')
      .flatMap(({ markets }) => markets ?? [])
      .sort()

  it('are all that come with the app', () => {
    expect([...SPOT_VENUES].sort()).toEqual(marketsOf('cex-spot'))
    expect(FUTURES_VENUES.map(({ marketId }) => marketId).sort()).toEqual(
      marketsOf('cex-futures'),
    )
  })
})
