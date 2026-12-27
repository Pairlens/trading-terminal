// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which of a dozen settlement days are worth a button, and what the numbers
 * beside them mean.
 */
import type { OptionsExpiry } from '@pairlens/shared/instrument-types'

const DAY_MS = 86_400_000
const MOST = 5

/**
 * The next one worth looking at, and then each time the busiest of the days
 * about two to four times further out: tomorrow, this week, next week, next
 * month, next quarter.
 */
export function chooseExpiries(
  expiries: ReadonlyArray<OptionsExpiry>,
  now: number,
): Array<OptionsExpiry> {
  const ahead = expiries.filter((one) => one.expiry - now > DAY_MS / 2)
  const chosen = ahead.slice(0, 1)
  while (chosen.length < MOST) {
    const last = chosen.at(-1)
    if (!last) break
    const away = last.expiry - now
    const later = ahead.filter((one) => one.expiry - now >= away * 1.8)
    if (later.length === 0) break
    const near = later.filter((one) => one.expiry - now <= away * 4.5)
    const next =
      near.length > 0
        ? near.reduce((a, b) => (b.openInterest > a.openInterest ? b : a))
        : later[0]
    chosen.push(next)
  }
  return chosen
}

/** The day to start on: the first at least three days away. */
export function firstExpiry(
  chosen: ReadonlyArray<OptionsExpiry>,
  now: number,
): OptionsExpiry | undefined {
  return chosen.find((one) => one.expiry - now >= 3 * DAY_MS) ?? chosen.at(-1)
}

export type Leaning = 'cover' | 'rise' | 'even'

/** What the puts held for every call say. */
export function leaning(putCallRatio: number): Leaning {
  if (putCallRatio > 1.05) return 'cover'
  return putCallRatio < 0.9 ? 'rise' : 'even'
}

/** Both edges of the range at `along` (0 is now, 1 is the day itself). */
export function rangeAt(
  price: number,
  movePct: number,
  along: number,
): { low: number; high: number } {
  // Distance grows with the square root of time.
  const away = (movePct / 100) * Math.sqrt(along)
  return { low: price * (1 - away), high: price * (1 + away) }
}
