// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The candles a script runs on. The editor shows them before there is anything
 * drawn on them, and a run that follows takes the ones that are already there.
 */
import { queryOptions } from '@tanstack/react-query'

import { timeframeToMs } from '@pairlens/shared'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type { Timeframe } from '@pairlens/shared/types'
import { fetchHistoryDepth } from '@/lib/indicators/fetch-depth'

export type CandleTarget = {
  market: string
  pair: string
  timeframe: Timeframe
  /** How many candles. */
  bars: number
}

/** The exchange answered, and it has none. */
export class NoCandlesError extends Error {}

type FetchHistory = (
  market: string,
  pair: string,
  timeframe: string,
  limit: number,
  endTs?: number,
) => Promise<Array<ChartBar>>

const MINUTE = 60_000

export const scriptCandles = (
  fetchHistory: FetchHistory,
  { market, pair, timeframe, bars }: CandleTarget,
) =>
  queryOptions({
    queryKey: ['script-candles', market, pair, timeframe, bars],
    queryFn: async () => {
      // Paged: venues cap a single candles call (OKX at 300), so asking for
      // real depth means walking backwards a page at a time.
      const found = await fetchHistoryDepth(
        (limit, endTs) => fetchHistory(market, pair, timeframe, limit, endTs),
        bars,
      )
      if (found.length === 0) throw new NoCandlesError()
      return found
    },
    // Pressing Run is asking for candles of now. Those of a moment ago will do.
    staleTime: Math.min(MINUTE, timeframeToMs(timeframe) / 5),
    retry: false,
  })
