// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which way one market points on one timeframe, in one word.
 *
 * Up is the price over its 20 average and that one over its 50; down is the
 * reverse. Anything else is mixed, which is most of the time and worth saying.
 */
import { emaScalar } from '@pairlens/strategy-engine'
import type { Candle } from '@pairlens/shared/types'

export type Trend = 'up' | 'down' | 'mixed'

export type TimeframeRead = {
  trend: Trend
  rsi: number
  /** The last few candles, for the drawing beside the word. */
  candles: Array<Candle>
}

/** Candles asked for: the 50 average needs a run-up to settle. */
export const TIMEFRAME_BARS = 150
/** Below this the averages say more about where they started than about now. */
const MIN_BARS = 55
const DRAWN_BARS = 22

export function readTimeframe(
  candles: ReadonlyArray<Candle>,
): TimeframeRead | null {
  if (candles.length < MIN_BARS) return null
  const price = candles[candles.length - 1].close
  const fast = emaScalar(candles, 20)
  const slow = emaScalar(candles, 50)
  const trend =
    price > fast && fast > slow
      ? 'up'
      : price < fast && fast < slow
        ? 'down'
        : 'mixed'
  return { trend, rsi: rsi(candles), candles: candles.slice(-DRAWN_BARS) }
}

/** Wilder's RSI, the one every chart draws. */
export function rsi(candles: ReadonlyArray<Candle>, period = 14): number {
  if (candles.length <= period) return 50
  let gain = 0
  let loss = 0
  for (let i = 1; i < candles.length; i++) {
    const move = candles[i].close - candles[i - 1].close
    const up = Math.max(move, 0)
    const down = Math.max(-move, 0)
    if (i <= period) {
      gain += up / period
      loss += down / period
    } else {
      gain = (gain * (period - 1) + up) / period
      loss = (loss * (period - 1) + down) / period
    }
  }
  if (loss === 0) return gain === 0 ? 50 : 100
  return 100 - 100 / (1 + gain / loss)
}

/** What all of them say together. A tie is not a side. */
export function agreement(trends: ReadonlyArray<Trend>): {
  side: Trend
  count: number
} {
  const up = trends.filter((trend) => trend === 'up').length
  const down = trends.filter((trend) => trend === 'down').length
  if (up > down) return { side: 'up', count: up }
  if (down > up) return { side: 'down', count: down }
  return { side: 'mixed', count: 0 }
}
