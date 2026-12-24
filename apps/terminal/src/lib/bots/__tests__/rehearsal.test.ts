// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { rehearse } from '../rehearsal'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type { CustomIndicatorStrategySpec } from '@pairlens/shared/plugin-types'

const HOUR = 3_600_000
/** Midnight UTC, so the day of a bar is its index over 24. */
const START = Date.UTC(2026, 0, 1)

/** Bars that open at one price and close at the next. */
function barsFrom(prices: Array<number>): Array<ChartBar> {
  return prices.slice(0, -1).map((open, i) => {
    const close = prices[i + 1]
    return {
      ts: START + i * HOUR,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      volume: 1,
    }
  })
}

const SPEC: CustomIndicatorStrategySpec = {
  initialCapital: 1000,
  positionSize: 1,
  fee: 0,
  slippage: 0,
  allowShort: false,
}

const run = (
  prices: Array<number>,
  targets: Array<number>,
  extra: Partial<Parameters<typeof rehearse>[0]> = {},
) =>
  rehearse({
    bars: barsFrom(prices),
    targets,
    start: 0,
    spec: SPEC,
    sizing: { kind: 'fixed-base', value: 1 },
    guards: {},
    ...extra,
  })

/** Four round trips, each losing 10: in at 100, out at 90. */
const LOSING_PRICES = [
  100, 100, 90, 100, 100, 90, 100, 100, 90, 100, 100, 90, 90,
]
const LOSING_TARGETS = [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]

describe('rehearse', () => {
  it('acts on a closed bar and fills at the next open', () => {
    const result = run([100, 110, 120, 130, 130], [1, 1, 0, 0])
    expect(result.trades).toHaveLength(1)
    const [trade] = result.trades
    expect(trade).toMatchObject({ from: 1, to: 3, entry: 110, exit: 130 })
    expect(result.net).toBe(20)
    expect(result.netShare).toBe(0.02)
    expect([result.won, result.lost]).toEqual([1, 0])
  })

  it('marks what is still open and leaves it out of the result', () => {
    const result = run([100, 100, 105, 115], [1, 1, 1])
    expect(result.trades).toHaveLength(1)
    expect(result.trades[0]).toMatchObject({ open: true, exit: 115, pnl: 15 })
    expect(result.net).toBe(0)
  })

  it('charges the fee on both sides', () => {
    const result = run([100, 100, 100, 100, 100], [1, 0, 0, 0], {
      spec: { ...SPEC, fee: 0.01 },
    })
    expect(result.net).toBeCloseTo(-2)
  })

  it('does nothing before the bars that count', () => {
    const result = run([100, 110, 120, 130, 130], [1, 0, 0, 0], { start: 1 })
    expect(result.trades).toHaveLength(0)
  })

  it('stops for good after a losing streak and shows what that prevented', () => {
    const free = run(LOSING_PRICES, LOSING_TARGETS)
    expect(free.lost).toBe(4)
    expect(free.prevented).toHaveLength(0)

    const held = run(LOSING_PRICES, LOSING_TARGETS, {
      guards: { maxConsecutiveLosses: 2 },
    })
    expect(held.lost).toBe(2)
    expect(held.halt).toEqual({ at: 6, code: 'loss-streak' })
    expect(held.prevented.map((trade) => trade.from)).toEqual([7, 10])
  })

  it('measures the daily loss cap against the equity the day began with', () => {
    const held = run(LOSING_PRICES, LOSING_TARGETS, {
      guards: { maxDailyLossPercent: 0.03 },
    })
    expect(held.lost).toBe(3)
    expect(held.halt?.code).toBe('daily-loss')
  })

  it('skips a trade over the position cap without stopping', () => {
    const held = run(LOSING_PRICES, LOSING_TARGETS, {
      guards: { maxPositionQuote: 50 },
    })
    expect(held.trades).toHaveLength(0)
    expect(held.halt).toBeNull()
    expect(held.prevented).toHaveLength(4)
  })

  it('gives the trade cap back the next day', () => {
    // The same round trip at the start of two days.
    const prices = Array.from({ length: 50 }, () => 100)
    const targets = Array.from({ length: 49 }, () => 0)
    for (const at of [0, 4, 24, 28]) targets[at] = 1
    const held = run(prices, targets, { guards: { maxTradesPerDay: 1 } })
    expect(held.trades.map((trade) => trade.from)).toEqual([1, 25])
    expect(held.halt).toBeNull()
  })

  it('takes the exits the risk settings ask for', () => {
    const result = run([100, 100, 80, 80, 80], [1, 1, 1, 1], {
      spec: { ...SPEC, risk: { stopLoss: 0.05 } },
    })
    expect(result.trades[0]).toMatchObject({ exit: 95, to: 1 })
  })

  it('says nothing about no candles', () => {
    expect(run([100], []).trades).toEqual([])
  })
})
