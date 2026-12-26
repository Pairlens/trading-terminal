// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The price of the one row in a list that is also on the chart.
 *
 * Lists live off the 60s snapshots. This row reads the chart's own stream
 * instead: it is the same price, so it has to be the same number. Only ever
 * call it from the smallest cell that shows it, because it ticks.
 */
import { leftPrice } from './price-seed'
import { useTickerStream } from '@/hooks/use-ticker-stream'

export type RowQuote = { price: number; change24h?: number | null }

export function useLiveRowQuote(
  market: string,
  pair: string,
  quote: RowQuote | null | undefined,
): RowQuote | null {
  const { ticker } = useTickerStream({ market, pairKey: pair })
  // Before its first tick: what the chart said a moment ago, so the price that
  // is on its way here lands on a number and not on a blank.
  const left = ticker ? null : leftPrice(market, pair)
  const change24h =
    ticker?.change24h ?? left?.change ?? quote?.change24h ?? null
  const price = ticker?.last ?? left?.price ?? quote?.price
  return price == null ? null : { price, change24h }
}
