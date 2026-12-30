// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'
import { queryOptions, useQueries, useQuery } from '@tanstack/react-query'

import { isProviderThrottledError } from '@pairlens/market-engine/errors'

import { useMarketData } from '@/lib/market-data-provider'
import { askSince, closesUntilNow } from '@/lib/predictions/history'
import { isDexPairKey } from '@/lib/pairs'
import { createSlots } from '@/lib/slots'

/**
 * The closes behind a discovery row's mini price chart.
 *
 * Hourly candles over the last day: the same window the 24h change beside it
 * refers to, so the line and the percentage can never tell different stories.
 */
const TIMEFRAME = '1h'
const LIMIT = 24

/** The window a caller can ask for instead of the default day. */
export type SparklineWindow = {
  timeframe: string
  limit: number
  /**
   * For the answers of a question, and how long each candle is. Such a line
   * begins that long ago and goes on through the days nobody traded. It does
   * not queue either: our exchange library knows how much its venue takes, and
   * makes one request of many lines where that is possible. Four at a time,
   * the lines of Kalshi's board took twenty seconds.
   */
  answerEveryMs?: number
}

export type SparklineOptions = {
  /**
   * Let a provider that declares every market answer for this one.
   *
   * Off by default and on for exactly one caller: a DEX pool. No connector
   * publishes candles for `jupiter` or `base`, so the strict venue probe
   * resolves nothing at all there and the line settles flat on every pool in
   * the app. On a CEX the same widening would have a pool data provider answer
   * on a venue's behalf, which is the question the probe exists to refuse.
   */
  allowWildcardProvider?: boolean
  /** The exact DEX pool to draw, rather than the deepest one for the pair. */
  poolAddress?: string
}

/**
 * A month of daily closes, for a row whose subject moves over weeks rather
 * than hours. A prediction outcome is the case: its 24h change is already a
 * column of its own, so the line beside it earns its space by showing the arc
 * the day cannot.
 */
export const MONTH_WINDOW: SparklineWindow = {
  timeframe: '1d',
  limit: 30,
  answerEveryMs: 86_400_000,
}

/** The last month of a question that is over, whenever that was. */
export const LAST_MONTH_WINDOW: SparklineWindow = { timeframe: '1d', limit: 30 }

/** The default: a day of hourly closes. Hoisted so its identity is stable. */
const DAY_WINDOW: SparklineWindow = { timeframe: TIMEFRAME, limit: LIMIT }

/**
 * Discovery lists hold hundreds of instruments, and not all of them are
 * virtualized — the markets card grid mounts every loaded page at once. Three
 * brakes keep that from becoming one REST call per row on the way past:
 *
 *   - `enabled`, which callers drive from actual viewport visibility, so a
 *     mounted-but-off-screen card asks for nothing,
 *   - a settle delay measured from the moment it becomes visible, so a row
 *     that scrolls by in a flick never asks either,
 *   - so many at once for each venue, so a list of hundreds queues up here,
 *     where a row that has scrolled away can still leave. What a venue allows
 *     is not this one's to know: an exchange's connector keeps to it, and lets
 *     a chart somebody opens go before these lines (`canWait`). On a chain all
 *     of them come out of one small allowance, so there it is few.
 *
 * Candles are then cached in memory for five minutes per (venue, pair) and
 * kept for thirty, so scrolling back over a row costs nothing — and one pair
 * on four panes at once is one request, not four.
 */
const SETTLE_MS = 200
const AT_ONCE = 12
const AT_ONCE_ON_CHAINS = 4

const slots = createSlots()

/** Waits for its turn at the venue, or together with everything on chains. */
const inTurn = <T>(
  market: string,
  pair: string,
  work: () => Promise<T>,
): Promise<T> =>
  isDexPairKey(pair)
    ? slots.run('chains', AT_ONCE_ON_CHAINS, work)
    : slots.run(market, AT_ONCE, work)

export type SparklineState = 'loading' | 'ready' | 'unavailable'

export type SparklineResult = {
  /** Oldest-first closes; empty unless `state` is 'ready'. */
  values: Array<number>
  state: SparklineState
}

/** Stable identity so a pending row doesn't invalidate memos every render. */
const NO_VALUES: Array<number> = []

type ProbeHistory = ReturnType<typeof useMarketData>['probeVenueHistory']

function sparklineQuery(
  probeVenueHistory: ProbeHistory,
  market: string | undefined,
  pair: string | undefined,
  historyWindow: SparklineWindow,
  options?: SparklineOptions,
) {
  const { timeframe, limit, answerEveryMs } = historyWindow
  return queryOptions({
    // The window is part of the key: two panes asking the same pair for
    // different spans are two answers, and sharing one entry would give
    // whichever mounted second the other's line.
    queryKey: [
      'sparkline',
      market,
      pair,
      timeframe,
      limit,
      answerEveryMs ? 'until now' : 'as many',
      // Two callers asking the same pair under different resolution rules can
      // get two different answers — one a line, one nothing — so they are two
      // cache entries rather than whichever landed first.
      options?.allowWildcardProvider ? 'any' : 'venue',
      options?.poolAddress ?? null,
    ],
    queryFn: async ({ signal }): Promise<Array<number>> => {
      if (answerEveryMs) {
        const span = { limit, intervalMs: answerEveryMs }
        const { limit: most, startTs } = askSince(span)
        const candles = await probeVenueHistory(
          market!,
          pair!,
          timeframe,
          most,
          { startTs },
        )
        return candles ? closesUntilNow(candles, span) : NO_VALUES
      }
      return inTurn(market!, pair!, async () => {
        // The row may have scrolled away while this was queued.
        if (signal.aborted) throw new Error('sparkline: cancelled')
        // Deliberately the no-fallback probe. The row's price and change come
        // from one venue, so its trend line must too — and `fetchHistory`
        // would walk the chain to a wildcard provider, which for a pair the
        // venue does not list means a CORS-blocked round trip per row before
        // arriving at the same "no chart". `allowWildcardProvider` widens WHO
        // may answer for the market; it never adds a second attempt.
        const request = probeVenueHistory(market!, pair!, timeframe, limit, {
          allowWildcardProvider: options?.allowWildcardProvider ?? false,
          canWait: true,
          ...(options?.poolAddress ? { poolAddress: options.poolAddress } : {}),
        })
        if (!request) return NO_VALUES
        const candles = await request
        return candles
          .slice()
          .sort((a, b) => a.ts - b.ts)
          .map((c) => c.close)
          .filter((close) => Number.isFinite(close))
      })
    },
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    // One venue declining is an answer, not a blip, and retrying just
    // multiplies the request count across a list this long. A metered provider
    // that is out of budget has not answered at all: the one chart of a pool's
    // own panel waits for it, twice.
    retry: (failures: number, error: Error) =>
      Boolean(options?.poolAddress) &&
      failures < 2 &&
      isProviderThrottledError(error),
    retryDelay: 9000,
    refetchOnWindowFocus: false,
  })
}

/**
 * True once `enabled` has held for the settle delay.
 *
 * Measured from becoming visible, not from mounting: in a grid that renders
 * every loaded card up front, a mount-time timer would have long since fired
 * by the time a card scrolls past, and every one would fetch.
 */
function useSettled(enabled: boolean): boolean {
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (!enabled) {
      setSettled(false)
      return
    }
    const timer = setTimeout(() => setSettled(true), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [enabled])
  return enabled && settled
}

/**
 * Cache first, and deliberately before any look at whether the query is
 * enabled: a disabled query still reads its cache entry, so a row scrolled
 * back into view repaints its chart on the same frame instead of flashing the
 * placeholder for the length of another settle delay.
 */
function sparklineResult(query: {
  data: Array<number> | undefined
  isError: boolean
  isSuccess: boolean
}): SparklineResult {
  const values = query.data ?? NO_VALUES
  if (values.length >= 2) return { values, state: 'ready' }
  return {
    values: NO_VALUES,
    state: query.isError || query.isSuccess ? 'unavailable' : 'loading',
  }
}

/**
 * A venue that can't answer (no history capability, desktop-only in a
 * browser, a pair it doesn't list) leaves the row without a chart. That is a
 * quiet outcome by design — the row still carries price and change, and the
 * chart slot keeps its size so nothing reflows.
 *
 * `enabled` is the visibility gate; pass whether the chart is actually on
 * screen. It may flip back and forth freely — the settle timer restarts with
 * it, and anything already fetched keeps rendering from cache.
 */
export function useSparkline(
  market: string | undefined,
  pair: string | undefined,
  enabled = true,
  historyWindow: SparklineWindow = DAY_WINDOW,
  options?: SparklineOptions,
): SparklineResult {
  const { probeVenueHistory } = useMarketData()
  const settled = useSettled(enabled)
  const query = useQuery({
    ...sparklineQuery(probeVenueHistory, market, pair, historyWindow, options),
    enabled: settled && Boolean(market) && Boolean(pair),
  })
  return sparklineResult(query)
}

/** The same lines for several pairs of one venue that share one chart. */
export function useSparklines(
  market: string,
  pairs: ReadonlyArray<string>,
  enabled: boolean,
  historyWindow: SparklineWindow,
): Array<SparklineResult> {
  const { probeVenueHistory } = useMarketData()
  const settled = useSettled(enabled)
  return useQueries({
    queries: pairs.map((pair) => ({
      ...sparklineQuery(probeVenueHistory, market, pair, historyWindow),
      enabled: settled,
    })),
    combine: combineSparklines,
  })
}

const combineSparklines = (
  queries: Array<{
    data: Array<number> | undefined
    isError: boolean
    isSuccess: boolean
  }>,
) => queries.map(sparklineResult)
