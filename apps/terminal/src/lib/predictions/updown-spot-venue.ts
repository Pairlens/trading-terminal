// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which exchange's tape stands beside an up/down contract.
 *
 * No exchange is the settlement source: both prediction venues settle on an
 * index average. What a tape has to get right is the CURRENCY, because that is
 * the larger error. BTC against USDT ran 12 basis points above BTC against
 * dollars on 2026-12-23, a steady offset that reads as "Up is winning" on a
 * flat window. Within a currency one deep venue is as good as another, and the
 * two named here answer in a browser as well as on desktop.
 */
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { BulkTickersResponse } from '@pairlens/shared/instrument-types'
import { venuePluginsFor } from '@/lib/venues/venue-plugins'

const SPOT_VENUES: Record<string, string> = { USD: 'kraken' }
const DEFAULT_SPOT_VENUE = 'binance'

/** Where to read the tape for a `spotPair`, before the user's own preference. */
export function spotVenueFor(pair: string): string {
  return (
    SPOT_VENUES[pair.slice(pair.lastIndexOf('-') + 1)] ?? DEFAULT_SPOT_VENUE
  )
}

export type UpDownSpotVenue = {
  market: string
  /** The connector's own display name, for the card to credit. */
  label: string
}

/** The pair's own venue when its connector is active, `fallback` otherwise. */
export function pickUpDownSpotVenue(
  plugins: Array<PluginInstance>,
  pair: string,
  fallback: string,
): UpDownSpotVenue {
  const venues = venuePluginsFor(plugins, 'market-data:ticker', 'crypto-spot')
  const wanted = spotVenueFor(pair)
  const venue =
    venues.find((v) => v.market === wanted) ??
    venues.find((v) => v.market === fallback)
  return {
    market: venue?.market ?? fallback,
    label: venue?.label ?? fallback,
  }
}

/**
 * Spot for a board row, out of the bulk snapshots.
 *
 * The pair's own venue first, so the board, the candles and the focus card all
 * read one tape. Taking the first snapshot that lists the pair is right for a
 * watchlist and wrong here: thin dollar books drift, and Bitfinex's BTC/USD sat
 * 16 basis points above Kraken's on 2026-12-23, which is most of the distance
 * an hourly window travels.
 */
export function updownSpotPrice(
  snapshots: Array<BulkTickersResponse>,
  pair: string,
): number | undefined {
  const wanted = spotVenueFor(pair)
  const priceOn = (snapshot: BulkTickersResponse | undefined) =>
    snapshot?.tickers.find((t) => t.symbol === pair)?.price
  const own = priceOn(snapshots.find((s) => s.market === wanted))
  if (own !== undefined) return own
  for (const snapshot of snapshots) {
    const price = priceOn(snapshot)
    if (price !== undefined) return price
  }
  return undefined
}
