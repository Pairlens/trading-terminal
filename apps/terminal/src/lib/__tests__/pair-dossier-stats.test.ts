// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import type { Candle } from '@pairlens/shared/types'
import type { VenueQuote, VenueQuoteStatus } from '@/hooks/use-venue-quotes'
import {
  candlesSince,
  formatBps,
  formatSpreadCost,
  quoteSign,
  summarizeRange,
  summarizeVolatility,
  venueSpreads,
  volumeByPrice,
} from '@/lib/pair-dossier-stats'

const HOUR = 60 * 60 * 1000

function candle(ts: number, low: number, high: number, close = high): Candle {
  return { ts, open: low, high, low, close, volume: 1 }
}

function quote(
  market: string,
  bid: number | null,
  ask: number | null,
  status: VenueQuoteStatus = 'live',
  last?: number,
): VenueQuote {
  return {
    market,
    status,
    last: last ?? (bid !== null && ask !== null ? (bid + ask) / 2 : null),
    bid,
    ask,
    change24h: null,
    volume24h: null,
    ts: 1,
    fromSnapshot: false,
    bookPending: false,
  }
}

describe('candlesSince', () => {
  test('keeps the window and leaves the buffer alone', () => {
    const candles = [
      candle(0, 1, 2),
      candle(HOUR, 1, 2),
      candle(2 * HOUR, 1, 2),
    ]
    const window = candlesSince(candles, HOUR)
    expect(window).toHaveLength(2)
    expect(candles).toHaveLength(3)
  })
})

describe('summarizeRange', () => {
  test('reads the extremes and where the price sits between them', () => {
    const stats = summarizeRange(
      [candle(0, 90, 100), candle(HOUR, 95, 110), candle(2 * HOUR, 92, 105)],
      100,
    )!
    expect(stats.high).toBe(110)
    expect(stats.low).toBe(90)
    expect(stats.rangePct).toBeCloseTo(22.22, 2)
    expect(stats.position).toBeCloseTo(0.5, 10)
    expect(stats.bars).toBe(3)
    expect(stats.spanMs).toBe(2 * HOUR)
  })

  test('a price outside the window clamps rather than escaping the bar', () => {
    const stats = summarizeRange([candle(0, 90, 100)], 140)!
    expect(stats.position).toBe(1)
    expect(summarizeRange([candle(0, 90, 100)], 10)!.position).toBe(0)
  })

  test('withholds a range it cannot draw', () => {
    expect(summarizeRange([], 100)).toBeNull()
    // A single flat print is not a range.
    expect(summarizeRange([candle(0, 100, 100)], 100)).toBeNull()
  })

  test('no reference price means no marker, not a marker at zero', () => {
    expect(summarizeRange([candle(0, 90, 100)], null)!.position).toBeNull()
  })
})

describe('summarizeVolatility', () => {
  /** Alternating ±1% closes: a known per-bar deviation to annualise from. */
  function alternating(count: number): Array<Candle> {
    const out: Array<Candle> = []
    let close = 100
    for (let i = 0; i < count; i++) {
      close = i % 2 === 0 ? 101 : 100
      out.push({
        ts: i * HOUR,
        open: close,
        high: close,
        low: close,
        close,
        volume: 1,
      })
    }
    return out
  }

  test('annualises the per-bar deviation by the chart interval', () => {
    const stats = summarizeVolatility(alternating(200), HOUR)!
    expect(stats.samples).toBe(199)
    expect(stats.spanMs).toBe(199 * HOUR)
    // ±0.995% per hour, √(8760) hours in a year.
    expect(stats.annualizedPct).toBeGreaterThan(80)
    expect(stats.annualizedPct).toBeLessThan(110)
  })

  test('the same series on a daily chart is a smaller annualised figure', () => {
    const hourly = summarizeVolatility(alternating(200), HOUR)!
    const daily = summarizeVolatility(alternating(200), 24 * HOUR)!
    expect(daily.annualizedPct).toBeLessThan(hourly.annualizedPct)
    expect(daily.annualizedPct * Math.sqrt(24)).toBeCloseTo(
      hourly.annualizedPct,
      6,
    )
  })

  test('a flat series is flat, not undefined', () => {
    const flat = Array.from({ length: 60 }, (_, i) =>
      candle(i * HOUR, 100, 100),
    )
    expect(summarizeVolatility(flat, HOUR)!.annualizedPct).toBeCloseTo(0, 10)
  })

  test('too short a buffer reports nothing rather than noise', () => {
    expect(summarizeVolatility(alternating(10), HOUR)).toBeNull()
  })

  test('an unusable interval reports nothing', () => {
    expect(summarizeVolatility(alternating(200), 0)).toBeNull()
  })
})

describe('venueSpreads', () => {
  test('tightest first, each as a share of the widest', () => {
    const spreads = venueSpreads([
      quote('kraken', 318.18, 318.71),
      quote('binance', 318.41, 318.47),
    ])
    expect(spreads.map((s) => s.market)).toEqual(['binance', 'kraken'])
    expect(spreads[1].share).toBe(1)
    expect(spreads[0].share).toBeCloseTo(spreads[0].bps / spreads[1].bps, 10)
  })

  test('a venue without a real book is not on the list', () => {
    const spreads = venueSpreads([
      quote('binance', 100, 100.1),
      quote('gecko', 99.9, 100.1, 'live', 100),
      quote('okx', 100, 100.2, 'stale'),
      quote('coinbase', null, null, 'unlisted'),
    ])
    expect(spreads.map((s) => s.market)).toEqual(['binance'])
  })

  test('no measurable venue means an empty list', () => {
    expect(venueSpreads([quote('coinbase', null, null, 'unlisted')])).toEqual(
      [],
    )
  })
})

describe('what a spread reads as', () => {
  test('money on ten thousand, never a row of zeroes', () => {
    expect(formatSpreadCost(0.0014, '$')).toBe('<$0.01')
    expect(formatSpreadCost(0.153, '$')).toBe('$0.15')
    expect(formatSpreadCost(4.1, '€')).toBe('€4.10')
    expect(formatSpreadCost(212.4, '$')).toBe('$212')
  })

  test('basis points keep the digits that say something', () => {
    expect(formatBps(0.0014)).toBe('<0.01')
    expect(formatBps(0.153)).toBe('0.15')
    expect(formatBps(4.12)).toBe('4.1')
    expect(formatBps(212.4)).toBe('212')
  })

  test('only a quote people count money in gets a sign', () => {
    expect(quoteSign('USDT')).toBe('$')
    expect(quoteSign('FDUSD')).toBe('$')
    expect(quoteSign('EUR')).toBe('€')
    expect(quoteSign('BTC')).toBeNull()
  })
})

describe('volumeByPrice', () => {
  const range = { low: 100, high: 110 }
  const bar = (low: number, high: number, volume: number): Candle => ({
    ...candle(0, low, high),
    volume,
  })

  test('puts volume at the prices it traded at', () => {
    const profile = volumeByPrice(
      [
        ...Array.from({ length: 6 }, () => bar(100, 101, 10)),
        bar(109, 110, 30),
      ],
      range,
      10,
    )!
    expect(profile[0]).toBe(1)
    expect(profile[9]).toBe(0.5)
    expect(profile.slice(1, 9)).toEqual(new Array(8).fill(0))
  })

  test('spreads a bar that crossed several prices', () => {
    const profile = volumeByPrice(
      Array.from({ length: 6 }, () => bar(100, 110, 10)),
      range,
      5,
    )!
    expect(profile).toEqual([1, 1, 1, 1, 1])
  })

  test('says nothing from a handful of bars, or from none that traded', () => {
    expect(volumeByPrice([bar(100, 110, 10)], range, 10)).toBeNull()
    expect(
      volumeByPrice(
        Array.from({ length: 8 }, () => bar(100, 110, 0)),
        range,
        10,
      ),
    ).toBeNull()
  })
})
