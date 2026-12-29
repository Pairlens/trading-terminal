// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { nameLines } from '../line-names'
import type { LineSubject } from '../line-names'

const words = {
  perp: 'Perp',
  venueOf: (market: string) => market.toUpperCase(),
}
const spot = (pairKey: string, market = 'okx'): LineSubject => ({
  pairKey,
  market,
  perp: false,
})
const perp = (pairKey: string, market = 'okx-futures'): LineSubject => ({
  pairKey,
  market,
  perp: true,
})
const names = (...lines: Array<LineSubject>) => nameLines(lines, words)

describe('nameLines', () => {
  test('one word is enough while they all differ', () => {
    expect(names(spot('BTC-USDT'), spot('ETH-USDT'), spot('AAPL'))).toEqual([
      'BTC',
      'ETH',
      'AAPL',
    ])
  })

  test('a coin beside its perpetual', () => {
    expect(names(spot('BTC-USDT'), perp('BTC-USDT-USDT'))).toEqual([
      'BTC',
      'BTC Perp',
    ])
  })

  test('one coin in two currencies', () => {
    expect(names(spot('BTC-USDT'), spot('BTC-EUR'), spot('SOL-USDT'))).toEqual([
      'BTC-USDT',
      'BTC-EUR',
      'SOL',
    ])
  })

  test('one pair on two exchanges', () => {
    expect(names(spot('BTC-USDT'), spot('BTC-USDT', 'kraken'))).toEqual([
      'BTC OKX',
      'BTC KRAKEN',
    ])
  })

  test('what people call it wins over the key', () => {
    expect(
      names({ ...spot('So1111-USDC', 'jupiter'), label: 'SOL' }, spot('BTC')),
    ).toEqual(['SOL', 'BTC'])
  })

  test('two that nothing tells apart keep the longest name', () => {
    expect(names(spot('BTC-USDT'), spot('BTC-USDT'))).toEqual([
      'BTC-USDT OKX',
      'BTC-USDT OKX',
    ])
  })
})
