// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'

import type { Instrument } from '@pairlens/shared/instrument-types'

import { useAnswering } from '@/hooks/use-answering'
import { askCatalog } from '@/lib/instruments/ask-catalog'
import {
  ensureLocalInstrumentIndex,
  getLocalInstrumentIndex,
  listLocalPerps,
} from '@/lib/instruments/local-index'
import { useLocalIndexVersion } from '@/lib/instruments/use-local-index'
import { usePairlens } from '@/lib/pairlens-provider'
import { normalizePairKey } from '@/lib/pairs'
import { usePredictionDirectoryStore } from '@/stores/prediction-directory-store'

const PAGE_SIZE = 50

type UseMarketInstrumentsOptions = {
  market?: string
  category?: string
  assetClass?: string
  q?: string
  symbols?: string
}

/**
 * Perpetual contracts, paged like the catalog.
 *
 * The catalog has none: contract lists come off the venues' own tables and the
 * listings snapshot, which only the local index holds. Search has always read
 * it, so a contract could be found and a list of them came back empty.
 */
function useLocalPerps(
  { q, symbols }: Pick<UseMarketInstrumentsOptions, 'q' | 'symbols'>,
  enabled: boolean,
) {
  const { pluginManager, pluginsReady } = usePairlens()
  const indexVersion = useLocalIndexVersion()
  const [pages, setPages] = useState(1)

  // Built when idle after a start; a list on screen does not wait for that.
  useEffect(() => {
    if (enabled && pluginsReady) void ensureLocalInstrumentIndex(pluginManager)
  }, [enabled, pluginsReady, pluginManager])

  const found = useMemo(() => {
    if (!enabled) return []
    const all = listLocalPerps()
    if (symbols) {
      const wanted = new Set(symbols.split(','))
      return all.filter((inst) => wanted.has(inst.symbol))
    }
    const needle = q
      ?.trim()
      .toLowerCase()
      .replace(/[\s/]+/g, '-')
    if (!needle) return all
    return all.filter((inst) => inst.symbol.toLowerCase().includes(needle))
    // indexVersion re-derives when the index (re)builds
  }, [enabled, q, symbols, indexVersion])

  const items = useMemo(() => found.slice(0, pages * PAGE_SIZE), [found, pages])
  const fetchNextPage = useCallback(async () => {
    setPages((n) => n + 1)
  }, [])

  const isLoading = enabled && getLocalInstrumentIndex() === null
  return useMemo(
    () => ({
      items,
      total: found.length,
      hasNextPage: items.length < found.length,
      fetchNextPage,
      isFetchingNextPage: false,
      isLoading,
    }),
    [items, found.length, fetchNextPage, isLoading],
  )
}

/**
 * Whether anything here serves the instrument catalog, and which plugin it is.
 *
 * The same question `askCatalog` puts, so the two never disagree about who is
 * asked. Reading this fetches nothing: a screen that only wants to know if
 * there IS a catalog should not pay for its first page.
 */
export function useCatalog(market?: string): {
  key: string
  hasDiscovery: boolean
} {
  const { key } = useAnswering('market-data:discovery', market ?? '')
  return { key, hasDiscovery: key !== '' }
}

export function useMarketInstruments(
  options: UseMarketInstrumentsOptions = {},
) {
  const { pluginManager, pluginsReady } = usePairlens()
  const { market, category, assetClass, q, symbols } = options
  const { key: catalog, hasDiscovery } = useCatalog(market)

  const isPerps = assetClass === 'crypto-perp'
  const perps = useLocalPerps({ q, symbols }, isPerps)

  const query = useInfiniteQuery({
    queryKey: [
      'instruments',
      market,
      category,
      assetClass,
      q,
      symbols,
      catalog,
    ],
    queryFn: async ({ pageParam }) => {
      const params: Record<string, unknown> = {
        offset: pageParam.offset,
        limit: PAGE_SIZE,
      }
      if (market) params['market'] = market
      if (category) params['category'] = category
      if (assetClass) params['assetClass'] = assetClass
      if (q) params['q'] = q
      if (symbols) params['symbols'] = symbols

      return askCatalog(pluginManager, params)
    },
    initialPageParam: { offset: 0 },
    getNextPageParam: (lastPage, _allPages, lastPageParam) => {
      if (!lastPage.hasMore) return undefined
      return { offset: lastPageParam.offset + PAGE_SIZE }
    },
    enabled: hasDiscovery && !isPerps,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  })

  const items = useMemo(
    () => query.data?.pages.flatMap((p) => p.items) ?? [],
    [query.data],
  )

  const total = query.data?.pages[0]?.total ?? 0

  return useMemo(
    () =>
      isPerps
        ? { ...perps, hasDiscovery, pluginsReady }
        : {
            items,
            total,
            hasNextPage: query.hasNextPage,
            fetchNextPage: query.fetchNextPage,
            isFetchingNextPage: query.isFetchingNextPage,
            isLoading: query.isLoading,
            hasDiscovery,
            pluginsReady,
          },
    [
      isPerps,
      perps,
      items,
      total,
      query.hasNextPage,
      query.fetchNextPage,
      query.isFetchingNextPage,
      query.isLoading,
      hasDiscovery,
      pluginsReady,
    ],
  )
}

/**
 * Fetch specific instruments by symbol list (for watchlist/favorites).
 *
 * Discovery answers from the instrument catalog, which holds spot pairs and
 * curated equities and nothing else — so a watched prediction outcome comes
 * back missing and its row is dropped entirely, not merely mislabelled. The
 * prediction directory is what the picker pinned when the user chose that
 * outcome, so the missing rows are rebuilt from it: the question they saw,
 * on the venue they saw it on.
 *
 * Only ever ADDS rows the catalog did not serve. A symbol discovery answered
 * is left exactly as discovery answered it.
 */
export function useInstrumentsBySymbols(symbolList: Array<string>) {
  const symbols = symbolList.join(',')
  const result = useMarketInstruments({ symbols: symbols || undefined })
  const events = usePredictionDirectoryStore((s) => s.events)
  const outcomes = usePredictionDirectoryStore((s) => s.outcomes)

  const items = useMemo(() => {
    const served = new Set(result.items.map((i) => i.symbol))
    const extra: Array<Instrument> = []
    // The joined string, not the caller's array: callers rebuild that array
    // on reorder, and re-deriving on identity would hand every consumer a new
    // `items` reference for a list that did not change.
    for (const symbol of symbols ? symbols.split(',') : []) {
      if (served.has(symbol)) continue
      const key = normalizePairKey(symbol)

      // A watched prediction is an EVENT, so that map answers first. The
      // outcome map is still read behind it, for a leg that reached a list on
      // its own: a position row, an alert on one side of a question.
      const event = events[key]
      if (event) {
        extra.push({
          id: `${event.market}:${symbol}`,
          kind: 'prediction',
          market: event.market,
          symbol,
          name: event.title,
          base: symbol,
          quote: '',
          assetClass: 'prediction',
          categories: [],
          rank: 100_000,
          featured: false,
          predictionMarketId: event.eventId,
          outcome: event.leader?.label ?? '',
          eventId: event.eventId,
          eventTitle: event.title,
          ...(typeof event.endMs === 'number' ? { endMs: event.endMs } : {}),
        })
        continue
      }

      const pinned = outcomes[key]
      if (!pinned) continue
      extra.push({
        id: `${pinned.market}:${symbol}`,
        kind: 'prediction',
        market: pinned.market,
        symbol,
        name: pinned.name,
        base: symbol,
        quote: '',
        assetClass: 'prediction',
        categories: [],
        rank: 100_000,
        featured: false,
        predictionMarketId: pinned.predictionMarketId,
        outcome: pinned.outcome,
        ...(pinned.eventId ? { eventId: pinned.eventId } : {}),
        ...(pinned.eventTitle ? { eventTitle: pinned.eventTitle } : {}),
        ...(typeof pinned.endMs === 'number' ? { endMs: pinned.endMs } : {}),
      })
    }
    return extra.length > 0 ? [...result.items, ...extra] : result.items
  }, [result.items, symbols, events, outcomes])

  return useMemo(() => ({ ...result, items }), [result, items])
}
