// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A perpetual on the Movers list: new money, or people leaving? */
import type { BulkTickerEntry } from '@pairlens/shared/instrument-types'
import type { Candle } from '@pairlens/shared/types'

/** Price up or down, positions opened or closed. */
export type PerpFlow = 'shortsClose' | 'newLongs' | 'longsClose' | 'newShorts'

export function flowOf(
  change: number,
  interestChange: number | null,
): PerpFlow | null {
  if (interestChange === null) return null
  if (change >= 0) return interestChange >= 0 ? 'newLongs' : 'shortsClose'
  return interestChange >= 0 ? 'newShorts' : 'longsClose'
}

/** Paid out of a position every day, as a fraction. Positive: by the longs. */
export const fundingPerDay = (rate: number, intervalHours: number): number =>
  (rate * 24) / intervalHours

/** One per cent a day is a position that has to be right soon. */
const DEAR = 0.01
/** Under this it is nobody's reason to do anything. */
const NOTHING = 0.000005

export const isDear = (perDay: number): boolean => Math.abs(perDay) >= DEAR

export const whoPays = (rate: number): 'longs' | 'shorts' | 'nobody' =>
  Math.abs(rate) <= NOTHING ? 'nobody' : rate > 0 ? 'longs' : 'shorts'

/**
 * How far the funding bar leans, in per cent of half its width. Ten per cent a
 * day fills it, and a square root keeps the everyday rates in sight.
 */
export const leanOf = (perDay: number): number =>
  Math.min(1, Math.sqrt(Math.abs(perDay) / 0.1)) * 100

/**
 * What it cost at a moment, read between the open and the close of the bar
 * that moment is in. Null when the bars start later than that.
 */
export function priceAt(
  candles: ReadonlyArray<Candle>,
  barMs: number,
  moment: number,
): number | null {
  let before: Candle | undefined
  for (const candle of candles) {
    if (candle.ts > moment) break
    before = candle
  }
  if (!before) return null
  const into = Math.min(1, (moment - before.ts) / barMs)
  return before.open + (before.close - before.open) * into
}

export const changeSince = (
  candles: ReadonlyArray<Candle>,
  barMs: number,
  moment: number,
  price: number,
): number | null => {
  const then = priceAt(candles, barMs, moment)
  return then ? (price / then - 1) * 100 : null
}

/** Under this a day, one order is the whole move. */
const TRADED = 100_000

/**
 * The contract that is traded most for each coin, by the coin. An exchange
 * can list the same one against two dollars, and one with a date on it.
 */
export function busiestContracts(
  entries: ReadonlyArray<BulkTickerEntry>,
): Map<string, BulkTickerEntry> {
  const busiest = new Map<string, BulkTickerEntry>()
  for (const entry of entries) {
    const base = entry.symbol.split('-')[0].toUpperCase()
    const { volume24h } = entry
    if (!base || (volume24h !== undefined && volume24h < TRADED)) continue
    const known = busiest.get(base)
    if (!known || (volume24h ?? 0) > (known.volume24h ?? 0)) {
      busiest.set(base, entry)
    }
  }
  return busiest
}
