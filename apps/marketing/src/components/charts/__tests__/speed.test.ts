// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { DAYS, clock, inSeconds, roughly } from '../days'
import { BAR, barsIn, fill, finished, openOf, pathOf, timeAt } from '../replay'
import type { TickUpdate } from '@pairlens/fast-financial-charts'

const LONDON = DAYS[0]
const ticks = (length: number): Array<TickUpdate> =>
  Array.from({ length }, () => ({ seriesId: 'x', ts: 0, price: 0 }))

describe('the figures of the speed section', () => {
  test('seconds never get wider than four figures', () => {
    expect(inSeconds(0)).toBe('0.00')
    expect(inSeconds(347)).toBe('0.35')
    expect(inSeconds(9994)).toBe('9.99')
    expect(inSeconds(9996)).toBe('10.0')
    expect(inSeconds(12_430)).toBe('12.4')
    expect(inSeconds(99_960)).toBe('100')
  })
  test('trades in words, never more of them than there are digits for', () => {
    expect(DAYS.map(({ trades }) => roughly(trades))).toEqual([
      '796,000 trades',
      '8.3 million trades',
      '24 million trades',
      '136 million trades',
    ])
  })
  test('the clock on the exchange', () => {
    expect(clock(LONDON.opens)).toBe('08:00')
    expect(clock(LONDON.closes)).toBe('16:30')
    expect(clock(9 * 60 + 30.9)).toBe('09:30')
  })
})

describe('a trading day', () => {
  test('time only goes forward, from the open to the close', () => {
    let before = timeAt(0)
    expect(before).toBe(0)
    for (let i = 1; i <= 5000; i++) {
      const at = timeAt(i / 5000)
      expect(at).toBeGreaterThanOrEqual(before)
      before = at
    }
    expect(before).toBe(1)
  })

  // The page says "every trade", so every one of them has to be sent.
  test('sends every trade once, in order and before the bell', () => {
    const batch = ticks(2048)
    const path = pathOf(LONDON)
    const last = openOf(LONDON) + barsIn(LONDON) * BAR
    const candles = new Set<number>()
    let sent = 0
    let time = openOf(LONDON)
    let sound = true
    while (sent < LONDON.trades) {
      const count = fill(batch, LONDON, path, sent)
      for (const { ts, price } of batch.slice(0, count)) {
        // A tolerance for the last digit of a float, where two calls meet.
        if (ts < time - 1e-3 || ts >= last || !(price > 0)) sound = false
        time = ts
        candles.add(Math.floor(ts / BAR))
      }
      sent += count
    }
    expect(sent).toBe(LONDON.trades)
    expect(fill(batch, LONDON, path, sent)).toBe(0)
    expect(sound).toBe(true)
    expect(candles.size).toBe(barsIn(LONDON))
  })

  for (const day of DAYS)
    test(`ends with all its candles: ${day.name}`, () => {
      const bars = finished(day)
      expect(bars).toHaveLength(((day.closes - day.opens) * 60_000) / BAR)
      for (const { open, high, low, close } of bars) {
        expect(high).toBeGreaterThanOrEqual(Math.max(open, close))
        expect(low).toBeLessThanOrEqual(Math.min(open, close))
      }
    })
})
