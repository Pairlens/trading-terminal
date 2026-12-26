// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The week a Legendary row carries, from a trimmed `coins/markets` row. */
import { describe, expect, test } from 'bun:test'

import { parseCoin } from '../coingecko-client'

const DOGE = {
  id: 'dogecoin',
  symbol: 'doge',
  name: 'Dogecoin',
  current_price: 0.123456,
  market_cap: 18_000_000_000,
  total_volume: 900_000_000,
  price_change_percentage_1h_in_currency: 0.2,
  price_change_percentage_24h_in_currency: -1.4,
  price_change_percentage_7d_in_currency: 6.1,
  high_24h: 0.13,
  low_24h: 0.12,
  ath_change_percentage: -83.1,
  sparkline_in_7d: {
    price: Array.from({ length: 168 }, (_, hour) => 0.1 + hour / 12_345),
  },
}

describe('parseCoin', () => {
  test('the week is thinned out and ends at the price of now', () => {
    const { history } = parseCoin(DOGE)!
    expect(history!.week).toHaveLength(85)
    expect(history!.week.at(-1)).toBe(DOGE.current_price)
    // Five digits: thirty of these are written to localStorage.
    for (const price of history!.week.slice(0, -1)) {
      expect(String(price).replace(/^0\.0*/, '').length).toBeLessThanOrEqual(5)
    }
  })

  test('the range of today and how far it is from its top', () => {
    const { history } = parseCoin(DOGE)!
    expect(history!.low24hUsd).toBe(0.12)
    expect(history!.high24hUsd).toBe(0.13)
    expect(history!.weekChangePercent).toBe(6.1)
    expect(history!.fromHighPercent).toBe(-83.1)
  })

  test('a row without any of it is still a row', () => {
    const { history } = parseCoin({ id: 'x', symbol: 'x' })!
    expect(history).toEqual({
      week: [],
      weekChangePercent: null,
      low24hUsd: null,
      high24hUsd: null,
      fromHighPercent: null,
    })
  })
})
