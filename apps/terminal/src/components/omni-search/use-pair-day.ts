// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The last day of one result, for the block or the card it opens into.
 *
 * Rows are walked past quickly, so only the one you stop on asks its venue.
 */
import { useEffect, useMemo, useState } from 'react'

import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { DayStats } from '@/lib/day-stats'
import type { SearchPrices } from './use-search-prices'
import { useDayBars } from '@/hooks/use-day-stats'
import { summarizeDay } from '@/lib/day-stats'

const SETTLE_MS = 160

export type PairDay = {
  ref: MarketRef
  price: number | null
  change: number | null
  /** The first number is still on its way, as opposed to there being none. */
  waiting: boolean
  closes: Array<number>
  day: DayStats | null
}

export function usePairDay(pair: PairEntry, prices: SearchPrices): PairDay {
  const ref = useMemo(() => prices.refOf(pair), [prices, pair])
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [])

  const bars = useDayBars(ref.market, ref.id, settled && prices.online)
  const day = useMemo(
    () => (bars.data ? summarizeDay(bars.data, Date.now()) : null),
    [bars.data],
  )
  const closes = useMemo(
    () =>
      (bars.data ?? [])
        .slice()
        .sort((a, b) => a.ts - b.ts)
        .slice(-24)
        .map((bar) => bar.close)
        .filter((close) => Number.isFinite(close)),
    [bars.data],
  )

  const quote = prices.priceOf(pair)
  const known = quote === 'waiting' ? null : quote
  const price = known?.price ?? (day ? (closes.at(-1) ?? null) : null)
  const change =
    known?.change24h ??
    (day && price !== null && day.open > 0
      ? (price / day.open - 1) * 100
      : null)
  return {
    ref,
    price,
    change,
    waiting: price === null && prices.online && !bars.isFetched,
    closes,
    day,
  }
}
