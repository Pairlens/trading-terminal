// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The watchlist: the user's own lists, as rows you press to put on the chart.
 *
 * Read from the same store as the desktop's panel, so a market starred on the
 * computer is here, in the same order. Making, renaming and sorting lists
 * stays on the computer; adding a market works here.
 *
 * The panel has no scroller of its own. It lives in the sheet's, and long
 * lists draw only what is on screen (`usePaneScroll`).
 */
import { memo, useCallback, useLayoutEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useVirtualizer } from '@tanstack/react-virtual'

import { normalizeInstrumentClass } from '@pairlens/shared/market-ref'
import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import { openFrom } from '../lib/open-from'
import { watchEntriesFrom } from '../lib/watch-entries'
import { VENUE_KIND_CLASS, venueKindOf } from '../lib/venue-kind'
import {
  BigButton,
  IconButton,
  Picks,
  SCREEN_TITLE,
} from '../primitives/phone-kit'
import { MARKET_ROW_HEIGHT, MarketRow } from '../primitives/market-row'
import { usePaneScroll } from '../stage/pane-scroll'
import type { MouseEvent } from 'react'
import type { Instrument } from '@pairlens/shared/instrument-types'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import { fitTitle } from '@/lib/fit-title'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { useWatchlistsStore } from '@/stores/watchlists-store'
import { useInstrumentsBySymbols } from '@/hooks/use-market-instruments'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useMarketData } from '@/lib/market-data-provider'
import {
  PairAvatar,
  PairSymbol,
  PredictionAvatar,
} from '@/components/pair-picker/pair-avatar'
import {
  isPredictionEventEntry,
  usePredictionPin,
} from '@/stores/prediction-directory-store'

/** Lists at or below this length render as a plain map. */
const VIRTUALIZE_ABOVE = 30

export default memo(function MobileWatchlistPanel() {
  const { t } = useTranslation()
  const { focusedPair } = useMobileFocus()
  const { pushOverlay } = useMobileActions()

  const state = useWatchlistsStore((s) => s.state)
  const setActiveList = useWatchlistsStore((s) => s.setActiveList)

  const lists = state.lists
  const activeList = lists.find((l) => l.id === state.activeListId) ?? lists[0]

  // A stored entry is a QUALIFIED ref, not a bare symbol. See
  // `lib/watch-entries.ts` for what that broke and why the split lives there.
  const entries = useMemo(
    () => watchEntriesFrom(activeList?.symbols ?? []),
    [activeList?.symbols],
  )

  // Sorted for the query key so reordering on the desktop does not refetch.
  const sortedSymbols = useMemo(
    () => entries.map((entry) => entry.symbol).sort(),
    [entries],
  )
  const { items: instruments } = useInstrumentsBySymbols(sortedSymbols)
  const quotes = useBulkTickerQuotes()
  const resolveMarket = usePreferredMarketResolver()

  const rows = useMemo(() => {
    const bySymbol = new Map(instruments.map((i) => [i.symbol, i]))
    return entries.map((entry) => ({
      ...entry,
      instrument:
        bySymbol.get(entry.symbol) ??
        fallbackInstrument(entry.symbol, entry.ref),
    }))
  }, [entries, instruments])

  // Windowing rides the sheet's scroll container — the panel has none of its
  // own, and giving it one would nest a second scroller inside the sheet.
  const scrollRef = usePaneScroll()
  const virtualize = rows.length > VIRTUALIZE_ABOVE && scrollRef != null

  // The sticky header sits inside that same scroller, so the list starts some
  // way down it. Measured once rather than hardcoded: the chip strip's height
  // depends on how many lists the user has.
  const [listNode, setListNode] = useState<HTMLDivElement | null>(null)
  const [scrollMargin, setScrollMargin] = useState(0)
  useLayoutEffect(() => {
    const scroller = scrollRef?.current
    if (!listNode || !scroller) return
    setScrollMargin(
      listNode.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        scroller.scrollTop,
    )
  }, [listNode, scrollRef, lists.length])

  const virtualizer = useVirtualizer({
    count: virtualize ? rows.length : 0,
    estimateSize: () => MARKET_ROW_HEIGHT,
    getScrollElement: () => scrollRef?.current ?? null,
    overscan: 6,
    scrollMargin,
  })

  const openSearch = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      openFrom(event.currentTarget)
      pushOverlay({ kind: 'pairPicker' })
    },
    [pushOverlay],
  )
  const openAdd = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      openFrom(event.currentTarget)
      pushOverlay({ kind: 'pairPicker', mode: 'watchlistAdd' })
    },
    [pushOverlay],
  )

  const title = t('mobile.shell.tabs.watchlist')

  return (
    <div className="flex min-h-full flex-col px-4">
      <div className="flex items-center gap-2 pt-3 pb-2">
        <h1
          className={`${SCREEN_TITLE} min-w-0 flex-1 truncate py-0.5`}
          style={{
            fontSize: fitTitle(title, {
              size: 40,
              // The two buttons, the gaps and the panel's own edges.
              width: Math.min(window.innerWidth, 480) - 140,
              height: 40,
              leading: 1,
            }),
          }}
        >
          {title}
        </h1>
        <IconButton
          icon={Search}
          label={t('mobile.panels.searchAnyPair')}
          onClick={openSearch}
        />
        <IconButton
          icon={Plus}
          label={t('watchlist.addSymbol')}
          onClick={openAdd}
        />
      </div>

      {/* The lists stay in reach while the rows go under them. */}
      {lists.length > 1 ? (
        <Picks
          className="sticky top-0 z-10 -mx-4 bg-card px-4 pb-2"
          items={lists.map((list) => ({ id: list.id, label: list.name }))}
          label={t('watchlist.switchList')}
          onPick={setActiveList}
          value={activeList?.id}
        />
      ) : null}

      {rows.length === 0 ? (
        <div className="flex flex-1 flex-col justify-end gap-2 pt-10 pb-2">
          <p className="font-display text-[28px] leading-[1.02] font-semibold tracking-[-0.045em]">
            {t('watchlist.emptyTitle')}
          </p>
          <p className="mb-4 text-[15px] leading-snug text-quiet">
            {t('watchlist.emptyDescription')}
          </p>
          <BigButton onClick={openAdd} tone="solid">
            <Plus className="size-5" />
            {t('watchlist.addSymbol')}
          </BigButton>
        </div>
      ) : (
        <div ref={setListNode}>
          {virtualize
            ? (() => {
                const items = virtualizer.getVirtualItems()
                const first = items[0]
                const last = items[items.length - 1]
                // Spacers rather than absolute positioning: the rows keep
                // their own flow height, so a row that measures taller than
                // the estimate cannot overlap its neighbour.
                const padTop = first ? first.start - scrollMargin : 0
                const padBottom = last
                  ? virtualizer.getTotalSize() - (last.end - scrollMargin)
                  : 0
                return (
                  <>
                    {padTop > 0 ? <div style={{ height: padTop }} /> : null}
                    {items.map((item) => {
                      const row = rows[item.index]
                      if (!row) return null
                      return (
                        <WatchlistRow
                          focused={row.symbol === focusedPair}
                          instrument={row.instrument}
                          key={row.key}
                          market={
                            row.ref?.market ??
                            resolveMarket(row.instrument.assetClass)
                          }
                          quote={quotes.get(row.symbol) ?? null}
                          refClass={row.ref?.cls}
                        />
                      )
                    })}
                    {padBottom > 0 ? (
                      <div style={{ height: padBottom }} />
                    ) : null}
                  </>
                )
              })()
            : rows.map((row) => (
                <WatchlistRow
                  focused={row.symbol === focusedPair}
                  instrument={row.instrument}
                  key={row.key}
                  market={
                    row.ref?.market ?? resolveMarket(row.instrument.assetClass)
                  }
                  quote={quotes.get(row.symbol) ?? null}
                  refClass={row.ref?.cls}
                />
              ))}
        </div>
      )}
    </div>
  )
})

/**
 * A symbol the discovery provider has no metadata for still gets a row: the
 * user put it on the list, and dropping it would look like data loss.
 *
 * The parsed ref's class is carried through when there is one. Without it the
 * market resolver reads "no constraint" and keeps the focused venue, which
 * charted a stock on a crypto exchange and a prediction key on OKX.
 */
function fallbackInstrument(
  symbol: string,
  ref: InstrumentRef | null,
): Instrument {
  const [base = symbol, quote = ''] = symbol.split('-')
  return {
    id: symbol,
    // 'cex-pair' as the neutral default for an unknown watchlist symbol: the
    // pair-shaped arm carries no extra identity fields to fabricate.
    kind: 'cex-pair',
    market: ref?.market ?? '',
    symbol,
    name: symbol,
    base,
    quote,
    assetClass: ref?.cls ?? '',
    categories: [],
    rank: Number.MAX_SAFE_INTEGER,
    featured: false,
  }
}

const WatchlistRow = memo(function WatchlistRow({
  instrument,
  market,
  quote,
  focused,
  refClass,
}: {
  instrument: Instrument
  /** Already venue-resolved: the ref's own venue, else the class resolver's. */
  market: string
  quote: { price: number; change24h: number } | null
  focused: boolean
  /** The stored ref's class, when the entry carried one. */
  refClass?: InstrumentRef['cls']
}) {
  const { t } = useTranslation()
  const { focusedVenue } = useMobileFocus()
  const { setFocusedPair, setFocusedVenue, dismissPanel } = useMobileActions()
  const { markets } = useAvailableMarkets()
  const { availableMarkets } = useMarketData()
  // The instruments index carries no prediction rows, so a watched market
  // arrives here as `fallbackInstrument`: a bare key with no name. The
  // directory pin is what the row was BUILT from, and it is the only thing
  // that knows what the user was actually looking at when they starred it.
  // A watched prediction is an EVENT, so that map answers first; the outcome
  // map still covers a leg starred before the question became the pair.
  const pinned = usePredictionPin(instrument.symbol)
  const isPrediction = refClass === 'prediction' || pinned !== null

  const cls = isPrediction
    ? 'prediction'
    : (refClass ??
      normalizeInstrumentClass(instrument.assetClass) ??
      VENUE_KIND_CLASS[venueKindOf(market, availableMarkets)])
  const venue =
    markets.find((m) => m.value === market)?.label ?? market.toUpperCase()

  const handlePress = useCallback(() => {
    // An equity cannot stream from a crypto exchange, so a row whose venue was
    // resolved away from the focused one takes the venue with it.
    if (market !== focusedVenue) setFocusedVenue(market)
    // The stored ref's class first: it is what the row was written as, and it
    // is right for the arms whose symbol shape cannot be read back (a bare
    // prediction ticker looks like a three-segment futures key).
    setFocusedPair(
      instrument.symbol,
      refClass ?? (pinned ? 'prediction' : undefined),
    )
    // Then get out of the way: picking is the errand, and the chart the row
    // just changed is what the sheet is sitting on.
    dismissPanel()
  }, [
    market,
    focusedVenue,
    setFocusedVenue,
    setFocusedPair,
    dismissPanel,
    instrument,
    pinned,
    refClass,
  ])

  return (
    <MarketRow
      cls={cls}
      clsName={cls === 'spot' ? undefined : t(assetClassVisual(cls).nameKey)}
      coin={
        // Three letters of an event slug lettered every outcome of one event
        // the same way ("DEM", "WIL"). The class mark says what it is.
        isPrediction ? (
          <PredictionAvatar
            className="size-[38px]"
            imageUrl={
              pinned && isPredictionEventEntry(pinned)
                ? pinned.imageUrl
                : undefined
            }
            size="md"
          />
        ) : (
          <PairAvatar
            assetClass={instrument.assetClass}
            base={instrument.base}
            className="size-[38px]"
            market={market}
            size="md"
          />
        )
      }
      line={!isPrediction}
      market={market}
      odds={pinned && isPredictionEventEntry(pinned) ? pinned.leader : null}
      on={focused}
      onPress={handlePress}
      pair={instrument.symbol}
      quote={quote}
      title={
        <PairSymbol
          assetClass={cls}
          className="font-display font-semibold"
          symbol={instrument.symbol}
        />
      }
      where={cls === 'spot' ? t('mobile.panels.venueSpot', { venue }) : venue}
    />
  )
})
