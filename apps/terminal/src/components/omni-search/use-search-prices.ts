// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The prices beside the results.
 *
 * One snapshot per venue, so a list of forty rows costs no request of its own.
 * A row is priced by the venue it opens on, and by another one only when that
 * venue has not answered: the number in the list is the number on the chart.
 */
import { useCallback, useMemo } from 'react'
import { normalizeInstrumentClass } from '@pairlens/shared/market-ref'
import type { MarketRef } from '@pairlens/shared/market-ref'

import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import {
  EMPTY_SNAPSHOTS,
  useBulkTickerSnapshots,
} from '@/hooks/use-bulk-ticker-quotes'
import { useOnline } from '@/hooks/use-online'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { entryToMarketRef } from '@/lib/market-ref/entry'

export type SearchQuote = { price: number; change24h: number }

/** A quote, that one is on its way, or that nobody publishes one in bulk. */
export type SearchPrice = SearchQuote | 'waiting' | null

export type SearchPrices = {
  refOf: (pair: PairEntry) => MarketRef
  priceOf: (pair: PairEntry) => SearchPrice
  /** What one venue asks for one pair, for comparing two of them. */
  priceAt: (market: string, id: string) => number | null
  online: boolean
  /** When the newest of these prices was read, null before the first. */
  pricedAt: number | null
}

/** Classes whose venues publish every price in one request. */
const PRICED_IN_BULK = new Set(['spot', 'perp', 'stocks'])

/**
 * @param marketOf  which venue a pair opens on, where that is not simply the
 *                  one its class prefers
 */
export function useSearchPrices(
  marketOf?: (pair: PairEntry) => string,
): SearchPrices {
  const snapshots = useBulkTickerSnapshots()
  const resolveMarket = usePreferredMarketResolver()
  const online = useOnline()

  const byVenue = useMemo(
    () =>
      new Map(
        snapshots.map((snapshot) => [
          snapshot.market,
          new Map(snapshot.tickers.map((ticker) => [ticker.symbol, ticker])),
        ]),
      ),
    [snapshots],
  )

  const refOf = useCallback(
    (pair: PairEntry) =>
      entryToMarketRef(
        pair,
        marketOf ? marketOf(pair) : resolveMarket(pair.assetClass),
      ),
    [marketOf, resolveMarket],
  )

  const priceOf = useCallback(
    (pair: PairEntry): SearchPrice => {
      const ref = refOf(pair)
      const cls = normalizeInstrumentClass(ref.cls)
      if (!cls || !PRICED_IN_BULK.has(cls)) return null
      const own = byVenue.get(ref.market)?.get(ref.id)
      if (own) return own
      for (const quotes of byVenue.values()) {
        const other = quotes.get(ref.id)
        if (other) return other
      }
      return snapshots === EMPTY_SNAPSHOTS && online ? 'waiting' : null
    },
    [refOf, byVenue, snapshots, online],
  )

  const priceAt = useCallback(
    (market: string, id: string) => byVenue.get(market)?.get(id)?.price ?? null,
    [byVenue],
  )

  const pricedAt = useMemo(
    () =>
      snapshots.length > 0 ? Math.max(...snapshots.map((s) => s.ts)) : null,
    [snapshots],
  )

  return useMemo(
    () => ({ refOf, priceOf, priceAt, online, pricedAt }),
    [refOf, priceOf, priceAt, online, pricedAt],
  )
}
