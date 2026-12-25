// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { addPoint, trendOf, trendPath, worthOf } from '../coin-trend'
import { NOW, coin, flow } from './coin'
import type { LaunchpadBar } from '@pairlens/shared/instrument-types'

const MINUTE = 60_000
const aged = (minutes: number) => new Date(NOW - minutes * MINUTE).toISOString()
const moved = (percent: number | null) => flow({ priceChangePercent: percent })

/** A bar that opened that many minutes ago. */
const bar = (ago: number, open: number, close: number): LaunchpadBar => ({
  time: NOW - ago * MINUTE,
  open,
  high: Math.max(open, close),
  low: Math.min(open, close),
  close,
})
const chart = (...bars: Array<LaunchpadBar>) => ({ bars, barMs: MINUTE })

describe('worthOf', () => {
  test('an emptied pool is worth nothing, and no price is not nothing', () => {
    const gone = { priceUsd: null, marketCapUsd: null, fdvUsd: null }
    expect(worthOf(coin(gone))).toBeNull()
    expect(worthOf(coin({ ...gone, liquidityUsd: null }))).toBeNull()
    expect(worthOf(coin({ ...gone, liquidityUsd: 0.4 }))).toBe(0)
  })
})

describe('the points of a list', () => {
  test('the first read looks back an hour and five minutes', () => {
    const token = coin({
      priceUsd: 2,
      flow: { h1: moved(100), m5: moved(-50) },
    })
    expect(addPoint([], token, NOW)).toEqual([
      [NOW - 60 * MINUTE, 1],
      [NOW - 5 * MINUTE, 4],
      [NOW, 2],
    ])
  })

  test('a young coin looks back to its launch, once', () => {
    const token = coin({
      priceUsd: 3,
      createdAt: aged(2),
      flow: { h1: moved(200), m5: moved(200) },
    })
    expect(addPoint([], token, NOW)).toEqual([
      [NOW - 2 * MINUTE, 1],
      [NOW, 3],
    ])
  })

  test('every read after it adds one, and an hour is what is kept', () => {
    const first = addPoint([], coin({ flow: { h1: moved(0) } }), NOW)
    const later = NOW + 30 * MINUTE
    const points = addPoint(first, coin({ priceUsd: 0.00005 }), later)
    expect(points[0]).toEqual([later - 60 * MINUTE, 0.00004])
    expect(points.at(-1)).toEqual([later, 0.00005])
  })

  test('a read without a price, or the same read again, adds nothing', () => {
    const known = addPoint([], coin(), NOW)
    expect(addPoint(known, coin({ priceUsd: null }), NOW + 1)).toBe(known)
    expect(addPoint(known, coin(), NOW)).toBe(known)
  })
})

describe('trendOf', () => {
  const seen = (percent: number) =>
    addPoint([], coin({ flow: { h1: moved(percent) } }), NOW)

  test('up, down, and going nowhere', () => {
    expect(trendOf(coin(), seen(20), null, 0)?.tone).toBe('up')
    expect(trendOf(coin(), seen(-20), null, 0)?.tone).toBe('down')
    expect(trendOf(coin(), seen(0.4), null, 0)?.tone).toBe('flat')
  })

  test('nothing to draw is no line, not a flat one', () => {
    expect(trendOf(coin(), [], null, 0)).toBeNull()
    expect(trendOf(coin(), [[NOW, 1]], null, 0)).toBeNull()
  })

  test('says what it covers: an hour, or its life when that is less', () => {
    expect(trendOf(coin(), seen(5), null, 0)?.since).toBe('h1')
    const young = coin({ createdAt: aged(20) })
    expect(trendOf(young, seen(5), null, 0)?.since).toBe('launch')
  })

  test('the bars take over up to when they were read', () => {
    const bars = chart(bar(3, 1, 2), bar(1, 2, 5))
    const reads = [
      [NOW - MINUTE, 99],
      [NOW + MINUTE, 6],
    ] as const
    expect(trendOf(coin(), reads, bars, NOW)?.points).toEqual([
      [NOW - 3 * MINUTE, 1],
      [NOW - 2 * MINUTE, 2],
      // Nobody traded for a minute: it stood still, it did not climb.
      [NOW - MINUTE, 2],
      [NOW, 5],
      [NOW + MINUTE, 6],
    ])
  })

  test('older bars are cut where the hour begins, at what it was worth', () => {
    const bars = chart(bar(90, 1, 3), bar(10, 3, 4))
    const trend = trendOf(coin(), [], bars, NOW)
    expect(trend?.points[0]).toEqual([NOW - 60 * MINUTE, 3])
  })

  test('an emptied pool ends in a cliff', () => {
    const token = coin({ priceUsd: null, liquidityUsd: 0.1 })
    const trend = trendOf(token, [], chart(bar(5, 1, 2)), NOW)
    expect(trend?.points.at(-1)).toEqual([NOW, 0])
    expect(trend?.percent).toBe(-100)
    expect(trend?.tone).toBe('down')
  })

  test('a large coin agrees with the day printed beside it', () => {
    const history = {
      week: Array.from({ length: 169 }, (_, hour) => 100 + hour),
      weekChangePercent: null,
      low24hUsd: null,
      high24hUsd: null,
      fromHighPercent: null,
    }
    const token = coin({
      stage: 'legendary',
      flow: { h24: moved(-0.4) },
      history,
    })
    const trend = trendOf(token, [], null, 0)
    expect(trend?.tone).toBe('down')
    expect(trend?.points).toHaveLength(25)
    expect(trend?.points[0][1]).toBeCloseTo(268 / 0.996)
    expect(trendOf({ ...token, flow: {} }, [], null, 0)).toBeNull()
  })
})

describe('trendPath', () => {
  const ys = (path: string) =>
    [...path.matchAll(/ ([\d.]+)/g)].map(([, y]) => Number(y))
  const draw = (...prices: Array<number>) =>
    trendPath(
      {
        points: prices.map((price, i) => [i, price] as const),
        percent: 0,
        tone: 'flat',
        since: 'h1',
      },
      78,
      22,
    )

  test('fills its height, and stays inside of it', () => {
    expect(ys(draw(1, 3, 2))).toEqual([20, 2, 11])
    expect(ys(draw(5, 0))).toEqual([2, 20])
  })

  test('two per cent is not a mountain', () => {
    const [from, to] = ys(draw(100, 102))
    expect(from - to).toBeLessThan(3)
    expect(ys(draw(1, 1))).toEqual([11, 11])
  })
})
