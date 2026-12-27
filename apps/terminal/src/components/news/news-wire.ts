// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The news a board asks for: which wire, and the request itself.
 *
 * Apart from the panel that draws it, because `discovery-warmers.tsx` asks for
 * the same wire before the panel is on screen and has to ask for exactly that.
 */
import { usePluginFetch, usePluginInfiniteQuery } from '@pairlens/plugin-sdk'
import type {
  NewsFeedParams,
  NewsFeedResponse,
} from '@pairlens/shared/instrument-types'

import {
  NEWS_PAGE_TIME_FROM,
  NEWS_POLL_INTERVAL_MS,
  NEWS_TICKERS_CRYPTO,
  NEWS_TOPIC_EARNINGS,
  NEWS_TOPIC_MACRO,
  fetchNewsPage,
  newsPollInterval,
  nextNewsPageParam,
} from '@/components/news/news-shared'

/** Which slice of the wire is on screen. */
export type NewsScope = 'assets' | 'macro' | 'all'

/** Where each board keeps the slice it was left on. */
export const NEWS_SCOPE_KEY = {
  crypto: 'news.scope',
  stocks: 'news.scope.stocks',
} as const

/**
 * What the provider is asked for: a topic, and a short anchor of symbols.
 *
 * The anchor is what decides which wire arrives. The default feed is US
 * equities almost end to end, so a crypto board that only filtered would be
 * filtering a page with no crypto on it; two crypto symbols turn the same
 * endpoint over to token coverage (measured: fifty of fifty articles
 * crypto-tagged). It stays SHORT deliberately. A long list narrows toward
 * stories about every symbol at once and is rate-limited besides, so the
 * reader's own watchlist is never what gets sent.
 *
 * Everything finer than that is applied client-side over the page this
 * returns, which is also why switching chips inside a board costs no request.
 */
export function newsWireParams(
  board: 'crypto' | 'stocks',
  scope: NewsScope,
): NewsFeedParams {
  if (scope === 'macro') return { sort: 'LATEST', topics: NEWS_TOPIC_MACRO }
  if (board === 'crypto')
    return { sort: 'LATEST', tickers: NEWS_TICKERS_CRYPTO }
  return scope === 'assets'
    ? { sort: 'LATEST', topics: NEWS_TOPIC_EARNINGS }
    : { sort: 'LATEST' }
}

export function useNewsWire(params: NewsFeedParams) {
  const apiFetch = usePluginFetch()
  return usePluginInfiniteQuery<NewsFeedResponse, Error, string | null>({
    queryKey: ['news-feed', JSON.stringify(params)],
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams()
      if (params.tickers) qs.set('tickers', params.tickers)
      if (params.topics) qs.set('topics', params.topics)
      if (params.sort) qs.set('sort', params.sort)
      if (pageParam) {
        qs.set('time_from', NEWS_PAGE_TIME_FROM)
        qs.set('time_to', pageParam)
      }
      return fetchNewsPage(apiFetch, qs.toString())
    },
    initialPageParam: null,
    getNextPageParam: (lastPage, _pages, lastPageParam) => {
      const next = nextNewsPageParam(lastPage)
      // A non-advancing cursor would refetch the same page forever.
      return next && next !== lastPageParam ? next : null
    },
    // The wire refreshes itself. Refetching an infinite query walks its pages
    // in order and recomputes each cursor from the page before it, so stories
    // that shift the page boundaries leave the feed contiguous rather than
    // punching a hole in the middle of it — which is why this is a refetch of
    // the whole query rather than a cheaper poll of its head. The interval
    // stands down once the feed has been paged past `NEWS_POLL_MAX_PAGES`,
    // where that walk stops being one request.
    refetchInterval: (query) =>
      newsPollInterval(query.state.data?.pages.length ?? 1),
    staleTime: NEWS_POLL_INTERVAL_MS,
    gcTime: 30 * 60_000,
    // A provider outage isn't worth three rounds of backoff before we say so.
    retry: 1,
  })
}
