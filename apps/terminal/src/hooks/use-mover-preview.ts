// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a preview card asks for beyond the list its row stands on.
 *
 * Nothing goes out until the card has stood on a row for a moment, so going
 * down a list costs nothing. What came back once is kept, and a card that
 * opens on it again is full from its first frame.
 */
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { NewsArticle } from '@pairlens/shared/instrument-types'
import type { Candle } from '@pairlens/shared/types'

import { useMarketData } from '@/lib/market-data-provider'
import { isAbout } from '@/lib/movers-preview/stock'
import { askSince } from '@/lib/predictions/history'

/** Long enough to be reading this one, not on the way to the next. */
export const READING_MS = 180
/** For what is counted by the hour at the other end. */
export const STAYING_MS = 420

/** `id` has been the one on the card for this long. */
export function useRested(id: string, ms = READING_MS): boolean {
  const [rested, setRested] = useState<string | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setRested(id), ms)
    return () => clearTimeout(timer)
  }, [id, ms])
  return rested === id
}

/** Candles of one venue. Undefined is still coming, null is none to be had. */
function useCandles(
  key: ReadonlyArray<string | number>,
  market: string,
  pair: string,
  timeframe: string,
  limit: number,
  enabled: boolean,
  /** For an answer of a question: how long each candle is. */
  answerEveryMs?: number,
): Array<Candle> | null | undefined {
  const { probeVenueHistory } = useMarketData()
  const { data, isError } = useQuery({
    queryKey: [...key, market, pair, timeframe, limit],
    queryFn: async (): Promise<Array<Candle>> => {
      const { limit: most, ...since } = answerEveryMs
        ? askSince({ limit, intervalMs: answerEveryMs })
        : { limit }
      return (
        (await probeVenueHistory(market, pair, timeframe, most, since)) ?? []
      )
    },
    enabled: enabled && market !== '' && pair !== '',
    staleTime: 60_000,
    gcTime: 15 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  })
  return useMemo(() => {
    if (isError) return null
    if (!data) return undefined
    return data.length > 0 ? [...data].sort((a, b) => a.ts - b.ts) : null
  }, [data, isError])
}

const WEEK_HOURS = 168
export const HOUR_MS = 3_600_000

/** A week by the hour, from the bar that was open a week ago. */
export const useWeekOfHours = (
  market: string,
  pair: string,
  enabled: boolean,
) => useCandles(['mover-preview'], market, pair, '1h', WEEK_HOURS + 1, enabled)

/** An outcome's, which the chart of its event may have asked for already. */
export const useOddsWeek = (market: string, pair: string, enabled: boolean) =>
  useCandles(
    ['prediction-series'],
    market,
    pair,
    '1h',
    WEEK_HOURS,
    enabled,
    HOUR_MS,
  )

/** The last session of a stock in five minutes, and its last six weeks. */
export function useStockHistory(
  market: string,
  symbol: string,
  enabled: boolean,
) {
  return {
    session: useCandles(['mover-preview'], market, symbol, '5m', 160, enabled),
    days: useCandles(['mover-preview'], market, symbol, '1d', 30, enabled),
  }
}

/**
 * The newest story about a company among the ones the news panels already
 * brought in. Never a request of its own: a list of movers is a dozen
 * companies a minute, and the news is counted by the hour.
 */
export function useKnownStory(
  symbol: string,
  name: string,
): NewsArticle | null {
  const queryClient = useQueryClient()
  return useMemo(() => {
    const pages = queryClient
      .getQueriesData<{ pages: Array<{ articles?: Array<NewsArticle> }> }>({
        queryKey: ['news-feed'],
      })
      .flatMap(([, data]) => data?.pages ?? [])
    return pages
      .flatMap((page) => page.articles ?? [])
      .filter((story) => isAbout(story.title, symbol, name))
      .reduce<NewsArticle | null>(
        (newest, story) =>
          newest && newest.timePublished >= story.timePublished
            ? newest
            : story,
        null,
      )
  }, [name, queryClient, symbol])
}
