// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { firstAtOrAfter, moveOnScreen, spanOnScreen } from '../compare-moves'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'

const bar = (ts: number, close: number): ChartBar => ({
  ts,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
})

/** Closes 100, 101, 102 and so on, one opening every ten. */
const main = Array.from({ length: 10 }, (_, i) => bar(i * 10, 100 + i))

describe('firstAtOrAfter', () => {
  test('finds the bar, the next one, or the end', () => {
    expect(firstAtOrAfter(main, 30)).toBe(3)
    expect(firstAtOrAfter(main, 31)).toBe(4)
    expect(firstAtOrAfter(main, -5)).toBe(0)
    expect(firstAtOrAfter(main, 91)).toBe(10)
    expect(firstAtOrAfter([], 0)).toBe(0)
  })
})

describe('spanOnScreen', () => {
  test('is the time of the first and the last bar in view', () => {
    const span = spanOnScreen(main, { startIndex: 2, endIndex: 6 })
    expect(span).toEqual({ from: 20, to: 60 })
  })

  test('is nothing without bars', () => {
    expect(spanOnScreen([], { startIndex: 0, endIndex: 5 })).toBeNull()
  })
})

describe('moveOnScreen', () => {
  const span = { from: 20, to: 60 }

  test('counts from the first close in view to the last', () => {
    const move = moveOnScreen(main, span)
    expect(move).toMatchObject({ base: 102, close: 106, ts: 60 })
    expect(move?.percent).toBeCloseTo(3.9216, 3)
  })

  test('a shorter history counts from where it starts', () => {
    const young = [bar(40, 50), bar(50, 55), bar(60, 60)]
    const move = moveOnScreen(young, span)
    expect(move?.base).toBe(50)
    expect(move?.percent).toBeCloseTo(20)
  })

  test('says what it was at the candle under the pointer', () => {
    expect(moveOnScreen(main, span, 40)).toMatchObject({ close: 104, ts: 40 })
    // Between two candles the earlier one is open.
    expect(moveOnScreen(main, span, 44)).toMatchObject({ close: 104, ts: 40 })
    // Right of the last candle nothing new has happened.
    expect(moveOnScreen(main, span, 900)).toMatchObject({ close: 106 })
  })

  test('says nothing where there is nothing to say', () => {
    expect(moveOnScreen([bar(500, 1)], span)).toBeNull()
    expect(moveOnScreen([bar(0, 1)], span)).toBeNull()
    expect(moveOnScreen([bar(20, 0), bar(30, 4)], span)).toBeNull()
    // The pointer is before its first candle.
    expect(moveOnScreen([bar(50, 5)], span, 30)).toBeNull()
  })
})
