// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, describe, expect, test } from 'bun:test'

import { setCredentialAliases } from '../credential-alias'
import { tradeElsewhere } from '../trade-elsewhere'
import type { MarketOption } from '@/hooks/use-available-markets'

const venue = (
  value: string,
  cls: MarketOption['assetClasses'][number],
  desktopOnly = false,
): MarketOption => ({
  value,
  label: value,
  assetClasses: [cls],
  desktopOnly,
  credentialedMarketData: false,
})

const MARKETS = [
  venue('okx', 'crypto-spot'),
  venue('binance', 'crypto-spot'),
  venue('bybit', 'crypto-spot'),
  venue('kucoin', 'crypto-spot', true),
  venue('okx-futures', 'crypto-perp'),
  venue('bybit-futures', 'crypto-perp'),
  venue('alpaca', 'stocks'),
  venue('ethereum', 'dex'),
  venue('solana', 'dex'),
]

const ids = (list: ReadonlyArray<MarketOption>) => list.map((m) => m.value)

afterEach(() => setCredentialAliases([]))

describe('where else a pair can be traded', () => {
  test('the exchanges with an account come first', () => {
    const found = tradeElsewhere('okx', MARKETS, [{ market: 'bybit' }], 'CL')
    expect(ids(found.withAccount)).toEqual(['bybit'])
    expect(ids(found.all)).toEqual(['bybit', 'binance'])
  })

  test('one this browser cannot reach is not a way on', () => {
    const found = tradeElsewhere('okx', MARKETS, [{ market: 'kucoin' }], 'CL')
    expect(found.withAccount).toEqual([])
    expect(ids(found.all)).not.toContain('kucoin')
  })

  test('a spot key opens its perps too', () => {
    setCredentialAliases([['bybit-futures', 'bybit']])
    const found = tradeElsewhere(
      'okx-futures',
      MARKETS,
      [{ market: 'bybit' }],
      'CL',
    )
    expect(ids(found.withAccount)).toEqual(['bybit-futures'])
  })

  test('one that is closed where they live is not a way on either', () => {
    const inSpain = tradeElsewhere('okx', MARKETS, [], 'ES')
    expect(ids(inSpain.all)).toEqual(['bybit'])
    expect(tradeElsewhere('okx-futures', MARKETS, [], 'ES').all).toEqual([])
  })

  test('a token is on its chain, and one broker has nobody beside it', () => {
    expect(tradeElsewhere('ethereum', MARKETS, [], 'CL').all).toEqual([])
    expect(tradeElsewhere('alpaca', MARKETS, [], 'CL').all).toEqual([])
    expect(tradeElsewhere('unknown', MARKETS, [], 'CL').all).toEqual([])
  })
})
