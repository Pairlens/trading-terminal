// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { against, chartFacts, turningPoints } from '../chart-facts'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'

const DAY = 86_400_000
const START = Date.UTC(2026, 0, 1)

const bar = (day: number, close: number, spread = 1): CopilotCandle => ({
  ts: START + day * DAY,
  open: close,
  high: close + spread,
  low: close - spread,
  close,
  volume: 100,
})

/** Up to 120 on day 20, down to 80 on day 60, up again. */
const swing = Array.from({ length: 80 }, (_, day) =>
  bar(day, day <= 20 ? 100 + day : day <= 60 ? 140 - day : 20 + day),
)

describe('chartFacts', () => {
  test('dates the high and the low, and says how far it moved', () => {
    const facts = chartFacts(swing, '1d')!
    expect(facts.last).toBe(99)
    expect(facts.high).toEqual({ price: 121, at: '2026-01-21T00:00Z' })
    expect(facts.low).toEqual({ price: 79, at: '2026-03-02T00:00Z' })
    expect(facts.changePercent['7 days']).toBeCloseTo((99 / 92 - 1) * 100)
    expect(facts.belowHighPercent).toBeCloseTo((99 / 121 - 1) * 100)
  })

  test('leaves out what the chart does not reach, or is too coarse for', () => {
    const facts = chartFacts(swing.slice(-10), '1d')!
    expect(Object.keys(facts.changePercent)).toEqual(['1 day', '7 days'])
    expect(facts.averages.sma50).toBeNull()
  })

  test('takes the bars in either order', () => {
    expect(chartFacts([...swing].reverse(), '1d')).toEqual(
      chartFacts(swing, '1d'),
    )
  })

  test('one bar is no chart', () => {
    expect(chartFacts(swing.slice(0, 1), '1d')).toBeNull()
    expect(chartFacts([], '1d')).toBeNull()
  })
})

describe('turningPoints', () => {
  test('finds where the price turned, and not the ends of the chart', () => {
    const { highs, lows } = turningPoints(swing)
    expect(highs.map(({ price }) => price)).toEqual([121])
    expect(lows.map(({ price }) => price)).toEqual([79])
  })

  test('a flat top is one level', () => {
    const flat = Array.from({ length: 30 }, (_, day) =>
      bar(day, day >= 13 && day <= 16 ? 110 : 100),
    )
    expect(turningPoints(flat).highs).toEqual([
      { price: 111, at: '2026-01-14T00:00Z' },
    ])
  })
})

describe('against', () => {
  const benchmark = Array.from({ length: 80 }, (_, day) =>
    bar(day, 100 + 10 * Math.sin(day)),
  )

  test('an asset that moves twice as much has a beta of two', () => {
    let own = 100
    const candles = benchmark.map((other, day) => {
      if (day > 0) own *= 1 + 2 * (other.close / benchmark[day - 1].close - 1)
      return bar(day, own)
    })
    const found = against(candles, benchmark)!
    expect(found.beta).toBeCloseTo(2)
    expect(found.correlation).toBeCloseTo(1)
    expect(found.dailyMoves).toBe(60)
    expect(found.last90Bars).toBeNull()
  })

  test('says nothing about two that share a few days', () => {
    expect(against(benchmark.slice(0, 20), benchmark)).toBeNull()
    expect(against(swing, [])).toBeNull()
  })
})
