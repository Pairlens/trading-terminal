// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { averageSale } from '../sales'

describe('averageSale', () => {
  test('ETH and WETH are the same money', () => {
    expect(
      averageSale([
        { price: 2, priceCurrency: 'ETH' },
        { price: 3, priceCurrency: 'WETH' },
      ]),
    ).toEqual({ price: 2.5, currency: 'ETH', count: 2 })
  })

  test('one sale in dollars does not move an average in ether', () => {
    expect(
      averageSale([
        { price: 2, priceCurrency: 'ETH' },
        { price: 5000, priceCurrency: 'USDC' },
        { price: 2.2, priceCurrency: 'WETH' },
      ])?.price,
    ).toBeCloseTo(2.1)
  })

  test('nothing sold has no average', () => {
    expect(averageSale([])).toBeNull()
  })
})
