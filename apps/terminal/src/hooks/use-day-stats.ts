// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useMarketData } from '@/lib/market-data-provider'
import { summarizeDay } from '@/lib/day-stats'

const FIVE_MINUTES = 5 * 60_000

/** The hourly candles of the last day, from the venue itself. */
export function useDayBars(market: string, pair: string, enabled = true) {
  const { probeVenueHistory } = useMarketData()
  return useQuery({
    queryKey: ['day-stats', market, pair],
    queryFn: async () => {
      const request = probeVenueHistory(market, pair, '1h', 25, {
        allowWildcardProvider: true,
      })
      return request ? await request : []
    },
    enabled: enabled && Boolean(market) && Boolean(pair),
    staleTime: FIVE_MINUTES,
    refetchInterval: FIVE_MINUTES,
    retry: false,
    refetchOnWindowFocus: false,
  })
}

/**
 * The last 24 hours of one instrument on one venue: where it opened, how far
 * it went both ways, and what changed hands.
 *
 * Read from the venue's own hourly candles rather than from a ticker, because
 * only some of the 22 publish a day's range and a header that shows a high on
 * OKX and nothing on Kraken teaches nobody to look at it. Null until the venue
 * answers, and stays null where it has no history.
 */
export function useDayStats(market: string, pair: string, enabled = true) {
  const { data } = useDayBars(market, pair, enabled)
  return useMemo(() => (data ? summarizeDay(data, Date.now()) : null), [data])
}
