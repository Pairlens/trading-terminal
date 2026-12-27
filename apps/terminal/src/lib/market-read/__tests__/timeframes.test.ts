// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { agreement, readTimeframe, rsi } from '../timeframes'
import type { Candle } from '@pairlens/shared/types'

const candles = (close: (i: number) => number, count = 150): Array<Candle> =>
  Array.from({ length: count }, (_, i) => ({
    ts: i * 60_000,
    open: close(i - 1),
    high: Math.max(close(i), close(i - 1)),
    low: Math.min(close(i), close(i - 1)),
    close: close(i),
    volume: 1,
  }))

describe('readTimeframe', () => {
  it('says up, down or mixed', () => {
    expect(readTimeframe(candles((i) => 100 + i))?.trend).toBe('up')
    expect(readTimeframe(candles((i) => 400 - i))?.trend).toBe('down')
    // A long climb that has just broken: under the fast average, which is
    // still over the slow one.
    expect(
      readTimeframe(candles((i) => (i < 148 ? 100 + i : 225)))?.trend,
    ).toBe('mixed')
  })

  it('says nothing about a market too young to have the averages', () => {
    expect(readTimeframe(candles((i) => 100 + i, 40))).toBeNull()
  })
})

describe('rsi', () => {
  it('is the one the charts draw', () => {
    // Wilder's own example, closes as published.
    const closes = [
      44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08,
      45.89, 46.03, 45.61, 46.28, 46.28, 46.0,
    ]
    const at = (count: number) =>
      rsi(candles((i) => closes[Math.max(i, 0)], count))
    expect(at(15)).toBeCloseTo(70.46, 1)
    expect(at(16)).toBeCloseTo(66.25, 1)
  })

  it('stays in range when the price only goes one way, or nowhere', () => {
    expect(rsi(candles((i) => 100 + i))).toBe(100)
    expect(rsi(candles((i) => 400 - i))).toBe(0)
    expect(rsi(candles(() => 100))).toBe(50)
  })
})

describe('agreement', () => {
  it('counts the larger side and calls a tie a tie', () => {
    expect(agreement(['up', 'up', 'mixed', 'down'])).toEqual({
      side: 'up',
      count: 2,
    })
    expect(agreement(['down', 'mixed', 'mixed'])).toEqual({
      side: 'down',
      count: 1,
    })
    expect(agreement(['up', 'down', 'mixed'])).toEqual({
      side: 'mixed',
      count: 0,
    })
  })
})
