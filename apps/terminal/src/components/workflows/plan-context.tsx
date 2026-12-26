// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The order the plan is drawn for.
 *
 * A workflow has no market of its own: it takes the pair, the side and the
 * amount from the ticket you run it from. To show what it would do there has
 * to be one, so this keeps an example ("buy $5,000 of BTC") that you can change. It never leaves the
 * device and nothing is saved into the workflow.
 */
import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useMemo, useState } from 'react'

import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type { ReactNode } from 'react'
import type { PlanSide } from '@/lib/workflows/plan'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useMarketData } from '@/lib/market-data-provider'
import { usePairlens } from '@/lib/pairlens-provider'

export const PLAN_HOURS = 30
const HOUR = 3_600_000
const KEY = 'pairlens:workflow-plan'

type Example = {
  market: string
  pair: string
  side: PlanSide
  /** In the quote of the pair. */
  value: number
}

type Plan = Example & {
  /** The last price, where the example starts. 0 while there is none. */
  entry: number
  candles: Array<ChartBar>
  state: 'loading' | 'ready' | 'failed'
  retry: () => void
  set: (change: Partial<Example>) => void
}

const PlanContext = createContext<Plan | null>(null)

/** The example order, or null where a step is drawn outside the page. */
export function usePlanOrder(): Plan | null {
  return useContext(PlanContext)
}

function read(): Partial<Example> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Example
    return {
      ...(typeof saved.market === 'string' ? { market: saved.market } : {}),
      ...(typeof saved.pair === 'string' ? { pair: saved.pair } : {}),
      ...(saved.side === 'sell' ? { side: 'sell' } : {}),
      ...(saved.value > 0 ? { value: saved.value } : {}),
    }
  } catch {
    return {}
  }
}

export function PlanProvider({ children }: { children: ReactNode }) {
  const { markets, defaultMarket } = useAvailableMarkets()
  const { fetchHistory } = useMarketData()
  const { pluginsReady } = usePairlens()
  const [saved, setSaved] = useState(read)

  // A venue that was uninstalled since takes its pair with it.
  const known = markets.some((one) => one.value === saved.market)
  const market = known && saved.market ? saved.market : defaultMarket
  const pair = (known && saved.pair) || 'BTC-USDT'

  const { data, isError, refetch } = useQuery({
    queryKey: ['workflow-plan', 'candles', market, pair],
    enabled: pluginsReady,
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async () => {
      const bars = await fetchHistory(market, pair, '1h', PLAN_HOURS + 2)
      const closed = bars
        .filter((bar) => bar.ts + HOUR <= Date.now())
        .slice(-PLAN_HOURS)
      if (closed.length < 2) throw new Error('No candles')
      return closed
    },
  })

  const plan = useMemo<Plan>(
    () => ({
      market,
      pair,
      side: saved.side ?? 'buy',
      value: saved.value ?? 5000,
      entry: data?.at(-1)?.close ?? 0,
      candles: data ?? [],
      state: data ? 'ready' : isError ? 'failed' : 'loading',
      retry: () => void refetch(),
      set: (change) => {
        const next = { market, pair, ...saved, ...change }
        setSaved(next)
        try {
          localStorage.setItem(KEY, JSON.stringify(next))
        } catch {
          // The example is only a convenience.
        }
      },
    }),
    [market, pair, saved, data, isError, refetch],
  )
  return <PlanContext.Provider value={plan}>{children}</PlanContext.Provider>
}
