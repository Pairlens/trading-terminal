// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Candles for a panel that reads a market instead of charting it.
 *
 * Always from the venue itself: a panel that says "on OKX" must not be handed
 * another exchange's history because OKX was slow. A chain is the exception,
 * as everywhere: nobody but a data provider publishes candles for one.
 */
import { useMemo } from 'react'
import { queryOptions, useQueries } from '@tanstack/react-query'

import { timeframeToMs } from '@pairlens/shared'
import type { Candle, Timeframe } from '@pairlens/shared/types'
import type { UseQueryResult } from '@tanstack/react-query'
import { fetchHistoryDepth } from '@/lib/indicators/fetch-depth'
import { useMarketData } from '@/lib/market-data-provider'
import { isDexPairKey, normalizePairKey } from '@/lib/pairs'

export type CandleRequest = {
  market: string
  pair: string
  timeframe: Timeframe
  bars: number
}

export type CandleSet = {
  /** Oldest first; empty unless `state` is 'ready'. */
  candles: Array<Candle>
  state: 'loading' | 'ready' | 'unavailable'
  /** Unavailable because nobody answered, not because there is no history. */
  failed: boolean
}

const MINUTE = 60_000
/**
 * The smallest page any venue serves (Upbit, KuCoin Futures). Asked for more,
 * they answer with a short one, which reads as the end of their history.
 */
const PAGE = 200
const MAX_IN_FLIGHT = 4
let inFlight = 0
const waiting: Array<() => void> = []

/** Ten coins at once would be ten requests to one venue in the same instant. */
async function inTurn<T>(load: () => Promise<T>): Promise<T> {
  if (inFlight >= MAX_IN_FLIGHT) {
    await new Promise<void>((resolve) => waiting.push(resolve))
  } else inFlight++
  try {
    return await load()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else inFlight--
  }
}

export function useMarketCandles(request: CandleRequest | null): CandleSet {
  const requests = useMemo(() => (request ? [request] : []), [request])
  return useMarketCandleSets(requests)[0] ?? NOTHING_YET
}

export function useMarketCandleSets(
  requests: ReadonlyArray<CandleRequest>,
): Array<CandleSet> {
  const { probeVenueHistory, getTimeframes, pluginsReady } = useMarketData()
  return useQueries({
    queries: requests.map(({ market, pair, timeframe, bars }) => {
      const key = normalizePairKey(pair)
      // Often enough for the last candle to be true, never more than a minute.
      const fresh = Math.min(
        30 * MINUTE,
        Math.max(MINUTE, timeframeToMs(timeframe) / 5),
      )
      return queryOptions({
        queryKey: ['market-candles', market, key, timeframe, bars],
        queryFn: () =>
          inTurn(async (): Promise<Array<Candle>> => {
            // Asked for a timeframe it lacks, a venue is given the nearest one.
            if (!getTimeframes(market).includes(timeframe)) return []
            const found = await fetchHistoryDepth(
              async (limit, endTs) =>
                probeVenueHistory(market, key, timeframe, limit, {
                  allowWildcardProvider: isDexPairKey(key),
                  ...(endTs === undefined ? {} : { endTs }),
                }),
              bars,
              PAGE,
            )
            return found.map((bar) => ({ ...bar, volume: bar.volume ?? 0 }))
          }),
        enabled: pluginsReady && market !== '' && key !== '',
        staleTime: fresh,
        refetchInterval: ({ state }) =>
          state.status === 'error' ? MINUTE : fresh,
        gcTime: 30 * MINUTE,
        // A panel asks for six at once, and a busy venue drops one of them.
        retry: 1,
        retryDelay: 2_500,
        refetchOnWindowFocus: false,
      })
    }),
    combine: readAll,
  })
}

const NO_CANDLES: Array<Candle> = []
const NOTHING_YET: CandleSet = {
  candles: NO_CANDLES,
  state: 'loading',
  failed: false,
}

/** Hoisted, so React Query only runs it again when an answer changed. */
function readAll(
  answers: Array<UseQueryResult<Array<Candle>>>,
): Array<CandleSet> {
  return answers.map(({ data, isPending, isError }) =>
    data && data.length > 0
      ? { candles: data, state: 'ready', failed: false }
      : {
          candles: NO_CANDLES,
          state: isPending ? 'loading' : 'unavailable',
          failed: isError,
        },
  )
}
