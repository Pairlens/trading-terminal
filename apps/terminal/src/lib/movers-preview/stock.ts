// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A stock on the Movers list: is it the company, or is it everything? */
import type { Candle } from '@pairlens/shared/types'

/** Reports this close can make any other reading of the day worthless. */
const SOON_DAYS = 2
const MOVED = 0.1
const LIKE_THE_MARKET = 0.3

/** Funds that hold one thing, so their day is the day of that thing. */
const HOLDS = {
  bitcoin: 'IBIT FBTC GBTC BITB ARKB HODL BTCO EZBC BTC'.split(' '),
  ether: 'ETHA ETHE FETH ETHV ETH'.split(' '),
  sp500: 'SPY VOO IVV SPLG'.split(' '),
} as const

export type Follows = keyof typeof HOLDS

export const followsOf = (symbol: string): Follows | null =>
  (Object.keys(HOLDS) as Array<Follows>).find((what) =>
    (HOLDS[what] as ReadonlyArray<string>).includes(symbol),
  ) ?? null

export type StockVerdict =
  | 'reports'
  | 'follows'
  | 'against'
  | 'with'
  | 'more'
  | 'less'
  /** Nobody said what the market did. */
  | 'alone'

export function judgeStock({
  change,
  follows,
  marketChange,
  reportsIn,
}: {
  change: number
  /** What it holds, when that is one thing. */
  follows: Follows | null
  marketChange: number | null
  /** Days until it reports, when that is known. */
  reportsIn: number | null
}): StockVerdict {
  if (reportsIn !== null && reportsIn >= 0 && reportsIn <= SOON_DAYS) {
    return 'reports'
  }
  if (follows) return 'follows'
  if (marketChange === null) return 'alone'
  if (change * marketChange < 0 && Math.abs(change) > MOVED) return 'against'
  if (Math.abs(change - marketChange) < LIKE_THE_MARKET) return 'with'
  // Down 4% on a day the market lost 1% is more of the same, not less.
  return Math.abs(change) > Math.abs(marketChange) ? 'more' : 'less'
}

const newYorkDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const newYorkClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** That day is the one New York is in. */
const isToday = (day: Candle, now: number): boolean =>
  newYorkDay.format(day.ts) === newYorkDay.format(now)

/** "Thursday", when the last day anybody traded is not today. */
export const earlierDay = (
  day: Candle,
  now: number,
  language: string,
): string | null =>
  isToday(day, now)
    ? null
    : new Intl.DateTimeFormat(language, {
        timeZone: 'America/New_York',
        weekday: 'long',
      }).format(day.ts)

/** The closes of the last day anybody traded, from bell to bell. */
export function lastSession(candles: ReadonlyArray<Candle>): Array<number> {
  const inside = candles.filter(({ ts }) => {
    const clock = newYorkClock.format(ts)
    return clock >= '09:30' && clock < '16:00'
  })
  const last = inside.at(-1)
  if (!last) return []
  const day = newYorkDay.format(last.ts)
  return inside
    .filter(({ ts }) => newYorkDay.format(ts) === day)
    .map(({ close }) => close)
}

/** Sessions in a week, in a month, and what makes a usual day. */
const WEEK = 5
const MONTH = 21
const USUAL = 20

export type StockDays = {
  /** The close before the last session, which its chart is measured against. */
  before: number | null
  /** In per cent, to `price`. */
  week: number | null
  month: number | null
  /** The last day's shares, against the twenty days before it. */
  times: number | null
}

/** What the days say, oldest first, the last one being today or the last. */
export function stockDays(
  candles: ReadonlyArray<Candle>,
  price: number,
): StockDays {
  const ago = (sessions: number): number | null =>
    candles.at(-1 - sessions)?.close ?? null
  const since = (sessions: number): number | null => {
    const then = ago(sessions)
    return then ? (price / then - 1) * 100 : null
  }
  const earlier = candles.slice(-1 - USUAL, -1)
  const usual =
    earlier.reduce((sum, candle) => sum + candle.volume, 0) / earlier.length
  const last = candles.at(-1)
  return {
    before: ago(1),
    week: since(WEEK),
    month: since(MONTH),
    times: last && usual > 0 ? last.volume / usual : null,
  }
}

/** That day is over, so its volume can be held against whole days. */
export const isOver = (day: Candle, now: number): boolean =>
  !isToday(day, now) || newYorkClock.format(now) >= '16:00'

/** Quietly no answer where fewer than three can say something. */
export function average(values: ReadonlyArray<number>): number | null {
  return values.length < 3
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length
}

/** Words of a name that say what kind of company it is, not which. */
const LEGAL =
  /[,.]?\s+(?:inc|incorporated|corp|corporation|company|co|ltd|limited|plc|holdings?|group|technologies|technology|platforms|class [a-c]|common stock|n\.?v|s\.?a|the)\b\.?/gi

/** "Micron Technology Inc" as people say it: Micron. */
export function shortCompanyName(name: string): string {
  const short = name.replace(LEGAL, '').replace(/\s+/g, ' ').trim()
  return short || name
}

/** A story is about a company when its title says the name or the ticker. */
export function isAbout(title: string, symbol: string, name: string): boolean {
  const short = shortCompanyName(name)
  const says = (word: string, flags: string) =>
    new RegExp(
      `(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
      flags,
    ).test(title)
  return (
    (short.length > 2 && says(short, 'iu')) ||
    // A ticker of one or two letters is also a word.
    (symbol.length > 2 && says(symbol, 'u'))
  )
}
