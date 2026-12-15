// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The numbers behind the Shift+drag quick measure.
 *
 * The delta formatting is the part worth pinning. The toolbar Measure tool
 * prints `toFixed(2)`, which reads "+0.00" for any move on a memecoin, so the
 * quick measure takes its decimals from the axis formatter instead. A future
 * "simplification" back to a fixed precision would only show up on a
 * sub-cent chart, which is exactly where nobody would look.
 */

import { describe, expect, test } from 'bun:test'

import {
  barTimeAt,
  computeQuickMeasureStats,
  formatQuickMeasureDelta,
  formatQuickMeasureDuration,
  formatQuickMeasurePercent,
} from '@/lib/chart-quick-measure'

const HOUR = 60 * 60_000
const T0 = Date.UTC(2026, 11, 1)
const hourly = Array.from({ length: 10 }, (_, i) => ({ ts: T0 + i * HOUR }))

describe('barTimeAt', () => {
  test('reads the bar inside the series', () => {
    expect(barTimeAt(3, hourly, HOUR)).toBe(T0 + 3 * HOUR)
  })

  test('extrapolates past the last bar by the timeframe', () => {
    expect(barTimeAt(12, hourly, HOUR)).toBe(T0 + 12 * HOUR)
  })

  test('extrapolates before the first bar', () => {
    expect(barTimeAt(-2, hourly, HOUR)).toBe(T0 - 2 * HOUR)
  })

  test('has no answer for an empty series', () => {
    expect(barTimeAt(0, [], HOUR)).toBeNull()
  })

  test('uses real timestamps across a gap rather than counting bars', () => {
    // An equity session: the next bar opens the following morning.
    const session = [{ ts: T0 }, { ts: T0 + HOUR }, { ts: T0 + 18 * HOUR }]
    expect(barTimeAt(2, session, HOUR)! - barTimeAt(1, session, HOUR)!).toBe(
      17 * HOUR,
    )
  })
})

describe('computeQuickMeasureStats', () => {
  test('a rise, left to right', () => {
    const stats = computeQuickMeasureStats(
      { index: 2, price: 100 },
      { index: 7, price: 110 },
      hourly,
      HOUR,
    )
    expect(stats.priceDelta).toBe(10)
    expect(stats.percentChange).toBeCloseTo(10)
    expect(stats.bars).toBe(5)
    expect(stats.durationMs).toBe(5 * HOUR)
  })

  test('a drag right to left is negative in bars and time', () => {
    const stats = computeQuickMeasureStats(
      { index: 7, price: 110 },
      { index: 2, price: 99 },
      hourly,
      HOUR,
    )
    expect(stats.priceDelta).toBe(-11)
    expect(stats.percentChange).toBeCloseTo(-10)
    expect(stats.bars).toBe(-5)
    expect(stats.durationMs).toBe(-5 * HOUR)
  })

  test('a move from zero has no percentage', () => {
    const stats = computeQuickMeasureStats(
      { index: 0, price: 0 },
      { index: 1, price: 5 },
      hourly,
      HOUR,
    )
    expect(stats.percentChange).toBeNull()
  })
})

describe('formatQuickMeasureDelta', () => {
  test('takes the axis precision of the starting price, not of the move', () => {
    // BTC: the axis reads two decimals, so does a 5-dollar move.
    expect(formatQuickMeasureDelta(5, 91_000, false)).toBe('+5.00')
    expect(formatQuickMeasureDelta(-1234.5, 91_000, false)).toBe('-1234.50')
  })

  test('a memecoin move is not rounded away', () => {
    expect(formatQuickMeasureDelta(0.0000005, 0.0000123, false)).toBe(
      '+0.00000050',
    )
  })

  test('a flat move carries no sign', () => {
    expect(formatQuickMeasureDelta(0, 1.5, false)).toBe('0.0000')
  })

  test('prediction prices read in cents', () => {
    expect(formatQuickMeasureDelta(0.05, 0.4, true)).toBe('+5.0¢')
    expect(formatQuickMeasureDelta(-0.005, 0.04, true)).toBe('-0.5¢')
  })
})

describe('formatQuickMeasurePercent', () => {
  test('signed, two decimals', () => {
    expect(formatQuickMeasurePercent(2.3456)).toBe('+2.35%')
    expect(formatQuickMeasurePercent(-0.5)).toBe('-0.50%')
  })

  test('nothing when there is no percentage to show', () => {
    expect(formatQuickMeasurePercent(null)).toBe('')
  })
})

describe('formatQuickMeasureDuration', () => {
  test('the two largest adjacent units', () => {
    expect(formatQuickMeasureDuration(37 * HOUR, 'en')).toBe('1d 13h')
    expect(formatQuickMeasureDuration(4.5 * HOUR, 'en')).toBe('4h 30m')
    expect(formatQuickMeasureDuration(45 * 60_000, 'en')).toBe('45m')
    expect(formatQuickMeasureDuration(90_000, 'en')).toBe('1m 30s')
  })

  test('drops a zero second unit instead of printing it', () => {
    expect(formatQuickMeasureDuration(24 * HOUR + 5 * 60_000, 'en')).toBe('1d')
  })

  test('a backwards measure keeps one sign in front', () => {
    expect(formatQuickMeasureDuration(-37 * HOUR, 'en')).toBe('-1d 13h')
  })

  test('zero reads as zero minutes', () => {
    expect(formatQuickMeasureDuration(0, 'en')).toBe('0m')
  })
})
