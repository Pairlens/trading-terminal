// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { pricingVenue } from '../use-portfolio-value'

const VENUES = [
  { marketId: 'okx', assetClasses: ['crypto-spot'] },
  { marketId: 'binance', assetClasses: ['crypto-spot'] },
  { marketId: 'binance-futures', assetClasses: ['crypto-perp'] },
  { marketId: 'jupiter', assetClasses: ['dex'] },
  { marketId: 'alpaca', assetClasses: ['stocks'] },
]
/** Balances at these venues, the largest first. */
const at = (...markets: Array<string>) =>
  pricingVenue(
    markets.map((market) => ({ market })),
    VENUES,
  )

describe('where a portfolio is priced', () => {
  test('at the exchange with the largest balance', () => {
    expect(at('binance', 'okx')).toBe('binance')
  })

  test('a futures account on top is priced on its spot side', () => {
    expect(at('binance-futures', 'okx')).toBe('binance')
  })

  test('a wallet or a broker on top leaves it to the exchange below', () => {
    expect(at('jupiter', 'okx')).toBe('okx')
    expect(at('alpaca', 'binance')).toBe('binance')
  })

  test('on its own, a wallet is priced on its chain', () => {
    expect(at('jupiter')).toBe('jupiter')
    expect(at()).toBe('okx')
  })
})
