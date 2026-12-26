// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which venue a result would open on, said BEFORE it is picked.
 *
 * One venue is always in focus on the phone, and it does not list everything.
 * The answer comes from the venues' own snapshots, each one the complete list
 * of what a venue trades. A discovery query filtered by market can not answer
 * a question about a venue: it falls back to other providers when the venue's
 * own call fails.
 */
import { useCallback, useMemo } from 'react'

import { useMobileFocus } from '../../mobile-focus-context'
import { venueKindOf } from '../../lib/venue-kind'
import type { VenueKind } from '../../lib/venue-kind'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useBulkTickerSnapshots } from '@/hooks/use-bulk-ticker-quotes'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { useMarketData } from '@/lib/market-data-provider'
import { normalizePairKey } from '@/lib/pairs'

export type PairRouting = {
  market: string
  /** The name of the venue it opens on. */
  label: string
  kind: VenueKind
  /**
   * The venue in focus published everything it trades and this was not on it.
   * Its own name, because `label` has already moved on to where it would open.
   */
  unlistedOn: string | null
}

export function usePairRouting(): (entry: PairEntry) => PairRouting {
  const { focusedVenue } = useMobileFocus()
  const { markets } = useAvailableMarkets()
  const { availableMarkets: adapters } = useMarketData()
  const resolveMarket = usePreferredMarketResolver()
  const snapshots = useBulkTickerSnapshots()

  const listings = useMemo(
    () =>
      new Map(
        snapshots.map((snapshot) => [
          snapshot.market,
          new Set(
            snapshot.tickers.map((entry) => normalizePairKey(entry.symbol)),
          ),
        ]),
      ),
    [snapshots],
  )

  return useCallback(
    (entry) => {
      const labelOf = (market: string) =>
        markets.find((m) => m.value === market)?.label ?? market.toUpperCase()
      const market = resolveMarket(entry.assetClass)
      const symbol = normalizePairKey(entry.symbol)
      const listed = listings.get(focusedVenue)
      // Only a venue that published a list can say no.
      const unlisted =
        market === focusedVenue && listed !== undefined && !listed.has(symbol)
      const other = unlisted
        ? markets.find(
            (m) =>
              !m.desktopOnly &&
              m.value !== focusedVenue &&
              listings.get(m.value)?.has(symbol),
          )?.value
        : undefined
      const opensOn = other ?? market
      return {
        market: opensOn,
        label: labelOf(opensOn),
        kind: venueKindOf(opensOn, adapters),
        unlistedOn: unlisted ? labelOf(focusedVenue) : null,
      }
    },
    [resolveMarket, listings, focusedVenue, markets, adapters],
  )
}
