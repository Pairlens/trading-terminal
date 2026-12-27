// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a month, a weekday or an hour did before.
 *
 * The one still running is never counted: a December that is 17% down on the
 * 27th is not a December yet, and counting it would let today's move argue for
 * itself.
 */
import type { Candle } from '@pairlens/shared/types'

export type SeasonStat = {
  /** The middle move for a month, the average for a weekday, in percent. */
  move: number
  /** How many ended higher, of how many. */
  up: number
  of: number
}

export type MonthCell = { year: number; month: number; move: number }

export type MonthSeason = {
  /** Newest year first. */
  years: Array<number>
  cells: Array<MonthCell>
  /** January first; null for a month that never finished in this history. */
  stats: Array<SeasonStat | null>
  /** This month so far. */
  running: MonthCell | null
}

const DAY_MS = 86_400_000

/**
 * The day a candle is about, which is not always the day it opens on: OKX and
 * four more open theirs at 16:00 UTC, midnight in Hong Kong, and by the clock
 * their October would start in September. Its middle is never in doubt.
 */
export const dayOf = (candle: { ts: number }) =>
  new Date(candle.ts + DAY_MS / 2)
const monthOf = (candle: Candle) => new Date(candle.ts + 15 * DAY_MS)

const change = (candle: Candle) =>
  candle.open > 0 ? (candle.close / candle.open - 1) * 100 : 0

export function monthSeason(
  candles: ReadonlyArray<Candle>,
  now: number,
): MonthSeason {
  const today = new Date(now)
  // The month a coin was listed is half a month, and its first trade can be at
  // a thousandth of the price: Bitcoin's own September 2017 reads +63,340%.
  const cells: Array<MonthCell> = candles.slice(1).map((candle) => {
    const date = monthOf(candle)
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth(),
      move: change(candle),
    }
  })
  const running =
    cells.find(
      (cell) =>
        cell.year === today.getUTCFullYear() &&
        cell.month === today.getUTCMonth(),
    ) ?? null
  const stats = Array.from({ length: 12 }, (_, month) =>
    statOf(
      cells
        .filter((cell) => cell !== running && cell.month === month)
        .map((cell) => cell.move),
      median,
    ),
  )
  return {
    years: [...new Set(cells.map((cell) => cell.year))].sort((a, b) => b - a),
    cells,
    stats,
    running,
  }
}

/** Monday first. A day is the exchange's, whenever it opens. */
export function weekdaySeason(
  candles: ReadonlyArray<Candle>,
  now: number,
): Array<SeasonStat | null> {
  const days: Array<Array<number>> = Array.from({ length: 7 }, () => [])
  for (const candle of candles) {
    if (candle.ts + DAY_MS > now) continue
    days[mondayFirst(dayOf(candle).getUTCDay())].push(change(candle))
  }
  return days.map((moves) => statOf(moves, mean))
}

/**
 * How far the price travels inside each hour of the day, on the reader's own
 * clock. Which way it went is a coin toss at this size, so only the distance
 * is worth showing.
 */
export function hourSeason(
  candles: ReadonlyArray<Candle>,
  now: number,
  /** Minutes to add to UTC to get the reader's time. */
  offsetMinutes: number,
): Array<number | null> {
  const hours: Array<Array<number>> = Array.from({ length: 24 }, () => [])
  for (const candle of candles) {
    if (candle.ts + 3_600_000 > now || !(candle.low > 0)) continue
    const local = new Date(candle.ts + offsetMinutes * 60_000)
    hours[local.getUTCHours()].push((candle.high / candle.low - 1) * 100)
  }
  return hours.map((ranges) => (ranges.length > 0 ? mean(ranges) : null))
}

export const mondayFirst = (day: number) => (day + 6) % 7

/**
 * The longest of several monthly histories, the first of them winning unless
 * another goes back a good deal further. One that stopped is not a history:
 * Kraken Futures answers with months that end in 2022.
 */
export function longestMonths(
  histories: ReadonlyArray<ReadonlyArray<Candle>>,
  now: number,
): { index: number; candles: Array<Candle> } | null {
  let best: { index: number; candles: Array<Candle> } | null = null
  for (const [index, candles] of histories.entries()) {
    const last = candles.at(-1)
    if (!last || now - last.ts > 45 * DAY_MS) continue
    if (best && candles.length < best.candles.length * 1.25) continue
    best = { index, candles: [...candles] }
  }
  return best
}

/**
 * Daily candles into months, for a venue that has no monthly ones. The first
 * can be half a month, which is the one `monthSeason` leaves out anyway.
 */
export function monthsFromDays(days: ReadonlyArray<Candle>): Array<Candle> {
  const months = new Map<number, Candle>()
  for (const day of [...days].sort((a, b) => a.ts - b.ts)) {
    const date = dayOf(day)
    const ts = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
    const month = months.get(ts)
    if (!month) {
      months.set(ts, { ...day, ts })
      continue
    }
    month.high = Math.max(month.high, day.high)
    month.low = Math.min(month.low, day.low)
    month.close = day.close
    month.volume += day.volume
  }
  return [...months.values()]
}

function statOf(
  moves: Array<number>,
  middle: (moves: Array<number>) => number,
): SeasonStat | null {
  if (moves.length === 0) return null
  return {
    move: middle(moves),
    up: moves.filter((move) => move > 0).length,
    of: moves.length,
  }
}

function mean(values: Array<number>): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/** One month that went up 400% must not speak for all the others. */
function median(values: Array<number>): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}
