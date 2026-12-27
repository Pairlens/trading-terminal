// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { CANDLES, DAYS } from '../days'
import { LEAD, forming, frameAt, lengthOf, secondOf, ticks } from '../clock'
import type { Day, DayId } from '../days'

const day = (id: DayId) => DAYS.find((one) => one.id === id) as Day
/** The frame in which a candle of this minute has just closed. */
const after = (id: DayId, time: string) =>
  frameAt(day(id), secondOf(day(id), time) + 0.999 / day(id).speed)

describe('the candles', () => {
  for (const { id, from, to, slots } of DAYS)
    test(`${id} has all it shows`, () => {
      const { start, minutes, candles } = CANDLES[id]
      expect(candles.length % 5).toBe(0)
      const step = minutes * 60_000
      const first = (Date.parse(from) - Date.parse(start)) / step - slots
      const last = (Date.parse(to) - Date.parse(start)) / step
      expect(Number.isInteger(first) && Number.isInteger(last)).toBe(true)
      expect(first).toBeGreaterThanOrEqual(0)
      expect(last).toBeLessThanOrEqual(candles.length / 5)
      for (let at = 0; at < candles.length; at += 5) {
        const [open, high, low, close] = candles.slice(at, at + 4)
        expect(high).toBeGreaterThanOrEqual(Math.max(open, close))
        expect(low).toBeLessThanOrEqual(Math.min(open, close))
      }
    })
})

// The captions are ours. What they claim has to be in the prices.
describe('what the captions say', () => {
  test('X: the post lifts Bitcoin, and it is lower at the correction', () => {
    expect(after('x', '2024-01-09T21:14Z').change).toBeGreaterThan(2.5)
    expect(after('x', '2024-01-09T21:26Z').change).toBeLessThan(-3)
  })

  test('Reddit: twice, then ten times, then less than half of that', () => {
    const top = after('reddit', '2021-01-29T04:00Z')
    expect(after('reddit', '2021-01-28T15:00Z').change).toBeGreaterThan(100)
    expect(top.high / (top.price / (1 + top.change / 100))).toBeGreaterThan(11)
    expect(top.change).toBeGreaterThan(900)
    const low = after('reddit', '2021-01-29T10:00Z').price
    expect(low / top.high).toBeLessThan(0.5)
  })

  test('YouTube: 8% at 14:17', () => {
    const { high, price, change } = after('youtube', '2025-08-22T14:17Z')
    const start = price / (1 + change / 100)
    expect((high / start - 1) * 100).toBeGreaterThan(8)
  })
})

describe('the replay', () => {
  for (const one of DAYS)
    test(`${one.id} moves without a jump and stays in its frame`, () => {
      const end = lengthOf(one)
      let before = frameAt(one, 0)
      const span = before.high - before.low
      expect(span).toBeGreaterThan(0)
      for (let clock = 0; clock <= end; clock += 1 / 240) {
        const now = frameAt(one, clock)
        expect(now.candles).toHaveLength(one.slots + 1)
        expect(now.price).toBeLessThanOrEqual(now.high)
        expect(now.price).toBeGreaterThanOrEqual(now.low)
        // The edges of the chart follow the price, and never leap.
        const room = now.high - now.low
        expect(Math.abs(now.high - before.high) / room).toBeLessThan(0.12)
        expect(Math.abs(now.low - before.low) / room).toBeLessThan(0.12)
        before = now
      }
    })

  test('it starts still and ends on the last candle', () => {
    for (const one of DAYS) {
      expect(frameAt(one, 0).change).toBe(0)
      expect(frameAt(one, LEAD).change).toBe(0)
      const over = frameAt(one, lengthOf(one) + 60)
      const last = CANDLES[one.id].candles
      const { start, minutes } = CANDLES[one.id]
      const at = (Date.parse(one.to) - Date.parse(start)) / (minutes * 60_000)
      expect(over.price).toBeCloseTo(last[(at - 1) * 5 + 3])
      expect(over.moment).toBe(one.moments.length - 1)
    }
  })

  test('an open candle goes through all four prices', () => {
    const whole = { open: 10, high: 16, low: 8, close: 14, volume: 40 }
    expect(forming(whole, 0)).toMatchObject({ close: 10, high: 10, low: 10 })
    expect(forming(whole, 0.5)).toMatchObject({ low: 8, volume: 20 })
    expect(forming(whole, 1)).toEqual(whole)
  })
})

test('the axis has a few round prices, and none below zero', () => {
  expect(ticks(44_700, 48_100)).toEqual([45_000, 46_000, 47_000, 48_000])
  expect(ticks(-0.004, 0.09).every((price) => price > 0)).toBe(true)
})
