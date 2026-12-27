// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo, useRef, useState } from 'react'
import { useQueries, useQueryClient } from '@tanstack/react-query'

import type { BulkTickersResponse } from '@pairlens/shared/instrument-types'
import { usePairlens } from '@/lib/pairlens-provider'
import { useMarketData } from '@/lib/market-data-provider'
import { answererKey } from '@/lib/plugins/answering'
import { useAnswering } from '@/hooks/use-answering'

export type BulkQuote = { price: number; change24h: number }

/**
 * What a caller holds until the first answer. Its identity is stable, so
 * `data ?? []` doesn't invalidate every memo downstream.
 */
export const EMPTY_SNAPSHOTS: Array<BulkTickersResponse> = []

const QUERY = 'bulk-ticker-quotes'

type VenueAnswer = {
  data: BulkTickersResponse | undefined
  isPending: boolean
  isError: boolean
  isFetching: boolean
}

export type BulkTickers = {
  /** One per venue that answered, in the order the venues are asked. */
  snapshots: Array<BulkTickersResponse>
  /** Every venue has answered or refused, so a pair not here is not listed. */
  settled: boolean
}

/**
 * Puts the venues' answers side by side.
 *
 * On a start each one counts the moment it lands: the first exchange answers
 * in half a second and the slowest needs four, and a list of prices has no
 * business waiting for the slowest. A refresh is the other way around. There
 * is a price on screen already, and a dozen venues landing one by one would
 * have every list on the board work out its order a dozen times a minute, so
 * they are handed over together when the last one is in.
 */
export function bulkTickerCollector(): (
  answers: Array<VenueAnswer>,
) => BulkTickers {
  let shown: BulkTickers = { snapshots: EMPTY_SNAPSHOTS, settled: false }
  return (answers) => {
    const settled =
      answers.length > 0 && answers.every((answer) => !answer.isPending)
    // A venue that is down drops out, whatever it said a minute ago.
    const snapshots = answers.flatMap((answer) =>
      answer.data && !answer.isError ? [answer.data] : [],
    )
    const refreshing =
      settled &&
      shown.settled &&
      shown.snapshots.length === snapshots.length &&
      answers.some((answer) => answer.isFetching)
    if (refreshing) return shown
    shown = {
      snapshots: snapshots.length > 0 ? snapshots : EMPTY_SNAPSHOTS,
      settled,
    }
    return shown
  }
}

/**
 * Every venue's bulk quotes, and whether all of them have been heard.
 *
 * One request per venue, each kept on its own: a connector that starts later
 * than the others asks for its own list and leaves theirs alone.
 */
export function useBulkTickers(): BulkTickers {
  const { pluginManager } = usePairlens()
  const queryClient = useQueryClient()
  // A broker's quotes need credentials, so with a sealed vault its rows come
  // back empty and would stay that way until this query's own 60s tick: a
  // full minute of blank stock rows starting exactly when someone has just
  // connected an account and is looking straight at them. `streamVersion` is
  // bumped when such a connector is provisioned, so keying on it refetches at
  // that moment instead. It also bumps on resume, which is welcome here: the
  // prices a woken laptop still holds are from before it slept.
  const { streamVersion } = useMarketData()
  const { plugins } = useAnswering('market-data:ticker-snapshot')
  const [combine] = useState(bulkTickerCollector)

  return useQueries({
    queries: plugins.map((plugin) => ({
      queryKey: [QUERY, answererKey(plugin), streamVersion],
      queryFn: async () => {
        const answer = (await plugin.execute({
          capability: 'market-data:ticker-snapshot',
          params: {},
          context: pluginManager.contextFor({ market: null }),
        })) as BulkTickersResponse
        if (!Array.isArray(answer?.tickers)) throw new Error('No quotes')
        return answer
      },
      // Asked again for a new stream, not blank meanwhile.
      placeholderData: () =>
        queryClient
          .getQueriesData<BulkTickersResponse>({
            queryKey: [QUERY, answererKey(plugin)],
          })
          .flatMap(([, data]) => (data ? [data] : []))
          .at(-1),
      refetchInterval: 60_000,
      staleTime: 55_000,
      gcTime: 5 * 60_000,
      // The next minute asks again anyway.
      retry: false,
    })),
    combine,
  })
}

/**
 * The raw per-venue snapshots, priority-ordered, with the venue each one came
 * from still attached.
 *
 * `useBulkTickerQuotes` below flattens these into one symbol → price map,
 * which is what the discovery surfaces want. The multi-price pane wants the
 * opposite: which venues list a symbol at all, and at what price each. Both
 * read the same react-query entries, so asking for the venue dimension costs
 * no extra requests.
 */
export function useBulkTickerSnapshots(): Array<BulkTickersResponse> {
  return useBulkTickers().snapshots
}

/**
 * Live exchange quotes for every listed spot pair, keyed by canonical
 * 'BASE-QUOTE' symbol. Merges the bulk snapshots of every active
 * `market-data:ticker-snapshot` provider (one public REST call per venue,
 * refreshed every 60s) — free, keyless, and independent of the App Server.
 * Higher-priority venues win on symbol collisions; a venue that is down or
 * geo-blocked simply drops out of the merge.
 */
export function useBulkTickerQuotes(): Map<string, BulkQuote> {
  const data = useBulkTickerSnapshots()
  // The previous map, kept so a symbol whose numbers did not move hands back
  // the SAME object. Prices change between snapshots, so react-query's
  // structural sharing cannot keep `data` identity and this memo re-runs in
  // full every 60s — allocating a fresh quote per symbol would break `memo` on
  // every consuming row at once and re-render a whole watchlist for the two
  // symbols that actually ticked.
  const previous = useRef<Map<string, BulkQuote>>(EMPTY_QUOTES)

  return useMemo(() => {
    const prev = previous.current
    const map = new Map<string, BulkQuote>()
    for (const snapshot of data) {
      for (const t of snapshot.tickers) {
        if (map.has(t.symbol)) continue
        const before = prev.get(t.symbol)
        map.set(
          t.symbol,
          before != null &&
            before.price === t.price &&
            before.change24h === t.change24h
            ? before
            : { price: t.price, change24h: t.change24h },
        )
      }
    }
    previous.current = map
    return map
  }, [data])
}

/** Stable identity for the first render's "no previous snapshot" case. */
const EMPTY_QUOTES: Map<string, BulkQuote> = new Map()
