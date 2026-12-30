// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect } from 'react'

import type { Closed } from '@pairlens/plugins/venue-countries'
import type { OrderInHand } from '@/lib/venues/closed-here'
import { track } from '@/lib/analytics-events'
import { useCountrySetting } from '@/lib/region-settings'
import { closedHere, closedToOrder } from '@/lib/venues/closed-here'

/** Why a venue is closed where they live, or null. Follows Settings. */
export function useClosedHere(
  market: string,
  mode?: 'paper' | 'live',
): Closed | null {
  const country = useCountrySetting()
  return closedHere(market, { country, ...(mode ? { mode } : {}) })
}

/**
 * Why the order in a ticket may not go out, or null. Somebody who has an
 * account at a closed venue can still sell and close there.
 */
export function useClosedToOrder(order: OrderInHand | null): Closed | null {
  const country = useCountrySetting()
  return order && closedToOrder(order, country)
}

/** Counts that somebody was told so, where a ticket or a key form would be. */
export function useClosedShown(market: string): void {
  useEffect(() => track('geo_restriction_shown', { venue: market }), [market])
}
