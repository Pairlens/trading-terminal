// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Rounding, for whoever wants it before the order. */
import { describe, expect, it } from 'bun:test'
import { fitPrice, fitSize } from '../fit'
import { market } from './pretend'

// Five figures and one decimal, as Hyperliquid has it for BTC.
const btc = market('BTC', {
  price: { decimals: 1, figures: 5 },
  size: { step: '0.00001' },
})
const lots = market('LOT', { contractSize: 0.01, size: { step: '1' } })

describe('a price', () => {
  it('goes to the nearest one the market takes, or the way it is told', () => {
    expect(fitPrice(btc, '61000')).toBe('61000')
    expect(fitPrice(btc, '61000.5')).toBe('61001')
    expect(fitPrice(btc, '61000.5', 'down')).toBe('61000')
    expect(fitPrice(btc, '61000.1', 'up')).toBe('61001')
    expect(fitPrice(btc, '123.456')).toBe('123.5')
  })

  it('that is none is left for the order to be refused with', () => {
    for (const text of ['', 'market', '1,5', '61 000']) {
      expect(fitPrice(btc, text)).toBe(text)
      expect(fitSize(btc, { coins: text })).toEqual({ coins: text })
    }
  })
})

describe('a size', () => {
  it('never gets bigger, in coins or in contracts', () => {
    expect(fitSize(btc, { coins: '0.123456789' })).toEqual({ coins: '0.12345' })
    expect(fitSize(btc, { contracts: '1' })).toEqual({ contracts: '1' })
    expect(fitSize(lots, { coins: '0.0599' })).toEqual({ coins: '0.05' })
    expect(fitSize(lots, { contracts: '5.99' })).toEqual({ contracts: '5' })
  })

  it('below the smallest step is nothing, which no order takes', () => {
    expect(fitSize(lots, { coins: '0.009' })).toEqual({ coins: '0' })
  })

  it('in money is up to the exchange', () => {
    expect(fitSize(lots, { money: '10.123' })).toEqual({ money: '10.123' })
  })
})
