// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Sends every trade of a day into a real chart and times it. Nothing is skipped and
// nothing is played back: each trade is a tick with its own time and price, handed
// over with `applyTicks`, the library's method for busy feeds. The chart draws
// itself in between, and the clock stops when the last candle is on the screen.
//
// How many trades there are is real (./days). Their prices are made up.
import type {
  ChartBar,
  ChartEngine,
  TickUpdate,
} from '@pairlens/fast-financial-charts'
import type { Day } from './days'

const MINUTE = 60_000
export const BAR = 5 * MINUTE
/** Any trading day does. Only the time of it is shown. */
const MIDNIGHT = Date.UTC(2026, 10, 30)
/** How many ticks go into one call. */
const BATCH = 2048
/** Milliseconds of each frame that go to the ticks. The rest is for drawing, and
 * for the reader who is scrolling. */
const SHARE = 12
/** Points the price of a day is made of. */
const POINTS = 640

export const barsIn = ({ opens, closes }: Day) =>
  Math.ceil(((closes - opens) * MINUTE) / BAR)

export const openOf = (day: Day) => MIDNIGHT + day.opens * MINUTE

function random(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

const SEEDS: Record<Day['id'], number> = {
  london: 8,
  nyse: 34,
  nasdaq: 41,
  us: 4,
}

/** The price of a day at `POINTS` moments. The open is wild, lunch is quiet, and
 * the close picks up again. */
export function pathOf(day: Day): Float64Array {
  const next = random(SEEDS[day.id])
  const path = new Float64Array(POINTS + 1)
  let price = 100
  let push = 0
  for (let i = 0; i <= POINTS; i++) {
    path[i] = price
    const at = i / POINTS
    const wild = 0.05 + 0.13 * Math.exp(-at / 0.09) + 0.05 * at ** 6
    push = push * 0.94 + (next() - 0.5) * wild * 0.42
    price += push + (next() - 0.5) * wild * 3.6
  }
  return path
}

/** How many trades there are at each moment of the day (0 to 1): many at the open,
 * most of all at the close. */
const busy = (at: number) =>
  1 + 2.4 * Math.exp(-at / 0.05) + 3.2 * Math.exp((at - 1) / 0.04)

/** How far into the day each share of its trades is. */
const WHEN = (() => {
  const steps = 1024
  const table = new Float64Array(steps + 1)
  let sum = 0
  for (let i = 0; i <= steps; i++) {
    table[i] = sum
    sum += busy(i / steps)
  }
  const cumulative = table.map((value) => value / table[steps])
  const when = new Float64Array(steps + 1)
  let at = 0
  for (let i = 0; i <= steps; i++) {
    const share = i / steps
    while (at < steps - 1 && cumulative[at + 1] < share) at++
    const from = cumulative[at]
    const to = cumulative[at + 1]
    when[i] = Math.min(1, (at + (share - from) / (to - from)) / steps)
  }
  return when
})()

const between = (table: Float64Array, at: number) => {
  const place = Math.min(Math.max(at, 0), 1) * (table.length - 1)
  const low = Math.min(Math.floor(place), table.length - 2)
  return table[low] + (table[low + 1] - table[low]) * (place - low)
}

/** How far into the day it is when this share of the trades is done. */
export const timeAt = (share: number) => between(WHEN, share)

/** Buyers and sellers: how far each trade is from the middle of the market. */
const NOISE = (() => {
  const next = random(99)
  return Float64Array.from({ length: 4096 }, () => (next() + next() - 1) * 0.11)
})()

/** The first candle, before anybody traded. */
export function opening(day: Day): Array<ChartBar> {
  const [price] = pathOf(day)
  return [
    {
      ts: openOf(day),
      open: price,
      high: price,
      low: price,
      close: price,
      volume: 0,
    },
  ]
}

/** The day when it is over, without sending a single tick. */
export function finished(day: Day): Array<ChartBar> {
  const path = pathOf(day)
  const count = barsIn(day)
  return Array.from({ length: count }, (_, i) => {
    const part = Array.from({ length: 24 }, (__, k) =>
      between(path, (i + k / 23) / count),
    )
    return {
      ts: openOf(day) + i * BAR,
      open: part[0],
      high: Math.max(...part) + 0.08,
      low: Math.min(...part) - 0.08,
      close: part[23],
      volume: busy((i + 0.5) / count),
    }
  })
}

/** Fills `into` with the trades from number `from` on, and says how many. */
export function fill(
  into: Array<TickUpdate>,
  day: Day,
  path: Float64Array,
  from: number,
): number {
  const count = Math.min(into.length, day.trades - from)
  const starts = openOf(day)
  // The last trade is a moment before the bell, or it would open one more candle.
  const length = (day.closes - day.opens) * MINUTE - 1
  const first = timeAt(from / day.trades)
  const last = timeAt((from + count) / day.trades)
  const price = between(path, first)
  const rise = (between(path, last) - price) / count
  const pace = (last - first) / count
  for (let i = 0; i < count; i++) {
    const tick = into[i]
    tick.ts = starts + (first + pace * i) * length
    tick.price = price + rise * i + NOISE[(from + i) & 4095]
  }
  return count
}

export interface Reading {
  /** Trades in the chart so far. */
  trades: number
  /** Milliseconds since the first one. */
  ms: number
}

/** Puts the day on the chart, one candle long, with room for the rest of it. */
export function setTable(engine: ChartEngine, day: Day, bars: Array<ChartBar>) {
  engine.setSeries({
    series: [{ id: day.id, label: day.name, bars, pricePrecision: 2 }],
  })
  engine.executeCommand({
    type: 'setViewport',
    payload: { startIndex: 0, endIndex: barsIn(day) - 1 },
  })
}

/** Runs the day. Returns what stops it. */
export function replay(
  engine: ChartEngine,
  day: Day,
  onFrame: (reading: Reading) => void,
  onDone: (reading: Reading) => void,
): () => void {
  setTable(engine, day, opening(day))
  const path = pathOf(day)
  const batch: Array<TickUpdate> = Array.from({ length: BATCH }, () => ({
    seriesId: day.id,
    ts: 0,
    price: 0,
    volume: 1,
  }))
  let trades = 0
  let started = 0
  let stopped = false
  let frame = 0

  const step = () => {
    const now = performance.now()
    started ||= now
    while (trades < day.trades && performance.now() - now < SHARE) {
      const count = fill(batch, day, path, trades)
      engine.applyTicks(count === BATCH ? batch : batch.slice(0, count))
      trades += count
    }
    onFrame({ trades, ms: performance.now() - started })
    if (trades < day.trades) {
      frame = requestAnimationFrame(step)
      return
    }
    // The chart draws in the next frame. What is after that frame comes after the
    // drawing.
    frame = requestAnimationFrame(() =>
      setTimeout(() => {
        if (!stopped) onDone({ trades, ms: performance.now() - started })
      }),
    )
  }
  frame = requestAnimationFrame(step)
  return () => {
    stopped = true
    cancelAnimationFrame(frame)
  }
}
