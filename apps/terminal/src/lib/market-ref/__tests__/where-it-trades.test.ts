// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pair without an exchange. BTC is a share of a fund at a stock broker, so
 * asking the wrong one is not an error that anybody would see: it is a price.
 */
import { describe, expect, test } from 'bun:test'

import { pairAt, surelyA } from '../where-it-trades'
import type { MarketOption } from '@/hooks/use-available-markets'

const venue = (
  value: string,
  assetClass: string,
  desktopOnly = false,
): MarketOption => ({
  value,
  label: value,
  assetClasses: [assetClass] as MarketOption['assetClasses'],
  desktopOnly,
  credentialedMarketData: false,
})
const markets = [
  venue('coinbase', 'crypto-spot', true),
  venue('alpaca', 'stocks'),
  venue('okx', 'crypto-spot'),
  venue('kraken', 'crypto-spot'),
  venue('bybit-futures', 'crypto-perp'),
  venue('jupiter', 'dex'),
  venue('polymarket', 'prediction'),
]
const at = (pair: string, ...inUse: Array<string | null>) =>
  pairAt(pair, { markets, inUse })

describe('where a pair is read', () => {
  test('a coin goes to an exchange for coins, whatever is on screen', () => {
    for (const near of ['alpaca', 'jupiter', 'polymarket', null])
      expect(at('BTC-USDT', near)).toEqual({ pair: 'BTC-USDT', market: 'okx' })
  })

  test('the exchange in use comes first when it has things of that kind', () => {
    expect(at('ETH-USDT', 'kraken')?.market).toBe('kraken')
    expect(at('ETH-USDT', 'alpaca', 'kraken')?.market).toBe('kraken')
  })

  test('a perpetual, a share and a bare coin', () => {
    expect(at('BTC-USDT-USDT', 'okx')?.market).toBe('bybit-futures')
    expect(at('AAPL', 'okx')).toEqual({ pair: 'AAPL', market: 'alpaca' })
    expect(at('BTC', 'alpaca')).toEqual({ pair: 'BTC-USDT', market: 'okx' })
    // Caterpillar, and a coin with a cat on it.
    expect(at('CAT', 'okx')?.market).toBe('alpaca')
  })

  test('an address or an outcome says nothing about its exchange', () => {
    for (const pair of [
      'So11111111111111111111111111111111111111112-USDC',
      'AOC-YES',
      'KXBTCD-26AUG15-T53',
    ])
      expect(at(pair, 'okx')).toBeNull()
  })

  test('nobody is asked when nobody has it', () => {
    const shares = markets.filter(({ value }) => value === 'alpaca')
    expect(
      pairAt('BTC-USDT', { markets: shares, inUse: ['alpaca'] }),
    ).toBeNull()
  })
})

test('what the letters alone can be', () => {
  const is = {
    BTC: 'spot',
    'SOL-USDC': 'spot',
    'ETH-USDT-USDT': 'perp',
    NVDA: 'stocks',
    SPY: 'stocks',
    // A coin and a fund, and one nobody has heard of.
    LIT: null,
    QWXZ: null,
  } as const
  for (const [letters, kind] of Object.entries(is))
    expect([letters, surelyA(letters)]).toEqual([letters, kind])
})
