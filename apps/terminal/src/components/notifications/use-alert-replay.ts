// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The candles an alert is counted on, and what it would have done on them.
 *
 * Only the candles are slow. Counting is not, so it follows a level while it
 * is being dragged.
 */
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import type {
  AlertBar,
  AlertRule,
  RehearsalPlan,
  Ring,
} from '@/lib/notifications/rehearsal'
import { fetchHistoryDepth } from '@/lib/indicators/fetch-depth'
import { useMarketData } from '@/lib/market-data-provider'
import { barMs, rehearsalPlan, rehearse } from '@/lib/notifications/rehearsal'
import { usePairlens } from '@/lib/pairlens-provider'

export type AlertCandles = {
  /** Null when candles cannot tell, and then the rest is empty. */
  plan: RehearsalPlan | null
  /** Everything that was fetched, for counting something else on it. */
  candles: Array<AlertBar>
  state: 'none' | 'loading' | 'failed' | 'ready'
  retry: () => void
}

export type AlertReplay = AlertCandles & {
  /** The ones it is counted on. */
  bars: Array<AlertBar>
  rings: Array<Ring>
}

export function useAlertCandles(
  steps: AlertRule['steps'],
  { pair, market }: { pair: string; market: string },
): AlertCandles {
  const { fetchHistory } = useMarketData()
  const { pluginsReady } = usePairlens()
  const plan = useMemo(() => rehearsalPlan(steps), [steps])
  const { timeframe = '1h', bars = 0, before = 0 } = plan ?? {}
  const wanted = bars + before
  // An alert on a price rings inside a candle, one on a close does not.
  const closed =
    plan?.event.type === 'candle-close' ||
    plan?.event.type === 'signal-generated'

  const { data, isError, refetch } = useQuery({
    queryKey: ['alert-replay', market, pair, timeframe, wanted, closed],
    enabled: pluginsReady && plan !== null && pair.includes('-'),
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      const found = await fetchHistoryDepth(
        (limit, endTs) => fetchHistory(market, pair, timeframe, limit, endTs),
        wanted + 1,
      )
      const now = Date.now()
      const candles = closed
        ? found.filter((bar) => bar.ts + barMs(timeframe) <= now)
        : found
      if (candles.length < 2) throw new Error('No candles')
      return candles.slice(-wanted)
    },
  })

  return {
    plan,
    candles: data ?? NONE,
    state: !plan ? 'none' : isError ? 'failed' : data ? 'ready' : 'loading',
    retry: () => void refetch(),
  }
}

const NONE: Array<AlertBar> = []

export function useAlertReplay(
  rule: AlertRule,
  { pair, market }: { pair: string; market: string },
): AlertReplay {
  const found = useAlertCandles(rule.steps, { pair, market })
  const { candles } = found
  const replayed = useMemo(
    () =>
      candles.length > 0 ? rehearse(rule, candles, { pair, market }) : null,
    [candles, rule, pair, market],
  )
  return {
    ...found,
    bars: replayed?.bars ?? NONE,
    rings: replayed?.rings ?? [],
  }
}
