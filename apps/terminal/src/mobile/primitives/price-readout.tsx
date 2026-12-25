// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The price: the one thing on this screen that is allowed to shout.
 *
 * It is ONE number in two sizes, not two numbers that fade into each other.
 * Over the bare chart it fills the width; beside a sheet it steps back to one
 * row. Which of the two is a `data-size` on its frame, and `stage-moves.ts`
 * walks the number from where it was to where it is: between Chart and Trade,
 * and to and from the row it has on the watchlist.
 *
 * This is the only chrome that renders on every tick, so it is a leaf and
 * nothing that is not the price belongs in it.
 */
import { memo, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { useMobileFocus } from '../mobile-focus-context'
import { priceEms } from '../lib/price-width'
import { leavePrice, leftPrice } from '../lib/price-seed'
import type { CSSProperties } from 'react'
import type { Candle } from '@pairlens/shared/types'
import {
  useOptionalCandleData,
  useOptionalTickerData,
} from '@/lib/chart-terminal-context'
import { useDayStats } from '@/hooks/use-day-stats'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { useTickerStream } from '@/hooks/use-ticker-stream'
import { formatMove, moveClass } from '@/lib/format-move'
import { formatBookPrice, formatPredictionPrice } from '@/lib/format-price'
import { liveQuotePrice } from '@/lib/live-price'
import { usePredictionDesk } from '@/lib/predictions/desk-context'
import { formatPoints } from '@/lib/predictions/odds-lines'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The move of the last 24 hours, read off the candles on the chart: the
 * newest one at least a day old. With less than a day loaded the answer covers
 * what there is, which on 1m is the last few hours.
 */
export function changeOf(
  candles: Array<Candle>,
  price: number | null,
): number | null {
  const last = candles.at(-1)
  if (price == null || !last || candles.length < 2) return null
  const cutoff = last.ts - DAY_MS
  let reference = candles[0].open
  for (let i = candles.length - 1; i >= 0; i--) {
    if (candles[i].ts <= cutoff) {
      reference = candles[i].close
      break
    }
  }
  if (!Number.isFinite(reference) || reference === 0) return null
  return ((price - reference) / reference) * 100
}

export const PriceReadout = memo(function PriceReadout({
  size,
  faded = false,
  onPress,
}: {
  size: 'big' | 'small'
  /** There is no chart under it, so it is a last known price and no more. */
  faded?: boolean
  /** Beside a sheet the price is also the way back to the chart. */
  onPress?: () => void
}) {
  const { t } = useTranslation()
  const ticker = useOptionalTickerData()
  const candleData = useOptionalCandleData()
  const { focusedPair, focusedVenue } = useMobileFocus()
  const isPrediction = useIsPredictionPair(focusedPair, focusedVenue)
  // The venue's own 24h move, the number the watchlist row prints. Shared with
  // every other reader of the same ticker, so it costs no second socket.
  const { ticker: quote } = useTickerStream({
    market: focusedVenue,
    pairKey: focusedPair,
  })
  const day = useDayStats(focusedVenue, focusedPair, !isPrediction)
  const seed = leftPrice(focusedVenue, focusedPair)

  const candles = candleData?.candles ?? []
  const price =
    // Null while the book is half built, so the headline holds the last close
    // rather than printing one side of a book. See `lib/live-price`.
    liveQuotePrice(ticker) ??
    candleData?.latestCandle?.close ??
    candles.at(-1)?.close ??
    seed?.price ??
    null
  // A chance moves in points, and the event is what knows by how many. The
  // ticker of an outcome carries no move of its own, which read as 0.00%.
  const moved = usePredictionDesk()?.selected?.outcome.change24h
  const points = isPrediction ? formatPoints(moved) : null
  const change = isPrediction
    ? null
    : (quote?.change24h ??
      (price != null && day && day.open > 0
        ? (price / day.open - 1) * 100
        : (changeOf(candles, price) ?? seed?.change ?? null)))
  // The watchlist row of this market opens on the same number.
  useEffect(() => {
    leavePrice(focusedVenue, focusedPair, price, change)
  }, [focusedVenue, focusedPair, price, change])
  const format = isPrediction ? formatPredictionPrice : formatBookPrice
  // Dashes say "in a moment". Where there is no chart there is no moment.
  const text = price == null ? (faded ? '' : '--') : format(price)

  return (
    <div
      className="pl-hero"
      data-move="hero"
      data-size={size}
      onClick={size === 'small' ? onPress : undefined}
      style={{ '--pl-ems': priceEms(text) } as CSSProperties}
    >
      <span
        className={cn(
          'pl-price',
          faded && 'text-muted-foreground',
          price == null && 'text-muted-foreground/40',
        )}
        data-move="price"
      >
        {text}
      </span>
      <span className="pl-hero-line">
        {change != null ? (
          <span
            className={cn('pl-change', moveClass(change))}
            data-move="change"
          >
            {formatMove(change)}
          </span>
        ) : null}
        {points !== null ? (
          <span
            className={cn('pl-change', moveClass((moved ?? 0) * 100, 1))}
            data-move="change"
          >
            {t('eventHeader.changeToday', { value: points })}
          </span>
        ) : null}
        {day && price != null ? (
          <span className="pl-day" data-move="day">
            <span>
              {t('mobile.hero.high', {
                price: format(Math.max(day.high, price)),
              })}
            </span>
            <span>
              {t('mobile.hero.low', {
                price: format(Math.min(day.low, price)),
              })}
            </span>
          </span>
        ) : null}
      </span>
    </div>
  )
})
