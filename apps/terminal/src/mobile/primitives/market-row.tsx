// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One market in a list: its coin, its names, the day as a line, its price.
 *
 * The same row in the watchlist, on Discover and in All pairs, so the four
 * columns start at the same place everywhere. The cells carry their names
 * (`data-row`) because the stage flies three of them: the price and its move
 * walk up to the chart, and the line opens into it.
 *
 * Prices come from the 60s snapshots, as everywhere a list shows many
 * markets. The one row that is on the chart reads the chart's own stream
 * instead: it is the same price, so it has to be the same number.
 */
import { memo, useCallback } from 'react'

import { cn } from '@pairlens/ui'
import { leavePrice, leftPrice } from '../lib/price-seed'
import { PRESS } from './press'
import { ClassMark } from './phone-kit'
import type { ReactNode } from 'react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { BulkQuote } from '@/hooks/use-bulk-ticker-quotes'
import { MiniPriceChart } from '@/components/discovery/mini-price-chart'
import { usePriceTick } from '@/hooks/use-price-tick'
import { useTickerStream } from '@/hooks/use-ticker-stream'
import { haptic } from '@/lib/haptics'
import { formatMove, moveClass } from '@/lib/format-move'
import { formatBookPrice, formatPredictionPrice } from '@/lib/format-price'

/** How tall a row is, for a list that only draws what is on screen. */
export const MARKET_ROW_HEIGHT = 64

export type MarketRowProps = {
  market: string
  pair: string
  cls: InstrumentClass | null
  /** The class in words, when `where` does not say it. */
  clsName?: string
  coin: ReactNode
  title: ReactNode
  /** The venue, or the full name of the thing. */
  where: ReactNode
  quote: BulkQuote | null | undefined
  /** The market on the chart: its price is live, and the row is lit. */
  on?: boolean
  /** An event has no price of its own. It shows its favourite and the odds. */
  odds?: { pairKey: string; label: string; price?: number } | null
  /** Off where a list is about something else than the day. */
  line?: boolean
  onPress: () => void
}

export const MarketRow = memo(function MarketRow({
  market,
  pair,
  cls,
  clsName,
  coin,
  title,
  where,
  quote,
  on = false,
  odds,
  line = true,
  onPress,
}: MarketRowProps) {
  const press = useCallback(() => {
    haptic('selection')
    // The chart opens on the number the finger was on, not on a blank.
    if (!odds) leavePrice(market, pair, quote?.price, quote?.change24h)
    onPress()
  }, [market, pair, quote, odds, onPress])

  return (
    <button
      aria-current={on || undefined}
      className={cn(
        'pl-press-row -mx-2.5 flex h-16 w-[calc(100%+20px)] items-center gap-3 rounded-board px-2.5 text-left',
        on && 'bg-well',
      )}
      data-rise
      data-row-on={on || undefined}
      data-row-open
      onClick={press}
      type="button"
      {...PRESS}
    >
      <span className="flex shrink-0" data-row="coin">
        {coin}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-[17px] leading-tight font-semibold tracking-[-0.03em]">
          {title}
        </span>
        <span className="mt-[3px] flex items-center gap-[5px] text-[13px] text-quiet">
          {cls ? <ClassMark cls={cls} name={clsName} /> : null}
          <span className="min-w-0 truncate">{where}</span>
        </span>
      </span>
      {line && !odds ? (
        <span className="shrink-0 max-[359px]:hidden" data-row="line">
          <MiniPriceChart
            className="h-[26px] w-[62px]"
            market={market}
            pair={pair}
          />
        </span>
      ) : null}
      {odds ? (
        <Odds {...odds} market={market} />
      ) : on ? (
        <LiveQuote market={market} pair={pair} quote={quote} />
      ) : (
        <Quote quote={quote} />
      )}
    </button>
  )
})

const CELL =
  'min-w-[102px] shrink-0 text-right font-mono whitespace-nowrap tabular-nums'

const Quote = memo(function Quote({
  quote,
}: {
  quote: { price: number; change24h?: number | null } | null | undefined
}) {
  const tick = usePriceTick(quote?.price)
  const change = quote?.change24h
  return (
    <span className={CELL}>
      <span className="block">
        <span
          className={cn(
            'inline-block text-[15px] leading-[1.3] font-medium transition-colors duration-700',
            tick === 'up' && 'text-up duration-0',
            tick === 'down' && 'text-down duration-0',
            !quote && 'text-quiet',
          )}
          data-row="price"
        >
          {quote ? formatBookPrice(quote.price) : '--'}
        </span>
      </span>
      {change != null ? (
        <span
          className={cn(
            'inline-block text-[13.5px] leading-[1.3]',
            moveClass(change),
          )}
          data-row="change"
        >
          {formatMove(change)}
        </span>
      ) : null}
    </span>
  )
})

/** The market on the chart. A leaf of its own: only this cell ticks. */
function LiveQuote({
  market,
  pair,
  quote,
}: {
  market: string
  pair: string
  quote: BulkQuote | null | undefined
}) {
  const { ticker } = useTickerStream({ market, pairKey: pair })
  // Before its first tick: what the chart said a moment ago, so the price that
  // is on its way here lands on a number and not on a blank.
  const left = ticker ? null : leftPrice(market, pair)
  const change = ticker?.change24h ?? left?.change ?? quote?.change24h ?? null
  const price = ticker?.last ?? left?.price ?? quote?.price
  return <Quote quote={price == null ? null : { price, change24h: change }} />
}

/** The favourite's odds. The pinned price only fills the first moment. */
function Odds({
  market,
  pairKey,
  label,
  price,
}: {
  market: string
  pairKey: string
  label: string
  price?: number
}) {
  const { ticker } = useTickerStream({ market, pairKey })
  const now = ticker?.last ?? price
  return (
    <span className={cn(CELL, 'max-w-[45%]')}>
      <span className="block text-[15px] leading-[1.3] font-medium">
        {now == null ? '--' : formatPredictionPrice(now)}
      </span>
      <span className="block truncate font-text text-[13px] leading-[1.35] text-quiet">
        {label}
      </span>
    </span>
  )
}
