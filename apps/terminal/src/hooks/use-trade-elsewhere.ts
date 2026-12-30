// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'

import type { TradeElsewhere } from '@/lib/venues/trade-elsewhere'
import type { MarketOption } from '@/hooks/use-available-markets'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useVenueListings } from '@/hooks/use-venue-listings'
import { useCountrySetting } from '@/lib/region-settings'
import { tradeElsewhere } from '@/lib/venues/trade-elsewhere'
import { useCredentialsStore } from '@/stores/credentials-store'

/**
 * The other exchanges for this pair, and the one to lead with: an exchange the
 * user has an account on that has SAID it lists the pair. Until one has, there
 * is nothing to lead with, so a button never offers a switch to a dead ticket.
 */
export function useTradeElsewhere(
  market: string,
  pairKey: string,
): TradeElsewhere & { ready: MarketOption | null } {
  const { markets } = useAvailableMarkets()
  const credentials = useCredentialsStore((s) => s.credentials)
  const country = useCountrySetting()
  const elsewhere = useMemo(
    () => tradeElsewhere(market, markets, credentials, country),
    [country, credentials, market, markets],
  )
  const statuses = useVenueListings(pairKey, elsewhere.withAccount)
  const ready =
    elsewhere.withAccount.find((v) => statuses[v.value] === 'listed') ?? null

  return { ...elsewhere, ready }
}
