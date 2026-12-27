// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which exchanges the big trades of a coin are read from, and under what name.
 *
 * Dollars trade as USDT on most of them and as USD on Coinbase and Kraken, and
 * the large orders of both are orders for the same coin. So each venue is
 * asked for its own busiest dollar pair rather than for the one on the chart.
 *
 * Every venue is one more live stream, so only the busiest few are read. The
 * one on the chart always is.
 */
import type { BulkTickersResponse } from '@pairlens/shared/instrument-types'

/** What a dollar goes by on an exchange. */
export const DOLLARS = ['USDT', 'USD', 'USDC']
export const MAX_VENUES = 8

/** Dollars in one unit of a currency, or null when no exchange says. */
export function dollarsIn(
  quote: string,
  snapshots: ReadonlyArray<BulkTickersResponse>,
): number | null {
  if (DOLLARS.includes(quote)) return 1
  const direct = DOLLARS.map((dollar) => `${quote}-${dollar}`)
  const inverse = DOLLARS.map((dollar) => `${dollar}-${quote}`)
  for (const { tickers } of snapshots) {
    for (const { symbol, price } of tickers) {
      if (!(price > 0)) continue
      if (direct.includes(symbol)) return price
      if (inverse.includes(symbol)) return 1 / price
    }
  }
  return null
}

export type TradeSource = {
  market: string
  pair: string
  /** What it traded in a day, in its quote. Null when the venue does not say. */
  dayVolume: number | null
}

export function pickTradeSources({
  market,
  pair,
  venues,
  snapshots,
}: {
  /** The venue and pair on the chart. */
  market: string
  pair: string
  /** The other venues that trade the same kind of thing and can be reached. */
  venues: ReadonlyArray<string>
  snapshots: ReadonlyArray<BulkTickersResponse>
}): Array<TradeSource> {
  const [base, quote, settle] = pair.split('-')
  const names =
    quote && !settle && DOLLARS.includes(quote)
      ? DOLLARS.map((dollar) => `${base}-${dollar}`)
      : [pair]
  const listed = new Map(
    snapshots.map((snapshot) => [
      snapshot.market,
      snapshot.tickers
        .filter((ticker) => names.includes(ticker.symbol))
        .sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0)),
    ]),
  )
  const own = listed.get(market)?.find((ticker) => ticker.symbol === pair)
  const others = [...new Set(venues)]
    .filter((venue) => venue !== market)
    .flatMap((venue): Array<TradeSource> => {
      const known = listed.get(venue)
      // No list of what it trades: only a perp venue, which is asked by name.
      if (!known)
        return settle ? [{ market: venue, pair, dayVolume: null }] : []
      if (known.length === 0) return []
      const [{ symbol, volume24h }] = known
      return [{ market: venue, pair: symbol, dayVolume: volume24h ?? null }]
    })
    .sort((a, b) => (b.dayVolume ?? 0) - (a.dayVolume ?? 0))
  return [
    { market, pair, dayVolume: own?.volume24h ?? null },
    ...others.slice(0, MAX_VENUES - 1),
  ]
}
