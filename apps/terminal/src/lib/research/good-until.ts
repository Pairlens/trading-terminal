// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How long an answer holds, and whether it still does.
 *
 * Everything that is written about a market goes stale, and a report that does
 * not say when is worse than none. So each one has a last day, and where a
 * price would end it sooner, that price too. The writer proposes both and the
 * terminal settles them: never longer than the question allows, never past the
 * day a company reports, and a price only where the chart really turned.
 *
 * Looking whether it still holds takes a calendar and closed candles. No AI
 * is asked, so it costs nothing however many reports there are.
 */
import { TIMEFRAME_TO_MS } from '@pairlens/shared/timeframe'
import { RECIPES } from './ask'
import type { ResearchAsk } from './ask'
import type { GoodUntil, OutOfDate } from './report'
import type { Candle } from '@pairlens/shared/types'

export const DAY_MS = 86_400_000

/** The last moment of the day a moment is in, where the user is. */
export function endOfDay(at: number): number {
  return new Date(at).setHours(23, 59, 59, 999)
}

/**
 * A day out of a page, which is a date and no moment. It is kept as midnight
 * UTC and shown and counted as that date wherever somebody is.
 */
export function endOfDate(utcMidnight: number): number {
  const date = new Date(utcMidnight)
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    23,
    59,
    59,
    999,
  ).getTime()
}

/** A price that is further off than this is not what ends a report. */
const FARTHEST = 3

export type Proposed = {
  until?: number
  why?: string
  above?: number
  below?: number
}

export type PriceLimits = Omit<
  NonNullable<GoodUntil['price']>,
  'above' | 'below'
> & { last: number }

export function settleGoodUntil(
  { question }: ResearchAsk,
  proposed: Proposed,
  {
    now,
    numbersAt,
    price,
  }: {
    now: number
    /** The next report of the company, as midnight UTC of its day. */
    numbersAt?: number | null
    /** Whose price can end it. Left out where there is no chart. */
    price?: PriceLimits | null
  },
): GoodUntil {
  const oldest = endOfDay(now + RECIPES[question].days * DAY_MS)
  const days: Array<GoodUntil> = [{ day: oldest, because: 'age' }]
  if (numbersAt) days.push({ day: endOfDate(numbersAt), because: 'numbers' })
  if (proposed.until && proposed.why)
    days.push({
      day: endOfDate(proposed.until),
      because: 'event',
      event: proposed.why,
    })
  const [first = days[0]] = days
    // Today is not a day an answer from today can end on.
    .filter(({ day }) => day > endOfDay(now))
    .sort((a, b) => a.day - b.day)

  if (!price) return first
  const { last, ...where } = price
  const above =
    proposed.above && proposed.above > last && proposed.above < last * FARTHEST
      ? proposed.above
      : undefined
  const below =
    proposed.below && proposed.below < last && proposed.below > last / FARTHEST
      ? proposed.below
      : undefined
  return above === undefined && below === undefined
    ? first
    : {
        ...first,
        price: {
          ...where,
          ...(above === undefined ? {} : { above }),
          ...(below === undefined ? {} : { below }),
        },
      }
}

/** Null while it holds. The day counts as over when it is over. */
export function outByDay({ day }: GoodUntil, now: number): OutOfDate | null {
  return now > day ? { at: day, by: 'day' } : null
}

/**
 * The first candle that closed past a limit. A wick through it is not a close,
 * and a candle that had closed when the report was written is no news to it.
 */
export function outByPrice(
  { price }: GoodUntil,
  candles: ReadonlyArray<Candle>,
  since: number,
  now: number,
): OutOfDate | null {
  if (!price) return null
  const length = TIMEFRAME_TO_MS[price.frame]
  for (const { ts, close } of [...candles].sort((a, b) => a.ts - b.ts)) {
    const at = ts + length
    if (at <= since || at > now) continue
    if (price.above !== undefined && close > price.above)
      return { at, by: 'above', close }
    if (price.below !== undefined && close < price.below)
      return { at, by: 'below', close }
  }
  return null
}

/** When a candle it waits for closes next. */
export function nextCloseOf(
  { price }: GoodUntil,
  checkedTo: number,
): number | null {
  if (!price) return null
  const length = TIMEFRAME_TO_MS[price.frame]
  return (Math.floor(checkedTo / length) + 1) * length
}
