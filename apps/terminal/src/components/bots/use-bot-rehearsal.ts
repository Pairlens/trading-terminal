// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a strategy would have done on this market, for the page that writes a
 * new bot and for the list you pick the strategy from.
 *
 * Two slow steps, each kept: the candles of a market, and what the Python
 * answers for them. Sizes and guards are neither, so they replay at once
 * (`rehearse`) while a bar is being dragged.
 */
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { TIMEFRAME_TO_MS } from '@pairlens/shared/timeframe'
import { useMemo } from 'react'

import { mergeBotParams } from './bot-display'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type {
  CustomIndicatorMeta,
  CustomIndicatorModule,
} from '@pairlens/shared/plugin-types'
import type { PreviewParams } from '@/components/indicators/preview-params'
import {
  BOT_WINDOW_BARS,
  BotComputeBusyError,
  computeBotOutputs,
  describeBotScript,
} from '@/lib/bots/bot-python'
import { REHEARSAL_BARS } from '@/lib/bots/rehearsal'
import { resolveTargets } from '@/lib/indicators/backtest'
import { fetchHistoryDepth } from '@/lib/indicators/fetch-depth'
import { useMarketData } from '@/lib/market-data-provider'
import { usePairlens } from '@/lib/pairlens-provider'

/** A strategy as the replay needs it. It may not be a script yet. */
export type RehearsalStrategy = {
  id: string
  /** Changes when the code does. */
  revision: number
  source: string
  modules: Array<CustomIndicatorModule>
}

export type BotMarket = { market: string; pair: string; timeframe: string }

/** What a strategy wanted to hold after each candle. */
export type StrategyRead = {
  meta: CustomIndicatorMeta
  bars: Array<ChartBar>
  targets: Float64Array
  /** The first candle that counts. The ones before warm the averages up. */
  start: number
}

const TIMEFRAMES: Partial<Record<string, number>> = TIMEFRAME_TO_MS

export const candleMs = (timeframe: string): number =>
  TIMEFRAMES[timeframe] ?? 3_600_000

export function useRehearsalCandles(target: BotMarket) {
  const { fetchHistory } = useMarketData()
  const { pluginsReady } = usePairlens()
  const { market, pair, timeframe } = target
  return useQuery({
    queryKey: ['bot-rehearsal', 'candles', market, pair, timeframe],
    enabled: pluginsReady && pair !== '',
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      const bars = await fetchHistoryDepth(
        (limit, endTs) => fetchHistory(market, pair, timeframe, limit, endTs),
        BOT_WINDOW_BARS + 1,
      )
      // A bot decides on closed candles. The one still forming is not one.
      const now = Date.now()
      const closed = bars.filter((bar) => bar.ts + candleMs(timeframe) <= now)
      if (closed.length < 2) throw new Error('No candles')
      return closed.slice(-BOT_WINDOW_BARS)
    },
  })
}

function readQuery(
  strategy: RehearsalStrategy | null,
  params: PreviewParams | null,
  target: BotMarket,
  candles: Array<ChartBar> | undefined,
) {
  return {
    queryKey: [
      'bot-rehearsal',
      'read',
      strategy?.id,
      strategy?.revision,
      params,
      target.market,
      target.pair,
      target.timeframe,
      candles?.at(-1)?.ts,
      candles?.length,
    ],
    enabled: strategy !== null && candles !== undefined,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    // The previous answer for the same strategy is still being worked out.
    retry: (count: number, error: Error) =>
      error instanceof BotComputeBusyError && count < 60,
    retryDelay: 120,
    queryFn: async (): Promise<StrategyRead> => {
      if (!strategy || !candles) throw new Error('Nothing to read')
      const botId = `rehearsal:${strategy.id}`
      const meta = await describeBotScript(
        botId,
        strategy.source,
        strategy.modules,
      )
      if (!meta.strategy) throw new Error('Not a strategy')
      const outputs = await computeBotOutputs({
        botId,
        source: strategy.source,
        modules: strategy.modules,
        bars: candles,
        params: mergeBotParams(meta, params ?? undefined),
        pair: target.pair,
        timeframe: target.timeframe,
      })
      return {
        meta,
        bars: candles,
        targets: resolveTargets(
          candles.length,
          {
            long: outputs.long,
            short: outputs.short,
            position: outputs.position,
            entries: outputs.entries,
            exits: outputs.exits,
          },
          meta.strategy.allowShort,
        ),
        start: Math.max(0, candles.length - REHEARSAL_BARS),
      }
    },
  }
}

/** The strategy in the sentence, with the inputs it is being given. */
export function useStrategyRead(
  strategy: RehearsalStrategy | null,
  params: PreviewParams | null,
  target: BotMarket,
  candles: Array<ChartBar> | undefined,
) {
  return useQuery({
    ...readQuery(strategy, params, target, candles),
    placeholderData: keepPreviousData,
  })
}

/** Every strategy in the list, each with the inputs it ships with. */
export function useStrategyReads(
  strategies: ReadonlyArray<RehearsalStrategy>,
  target: BotMarket,
  candles: Array<ChartBar> | undefined,
  /** Only worth the work while somebody is reading the list. */
  wanted: boolean,
): Map<string, StrategyRead> {
  const answers = useQueries({
    queries: strategies.map((strategy) => ({
      ...readQuery(strategy, null, target, candles),
      enabled: wanted && candles !== undefined,
    })),
    combine: combineReads,
  })
  return useMemo(() => {
    const reads = new Map<string, StrategyRead>()
    strategies.forEach((strategy, i) => {
      const read = answers[i]
      if (read) reads.set(strategy.id, read)
    })
    return reads
  }, [strategies, answers])
}

const combineReads = (
  results: Array<{ data: StrategyRead | undefined }>,
): Array<StrategyRead | undefined> => results.map((result) => result.data)
