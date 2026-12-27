// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The arithmetic of the replay. Everything on screen follows from the day and
// one clock in seconds, so the slider can put it anywhere and it looks the same
// as when it played up to there.
import { CANDLES } from './days'
import type { Day } from './days'
import type { Candle } from '@/lib/market'

/** The address is typed, and then the page is there. The chart starts to move
 * a moment later. */
export const TYPED = 0.9
export const LOADED = 1.3
export const LEAD = 1.7

const MINUTE = 60_000
const FIELDS = 5

const indexOf = (day: Day, time: string) => {
  const { start, minutes } = CANDLES[day.id]
  return (Date.parse(time) - Date.parse(start)) / (minutes * MINUTE)
}

const candleAt = (day: Day, index: number): Candle => {
  const all = CANDLES[day.id].candles
  const [open, high, low, close, volume] = all.slice(
    index * FIELDS,
    (index + 1) * FIELDS,
  )
  return { open, high, low, close, volume }
}

/** How long a day plays, in seconds. */
export const lengthOf = (day: Day) =>
  LEAD + (indexOf(day, day.to) - indexOf(day, day.from)) / day.speed

/** The second at which a moment of the day comes by. */
export const secondOf = (day: Day, time: string) =>
  LEAD + (indexOf(day, time) - indexOf(day, day.from)) / day.speed

/** A candle that is still open. It goes to its nearer end first and then to the
 * other one, the way most of them do. */
export function forming(whole: Candle, share: number): Candle {
  const { open, high, low, close, volume } = whole
  const path =
    close >= open ? [open, low, high, close] : [open, high, low, close]
  const legs = [0, 1, 2].map((leg) => Math.abs(path[leg + 1] - path[leg]))
  let left = share * (legs[0] + legs[1] + legs[2])
  let price = open
  let top = open
  let bottom = open
  for (const [leg, long] of legs.entries()) {
    const gone = Math.min(left, long)
    price = path[leg] + Math.sign(path[leg + 1] - path[leg]) * gone
    top = Math.max(top, price)
    bottom = Math.min(bottom, price)
    left -= gone
    if (left <= 0) break
  }
  return { open, high: top, low: bottom, close: price, volume: volume * share }
}

export interface Frame {
  /** The candles in sight, the first one half out of it on the left. */
  candles: Array<Candle>
  /** How far the first one is from the left edge, in candles: 0 to -1. */
  offset: number
  low: number
  high: number
  price: number
  /** Against the start of the replay, in percent. */
  change: number
  /** Which of the day's moments it is in. */
  moment: number
  /** Where each moment with a mark is, in candles from the left edge. */
  marks: Array<{ at: number; name: string; side: 'over' | 'under' }>
  time: Date
}

export function frameAt(day: Day, clock: number): Frame {
  const start = indexOf(day, day.from)
  const end = indexOf(day, day.to)
  const now = Math.min(end, start + Math.max(0, clock - LEAD) * day.speed)
  // The last one of all is shown closed, and not as a new one that is empty.
  const last = Math.min(Math.floor(now), end - 1)
  const share = now - last
  const first = last - day.slots
  const candles = Array.from({ length: day.slots }, (_, i) =>
    candleAt(day, first + i),
  )
  candles.push(forming(candleAt(day, last), share))

  // The candle on its way out gives its room back little by little.
  const kept = candles.slice(1)
  const ends = (list: Array<Candle>) => [
    Math.min(...list.map(({ low }) => low)),
    Math.max(...list.map(({ high }) => high)),
  ]
  const [wideLow, wideHigh] = ends(candles)
  const [low, high] = ends(kept)
  const mix = (from: number, to: number) => from + (to - from) * share

  const price = candles[candles.length - 1].close
  const base = candleAt(day, start).open
  const passed = day.moments.filter(({ at }) => indexOf(day, at) <= now)
  return {
    candles,
    offset: -share,
    low: mix(wideLow, low),
    high: mix(wideHigh, high),
    price,
    change: (price / base - 1) * 100,
    moment: Math.max(0, passed.length - 1),
    marks: passed.flatMap(({ at, mark }) =>
      mark ? [{ at: indexOf(day, at) - first - share, ...mark }] : [],
    ),
    time: new Date(
      Date.parse(CANDLES[day.id].start) +
        Math.floor(now * CANDLES[day.id].minutes) * MINUTE,
    ),
  }
}

/** Round prices for the axis, about four of them. */
export function ticks(low: number, high: number): Array<number> {
  const raw = (high - low) / 4
  const unit = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((q) => q * unit).find((q) => q >= raw)!
  const prices: Array<number> = []
  const first = Math.max(1, Math.ceil(low / step))
  for (let k = first; k * step < high; k++) prices.push(k * step)
  return prices
}
