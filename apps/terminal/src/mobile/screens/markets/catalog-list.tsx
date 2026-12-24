// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The catalog: all of it, or its spot pairs, its stocks or its perps.
 *
 * Paged from the same query as the desktop's Markets pane, and only the rows
 * on screen exist.
 */
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useVirtualizer } from '@tanstack/react-virtual'

import { useMobileFocus } from '../../mobile-focus-context'
import { leavePrice } from '../../lib/price-seed'
import { swingScale } from '../../lib/swing-scale'
import { ScreenNote } from '../../primitives/screen-note'
import {
  LiveMoveBar,
  LivePrice,
  MoveBar,
  SWING_ROW_HEIGHT,
  SwingRow,
} from '../../primitives/swing-row'
import { ListFrame, ListSkeleton, useOpenOnChart } from './list-frame'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { BulkQuote } from '@/hooks/use-bulk-ticker-quotes'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import { PairAvatar, PairSymbol } from '@/components/pair-picker/pair-avatar'
import {
  ASSET_CLASS_FILTER_FOR,
  instrumentToPairEntry,
} from '@/components/pair-picker/pair-picker-data'
import { quoteForPair } from '@/components/discovery/pair-quote'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { useMarketInstruments } from '@/hooks/use-market-instruments'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { formatBookPrice } from '@/lib/format-price'
import { entryToMarketRef } from '@/lib/market-ref/entry'
import { useRecentPairs } from '@/lib/recent-tickers'

/** Rows left below the viewport before the next page is asked for. */
const PAGE_AHEAD = 12

export function CatalogList({
  cls,
  onClose,
}: {
  /** One kind of market, or everything the catalog has. */
  cls?: InstrumentClass
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { focusedPair, focusedVenue } = useMobileFocus()
  const openOnChart = useOpenOnChart()

  const [query, setQuery] = useState('')
  const wanted = useDeferredValue(query.trim())
  const {
    items,
    total,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    isLoading,
  } = useMarketInstruments({
    q: wanted || undefined,
    assetClass: cls ? ASSET_CLASS_FILTER_FOR[cls] : undefined,
  })

  const quotes = useBulkTickerQuotes()
  const topCoins = useTopCoinsSnapshot()
  const resolveMarket = usePreferredMarketResolver()
  const [, trackRecent] = useRecentPairs()

  const pairs = useMemo(() => items.map(instrumentToPairEntry), [items])
  const scale = useMemo(
    () =>
      swingScale(
        pairs.map((pair) => quoteForPair(pair, quotes, topCoins)?.change24h),
      ),
    [pairs, quotes, topCoins],
  )

  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: pairs.length,
    estimateSize: () => SWING_ROW_HEIGHT,
    getScrollElement: () => scrollRef.current,
    overscan: 8,
  })
  const rows = virtualizer.getVirtualItems()
  const last = rows[rows.length - 1]

  // Paging rides the window rather than a sentinel div: the sentinel would be
  // unmounted by the virtualizer for every page but the last one.
  const lastIndex = last?.index ?? 0
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage) return
    if (lastIndex < pairs.length - PAGE_AHEAD) return
    void fetchNextPage()
  }, [lastIndex, pairs.length, hasNextPage, isFetchingNextPage, fetchNextPage])

  // A new search starts at its first match, not where the old one was left.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [wanted])

  const pick = useCallback(
    (pair: PairEntry, market: string) => {
      const ref = entryToMarketRef(pair, market)
      trackRecent(ref)
      openOnChart(market, pair.symbol, ref.cls)
    },
    [trackRecent, openOnChart],
  )

  return (
    <ListFrame
      count={
        isLoading
          ? undefined
          : wanted
            ? t('mobile.markets.matchCount', { count: total })
            : t('markets.pairCount', { count: total })
      }
      filter={query}
      filterLabel={t('mobile.markets.filterPlaceholder')}
      onClose={onClose}
      onFilter={setQuery}
      scrollRef={scrollRef}
      title={cls ? t(assetClassVisual(cls).nameKey) : t('mobile.markets.title')}
    >
      {isLoading ? (
        <ListSkeleton label={t('markets.loading')} />
      ) : pairs.length === 0 ? (
        cls === 'perp' && !wanted ? (
          <ScreenNote
            body={t('markets.futuresEmptyBody')}
            title={t('markets.futuresEmptyTitle')}
          />
        ) : (
          <ScreenNote title={t('markets.noPairsFound')} />
        )
      ) : (
        <>
          <div style={{ height: rows[0]?.start ?? 0 }} />
          {rows.map((item) => {
            const pair = pairs[item.index]
            if (!pair) return null
            const market = resolveMarket(pair.assetClass)
            return (
              <PairRow
                key={`${pair.assetClass ?? ''}:${pair.symbol}`}
                market={market}
                on={pair.symbol === focusedPair && market === focusedVenue}
                onPick={pick}
                pair={pair}
                quote={quoteForPair(pair, quotes, topCoins)}
                scale={scale}
              />
            )
          })}
          <div
            style={{ height: virtualizer.getTotalSize() - (last?.end ?? 0) }}
          />
        </>
      )}
    </ListFrame>
  )
}

const PairRow = memo(function PairRow({
  pair,
  market,
  quote,
  scale,
  on,
  onPick,
}: {
  pair: PairEntry
  /** Where this row is priced and opened, resolved for its asset class. */
  market: string
  quote: BulkQuote | undefined
  scale: number
  on: boolean
  onPick: (pair: PairEntry, market: string) => void
}) {
  const press = useCallback(() => {
    // The chart opens on the number the finger was on, not on a blank.
    leavePrice(market, pair.symbol, quote?.price, quote?.change24h)
    onPick(pair, market)
  }, [market, pair, quote, onPick])

  return (
    <SwingRow
      bar={
        on ? (
          <LiveMoveBar
            market={market}
            pair={pair.symbol}
            quote={quote}
            scale={scale}
          />
        ) : (
          <MoveBar change={quote?.change24h} scale={scale} />
        )
      }
      coin={
        <PairAvatar
          assetClass={pair.assetClass}
          base={pair.base}
          className="size-9"
          market={market}
          size="md"
        />
      }
      on={on}
      onPress={press}
      title={<PairSymbol assetClass={pair.assetClass} symbol={pair.symbol} />}
      under={
        <>
          <span className="font-mono text-foreground tabular-nums">
            {on ? (
              <LivePrice
                format={formatBookPrice}
                market={market}
                pair={pair.symbol}
                quote={quote}
              />
            ) : quote ? (
              formatBookPrice(quote.price)
            ) : (
              '--'
            )}
          </span>
          <span className="min-w-0 truncate text-[13px]">{pair.name}</span>
        </>
      }
    />
  )
})
