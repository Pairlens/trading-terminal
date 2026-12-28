// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  busiestContracts,
  changeSince,
  flowOf,
  fundingPerDay,
  isDear,
  leanOf,
  priceAt,
  whoPays,
} from '../perp'
import type { Candle } from '@pairlens/shared/types'

describe('flowOf', () => {
  test('price against open interest', () => {
    expect(flowOf(5, 3)).toBe('newLongs')
    expect(flowOf(5, -3)).toBe('shortsClose')
    expect(flowOf(-5, 3)).toBe('newShorts')
    expect(flowOf(-5, -3)).toBe('longsClose')
  })
  test('unknown is unknown', () => {
    expect(flowOf(5, null)).toBeNull()
  })
})

describe('funding', () => {
  test('is compared by the day, whatever the interval', () => {
    expect(fundingPerDay(0.0001, 8)).toBeCloseTo(0.0003)
    expect(fundingPerDay(0.0001, 1)).toBeCloseTo(0.0024)
  })
  test('one per cent a day is dear, for either side', () => {
    expect(isDear(0.012)).toBe(true)
    expect(isDear(-0.012)).toBe(true)
    expect(isDear(0.0003)).toBe(false)
  })
  test('who pays whom', () => {
    expect(whoPays(0.0001)).toBe('longs')
    expect(whoPays(-0.0001)).toBe('shorts')
    expect(whoPays(0)).toBe('nobody')
  })
  test('everyday rates can still be seen, and the bar has an end', () => {
    expect(leanOf(0.0003)).toBeGreaterThan(5)
    expect(leanOf(0.4)).toBe(100)
  })
})

describe('priceAt', () => {
  const candles = [
    { ts: 0, open: 10, close: 20 },
    { ts: 100, open: 20, close: 40 },
  ] as Array<Candle>

  test('between the open and the close of its bar', () => {
    expect(priceAt(candles, 100, 50)).toBe(15)
    expect(priceAt(candles, 100, 150)).toBe(30)
    expect(priceAt(candles, 100, 900)).toBe(40)
  })
  test('nothing before the first bar', () => {
    expect(priceAt(candles, 100, -1)).toBeNull()
    expect(changeSince(candles, 100, -1, 30)).toBeNull()
    expect(changeSince(candles, 100, 50, 30)).toBe(100)
  })
})

describe('busiestContracts', () => {
  const entry = (symbol: string, volume24h?: number) => ({
    symbol,
    price: 1,
    change24h: 1,
    ...(volume24h === undefined ? {} : { volume24h }),
  })

  test('one contract a coin, the one that is traded', () => {
    const found = busiestContracts([
      entry('BTC-USD-BTC', 2e6),
      entry('BTC-USDT-USDT', 9e6),
      entry('BTC-USDC-USDC', 1e6),
    ])
    expect([...found.keys()]).toEqual(['BTC'])
    expect(found.get('BTC')!.symbol).toBe('BTC-USDT-USDT')
  })
  test('leaves out what one order can move, and keeps who says nothing', () => {
    const found = busiestContracts([
      entry('DUST-USDT-USDT', 900),
      entry('SILENT-USDT-USDT'),
    ])
    expect([...found.keys()]).toEqual(['SILENT'])
  })
})
