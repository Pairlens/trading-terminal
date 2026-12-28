// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What moved, ranked, with enough beside each row to tell a real move from a
 * wick.
 *
 * The percentage alone is the number that gets people into bad trades: a thin
 * pair can print +31% on a few thousand dollars. So every row carries the
 * volume behind the move and how that volume compares with a typical coin's
 * (see `spot-movers.ts` for exactly what that multiple is and is not), and the
 * trend line says whether the move was one candle or a day of grinding.
 *
 * The pane is section-aware. On the equities board it ranks the broker's bulk
 * snapshot instead of the crypto one, on the perps board every contract of the
 * futures exchange in use, and both drop the tabs their snapshot cannot serve
 * rather than showing tabs that would always be empty. Everywhere else (the
 * spot board, a custom workspace, a pair route) it ranks crypto.
 *
 * The ranked tabs live on snapshots other panes already fetch, and the trend
 * lines are viewport-gated, so scrolling the table is the only thing that costs
 * a request. Three things read beyond that. The listings tab has no snapshot
 * and fetches its own two sources, only while it is the tab on screen. The
 * equity rows read today's earnings calendar for their reason tags, which is
 * the same one-day window the earnings pane asks for in its default scope, so
 * on the board the two share one request. And the card that opens on a row asks
 * for what is on it once somebody rests there (`components/movers-preview/`).
 */
import { memo, useMemo, useRef } from 'react'
import { Link } from '@tanstack/react-router'
import { Sparkles, TrendingUp, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@pairlens/ui/components/ui/tabs'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import type {
  BulkTickerEntry,
  InstrumentCategory,
} from '@pairlens/shared/instrument-types'
import type { ReactNode, RefObject } from 'react'

import type { MoverRow, MoverTab, MoverWindow } from '@/lib/spot-movers'
import type { NewListingsFeed } from '@/hooks/use-new-listings'
import type { NewListingRow } from '@/lib/new-listings'
import {
  EQUITY_MOVER_TABS,
  UNUSUAL_TURNOVER,
  changeBarFraction,
  rankEquityMovers,
  rankMovers,
} from '@/lib/spot-movers'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  useBulkTickerSnapshots,
  useBulkTickers,
} from '@/hooks/use-bulk-ticker-quotes'
import { useBoardClass } from '@/lib/discovery-section-context'
import { useEquityReasonTags } from '@/hooks/use-equity-reason-tags'
import { useEquitySessionPhase } from '@/hooks/use-equity-session'
import {
  useFuturesFundingVenues,
  usePerpQuotes,
} from '@/hooks/use-funding-rates'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { usePriceTick } from '@/hooks/use-price-tick'
import { useRoom } from '@/hooks/use-room'
import { useSectorMembership } from '@/hooks/use-sector-membership'
import {
  useTopCoinsSnapshot,
  useTopCoinsSnapshotState,
} from '@/hooks/use-top-coins-snapshot'
import { useWatchedEquities } from '@/hooks/use-watched-equities'
import { MiniPriceChart } from '@/components/discovery/mini-price-chart'
import { CoinCard } from '@/components/movers-preview/coin-card'
import { ListingCard } from '@/components/movers-preview/listing-card'
import { MoverHover } from '@/components/movers-preview/mover-hover'
import { PerpCard } from '@/components/movers-preview/perp-card'
import { StockCard } from '@/components/movers-preview/stock-card'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { PaneCredentialsRequired } from '@/components/layout/pane-credentials-required'
import { NoticePile } from '@/components/panes/pane-notice'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PaneColumnHeader, PaneEmpty } from '@/components/panes/pane-primitives'
import { TickArrow } from '@/components/tick-arrow'
import { usePaneView } from '@/lib/layout/pane-context'
import { entryToMarketRef } from '@/lib/market-ref/entry'
import { chartLinkProps } from '@/lib/market-ref/link'
import { formatMoneyPrecise } from '@/lib/equities/company-format'
import { formatCompactUsd, formatPrice } from '@/lib/format-price'
import { formatMove, moveClass, moveTone } from '@/lib/format-move'
import { formatRelativeTime } from '@/lib/format-time'
import { dexChain } from '@/lib/dex/chain-catalog'
import { poolChartTarget } from '@/lib/dex/pool-link'
import { opensOn, venuesAt, venuesOf } from '@/lib/movers-preview/coin'
import { busiestContracts } from '@/lib/movers-preview/perp'
import { useNewListings } from '@/hooks/use-new-listings'
import { track } from '@/lib/analytics-events'
import { PICK, PICK_ON } from '@/components/chrome/picks'

// Ordered by how often a tab is opened, not by how it was built: the two
// directional lists lead, then the two that rank size and speed, then the two
// that are a specific hunt rather than a scan.
const CRYPTO_TABS: ReadonlyArray<MoverTab> = [
  'gainers',
  'losers',
  'volume',
  'volatility',
  'newListings',
  'unusual',
]

const WINDOWS: ReadonlyArray<MoverWindow> = ['1h', '24h', '7d']

/** Rows to rank. Past this the tab is a screener, and the scanner is one pane over. */
const ROW_LIMIT = 50

/**
 * The sector selection this table shares with the tape and the scanner.
 *
 * One key, three panes: the sector tape writes it, the markets scanner reads
 * it, and so does this table. It is named for the pair picker because that is
 * where the chip started; keep the string in step with `sector-tape-pane.tsx`
 * and `markets-pane.tsx`.
 */
const SECTOR_CATEGORY_KEY = 'pair-picker.category'

/** What an unpublished figure renders as, matching the other panes. */
const DASH = '--'

// Ticker, change, trend, price, volume. Columns join as the pane widens: the
// change is the point, price is the next thing anyone checks, and the trend
// line and the volume are the two that need real width to say anything.
const MOVERS_GRID =
  'grid grid-cols-[78px_minmax(0,1fr)] items-center gap-x-3 @min-[24rem]/pane:grid-cols-[78px_minmax(0,1fr)_88px] @min-[33rem]/pane:grid-cols-[78px_minmax(0,1fr)_72px_88px] @min-[37rem]/pane:grid-cols-[78px_minmax(0,1fr)_72px_88px_118px]'

// A stock's second line is a sentence ("Reports tonight"), so its first column
// is the wide one.
const EQUITY_GRID =
  'grid grid-cols-[104px_minmax(0,1fr)] items-center gap-x-3 @min-[24rem]/pane:grid-cols-[116px_minmax(0,1fr)_88px] @min-[33rem]/pane:grid-cols-[136px_minmax(0,1fr)_72px_88px] @min-[37rem]/pane:grid-cols-[136px_minmax(0,1fr)_72px_88px_118px]'

/** A row, and what it looks like when you reach for it. */
const ROW =
  '-mx-2 h-[39px] rounded-chip px-2 outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'

// Listed-ago first: on this tab the age IS the ranking, so it reads before the
// name rather than trailing it. Venue, price and liquidity join as the pane
// widens, in the order somebody vetting a fresh listing asks for them.
const LISTINGS_GRID =
  'grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-x-2.5 @min-[24rem]/pane:grid-cols-[3.25rem_minmax(0,1fr)_5.5rem] @min-[33rem]/pane:grid-cols-[3.25rem_minmax(0,1fr)_5.5rem_5.25rem] @min-[37rem]/pane:grid-cols-[3.25rem_minmax(0,1fr)_5.5rem_5.25rem_5.5rem]'

/** What a row opens, and what its trend line is drawn from. */
type Opens = { market: string; pair: string }

export function MoversPane() {
  const board = useBoardClass()
  const futures = useFuturesFundingVenues()
  if (board === 'stocks') return <EquityMovers />
  return board === 'perp' && futures.length > 0 ? (
    <PerpMovers />
  ) : (
    <CryptoMovers />
  )
}

// ── Crypto ──────────────────────────────────────────────────────────

function CryptoMovers() {
  const { t } = useTranslation()
  const coins = useTopCoinsSnapshot()
  const state = useTopCoinsSnapshotState()
  const membership = useSectorMembership()
  const chosen = usePreferredMarketResolver()('crypto')
  const { snapshots } = useBulkTickers()

  const [view, setTab] = usePaneView()
  // The tab every list shared before each kept its own. Nothing writes it now.
  const [lastTab] = usePersistedState<MoverTab>('movers.tab', 'gainers')
  const tab = CRYPTO_TABS.find((id) => id === view) ?? lastTab
  const [window, setWindow] = usePersistedState<MoverWindow>(
    'movers.window',
    '24h',
  )
  // The sector tape's own selection, read rather than owned: clicking DeFi
  // over there narrows this table to DeFi, which is the whole point of the two
  // panes sitting in one column. `watchlists` is a scanner-only value and
  // names no sector, so it reads as no filter here.
  const [category, setCategory] = usePersistedState<string>(
    SECTOR_CATEGORY_KEY,
    'all',
  )
  const sector =
    category === 'all' || category === 'watchlists'
      ? null
      : (category as InstrumentCategory)

  const rows = useMemo(() => {
    const all = [...coins.values()]
    // Narrow BEFORE ranking, not after: ranking first and filtering the top 50
    // would leave a small sector with three rows on a board that has fifty to
    // give it.
    const scoped = sector
      ? all.filter((coin) =>
          membership.categoriesOf.get(coin.symbol)?.includes(sector),
        )
      : all
    return rankMovers(scoped, tab, window, ROW_LIMIT)
  }, [coins, membership, sector, tab, window])

  // The list comes from an aggregator and names coins the exchange in use has
  // never heard of. Those open on the busiest exchange that has them, instead
  // of on a chart that never fills.
  const listed = useMemo(
    () => venuesOf(snapshots, new Set(rows.map(({ symbol }) => symbol))),
    [rows, snapshots],
  )
  const answered = snapshots.some(({ market }) => market === chosen)
  const venuesFor = (symbol: string, price: number) =>
    venuesAt(listed, symbol, price)
  const opensOf = ({ symbol, price }: { symbol: string; price: number }) =>
    (answered && opensOn(venuesFor(symbol, price), chosen)) || {
      market: chosen,
      pair: `${symbol}-USDT`,
    }

  return (
    <MoversTable
      tabs={CRYPTO_TABS}
      tab={tab}
      onTabChange={setTab}
      window={window}
      onWindowChange={setWindow}
      rows={rows}
      loading={state === 'loading'}
      // Reported rather than returned early: the listings tab has its own two
      // sources, so a refused top-coins snapshot must not take the tab strip
      // down with it.
      snapshotUnavailable={state === 'unavailable'}
      opensOf={opensOf}
      assetClass="crypto"
      card={(symbol) => {
        const coin = coins.get(symbol)
        return (
          coin && (
            <CoinCard
              chosen={chosen}
              coin={coin}
              opens={opensOf(coin)}
              venues={venuesFor(symbol, coin.price)}
            />
          )
        )
      }}
      // Translated here rather than in the row: the equity board's tags are
      // sentences from a calendar, not catalog categories, so the shared row
      // takes a finished label and renders it.
      categoryOf={(symbol) => {
        const first = membership.categoriesOf.get(symbol)?.[0]
        return first ? t(`markets.category.${first}`) : null
      }}
      sectorLabel={sector ? t(`markets.category.${sector}`) : null}
      onClearSector={() => setCategory('all')}
    />
  )
}

// ── Equities ────────────────────────────────────────────────────────

/**
 * Logos for the panel nobody has connected yet: stocks everybody knows, in no
 * order. They carry no price and no name, so nothing in the drawing can be
 * read as today's ranking.
 */
const KNOWN_STOCKS = [
  'AAPL',
  'NVDA',
  'TSLA',
  'MSFT',
  'AMZN',
  'NFLX',
  'META',
  'GOOGL',
  'AMD',
  'DIS',
  'NKE',
  'COIN',
  'SBUX',
  'UBER',
  'PLTR',
  'KO',
  'BA',
  'JPM',
  'MCD',
  'INTC',
  'ABNB',
  'V',
]

/**
 * The same table over a broker's bulk snapshot.
 *
 * A stock has one venue, and that venue serves nothing without the user's own
 * key — so the two states before any row exists are "no broker installed" and
 * "no key yet", and they get different answers because their fixes are
 * different. The key one is a compact prompt rather than the full hero: this
 * pane sits on a board where the session strip is gated on the same key, and
 * two centred paragraphs of the same sentence read as a broken workspace.
 */
function EquityMovers() {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const snapshots = useBulkTickerSnapshots()
  const reasonOf = useEquityReasonTags()
  const watched = useWatchedEquities()
  // Null until somebody picks: the names you follow lead when there are any,
  // and a tab that would open empty does not.
  const [picked, setTab] = usePersistedState<MoverTab | null>(
    'movers.equityTab',
    null,
  )
  const tab =
    picked && EQUITY_MOVER_TABS.includes(picked)
      ? picked
      : watched.length > 0
        ? 'watchlist'
        : 'gainers'
  const phase = useEquitySessionPhase()

  const venue = useMemo(
    () => markets.find((m) => m.assetClasses.includes('stocks')),
    [markets],
  )
  const gate = useMarketCredentialGate(venue?.value ?? '')

  const entries = useMemo((): Array<BulkTickerEntry> => {
    if (!venue) return []
    const snapshot = snapshots.find((s) => s.market === venue.value)
    return snapshot?.tickers ?? []
  }, [snapshots, venue])

  const rows = useMemo(
    () => rankEquityMovers(entries, tab, ROW_LIMIT, new Set(watched)),
    [entries, tab, watched],
  )

  if (!venue) {
    return (
      <PaneEmpty
        icon={TrendingUp}
        title={t('movers.noBrokerTitle')}
        body={t('movers.noBrokerBody')}
      />
    )
  }

  if (gate.state !== 'ok') {
    return (
      <PaneCredentialsRequired
        state={gate.state}
        market={venue.value}
        says={{
          title: t('movers.connectTitle'),
          body: t('movers.connectBody', { venue: gate.venueLabel }),
          art: (
            <NoticePile>
              {KNOWN_STOCKS.map((ticker) => (
                <PairAvatar
                  assetClass="stocks"
                  base={ticker}
                  className="size-full rounded-none"
                  key={ticker}
                />
              ))}
            </NoticePile>
          ),
        }}
        venueLabel={gate.venueLabel}
      />
    )
  }

  return (
    <>
      {phase === 'closed' && (
        <PaneHeaderMetric>{t('movers.atTheClose')}</PaneHeaderMetric>
      )}
      <MoversTable
        tabs={EQUITY_MOVER_TABS}
        tab={tab}
        onTabChange={setTab}
        window="24h"
        rows={rows}
        loading={entries.length === 0}
        opensOf={({ symbol }) => ({ market: venue.value, pair: symbol })}
        assetClass="stocks"
        card={(symbol) => {
          const row = rows.find((one) => one.symbol === symbol)
          return (
            row && (
              <StockCard entries={entries} market={venue.value} row={row} />
            )
          )
        }}
        categoryOf={reasonOf}
      />
    </>
  )
}

// ── Perps ───────────────────────────────────────────────────────────

/** What one request for all contracts can rank, like the stocks. */
const PERP_TABS: ReadonlyArray<MoverTab> = ['gainers', 'losers', 'volume']

function PerpMovers() {
  const { t } = useTranslation()
  const { entries, isError, isPending, venue } = usePerpQuotes()

  const [view, setTab] = usePaneView()
  const [lastTab] = usePersistedState<MoverTab>('movers.tab', 'gainers')
  const tab = PERP_TABS.find((id) => id === view || id === lastTab) ?? 'gainers'

  const contracts = useMemo(() => busiestContracts(entries), [entries])
  const rows = useMemo(
    () =>
      rankEquityMovers(
        [...contracts].map(([base, entry]) => ({ ...entry, symbol: base })),
        tab,
        ROW_LIMIT,
      ),
    [contracts, tab],
  )

  return (
    <>
      {venue && <PaneHeaderMetric>{venue.label}</PaneHeaderMetric>}
      <MoversTable
        tabs={PERP_TABS}
        tab={tab}
        onTabChange={setTab}
        window="24h"
        rows={rows}
        loading={isPending}
        snapshotUnavailable={isError && entries.length === 0}
        unavailableText={t('movers.perpEmptyBody')}
        opensOf={({ symbol }) => ({
          market: venue?.market ?? '',
          pair: contracts.get(symbol)?.symbol ?? symbol,
        })}
        assetClass="perp"
        card={(base) => {
          const entry = contracts.get(base)
          return (
            entry &&
            venue && <PerpCard base={base} entry={entry} venue={venue} />
          )
        }}
      />
    </>
  )
}

// ── Shared table ────────────────────────────────────────────────────

const KIND = { crypto: 'coin', stocks: 'stock', perp: 'perp' } as const

/** What the volume column counts. */
const VOLUME_SAYS = {
  crypto: 'movers.turnoverTooltip',
  stocks: 'movers.tradedValueTooltip',
  perp: 'movers.contractsTooltip',
} as const

function MoversTable({
  tabs,
  tab,
  onTabChange,
  window,
  onWindowChange,
  rows,
  loading,
  snapshotUnavailable = false,
  unavailableText,
  opensOf,
  assetClass,
  card,
  categoryOf,
  sectorLabel = null,
  onClearSector,
}: {
  tabs: ReadonlyArray<MoverTab>
  tab: MoverTab
  onTabChange: (tab: MoverTab) => void
  window: MoverWindow
  /** Omitted where the source only has one window — the chips hide with it. */
  onWindowChange?: (window: MoverWindow) => void
  rows: Array<MoverRow>
  loading: boolean
  /** The ranking source refused. Only the ranked tabs are affected. */
  snapshotUnavailable?: boolean
  /** Who refused, where it is not the market snapshot. */
  unavailableText?: string
  opensOf: (row: MoverRow) => Opens
  assetClass: 'crypto' | 'stocks' | 'perp'
  /** The closer look at a row. */
  card: (symbol: string) => ReactNode
  /** A finished label for the row's second slot, already translated. */
  categoryOf?: (symbol: string) => string | null
  /** The sector these rows are narrowed to, translated. Null means all. */
  sectorLabel?: string | null
  onClearSector?: () => void
}) {
  const { t } = useTranslation()
  // Its own sources, its own columns, its own empty state. Everything below
  // that reads a MoverRow is skipped for it.
  const listings = tab === 'newListings'
  // A stock's tag is a sentence about today ('Reports tonight'), not a
  // one-word category, so it gets the row's second line instead of a chip
  // squeezed in beside the ticker.
  const stacked = assetClass === 'stocks'
  // A column's worth of stocks is drawn around a middle line. With more width
  // than that the table says more.
  const [room, wide] = useRoom({ width: 460 })
  const diverging = stacked && !wide
  const list = useRef<HTMLDivElement>(null)
  const targets = rows.map(opensOf)
  // Said once above the list while it is true of every row in it.
  const inTether =
    assetClass === 'crypto' &&
    targets.every(({ pair }) => pair.endsWith('-USDT'))

  return (
    // One panel, always the active tab: the table below is what every tab
    // shows, so a panel per tab would be five copies of the same subtree with
    // four of them unmounted. Keeping the Root around it is what ties the
    // table to the tab strip for a screen reader.
    <Tabs
      value={tab}
      onValueChange={(value) => {
        track('movers_tab_selected', { tab: value })
        onTabChange(value as MoverTab)
      }}
      className="flex h-full min-h-0 flex-col gap-0"
      ref={room}
    >
      <div className="flex shrink-0 items-center gap-2 pt-1 pb-1">
        <TabsList
          variant="line"
          aria-label={t('movers.rankings')}
          // `relative`: the list scrolls its open tab into view, and measures
          // where that is from the nearest positioned box. Without it, a narrow
          // panel opened with Gainers and Losers scrolled out of sight.
          className="no-scrollbar relative min-w-0 flex-1 justify-start overflow-x-auto"
        >
          {tabs.map((id) => (
            <TabsTrigger key={id} value={id} className="flex-none">
              {t(`movers.tabs.${id}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* Where the sector tape's click surfaces. Without it the table is
            narrowed by a pane the user may have scrolled past, with nothing on
            it saying so and no way back except finding that pane again. */}
        {sectorLabel && onClearSector && (
          <button
            type="button"
            onClick={onClearSector}
            aria-label={t('movers.clearSector')}
            title={t('movers.clearSector')}
            className={cn(PICK, PICK_ON, 'pr-2')}
          >
            <span className="max-w-24 truncate">{sectorLabel}</span>
            <X className="size-3.5" />
          </button>
        )}
        {onWindowChange && !listings && (
          <div
            role="group"
            aria-label={t('movers.window')}
            className="-mr-1 flex shrink-0 gap-0.5"
          >
            {WINDOWS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={window === id}
                className={cn(PICK, window === id && PICK_ON)}
                onClick={() => onWindowChange(id)}
              >
                {id}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Column header */}
      {listings ? (
        <PaneColumnHeader className={cn('pt-0.5', LISTINGS_GRID)}>
          <span className="truncate">{t('movers.columns.listed')}</span>
          <span className="truncate">{t('movers.columns.asset')}</span>
          <span className="hidden truncate @min-[24rem]/pane:inline">
            {t('movers.columns.venue')}
          </span>
          <span className="hidden text-right @min-[33rem]/pane:inline">
            {t('movers.columns.price')}
          </span>
          <span className="hidden text-right @min-[37rem]/pane:inline">
            {t('movers.columns.liquidity')}
          </span>
        </PaneColumnHeader>
      ) : diverging ? null : (
        <PaneColumnHeader
          className={cn('pt-0.5', stacked ? EQUITY_GRID : MOVERS_GRID)}
        >
          <span className="truncate">
            {inTether
              ? t('movers.columns.pairIn', { quote: 'USDT' })
              : t('movers.columns.pair')}
          </span>
          <span className="truncate">
            {t('movers.columns.change', { window })}
          </span>
          <span className="hidden truncate @min-[33rem]/pane:inline">
            {t('movers.columns.trend')}
          </span>
          <span className="hidden truncate text-right @min-[24rem]/pane:inline">
            {t('movers.columns.price')}
          </span>
          <Tooltip>
            <TooltipTrigger
              render={
                <span className="hidden truncate text-right @min-[37rem]/pane:inline" />
              }
            >
              {assetClass === 'crypto'
                ? t('movers.columns.volumeUsual')
                : t('movers.columns.volume')}
            </TooltipTrigger>
            <TooltipContent className="max-w-64">
              {t(VOLUME_SAYS[assetClass])}
            </TooltipContent>
          </Tooltip>
        </PaneColumnHeader>
      )}

      <TabsContent
        ref={list}
        value={tab}
        className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2"
      >
        {!listings && (
          <MoverHover kind={KIND[assetClass]} list={list}>
            {card}
          </MoverHover>
        )}
        {listings ? (
          <NewListingsTab list={list} />
        ) : snapshotUnavailable ? (
          <PaneEmpty
            icon={TrendingUp}
            title={t('movers.emptyTitle')}
            body={unavailableText ?? t('movers.emptyBody')}
          />
        ) : loading ? (
          <MoversSkeleton />
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            {sectorLabel
              ? t('movers.emptySector', { sector: sectorLabel })
              : t(`movers.empty.${tab}`)}
          </p>
        ) : diverging ? (
          rows.map((row, index) => (
            <DivergingRow
              key={row.symbol}
              row={row}
              barFraction={changeBarFraction(row, rows)}
              market={targets[index].market}
              tag={categoryOf?.(row.symbol) ?? null}
            />
          ))
        ) : (
          rows.map((row, index) => (
            <MoverTableRow
              key={row.symbol}
              row={row}
              first={index === 0}
              barFraction={changeBarFraction(row, rows)}
              market={targets[index].market}
              pair={targets[index].pair}
              assetClass={assetClass}
              category={categoryOf?.(row.symbol) ?? null}
              stacked={stacked}
            />
          ))
        )}
      </TabsContent>
    </Tabs>
  )
}

function MoversSkeleton() {
  return (
    <div>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className={cn('h-[39px]', MOVERS_GRID)}>
          <span className="h-3.5 w-12 animate-pulse rounded bg-well" />
          <span
            className="h-7 animate-pulse rounded-full bg-well"
            style={{ width: `${78 - i * 8}%` }}
          />
          <span className="hidden h-3.5 animate-pulse rounded bg-well @min-[33rem]/pane:block" />
          <span className="hidden h-3.5 animate-pulse rounded bg-well @min-[24rem]/pane:block" />
          <span className="hidden h-3.5 animate-pulse rounded bg-well @min-[37rem]/pane:block" />
        </div>
      ))}
    </div>
  )
}

const MoverTableRow = memo(function MoverTableRow({
  row,
  first,
  barFraction,
  market,
  pair,
  assetClass,
  category,
  stacked = false,
}: {
  row: MoverRow
  /** The top of the ranking: the one bar in full colour. */
  first: boolean
  barFraction: number
  market: string
  /** The venue's own key, which is not the ticker on the row. */
  pair: string
  assetClass: string
  category: string | null
  /** The label is a sentence, so the row gives it the wide first column. */
  stacked?: boolean
}) {
  const tick = usePriceTick(row.price)
  const up = row.changePct >= 0
  const target = entryToMarketRef({ symbol: pair, assetClass }, market)

  return (
    <Link
      {...chartLinkProps(target)}
      data-peek={row.symbol}
      data-peek-link
      className={cn(ROW, stacked ? EQUITY_GRID : MOVERS_GRID)}
    >
      <span className="min-w-0">
        <span className="block truncate font-display text-[15px] leading-none font-semibold tracking-[-0.02em]">
          {row.symbol}
        </span>
        {category && (
          <span className="mt-[3px] block truncate text-[11px] leading-none text-muted-foreground">
            {category}
          </span>
        )}
      </span>

      {/* The bar carries the logo at its end, so the longest one is the first
          thing the eye lands on and the coin is what it lands on. */}
      <span className="flex min-w-0 items-center gap-[9px]">
        <span
          className={cn(
            'fill-grow flex h-7 min-w-7 shrink-0 justify-end rounded-full',
            first ? (up ? 'bg-up' : 'bg-down') : up ? 'bg-up/20' : 'bg-down/20',
          )}
          style={{
            width: `calc(28px + (100% - 28px - 5.25rem) * ${barFraction.toFixed(3)})`,
          }}
        >
          <PairAvatar
            base={row.symbol}
            logoUrl={row.logoUrl}
            assetClass={assetClass}
            size="sm"
          />
        </span>
        <span
          className={cn(
            'shrink-0 font-mono text-[14px] leading-none font-semibold tabular-nums',
            moveClass(row.changePct),
          )}
        >
          {formatMove(row.changePct)}
        </span>
      </span>

      <MiniPriceChart
        market={market}
        pair={pair}
        className="hidden w-full @min-[33rem]/pane:block"
        tone={moveTone(row.changePct)}
      />

      <span
        className={cn(
          'tick-cell hidden justify-end font-mono text-[12.5px] leading-none tabular-nums @min-[24rem]/pane:flex',
          tick === 'up' ? 'tick-up' : tick === 'down' ? 'tick-down' : undefined,
        )}
      >
        <TickArrow direction={tick} />
        {formatPrice(row.price)}
      </span>

      <span className="hidden justify-end font-mono text-[12.5px] leading-none whitespace-nowrap tabular-nums @min-[37rem]/pane:flex">
        {row.volume24h === null ? DASH : formatCompactUsd(row.volume24h)}
        {assetClass === 'crypto' && (
          <span
            className={cn(
              'w-[52px] text-right text-muted-foreground',
              row.turnoverMultiple !== null &&
                row.turnoverMultiple >= UNUSUAL_TURNOVER &&
                'font-semibold text-asset-spot-text',
            )}
          >
            {row.turnoverMultiple !== null &&
              `${row.turnoverMultiple.toFixed(1)}×`}
          </span>
        )}
      </span>
    </Link>
  )
})

/**
 * A stock around the middle line: up leans right, down leans left.
 *
 * The logo rides at the end of its bar, so a glance at the shape of the column
 * says how the list is doing before a single number is read. The name sits
 * against the line on the other side, where it never moves.
 */
const DivergingRow = memo(function DivergingRow({
  row,
  barFraction,
  market,
  tag,
}: {
  row: MoverRow
  barFraction: number
  market: string
  tag: string | null
}) {
  const tick = usePriceTick(row.price)
  const up = row.changePct >= 0
  const target = entryToMarketRef(
    { symbol: row.symbol, assetClass: 'stocks' },
    market,
  )
  const width = `calc(36px + (50% - 62px) * ${barFraction.toFixed(3)})`

  return (
    <Link
      {...chartLinkProps(target)}
      data-peek={row.symbol}
      data-peek-link
      className="relative -mx-2 block h-[65px] rounded-chip outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span
        className={cn(
          'fill-grow absolute top-[11px] flex h-9 min-w-9 rounded-[9px]',
          up ? 'left-1/2 justify-end bg-up/20' : 'right-1/2 bg-down/20',
        )}
        style={{ width }}
      >
        <PairAvatar
          base={row.symbol}
          logoUrl={row.logoUrl}
          assetClass="stocks"
          size="md"
          className="rounded-[9px]"
        />
      </span>

      <span
        className={cn(
          'absolute top-[14px] w-[72px]',
          up
            ? 'right-[calc(50%+12px)] text-right'
            : 'left-[calc(50%+12px)] text-left',
        )}
      >
        <span className="block truncate font-display text-[16px] leading-none font-semibold tracking-[-0.03em]">
          {row.symbol}
        </span>
        <span
          className={cn(
            'mt-1 block font-mono text-[13px] leading-none font-semibold tabular-nums',
            moveClass(row.changePct),
          )}
        >
          {formatMove(row.changePct)}
        </span>
      </span>

      <span
        className={cn(
          'absolute top-[9px] w-[60px]',
          up ? 'left-2' : 'right-2 text-right',
        )}
      >
        <MiniPriceChart
          market={market}
          pair={row.symbol}
          className="block w-full"
          tone={moveTone(row.changePct)}
        />
        <span
          className={cn(
            'tick-cell mt-[3px] flex font-mono text-[12.5px] leading-none text-muted-foreground tabular-nums',
            up ? 'flex-row-reverse justify-end' : 'justify-end',
            tick === 'up'
              ? 'tick-up'
              : tick === 'down'
                ? 'tick-down'
                : undefined,
          )}
        >
          <TickArrow direction={tick} />
          {formatMoneyPrecise(row.price)}
        </span>
      </span>

      {/* Why it is on somebody's screen today, under the bar it belongs to. */}
      {tag && (
        <span
          className={cn(
            'absolute bottom-[3px] max-w-[calc(50%-10px)] truncate text-[11px] leading-none text-muted-foreground',
            up ? 'left-1/2' : 'right-1/2 text-right',
          )}
        >
          {tag}
        </span>
      )}
    </Link>
  )
})

// ── New listings ────────────────────────────────────────────────────

/**
 * What started trading recently, from two sources with different guarantees.
 *
 * A venue row is our own sweeper's first sighting, so it is accurate to the
 * hourly sweep and never predates the day tracking began — which is what the
 * footer states rather than leaving the reader to assume we have watched
 * forever. A pool row is the chain's own creation time, exact, and filtered by
 * a liquidity floor because a new-pools feed is mostly deployments.
 *
 * Either half can be missing. A build with no App Server has no venue rows and
 * says so in one line; a throttled provider drops the pools. Only both refusing
 * is empty.
 */
function NewListingsTab({ list }: { list: RefObject<HTMLElement | null> }) {
  const { t } = useTranslation()
  const chosen = usePreferredMarketResolver()('crypto')
  const feed = useNewListings()
  const coins = useTopCoinsSnapshot()
  const { markets } = useAvailableMarkets()

  // Venue id → label, for the venue column, and the set that can be opened:
  // a listing on a connector nobody installed is still worth reading and is
  // not worth a click that lands on a dead chart.
  const venues = useMemo(
    () => new Map(markets.map((m) => [m.value, m.label])),
    [markets],
  )

  if (feed.isLoading) return <MoversSkeleton />

  if (feed.rows.length === 0) {
    return (
      <PaneEmpty
        icon={Sparkles}
        title={t('movers.newListings.emptyTitle')}
        body={
          feed.cexUnavailable && feed.dexError
            ? t('movers.newListings.emptyBodyBothOff')
            : t('movers.empty.newListings')
        }
      />
    )
  }

  return (
    <>
      <MoverHover kind="listing" list={list}>
        {(key) => {
          const row = feed.rows.find((one) => one.key === key)
          return (
            row && (
              <ListingCard
                chosen={chosen}
                coin={coins.get(row.base?.toUpperCase() ?? '')}
                row={row}
              />
            )
          )
        }}
      </MoverHover>
      {feed.rows.map((row) => (
        <NewListingTableRow
          key={row.key}
          row={row}
          venueLabel={venues.get(row.market) ?? null}
          logoUrl={
            row.base
              ? (coins.get(row.base.toUpperCase())?.logoUrl ?? null)
              : null
          }
          priceUsd={
            row.priceUsd ??
            (row.base
              ? (coins.get(row.base.toUpperCase())?.price ?? null)
              : null)
          }
        />
      ))}
      <NewListingsFooter feed={feed} />
    </>
  )
}

/**
 * What this list is and is not.
 *
 * Two claims, both stated only when true: how far back our own venue tracking
 * goes, and that the venue half is missing entirely. Without the first, a short
 * list reads as "nothing was listed"; without the second, a standalone build
 * silently shows half a feed.
 */
function NewListingsFooter({ feed }: { feed: NewListingsFeed }) {
  const { t } = useTranslation()
  if (!feed.cexUnavailable && feed.trackingSince === null) return null

  return (
    <p className="py-2.5 text-xs leading-relaxed text-muted-foreground">
      {feed.cexUnavailable
        ? t('movers.newListings.cexOff')
        : t('movers.newListings.trackingSince', {
            date: formatTrackingSince(feed.trackingSince),
          })}
    </p>
  )
}

function formatTrackingSince(when: number | null): string {
  if (when === null) return ''
  return new Date(when).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: undefined,
  })
}

const NewListingTableRow = memo(function NewListingTableRow({
  row,
  venueLabel,
  logoUrl,
  priceUsd,
}: {
  row: NewListingRow
  /** Null when no installed connector serves this venue — the row stays flat. */
  venueLabel: string | null
  logoUrl: string | null
  priceUsd: number | null
}) {
  const { t } = useTranslation()

  // A pool opens by ADDRESS (see pool-link.ts); a venue pair opens by symbol
  // on the venue that listed it. A venue with no installed connector has no
  // target at all, and the row renders without a link rather than pointing at
  // a chart that cannot load.
  const target =
    row.kind === 'dex'
      ? row.pool
        ? poolChartTarget(row.pool, row.market)
        : null
      : venueLabel
        ? chartLinkProps(
            entryToMarketRef(
              {
                symbol: row.label,
                assetClass: 'crypto',
                quote: row.quote ?? undefined,
              },
              row.market,
            ),
          )
        : null

  const cells = (
    <>
      <span className="text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
        {formatRelativeTime(row.listedAt)}
      </span>

      <span className="flex min-w-0 items-center gap-2.5">
        <PairAvatar
          base={row.base ?? row.label}
          logoUrl={logoUrl}
          assetClass={row.kind === 'dex' ? 'dex' : 'crypto'}
          size="sm"
          className="size-[26px]"
        />
        <span className="truncate font-display text-[15px] leading-tight font-semibold tracking-[-0.02em] whitespace-nowrap">
          {row.label}
        </span>
        <span className="shrink-0 text-[12px] text-muted-foreground">
          {row.kind === 'dex'
            ? t('movers.newListings.onChain')
            : t('movers.newListings.venue')}
        </span>
      </span>

      <span className="hidden truncate text-[12.5px] text-muted-foreground @min-[24rem]/pane:inline">
        {row.kind === 'dex'
          ? (dexChain(row.market)?.displayName ?? row.market)
          : (venueLabel ?? row.market)}
      </span>

      <span className="hidden justify-end font-mono text-[12.5px] tabular-nums @min-[33rem]/pane:flex">
        {priceUsd === null ? (
          <span className="text-muted-foreground">{DASH}</span>
        ) : (
          formatPrice(priceUsd)
        )}
      </span>

      <span className="hidden justify-end font-mono text-[12.5px] whitespace-nowrap text-muted-foreground tabular-nums @min-[37rem]/pane:flex">
        {row.liquidityUsd === null ? DASH : formatCompactUsd(row.liquidityUsd)}
      </span>
    </>
  )

  const className = cn(ROW, LISTINGS_GRID, !target && 'hover:bg-transparent')

  return target ? (
    <Link {...target} className={className} data-peek={row.key} data-peek-link>
      {cells}
    </Link>
  ) : (
    <div className={className} data-peek={row.key}>
      {cells}
    </div>
  )
})
