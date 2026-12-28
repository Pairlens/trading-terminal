// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A coin on the Movers list: which exchanges have it, which one a click opens,
 * and whether the move is one you could have traded.
 *
 * The list itself comes from an aggregator, so it can say +12% while every
 * exchange says something else. Everything here is worked out from the lists
 * of prices the exchanges themselves sent.
 */
import { USD_PEGGED } from '@pairlens/shared/usd-pegged'
import type { BulkTickersResponse } from '@pairlens/shared/instrument-types'

import type { VerdictTone } from '@/lib/memecoins/verdict'

export type CoinVenue = {
  market: string
  pair: string
  price: number
  /** 24 hours, in per cent. */
  change: number
  /** Traded in 24 hours, in dollars. Null where the exchange says nothing. */
  volume: number | null
}

export type VenuesOf = ReadonlyMap<string, ReadonlyArray<CoinVenue>>

const NOWHERE: ReadonlyArray<CoinVenue> = []

const byVolume = (a: CoinVenue, b: CoinVenue): number =>
  (b.volume ?? -1) - (a.volume ?? -1)

/**
 * The exchanges that list each of these coins, busiest first, with the pair
 * against the dollar that is traded most on each.
 */
export function venuesOf(
  snapshots: ReadonlyArray<BulkTickersResponse>,
  bases: ReadonlySet<string>,
): VenuesOf {
  const found = new Map<string, Array<CoinVenue>>()
  for (const { market, tickers } of snapshots) {
    const here = new Map<string, CoinVenue>()
    for (const { symbol, price, change24h, volume24h } of tickers) {
      const dash = symbol.indexOf('-')
      const base = symbol.slice(0, dash)
      if (dash < 1 || !bases.has(base) || !(price > 0)) continue
      if (!USD_PEGGED.has(symbol.slice(dash + 1))) continue
      const venue = {
        market,
        pair: symbol,
        price,
        change: change24h,
        volume: volume24h ?? null,
      }
      const known = here.get(base)
      if (!known || byVolume(venue, known) < 0) here.set(base, venue)
    }
    for (const [base, venue] of here) {
      const all = found.get(base)
      if (all) all.push(venue)
      else found.set(base, [venue])
    }
  }
  for (const all of found.values()) all.sort(byVolume)
  return found
}

/**
 * Two coins can share a ticker, and an exchange can list a thousand of one as
 * a unit. Three times the price is another thing, not a disagreement.
 */
const SAME_COIN = 3

export function venuesAt(
  venues: VenuesOf,
  base: string,
  price: number,
): ReadonlyArray<CoinVenue> {
  const all = venues.get(base)
  if (!all) return NOWHERE
  const same = all.filter(
    (venue) =>
      venue.price < price * SAME_COIN && venue.price * SAME_COIN > price,
  )
  return same.length === all.length ? all : same
}

/** The exchange somebody chose, or the busiest one when that has no such coin. */
export const opensOn = (
  venues: ReadonlyArray<CoinVenue>,
  chosen: string,
): CoinVenue | null =>
  venues.find((venue) => venue.market === chosen) ?? venues[0] ?? null

// ── Is it a real move? ───────────────────────────────────────────────

/** An exchange has to trade this much for its price to be worth comparing. */
const PRICED = 20_000
const DISAGREE = 1.05
const LITTLE = 0.5
/** Above this it is not little, however large the coin is. */
const LITTLE_AT_MOST = 20_000_000
const CARRIES = 0.75
/** A day below this is a listing and not a market. */
const DESERTED = 1_000
/** What a sector has to do before it explains anything. */
const SECTOR_MOVED = 2
const LIKE_THE_MARKET = 1.5

export type CoinWarning =
  | { kind: 'disagree'; low: CoinVenue; high: CoinVenue }
  | { kind: 'little'; times: number }
  | { kind: 'oneVenue'; market: string; share: number }
  | { kind: 'deserted'; market: string; volume: number }

export type CoinVerdict = {
  tone: VerdictTone
  warnings: Array<CoinWarning>
  /** What it moved like, when nothing is wrong with it. */
  like: 'sector' | 'market' | 'nobody'
}

export function judgeCoin({
  change,
  marketChange,
  sectorChange,
  times,
  venues,
  volume,
}: {
  change: number
  /** Of all coins together, and of its sector. Null when nobody knows. */
  marketChange: number | null
  sectorChange: number | null
  /** Volume for its size, against a typical coin. */
  times: number | null
  venues: ReadonlyArray<CoinVenue>
  /** Traded in 24 hours, everywhere. */
  volume: number | null
}): CoinVerdict {
  const like =
    sectorChange !== null &&
    sectorChange * change > 0 &&
    Math.abs(sectorChange) >= SECTOR_MOVED
      ? 'sector'
      : marketChange !== null &&
          Math.abs(change - marketChange) < LIKE_THE_MARKET
        ? 'market'
        : 'nobody'
  if (venues.length === 0) return { tone: 'unknown', warnings: [], like }

  // Traded elsewhere, on exchanges this build cannot ask. The price and the
  // chart of a listing nobody uses say nothing about the move.
  if (venues.every((venue) => (venue.volume ?? DESERTED) < DESERTED)) {
    const { market, volume: here } = venues[0]
    return {
      tone: 'one',
      warnings: [{ kind: 'deserted', market, volume: here ?? 0 }],
      like,
    }
  }

  const warnings: Array<CoinWarning> = []
  const priced = venues
    .filter((venue) => (venue.volume ?? 0) >= PRICED)
    .sort((a, b) => a.price - b.price)
  const low = priced[0]
  const high = priced[priced.length - 1]
  if (priced.length > 1 && high.price / low.price > DISAGREE) {
    warnings.push({ kind: 'disagree', low, high })
  }
  if (times !== null && times < LITTLE && (volume ?? 0) < LITTLE_AT_MOST) {
    warnings.push({ kind: 'little', times })
  }
  // What we can ask is not every exchange, so the whole is at least what the
  // aggregator counted.
  const all = Math.max(
    volume ?? 0,
    venues.reduce((sum, venue) => sum + (venue.volume ?? 0), 0),
  )
  const share = all > 0 ? (venues[0].volume ?? 0) / all : 0
  if (share > CARRIES) {
    warnings.push({ kind: 'oneVenue', market: venues[0].market, share })
  }
  return {
    tone:
      warnings.length === 0
        ? 'none'
        : warnings.length > 1 || warnings[0].kind === 'disagree'
          ? 'bad'
          : 'one',
    warnings,
    like,
  }
}

/** Rows there is room for under "Where it trades". */
const SHOWN = 5

/**
 * The exchanges to name: where a click goes first, then the two that disagree
 * when there are, then the busiest.
 */
export function venuesToShow(
  venues: ReadonlyArray<CoinVenue>,
  chosen: string,
  warning?: CoinWarning,
): Array<CoinVenue> {
  const own = venues.find((venue) => venue.market === chosen)
  const first = [
    ...(own ? [own] : []),
    ...(warning?.kind === 'disagree' ? [warning.high, warning.low] : []),
  ]
  // The chosen one has a row of its own where it does not list the coin.
  return [...new Set([...first, ...venues])].slice(0, own ? SHOWN : SHOWN - 1)
}
