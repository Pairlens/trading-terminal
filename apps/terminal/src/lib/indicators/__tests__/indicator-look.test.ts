// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { INDICATOR_CATALOG } from '../indicator-catalog'
import { findIndicators } from '../find-indicators'
import { indicatorNow } from '../indicator-now'
import {
  formatIndicatorNumber,
  freeHue,
  indicatorChipLabel,
  mainValue,
  sameIndicator,
  withHues,
} from '../indicator-look'
import { INDICATOR_HUES } from '../indicator-hues'
import type { NamedIndicator } from '../find-indicators'

describe('colours', () => {
  test('the first one nobody is using, whatever order they came in', () => {
    expect(freeHue([])).toBe(INDICATOR_HUES[0])
    expect(freeHue([INDICATOR_HUES[1], INDICATOR_HUES[0]])).toBe(
      INDICATOR_HUES[2],
    )
  })

  test('a ninth line starts over instead of having none', () => {
    expect(INDICATOR_HUES).toContain(
      freeHue([...INDICATOR_HUES]) as (typeof INDICATOR_HUES)[number],
    )
  })

  test('what was saved without colours comes back with one each', () => {
    const dressed = withHues([
      { type: 'EMA' },
      { type: 'SMA', color: INDICATOR_HUES[0] },
      { type: 'RSI' },
    ] as Array<{ type: string; color?: string }>)
    expect(dressed[1].color).toBe(INDICATOR_HUES[0])
    expect(new Set(dressed.map((entry) => entry.color)).size).toBe(3)
  })
})

describe('names and numbers', () => {
  test('said the way a trader says it', () => {
    expect(indicatorChipLabel('EMA', { period: 20 })).toBe('EMA 20')
    expect(indicatorChipLabel('MACD', { fast: 12, slow: 26, signal: 9 })).toBe(
      'MACD 12 26 9',
    )
    expect(indicatorChipLabel('HistoricalVolatility', { period: 20 })).toBe(
      'Historical Volatility 20',
    )
  })

  test('a band is read by its middle, a MACD by its line', () => {
    expect(mainValue({ ts: 1, upper: 3, middle: 2, lower: 1 })).toBe(2)
    expect(mainValue({ ts: 1, signal: 4, macd: 5, histogram: 1 })).toBe(5)
    expect(mainValue({ ts: 1, up: NaN, down: NaN })).toBeNull()
    expect(mainValue(null)).toBeNull()
  })

  test('digits follow the size of the number', () => {
    expect(formatIndicatorNumber(52.44)).toBe((52.4).toLocaleString())
    expect(formatIndicatorNumber(0.0451)).toBe((0.045).toLocaleString())
    expect(formatIndicatorNumber(2_500_000)).toMatch(/2.5M/)
  })

  test('every indicator of the catalog answers on real candles', () => {
    const bars = Array.from({ length: 600 }, (_, i) => {
      const close = 100 + Math.sin(i / 9) * 8 + i / 50
      return {
        ts: 1.7e12 + i * 900_000,
        open: close - 0.4,
        high: close + 1.3 + (i % 5) / 10,
        low: close - 1.4 - (i % 3) / 10,
        close,
        volume: 10 + (i % 7),
      }
    })
    const silent = INDICATOR_CATALOG.filter(
      (entry) => indicatorNow(entry.type, entry.defaultParams, bars) === null,
    ).map((entry) => entry.type)
    // Fractals only mark a turning point, and the newest candle never is one.
    expect(silent).toEqual(['WilliamsFractal'])
  })
})

describe('the same indicator', () => {
  test('is the same type with the same settings', () => {
    const ema = { type: 'EMA' as const, params: { period: 20 } }
    expect(sameIndicator(ema, { type: 'EMA', params: { period: 20 } })).toBe(
      true,
    )
    expect(sameIndicator(ema, { type: 'EMA', params: { period: 50 } })).toBe(
      false,
    )
    expect(sameIndicator(ema, { type: 'SMA', params: { period: 20 } })).toBe(
      false,
    )
    expect(sameIndicator({ type: 'VWAP' }, { type: 'VWAP', params: {} })).toBe(
      true,
    )
  })
})

describe('finding one', () => {
  const KINDS: Record<string, string> = {
    'indicators.categories.bandsChannels': 'Bands & Channels',
  }
  const NAMES: Record<string, string> = {
    EMA: 'Exponential Moving Average',
    DEMA: 'Double EMA',
    BollingerBands: 'Bollinger Bands',
    BBWidth: 'Bollinger Band Width',
    KeltnerChannels: 'Keltner Channels',
  }
  const items: Array<NamedIndicator> = INDICATOR_CATALOG.map((entry) => ({
    entry,
    name: NAMES[entry.type] ?? entry.type,
    kind: KINDS[entry.categoryKey] ?? '',
  }))
  const types = (query: string) =>
    findIndicators(items, query).map(({ entry }) => entry.type)

  test('its exact code wins over everything that contains it', () => {
    expect(types('ema')[0]).toBe('EMA')
  })

  test('a word finds the names first and the rest of the drawer after', () => {
    const found = types('band')
    expect(found[0]).toBe('BollingerBands')
    expect(found.indexOf('BBWidth')).toBeLessThan(
      found.indexOf('KeltnerChannels'),
    )
  })

  test('nothing typed is everything, nonsense is nothing', () => {
    expect(types('')).toHaveLength(INDICATOR_CATALOG.length)
    expect(types('zzzz')).toEqual([])
  })
})
