// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How far each compared line has moved over the time that is on screen.
 *
 * The chart counts every line from its own first close in view, by time and
 * not by position, so a pair with a shorter history starts where its history
 * does. These are the same rules, or a name would say another number than the
 * axis beside it.
 */
import { visibleBarRange } from '@pairlens/fast-financial-charts'
import type {
  ChartBar,
  ChartViewport,
} from '@pairlens/fast-financial-charts/types'

/** The first and the last candle on screen, by the time they open. */
export type TimeSpan = { from: number; to: number }

export type LineMove = {
  /** Its first close in view: what the line counts from. */
  base: number
  /** Its newest close in view, or the one under the pointer. */
  close: number
  /** When that candle opened. */
  ts: number
  percent: number
}

/** The first bar at `ts` or after it. `bars.length` when there is none. */
export function firstAtOrAfter(
  bars: ReadonlyArray<ChartBar>,
  ts: number,
): number {
  let low = 0
  let high = bars.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (bars[middle].ts < ts) low = middle + 1
    else high = middle
  }
  return low
}

/** The time on screen, read off the chart's own pair. */
export function spanOnScreen(
  mainBars: ReadonlyArray<ChartBar>,
  viewport: ChartViewport,
): TimeSpan | null {
  const { start, end } = visibleBarRange(viewport, mainBars.length)
  if (end < start || mainBars.length === 0) return null
  return { from: mainBars[start].ts, to: mainBars[end].ts }
}

/**
 * @param at  the candle under the pointer, for what it had moved by then
 */
export function moveOnScreen(
  bars: ReadonlyArray<ChartBar>,
  span: TimeSpan,
  at: number | null = null,
): LineMove | null {
  const first = firstAtOrAfter(bars, span.from)
  const until = at === null ? span.to : Math.min(at, span.to)
  const last = firstAtOrAfter(bars, until + 1) - 1
  if (first >= bars.length || last < first) return null
  const base = bars[first].close
  const { close, ts } = bars[last]
  if (!(base > 0)) return null
  return { base, close, ts, percent: (close / base - 1) * 100 }
}
