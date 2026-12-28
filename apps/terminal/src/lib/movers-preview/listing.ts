// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Something that started trading: does anybody trade it, and can you leave. */
import type { VerdictTone } from '@/lib/memecoins/verdict'

/** A day of trading below this is nobody. */
const HARDLY = 20_000

export type ListingReading = 'nobody' | 'onlyHere' | 'elsewhere' | 'unknown'

export function readListing(
  /** What its exchange traded in a day, in dollars. Null when it has not said. */
  volume: number | null,
  /** Other exchanges that have it. */
  others: number,
): { kind: ListingReading; tone: VerdictTone } {
  if (volume === null) return { kind: 'unknown', tone: 'unknown' }
  if (volume < HARDLY) return { kind: 'nobody', tone: 'bad' }
  return { kind: others > 0 ? 'elsewhere' : 'onlyHere', tone: 'none' }
}

/** What the way out of a pool is measured with. */
export const TRY_OUT_USD = 1_000

/**
 * The part of a sale of `TRY_OUT_USD` the pool keeps, because the price moves
 * while you sell. Worked out for a pool that spreads its money over every
 * price, which is what a new one does.
 */
export const costToLeave = (reserveUsd: number): number =>
  TRY_OUT_USD / (reserveUsd / 2 + TRY_OUT_USD)

const DEAR = 0.05
const NOTABLE = 0.02
/** So many have bought that somebody should have sold. */
const SHOULD_HAVE_SOLD = 20

export type PoolReading = 'noSales' | 'hardToLeave' | 'open'

export function readPool({
  buys,
  reserveUsd,
  sells,
}: {
  /** Null when nobody counted them. */
  buys: number | null
  reserveUsd: number
  sells: number | null
}): { kind: PoolReading; tone: VerdictTone } {
  if (sells === 0 && (buys ?? 0) >= SHOULD_HAVE_SOLD) {
    return { kind: 'noSales', tone: 'bad' }
  }
  const cost = costToLeave(reserveUsd)
  if (cost < NOTABLE) return { kind: 'open', tone: 'none' }
  return { kind: 'hardToLeave', tone: cost < DEAR ? 'one' : 'bad' }
}

/** A share sold as a coin next to the share itself: 0.03 is 3% dearer. */
export const againstShare = (here: number, share: number): number =>
  here / share - 1

/** Below this the two cost the same. */
export const APART = 0.01
