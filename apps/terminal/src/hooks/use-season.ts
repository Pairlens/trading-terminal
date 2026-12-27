// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The candles behind "what does it usually do", for each of the three ways of
 * asking.
 *
 * Weekdays and hours need a year and a month, which every venue has. Months
 * need years, and there the venues differ: Coinbase and Kraken publish no
 * monthly candles at all, and a coin that is five years old may have been
 * listed on this one since spring. Then the longest history of the same coin
 * is borrowed, and the panel says from whom.
 */
import { useMemo } from 'react'

import { venueAccess } from '@pairlens/plugins/venue-access'
import { marketServesClass } from '@pairlens/shared/market-ref'
import type { Candle } from '@pairlens/shared/types'
import type { CandleRequest, CandleSet } from '@/hooks/use-market-candles'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  useMarketCandleSets,
  useMarketCandles,
} from '@/hooks/use-market-candles'
import { DOLLARS } from '@/lib/market-read/big-trade-venues'
import { longestMonths, monthsFromDays } from '@/lib/market-read/seasonality'
import { isDexPairKey, normalizePairKey, splitPairAssets } from '@/lib/pairs'
import { useCountrySetting } from '@/lib/region-settings'

/** The longest histories, longest first. */
const LENDERS = ['binance', 'gate', 'bitfinex', 'kucoin', 'okx']
const MOST_ASKED = 3
const MONTHS = 120
/** With this many of its own, a venue is not worth second-guessing. */
const PLENTY = 36

export type Season = Omit<CandleSet, 'failed'> & {
  /** The venue these came from, when it is not the one on the chart. */
  lender: string | null
}

export function useMonths(
  market: string,
  pairKey: string,
  wanted: boolean,
): Season {
  const { markets } = useAvailableMarkets()
  const country = useCountrySetting()
  const pair = normalizePairKey(pairKey)
  const ask = (
    timeframe: CandleRequest['timeframe'],
    bars: number,
  ): CandleRequest => ({ market, pair, timeframe, bars })

  const own = useMarketCandles(wanted ? ask('1M', MONTHS) : null)
  const mine = useMemo(() => longestMonths([own.candles], Date.now()), [own])
  const short =
    wanted && own.state !== 'loading' && (mine?.candles.length ?? 0) < PLENTY

  const requests = useMemo((): Array<CandleRequest> => {
    const here = markets.find((option) => option.value === market)
    const isCoin =
      here !== undefined &&
      !isDexPairKey(pair) &&
      (marketServesClass(here.assetClasses, 'spot') ||
        marketServesClass(here.assetClasses, 'perp'))
    if (!short || !isCoin) return []
    const { base, quote } = splitPairAssets(pair)
    const name = `${base}-${DOLLARS.includes(quote) ? 'USDT' : quote}`
    return LENDERS.filter(
      (lender) =>
        lender !== market &&
        markets.some((o) => o.value === lender && !o.desktopOnly) &&
        venueAccess(lender, country).kind !== 'refused',
    )
      .slice(0, MOST_ASKED)
      .map((lender) => ({
        market: lender,
        pair: name,
        timeframe: '1M',
        bars: MONTHS,
      }))
  }, [country, market, markets, pair, short])
  const lent = useMarketCandleSets(requests)
  const waiting =
    own.state === 'loading' || lent.some((set) => set.state === 'loading')

  const best = useMemo(
    () =>
      longestMonths(
        [own.candles, ...lent.map((set) => set.candles)],
        Date.now(),
      ),
    [lent, own.candles],
  )

  // Nobody has months. Days still make some.
  const days = useMarketCandles(
    wanted && !waiting && !best ? ask('1d', 1_000) : null,
  )
  const made = useMemo(() => monthsFromDays(days.candles), [days.candles])

  if (waiting) return LOADING
  if (best) {
    return {
      candles: best.candles,
      state: 'ready',
      lender: best.index === 0 ? null : requests[best.index - 1].market,
    }
  }
  return {
    candles: made,
    state:
      days.state === 'ready' && made.length === 0 ? 'unavailable' : days.state,
    lender: null,
  }
}

const NONE: Array<Candle> = []
const LOADING: Season = { candles: NONE, state: 'loading', lender: null }
