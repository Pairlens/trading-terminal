// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRight, Clock, LayoutGrid, List, Search, Star } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Kbd } from '@pairlens/ui/components/ui/kbd'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@pairlens/ui/components/ui/table'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { PREDICTION_DISCOVERY_TEMPLATE_ID } from '@pairlens/plugins/pairlens-predictions/workspaces'

import { useVirtualizer } from '@tanstack/react-virtual'
import { normalizeInstrumentClass } from '@pairlens/shared/market-ref'
import type {
  AssetClassFilter,
  PairCategory,
  PairEntry,
} from '@/components/pair-picker/pair-picker-data'
import type { BulkQuote } from '@/hooks/use-bulk-ticker-quotes'
import type { TopCoin } from '@pairlens/shared/instrument-types'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { PICK, PICK_ICON, PICK_ON } from '@/components/chrome/picks'
import { PANE_COLUMN_HEADER } from '@/components/panes/pane-primitives'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { useOmniSearch } from '@/components/omni-search/omni-search-provider'
import { useKeybindingLabel } from '@/hooks/use-keybindings'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useWatchlistsStore } from '@/stores/watchlists-store'
import { PairLogo, PairSymbol } from '@/components/pair-picker/pair-avatar'
import {
  ASSET_CLASSES,
  ASSET_CLASS_FILTER_FOR,
  CATEGORIES,
  instrumentToPairEntry,
} from '@/components/pair-picker/pair-picker-data'
import { useDiscoverySection } from '@/lib/discovery-section-context'
import { useMarketInstruments } from '@/hooks/use-market-instruments'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { useRecentPairs } from '@/lib/recent-tickers'
import { track } from '@/lib/analytics-events'
import { workspaceAnalyticsKind } from '@/lib/analytics-panels'
import { useLayout } from '@/lib/layout/context'
import { useWorkspace } from '@/lib/layout/workspace-context'
import { useRoutePresets } from '@/lib/layout/use-route-presets'
import { workspaceTemplateRegistry } from '@/lib/workspace-store/workspace-template-registry'
import {
  entryToInstrumentRef,
  entryToMarketRef,
  isEntryWatched,
} from '@/lib/market-ref/entry'
import { moveTone } from '@/lib/format-move'
import { chartLinkProps } from '@/lib/market-ref/link'
import { MiniPriceChart } from '@/components/discovery/mini-price-chart'
// Extracted verbatim so the mobile lists render the same reserved column and
// the same tick flash as this pane instead of a second implementation.
import { PairQuote, quoteForPair } from '@/components/discovery/pair-quote'

/**
 * Asset classes the crypto SECTOR taxonomy (Layer 1, DeFi, meme, …) actually
 * describes. Everything else hides the category row: an equity has no sector
 * in this vocabulary, a prediction outcome is a question rather than an asset,
 * and a perpetual contract inherits its base asset's sector but is not
 * catalogued under one.
 */
const SECTORED_ASSET_CLASSES = new Set<AssetClassFilter>(['all', 'crypto'])

/**
 * What the shared `TableHead` needs to sit in a pane: the 40px row height it
 * was built for is a third of a pane's visible list.
 */
const TABLE_HEAD = 'h-7 px-2 pb-1 align-middle'

/**
 * The way out of the predictions empty state.
 *
 * Prediction outcomes are never in the catalog this pane reads, so the chip
 * has always been a dead end: correct copy, nowhere to go. The event browser
 * is where they live, and the predictions plugin ships a home board built
 * around it.
 *
 * Whether that board EXISTS is a question about the plugin registry, not about
 * this route's menu: the board is a discovery preset, so on a pair route or a
 * custom workspace it is filtered out of `useRoutePresets` and reading
 * availability from there told the user to install a plugin they already had.
 * So: apply in place when this workspace offers it, send them to Discovery
 * with the board when it exists elsewhere, and only offer the Plugin Store
 * when the family is genuinely gone.
 *
 * Its own component so the hooks it needs only run when the empty state is on
 * screen.
 */
function PredictionsEmptyAction() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { dispatch } = useLayout()
  const workspace = useWorkspace()
  const presets = useRoutePresets(workspace)
  const preset = presets[PREDICTION_DISCOVERY_TEMPLATE_ID]

  // The registry, not the route menu, is what knows the board is installed.
  const registryVersion = useSyncExternalStore(
    workspaceTemplateRegistry.subscribe,
    workspaceTemplateRegistry.getSnapshot,
    workspaceTemplateRegistry.getSnapshot,
  )
  const boardExists = useMemo(() => {
    void registryVersion
    return workspaceTemplateRegistry
      .getTemplates()
      .some((tpl) => tpl.id === PREDICTION_DISCOVERY_TEMPLATE_ID)
  }, [registryVersion])

  const available = Boolean(preset) || boardExists

  return (
    <Button
      size="sm"
      variant="outline"
      className="mt-4"
      onClick={() => {
        if (preset) {
          track('preset_applied', {
            preset: PREDICTION_DISCOVERY_TEMPLATE_ID,
            workspace: workspaceAnalyticsKind(workspace.storageKey),
          })
          dispatch({
            type: 'APPLY_PRESET',
            layout: structuredClone(preset.layout),
          })
          return
        }
        if (boardExists) {
          // The board is the Predictions section's default, so send the user
          // to the section rather than stamping the board over this one.
          void navigate({ to: '/', search: { section: 'prediction' } })
          return
        }
        void navigate({ to: '/plugins' })
      }}
    >
      {available
        ? t('markets.predictionsBrowse')
        : t('markets.predictionsInstall')}
    </Button>
  )
}

/**
 * Below this the pane is a rail, not a table.
 *
 * 24rem is where the scanner's own header stops fitting: two chip rows, a view
 * toggle, five table columns. The rail variant is not the table shrunk, it is
 * a different pane — one search field that hands off to the palette, one
 * scrollable chip row, two-line rows, and a way out at the bottom.
 */
const RAIL_MAX_WIDTH = 384

/**
 * The pane's own width, measured rather than declared.
 *
 * A container query would have to render both trees and hide one, and the
 * hidden one is a virtualized table over every listed pair. Measuring lets the
 * pane mount exactly one of them. `useLayoutEffect` takes the first
 * measurement before paint, so a docked pane never flashes the table.
 */
function useIsRail(ref: React.RefObject<HTMLElement | null>): boolean {
  const [isRail, setIsRail] = useState(false)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => {
      const width = element.getBoundingClientRect().width
      // A pane mid-animation can measure 0; that is not a rail, it is a pane
      // that has not been laid out yet.
      if (width > 0) setIsRail(width < RAIL_MAX_WIDTH)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])

  return isRail
}

export function MarketsPane() {
  const { t } = useTranslation()
  // Inside a Discovery section the scanner opens on that section's asset
  // class, and remembers its own chip per section: widening the perps board to
  // "All" is a decision about the perps board, not about every board. Off
  // Discovery (a pair route, a custom workspace) there is no section and the
  // pane keeps the single global chip it always had.
  const section = useDiscoverySection()
  const [assetClassFilter, setAssetClassFilter] =
    usePersistedState<AssetClassFilter>(
      section ? `pair-picker.assetClass.${section}` : 'pair-picker.assetClass',
      section ? ASSET_CLASS_FILTER_FOR[section] : 'all',
    )
  const [activeCategory, setActiveCategory] = usePersistedState<
    PairCategory | 'all' | 'watchlists'
  >('pair-picker.category', 'all')
  const [viewMode, setViewMode] = usePersistedState<'list' | 'grid'>(
    'pair-picker.viewMode',
    'list',
  )
  const allSymbolsSet = useWatchlistsStore((s) => s.allSymbolsSet)
  const watchedRefs = useWatchlistsStore((s) => s.watchedRefs)
  const openAddDialog = useWatchlistsStore((s) => s.openAddDialog)
  const coinsBySymbol = useTopCoinsSnapshot()
  const liveQuotes = useBulkTickerQuotes()
  // Trend lines come from candles, which need a venue — an equity row can't
  // ask a crypto exchange, so each row resolves its own.
  const resolveMarket = usePreferredMarketResolver()
  // The shared store, not a second `pair-picker.recent` writer. This pane
  // used to write raw symbols straight to that key while the marquee wrote
  // qualified refs to the same one, so whichever surface wrote last decided
  // what the other could read.
  const [recentPairs, trackRecentRef] = useRecentPairs()
  const [, setAssetClassMap] = usePersistedState<Record<string, string>>(
    'pair-picker.assetClassMap',
    {},
  )
  // Build query params for server-side filtering
  const serverAssetClass =
    assetClassFilter !== 'all' ? assetClassFilter : undefined
  const serverCategory =
    activeCategory !== 'all' && activeCategory !== 'watchlists'
      ? activeCategory
      : undefined
  const serverSymbols =
    activeCategory === 'watchlists' ? [...allSymbolsSet].join(',') : undefined

  const {
    items,
    total,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    isLoading,
    pluginsReady,
  } = useMarketInstruments({
    assetClass: serverAssetClass,
    category: serverCategory,
    symbols: serverSymbols,
  })

  const allPairs: Array<PairEntry> = useMemo(
    () => items.map(instrumentToPairEntry),
    [items],
  )

  const pairsBySymbol = useMemo(
    () => new Map(allPairs.map((p) => [p.symbol, p])),
    [allPairs],
  )

  // Sort favorites to top (client-side)
  const sortedPairs = useMemo(() => {
    return [...allPairs].sort((a, b) => {
      const aFav = allSymbolsSet.has(a.symbol) ? 0 : 1
      const bFav = allSymbolsSet.has(b.symbol) ? 0 : 1
      if (aFav !== bFav) return aFav - bFav
      return a.rank - b.rank
    })
  }, [allPairs, allSymbolsSet])

  const featuredPairs = useMemo(
    () => allPairs.filter((p) => p.featured),
    [allPairs],
  )

  const showFeatured = activeCategory === 'all' && featuredPairs.length > 0

  const trackRecent = useCallback(
    (pair: PairEntry) => {
      trackRecentRef(entryToMarketRef(pair, resolveMarket(pair.assetClass)))
      if (pair.assetClass) {
        setAssetClassMap((prev) => ({
          ...prev,
          [pair.symbol]: pair.assetClass as string,
        }))
      }
    },
    [trackRecentRef, resolveMarket, setAssetClassMap],
  )

  const recentPairEntries = useMemo(
    () =>
      recentPairs
        .map((ref) => pairsBySymbol.get(ref.id))
        .filter((p): p is PairEntry => p !== undefined),
    [recentPairs, pairsBySymbol],
  )

  // Infinite scroll sentinel
  const sentinelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          void fetchNextPage()
        }
      },
      { rootMargin: '200px' },
    )

    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const showLoader = !pluginsReady || isLoading

  // Table virtualization
  const scrollContainerRef = useRef<HTMLElement>(null)
  const tableBodyRef = useRef<HTMLTableSectionElement>(null)
  // The rows don't start at the top of the scroll container — the recent
  // strip, the featured tiles and the table header scroll above them. The
  // virtualizer must know that offset (scrollMargin), otherwise every row is
  // placed too high by exactly that height and scrolling opens a blank band
  // between the header and the first rendered row.
  const [rowsScrollMargin, setRowsScrollMargin] = useState(0)
  useLayoutEffect(() => {
    const scrollEl = scrollContainerRef.current
    if (!scrollEl) return

    const measure = () => {
      const bodyEl = tableBodyRef.current
      if (!bodyEl) return
      const offset =
        bodyEl.getBoundingClientRect().top -
        scrollEl.getBoundingClientRect().top +
        scrollEl.scrollTop
      setRowsScrollMargin((prev) => (prev === offset ? prev : offset))
    }

    measure()
    // Width changes rewrap the featured tiles and change their height;
    // content-driven height changes (recent strip appearing, featured pairs
    // loading) re-run this effect via its deps below.
    const observer = new ResizeObserver(measure)
    observer.observe(scrollEl)
    return () => observer.disconnect()
  }, [showLoader, recentPairEntries.length, showFeatured, featuredPairs.length])

  const rowVirtualizer = useVirtualizer({
    count: sortedPairs.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 52,
    overscan: 10,
    scrollMargin: rowsScrollMargin,
  })

  // Docked at 18% of a board, the scanner is a rail rather than a table. The
  // measurement drives which of the two trees mounts at all.
  const rootRef = useRef<HTMLDivElement>(null)
  const isRail = useIsRail(rootRef)

  const virtualItems = rowVirtualizer.getVirtualItems()
  // Item starts include scrollMargin; getTotalSize() excludes it. Normalize
  // both spacers back into table-local coordinates.
  const virtualPaddingTop =
    virtualItems.length > 0
      ? (virtualItems[0]?.start ?? 0) - rowsScrollMargin
      : 0
  const virtualPaddingBottom =
    virtualItems.length > 0
      ? rowVirtualizer.getTotalSize() -
        ((virtualItems[virtualItems.length - 1]?.end ?? 0) - rowsScrollMargin)
      : 0

  if (isRail) {
    return (
      <div ref={rootRef} className="flex h-full flex-col overflow-hidden">
        <MarketsRail
          total={total}
          pairs={sortedPairs}
          activeCategory={activeCategory}
          onCategoryChange={setActiveCategory}
          liveQuotes={liveQuotes}
          coinsBySymbol={coinsBySymbol}
          resolveMarket={resolveMarket}
          onNavigate={trackRecent}
          loading={showLoader}
        />
      </div>
    )
  }

  return (
    <div ref={rootRef} className="flex h-full flex-col overflow-hidden">
      {/* The pane's name and its count are the shell's row now; what is left
          is the filter toolbar, with the view toggle riding on the end of the
          asset-class line rather than owning a row of its own. */}
      <header className="shrink-0 space-y-0.5 pb-1.5">
        <PaneHeaderMetric>
          {t('markets.pairCount', { count: total })}
        </PaneHeaderMetric>

        {/* The classes under the names and the marks the Discovery tabs give
            them, so the pick here and the pair it opens agree. */}
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap gap-0.5">
            {ASSET_CLASSES.map((ac) => {
              const cls = normalizeInstrumentClass(ac.id)
              const selected = assetClassFilter === ac.id
              return (
                <button
                  key={ac.id}
                  type="button"
                  aria-pressed={selected}
                  className={cn(PICK, selected && PICK_ON)}
                  onClick={() => {
                    setAssetClassFilter(ac.id)
                    // Reset category when switching to a class the crypto sector
                    // taxonomy doesn't describe (equities, prediction outcomes,
                    // perpetual contracts)
                    if (
                      !SECTORED_ASSET_CLASSES.has(ac.id) &&
                      activeCategory !== 'all' &&
                      activeCategory !== 'watchlists'
                    ) {
                      setActiveCategory('all')
                    }
                  }}
                >
                  {cls ? (
                    <ac.icon
                      className={cn('size-3.5', assetClassVisual(cls).text)}
                    />
                  ) : null}
                  {t(`markets.assetClass.${ac.id}`, ac.label)}
                </button>
              )
            })}
          </div>

          <div
            aria-label={t('markets.viewMode')}
            className="flex shrink-0 gap-0.5"
            role="group"
          >
            {VIEW_MODES.map(({ id, icon: Icon, labelKey }) => (
              <button
                key={id}
                type="button"
                aria-label={t(labelKey)}
                aria-pressed={viewMode === id}
                className={cn(PICK_ICON, viewMode === id && PICK_ON)}
                onClick={() => setViewMode(id)}
              >
                <Icon />
              </button>
            ))}
          </div>
        </div>

        {/* Category tabs (hidden for classes the crypto sector taxonomy doesn't
            describe: equities, prediction outcomes, perpetual contracts) */}
        {SECTORED_ASSET_CLASSES.has(assetClassFilter) && (
          <CategoryPicks
            active={activeCategory}
            className="flex-wrap"
            onChange={setActiveCategory}
          />
        )}
      </header>

      <section ref={scrollContainerRef} className="flex-1 overflow-auto">
        {showLoader ? (
          <PairRowsSkeleton />
        ) : (
          <>
            {/* Prediction outcomes are never in the catalog this pane reads —
                they are born and resolved daily. Saying where they ARE beats
                an empty grid that reads as "no prediction markets exist". */}
            {assetClassFilter === 'prediction' && sortedPairs.length === 0 && (
              <div className="py-10 text-center">
                <p className="text-[15px] font-semibold">
                  {t('markets.predictionsEmptyTitle')}
                </p>
                <p className="mx-auto mt-1 max-w-xs text-[13px] leading-snug text-muted-foreground">
                  {t('markets.predictionsEmptyBody')}
                </p>
                <PredictionsEmptyAction />
              </div>
            )}

            {/* Perpetuals are not in the curated catalog either: the contract
                list comes off each futures connector's own market table, which
                exists only once that venue has been reached. An empty grid
                would read as "no perpetual markets exist" when the truth is
                that no futures venue is connected yet. */}
            {assetClassFilter === 'crypto-perp' && sortedPairs.length === 0 && (
              <div className="py-10 text-center">
                <p className="text-[15px] font-semibold">
                  {t('markets.futuresEmptyTitle')}
                </p>
                <p className="mx-auto mt-1 max-w-xs text-[13px] leading-snug text-muted-foreground">
                  {t('markets.futuresEmptyBody')}
                </p>
              </div>
            )}

            {/* Recent strip */}
            {recentPairEntries.length > 0 && (
              <div className="flex items-center gap-2 py-1.5">
                <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted-foreground">
                  <Clock className="size-3.5" />
                  {t('markets.recent')}
                </span>
                <div className="flex flex-wrap gap-1">
                  {recentPairEntries.map((pair) => (
                    <Link
                      key={pair.symbol}
                      className="inline-flex h-8 items-center gap-1.5 rounded-chip bg-well pr-2.5 pl-1.5 text-xs transition-colors hover:bg-raised"
                      {...chartLinkProps(
                        entryToMarketRef(pair, resolveMarket(pair.assetClass)),
                      )}
                    >
                      <PairLogo
                        base={pair.base}
                        assetClass={pair.assetClass}
                        size="xs"
                      />
                      <PairSymbol
                        symbol={pair.symbol}
                        assetClass={pair.assetClass}
                        className="min-w-0 text-xs"
                      />
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Featured row */}
            {showFeatured && (
              <div className="py-3">
                {/* Column count follows the available width rather than a
                    breakpoint. Three fixed columns meant a 384px pane gave
                    each tile 112px — less than the logo, symbol and price
                    need — so the symbol wrapped mid-pair ("BTC-" / "USDT")
                    and collided with the price. */}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-2">
                  {featuredPairs.map((pair) => (
                    <Link
                      key={pair.symbol}
                      // Its own container: how a tile lays out depends on how
                      // wide that tile ended up, which the pane's width alone
                      // no longer tells us.
                      className="@container/tile flex flex-wrap items-center gap-x-3 gap-y-1 rounded-board bg-well px-3.5 py-3 transition-colors hover:bg-raised"
                      {...chartLinkProps(
                        entryToMarketRef(pair, resolveMarket(pair.assetClass)),
                      )}
                      onClick={() => trackRecent(pair)}
                    >
                      <PairLogo
                        base={pair.base}
                        assetClass={pair.assetClass}
                        size="lg"
                      />
                      <div className="min-w-20 flex-1">
                        {/* A ticker never wraps — it truncates or it fits. */}
                        <PairSymbol
                          symbol={pair.symbol}
                          assetClass={pair.assetClass}
                          className="block truncate text-[15px]"
                        />
                        <p className="truncate text-[12.5px] text-muted-foreground">
                          {pair.name}
                        </p>
                      </div>
                      {/* Only once the tile is wide enough to hold logo,
                          pair, chart and price on one line. */}
                      <MiniPriceChart
                        market={resolveMarket(pair.assetClass)}
                        pair={pair.symbol}
                        className="hidden h-7 w-14 @min-[19rem]/tile:block @min-[27rem]/tile:w-24"
                        tone={moveTone(
                          quoteForPair(pair, liveQuotes, coinsBySymbol)
                            ?.change24h,
                        )}
                      />
                      <PairQuote
                        quote={quoteForPair(pair, liveQuotes, coinsBySymbol)}
                        className="ml-auto shrink-0"
                      />
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Empty states. The hints above already explain an empty
                prediction or futures list; "No pairs found · show all" under
                one would send the user back to a category that never had
                any. */}
            {sortedPairs.length === 0 &&
            assetClassFilter !== 'prediction' &&
            assetClassFilter !== 'crypto-perp' ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                {activeCategory === 'watchlists' ? (
                  <>
                    <Star className="mb-3 size-7 text-muted-foreground" />
                    <p className="text-[15px] font-semibold">
                      {t('markets.noWatchedPairs')}
                    </p>
                    <p className="mt-1 text-[13px] text-muted-foreground">
                      {t('markets.starHint')}
                    </p>
                  </>
                ) : (
                  <>
                    <Search className="mb-3 size-7 text-muted-foreground" />
                    <p className="text-[15px] font-semibold">
                      {t('markets.noPairsFound')}
                    </p>
                    <p className="mt-1 text-[13px] text-muted-foreground">
                      {t('markets.tryDifferent')}{' '}
                      <button
                        className="cursor-pointer font-medium text-foreground underline underline-offset-2"
                        onClick={() => setActiveCategory('all')}
                      >
                        {t('markets.showAll')}
                      </button>
                    </p>
                  </>
                )}
              </div>
            ) : viewMode === 'list' ? (
              /* Table view */
              <div className="hidden @md/pane:block">
                <Table>
                  {/* No rule under the head row: the board draws one line and
                      this is not it. */}
                  <TableHeader className="[&_tr]:border-0">
                    <TableRow>
                      <TableHead className={cn(PANE_COLUMN_HEADER, TABLE_HEAD)}>
                        {t('markets.colPair')}
                      </TableHead>
                      {/* A share of the table, not a fixed 96px. At a fixed
                          width the line covered barely half the distance to
                          the right-aligned price and read as a chart that had
                          stopped drawing rather than a short one. */}
                      <TableHead
                        className={cn(
                          PANE_COLUMN_HEADER,
                          TABLE_HEAD,
                          'hidden w-[26%] @lg/pane:table-cell',
                        )}
                      >
                        {t('common.trend')}
                      </TableHead>
                      <TableHead
                        className={cn(
                          PANE_COLUMN_HEADER,
                          TABLE_HEAD,
                          'text-right',
                        )}
                      >
                        {t('markets.colPrice24h')}
                      </TableHead>
                      {/* Later than the trend line, at the measured width the
                          badges actually fit on one row (640px pane). Sharing
                          @lg with the trend column left them 74px, narrow
                          enough to wrap and make the row heights ragged. */}
                      <TableHead
                        className={cn(
                          PANE_COLUMN_HEADER,
                          TABLE_HEAD,
                          'hidden @min-[40rem]/pane:table-cell',
                        )}
                      >
                        {t('markets.colCategory')}
                      </TableHead>
                      <TableHead
                        className={cn(PANE_COLUMN_HEADER, TABLE_HEAD, 'w-9')}
                      />
                    </TableRow>
                  </TableHeader>
                  <TableBody ref={tableBodyRef}>
                    {virtualPaddingTop > 0 && (
                      <tr>
                        <td style={{ height: virtualPaddingTop }} />
                      </tr>
                    )}
                    {virtualItems.map((virtualRow) => {
                      const pair = sortedPairs[virtualRow.index]
                      return (
                        <PairTableRow
                          key={pair.symbol}
                          pair={pair}
                          quote={quoteForPair(pair, liveQuotes, coinsBySymbol)}
                          market={resolveMarket(pair.assetClass)}
                          isWatched={isEntryWatched(pair, watchedRefs)}
                          onStarClick={openAddDialog}
                          onNavigate={trackRecent}
                        />
                      )
                    })}
                    {virtualPaddingBottom > 0 && (
                      <tr>
                        <td style={{ height: virtualPaddingBottom }} />
                      </tr>
                    )}
                  </TableBody>
                </Table>
              </div>
            ) : null}

            {/* Card grid (shown on mobile always if list mode, or on all sizes if grid mode) */}
            <div
              className={cn(
                // Same reason as the featured row: a fixed second column at
                // @xs meant 150px cards, narrower than the content they hold.
                'grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2 py-3',
                viewMode === 'list' ? '@md/pane:hidden' : '',
              )}
            >
              {sortedPairs.map((pair) => (
                <PairCard
                  key={pair.symbol}
                  pair={pair}
                  quote={quoteForPair(pair, liveQuotes, coinsBySymbol)}
                  market={resolveMarket(pair.assetClass)}
                  isWatched={isEntryWatched(pair, watchedRefs)}
                  onStarClick={openAddDialog}
                  onNavigate={trackRecent}
                />
              ))}
            </div>

            {/* Infinite scroll sentinel */}
            <div ref={sentinelRef} className="h-1" />
            {isFetchingNextPage && (
              <div className="flex justify-center py-4">
                <Spinner className="size-4 text-muted-foreground" />
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}

// ── Shared pieces ──────────────────────────────────────────────────

const VIEW_MODES = [
  { id: 'list', icon: List, labelKey: 'markets.listView' },
  { id: 'grid', icon: LayoutGrid, labelKey: 'markets.gridView' },
] as const

type CategoryId = PairCategory | 'all' | 'watchlists'

/** The sectors, one of them on. The table lets them wrap, the rail scrolls. */
function CategoryPicks({
  active,
  className,
  onChange,
}: {
  active: CategoryId
  className?: string
  onChange: (category: CategoryId) => void
}) {
  const { t } = useTranslation()
  return (
    <div className={cn('flex gap-0.5', className)}>
      {CATEGORIES.map((cat) => (
        <button
          key={cat.id}
          type="button"
          aria-pressed={active === cat.id}
          className={cn(PICK, active === cat.id && PICK_ON)}
          onClick={() => onChange(cat.id)}
        >
          {t(`markets.category.${cat.id}`, cat.label)}
        </button>
      ))}
    </div>
  )
}

/** A pair's sectors, as words: they describe the row, nothing presses them. */
function CategoryNames({ ids }: { ids: ReadonlyArray<PairCategory> }) {
  const { t } = useTranslation()
  return (
    <span className="min-w-0 truncate text-[12.5px] text-muted-foreground">
      {CATEGORIES.filter(
        (cat) =>
          cat.id !== 'all' && cat.id !== 'watchlists' && ids.includes(cat.id),
      )
        .map((cat) => t(`markets.category.${cat.id}`, cat.label))
        .join(', ')}
    </span>
  )
}

function StarButton({
  pair,
  watched,
  onClick,
}: {
  pair: PairEntry
  watched: boolean
  onClick: (target: InstrumentRef) => void
}) {
  const { t } = useTranslation()
  return (
    <Button
      size="icon-xs"
      variant="ghost"
      aria-label={t('watchlist.addTitle')}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClick(entryToInstrumentRef(pair))
      }}
    >
      <Star
        className={cn(
          'size-3.5',
          watched ? 'fill-foreground text-foreground' : 'text-muted-foreground',
        )}
      />
    </Button>
  )
}

function PairRowsSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col">
      <SkeletonStatus label={t('markets.loading')} />
      {Array.from({ length: 10 }, (_, i) => (
        <div className="flex h-12 items-center gap-2.5 px-2" key={i}>
          <Shimmer className="size-7 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Shimmer className="h-3 w-24" />
            <Shimmer className="h-2.5 w-16" />
          </div>
          <Shimmer className="h-3.5 w-20" />
        </div>
      ))}
    </div>
  )
}

// ── Rail variant ────────────────────────────────────────────────────

/**
 * The scanner docked in an 18% column.
 *
 * Three deliberate differences from the table. The search field does not
 * search: typing in a 200px input against two thousand instruments is worse
 * than the palette in every way, so the field is a target that opens the
 * palette and says which chord does the same thing. The chip row is one line
 * that scrolls rather than two that wrap, because a rail cannot spend a third
 * of its height on filters. And the list is capped, with the way past the cap
 * spelled out in the footer: an infinite scroll inside a rail is a place
 * people get lost, not a feature.
 */
const RAIL_ROW_LIMIT = 100

function MarketsRail({
  total,
  pairs,
  activeCategory,
  onCategoryChange,
  liveQuotes,
  coinsBySymbol,
  resolveMarket,
  onNavigate,
  loading,
}: {
  total: number
  pairs: Array<PairEntry>
  activeCategory: PairCategory | 'all' | 'watchlists'
  onCategoryChange: (category: PairCategory | 'all' | 'watchlists') => void
  liveQuotes: Map<string, BulkQuote>
  coinsBySymbol: Map<string, TopCoin>
  resolveMarket: (assetClass?: string) => string
  onNavigate: (pair: PairEntry) => void
  loading: boolean
}) {
  const { t } = useTranslation()
  const { open } = useOmniSearch()
  const searchShortcut = useKeybindingLabel('general.commandPalette')

  const rows = useMemo(() => pairs.slice(0, RAIL_ROW_LIMIT), [pairs])

  return (
    <>
      <PaneHeaderMetric>
        {t('markets.pairCount', { count: total })}
      </PaneHeaderMetric>

      <div className="flex shrink-0 flex-col gap-1.5 pb-2">
        {/* Dressed as a field, built as a button. There is never a caret in a
            box that cannot answer, click and Enter both reach the palette, and
            it is deliberately NOT wired to `onFocus`: the palette returns
            focus to whatever opened it, so a focus handler here would reopen
            itself every time the user closed it. */}
        <button
          type="button"
          onClick={open}
          className="flex h-9 cursor-pointer items-center gap-2 rounded-chip bg-well px-2.5 text-left transition-colors hover:bg-raised"
        >
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">
            {t('markets.searchPairs', { count: total })}
          </span>
          {searchShortcut ? (
            <Kbd className="shrink-0">{searchShortcut}</Kbd>
          ) : null}
        </button>

        {/* One line, scrolled. Wrapping these cost the rail two rows of
            height and still truncated the last chip. */}
        <CategoryPicks
          active={activeCategory}
          className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onChange={onCategoryChange}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <PairRowsSkeleton />
        ) : rows.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-[15px] font-semibold">
              {t('markets.noPairsFound')}
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {t('markets.tryDifferent')}{' '}
              <button
                className="cursor-pointer font-medium text-foreground underline underline-offset-2"
                onClick={() => onCategoryChange('all')}
              >
                {t('markets.showAll')}
              </button>
            </p>
          </div>
        ) : (
          rows.map((pair) => (
            <PairRailRow
              key={pair.symbol}
              pair={pair}
              quote={quoteForPair(pair, liveQuotes, coinsBySymbol)}
              market={resolveMarket(pair.assetClass)}
              onNavigate={onNavigate}
            />
          ))
        )}
      </div>

      <button
        type="button"
        onClick={open}
        className="mt-1.5 flex h-8 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-pick px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-well hover:text-foreground"
      >
        <span className="truncate">
          {t('markets.browseAll', { count: total })}
        </span>
        <ArrowRight className="size-3.5 shrink-0" />
      </button>
    </>
  )
}

const PairRailRow = memo(function PairRailRow({
  pair,
  quote,
  market,
  onNavigate,
}: {
  pair: PairEntry
  quote: BulkQuote | undefined
  market: string
  onNavigate: (pair: PairEntry) => void
}) {
  return (
    <Link
      className="flex h-12 items-center gap-2.5 rounded-pick px-2 transition-colors hover:bg-well"
      {...chartLinkProps(entryToMarketRef(pair, market))}
      onClick={() => onNavigate(pair)}
    >
      <PairLogo base={pair.base} assetClass={pair.assetClass} size="sm" />
      <div className="min-w-0 flex-1">
        <PairSymbol
          symbol={pair.symbol}
          assetClass={pair.assetClass}
          className="block truncate text-[13px]"
        />
        <p className="truncate text-xs text-muted-foreground">{pair.name}</p>
      </div>
      <PairQuote quote={quote} variant="rail" className="shrink-0" />
    </Link>
  )
})

const PairTableRow = memo(function PairTableRow({
  pair,
  quote,
  market,
  isWatched,
  onStarClick,
  onNavigate,
}: {
  pair: PairEntry
  quote: BulkQuote | undefined
  /** Venue the trend line is drawn from — resolved for the asset class. */
  market: string
  isWatched: boolean
  onStarClick: (target: InstrumentRef) => void
  onNavigate: (pair: PairEntry) => void
}) {
  return (
    <TableRow className="h-[52px] cursor-pointer border-0 [&>td:first-child]:rounded-l-pick [&>td:last-child]:rounded-r-pick">
      <TableCell>
        <Link
          className="flex items-center gap-2.5"
          {...chartLinkProps(entryToMarketRef(pair, market))}
          onClick={() => onNavigate(pair)}
        >
          <PairLogo base={pair.base} assetClass={pair.assetClass} size="sm" />
          <div className="min-w-0">
            <PairSymbol
              symbol={pair.symbol}
              assetClass={pair.assetClass}
              className="text-[13.5px]"
            />
            <p className="truncate text-xs text-muted-foreground">
              {pair.name}
            </p>
          </div>
        </Link>
      </TableCell>
      <TableCell className="hidden @lg/pane:table-cell">
        <Link
          className="block"
          {...chartLinkProps(entryToMarketRef(pair, market))}
          onClick={() => onNavigate(pair)}
        >
          <MiniPriceChart
            market={market}
            pair={pair.symbol}
            className="h-6 w-full"
            tone={moveTone(quote?.change24h)}
          />
        </Link>
      </TableCell>
      <TableCell>
        <PairQuote quote={quote} />
      </TableCell>
      <TableCell className="hidden @min-[40rem]/pane:table-cell">
        <CategoryNames ids={pair.categories} />
      </TableCell>
      <TableCell className="px-1">
        <StarButton pair={pair} watched={isWatched} onClick={onStarClick} />
      </TableCell>
    </TableRow>
  )
})

const PairCard = memo(function PairCard({
  pair,
  quote,
  market,
  isWatched,
  onStarClick,
  onNavigate,
}: {
  pair: PairEntry
  quote: BulkQuote | undefined
  /** Venue the trend line is drawn from — resolved for the asset class. */
  market: string
  isWatched: boolean
  onStarClick: (target: InstrumentRef) => void
  onNavigate: (pair: PairEntry) => void
}) {
  return (
    <Link
      className="flex items-start gap-3 rounded-board bg-well px-3.5 py-3 transition-colors hover:bg-raised"
      {...chartLinkProps(entryToMarketRef(pair, market))}
      onClick={() => onNavigate(pair)}
    >
      <PairLogo base={pair.base} assetClass={pair.assetClass} size="md" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <PairSymbol
              symbol={pair.symbol}
              assetClass={pair.assetClass}
              className="block truncate text-[13.5px]"
            />
            <p className="truncate text-xs text-muted-foreground">
              {pair.name}
            </p>
          </div>
          <PairQuote quote={quote} className="shrink-0" />
        </div>
        {/* Its own line: a card is narrow enough that squeezing the trend in
            beside the symbol costs the price its last digits. */}
        <MiniPriceChart
          market={market}
          pair={pair.symbol}
          className="mt-2.5 h-8 w-full"
          tone={moveTone(quote?.change24h)}
        />
        <div className="mt-2 flex h-6 items-center justify-between gap-2">
          <CategoryNames ids={pair.categories} />
          <StarButton pair={pair} watched={isWatched} onClick={onStarClick} />
        </div>
      </div>
    </Link>
  )
})
