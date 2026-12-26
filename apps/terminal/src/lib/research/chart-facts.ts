// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a chart says, in numbers.
 *
 * A model that is shown two hundred bars guesses at them, and one that is shown
 * a high and a low makes up the levels in between. So everything a report may
 * say about a price is worked out here: how far it moved, where it turned, how
 * the volume compares and what it did against its benchmark.
 */
import type { CopilotCandle } from '@/lib/copilot/tool-deps'
import {
  summarizeCandles,
  toNewestFirst,
  toOldestFirst,
} from '@/lib/copilot/tool-deps'

const DAY = 86_400_000

/** A bar that stands out from this many on each side is a turning point. */
const TURN_SIDE = 5
const TURNS = 6

const at = (ts: number) => new Date(ts).toISOString().slice(0, 16) + 'Z'
const percent = (from: number, to: number) => ((to - from) / from) * 100
const mean = (values: Array<number>) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/** How far back a change is worth naming, and what to call it. */
const SPANS: ReadonlyArray<[name: string, ms: number]> = [
  ['1 hour', DAY / 24],
  ['1 day', DAY],
  ['7 days', 7 * DAY],
  ['30 days', 30 * DAY],
  ['90 days', 90 * DAY],
]

function changes(newest: Array<CopilotCandle>, barMs: number) {
  const [last] = newest
  const oldest = newest.at(-1)!
  const out: Record<string, number> = {}
  for (const [name, ms] of SPANS) {
    if (ms < barMs || last.ts - ms < oldest.ts) continue
    const then = newest.find(({ ts }) => ts <= last.ts - ms)
    if (then && then.close > 0) out[name] = percent(then.close, last.close)
  }
  return out
}

/** Where the price turned round, newest first. The only levels there are. */
export function turningPoints(candles: Array<CopilotCandle>) {
  const bars = toOldestFirst(candles)
  const highs: Array<{ price: number; at: string }> = []
  const lows: Array<{ price: number; at: string }> = []
  for (let i = bars.length - 1 - TURN_SIDE; i >= TURN_SIDE; i--) {
    const around = bars.slice(i - TURN_SIDE, i + TURN_SIDE + 1)
    const { high, low, ts } = bars[i]
    // The first of several equal ones, so that a flat top is one level.
    if (around.findIndex((bar) => bar.high >= high) === TURN_SIDE)
      if (around.every((bar) => bar.high <= high) && highs.length < TURNS)
        highs.push({ price: high, at: at(ts) })
    if (around.findIndex((bar) => bar.low <= low) === TURN_SIDE)
      if (around.every((bar) => bar.low >= low) && lows.length < TURNS)
        lows.push({ price: low, at: at(ts) })
  }
  return { highs, lows }
}

/** Null when there is not enough of a chart to say anything. */
export function chartFacts(candles: Array<CopilotCandle>, timeframe: string) {
  const newest = toNewestFirst(candles)
  if (newest.length < 2) return null
  const oldest = newest.at(-1)!
  const barMs = Math.min(
    ...newest.slice(1).map(({ ts }, index) => newest[index].ts - ts),
  )
  const top = newest.reduce((best, bar) => (bar.high > best.high ? bar : best))
  const bottom = newest.reduce((best, bar) => (bar.low < best.low ? bar : best))
  const last = newest[0].close
  const { shortTermTrend, mediumTermTrend, sma20, sma50, sma200, volatility } =
    summarizeCandles(newest)
  // The newest bar is still filling, so it is in neither side.
  const recent = newest.slice(1, 6).map(({ volume }) => volume)
  const usual = newest.slice(6, 56).map(({ volume }) => volume)
  return {
    timeframe,
    bars: newest.length,
    from: at(oldest.ts),
    to: at(newest[0].ts),
    last,
    changePercent: changes(newest, barMs),
    high: { price: top.high, at: at(top.ts) },
    low: { price: bottom.low, at: at(bottom.ts) },
    belowHighPercent: percent(top.high, last),
    trend: { short: shortTermTrend, medium: mediumTermTrend },
    averages: { sma20, sma50, sma200 },
    typicalBarPercent: volatility?.atr14Pct ?? null,
    volumeAgainstUsual:
      usual.length >= 20 && mean(usual) > 0 ? mean(recent) / mean(usual) : null,
    turningPoints: turningPoints(newest),
  }
}

/**
 * One asset against another over the days both have. Null when they share too
 * few of them for the figures to mean anything.
 */
export function against(
  candles: Array<CopilotCandle>,
  benchmark: Array<CopilotCandle>,
) {
  const day = ({ ts }: CopilotCandle) => Math.floor(ts / DAY)
  const closes = new Map(benchmark.map((bar) => [day(bar), bar.close]))
  const pairs = toOldestFirst(candles).flatMap((bar) => {
    const other = closes.get(day(bar))
    return other && bar.close > 0 ? [{ own: bar.close, other }] : []
  })
  if (pairs.length < 21) return null
  const moves = pairs.slice(-61).flatMap((pair, index, all) => {
    const before = all[index - 1]
    return index === 0
      ? []
      : [
          {
            own: pair.own / before.own - 1,
            other: pair.other / before.other - 1,
          },
        ]
  })
  const own = mean(moves.map((move) => move.own))
  const other = mean(moves.map((move) => move.other))
  let together = 0
  let ownSpread = 0
  let otherSpread = 0
  for (const move of moves) {
    together += (move.own - own) * (move.other - other)
    ownSpread += (move.own - own) ** 2
    otherSpread += (move.other - other) ** 2
  }
  const over = (bars: number) => {
    const then = pairs.at(-1 - bars)
    const now = pairs.at(-1)!
    return then
      ? {
          ownPercent: percent(then.own, now.own),
          benchmarkPercent: percent(then.other, now.other),
        }
      : null
  }
  const spread = Math.sqrt(ownSpread * otherSpread)
  return {
    last7Bars: over(7),
    last30Bars: over(30),
    last90Bars: over(90),
    dailyMoves: moves.length,
    correlation: spread > 0 ? together / spread : null,
    beta: otherSpread > 0 ? together / otherSpread : null,
  }
}
