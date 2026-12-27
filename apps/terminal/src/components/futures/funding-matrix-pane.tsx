// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Funding Matrix — every asset against every connected perp venue.
 *
 * The pane a perp trader scans instead of a price list: what it costs to hold
 * this contract, here versus there. Rates are annualised before they are shown,
 * because the venues settle on different clocks (Kraken hourly, the rest every
 * eight hours) and the printed per-interval numbers are not comparable.
 *
 * Rows are one BASE ASSET, not one contract: Binance settles BTC in USDT and
 * Kraken in USD, and keeping them apart would leave nothing to compare. The
 * cell carries the venue's own pair key, so a click opens exactly the contract
 * that quoted the number.
 *
 * The colour is the direction: orange where longs pay, grey where shorts do,
 * deeper the more it costs. It is not green and red, because the same rate is
 * a cost to one side of the trade and income to the other.
 *
 * Sorting is by asset ranking by default and only ever by a venue column on an
 * explicit click. Sorting on rate would put whichever illiquid contract printed
 * an outlier at the top of the board on every refresh.
 *
 * **Loading is a state of this pane, not a screen in front of it.** The venue
 * columns are known from the installed connectors and the asset column from
 * the top-coins ranking, both of which are in hand before any exchange
 * answers, so the board draws itself first and fills in per venue as each
 * sweep lands (`useFundingRates` is one query per venue for exactly this
 * reason). What shimmers is only what is genuinely still out: a column whose
 * exchange has not answered, a cell in a row that has. Nothing reflows when
 * the numbers arrive, because the geometry never changed.
 *
 * **Two of the five perp venues need the desktop app**, so a browser matrix
 * runs three columns to the desktop's five, and a single connected venue is
 * still a real state (a deployment can disable venues, a region can refuse
 * them). At any width the rules are the same: the missing venues get one quiet
 * line at the foot of the pane, the room their columns leave goes to more
 * assets (`blockWidth`), and the Spread column, which needs two quotes to mean
 * anything, is not rendered below two answering venues.
 */
import { memo, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, Grid3X3, Monitor, Timer } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useVirtualizer } from '@tanstack/react-virtual'

import { cn } from '@pairlens/ui/lib/utils'

import {
  AssetMark,
  FundingCountdown,
  FundingTimeLeft,
  NullGlyph,
  VenueErrors,
  answeringVenues,
  joinVenueNames,
  perpVenueName,
  ratePercent,
  rateTint,
  signedPercent,
  useFundingScanner,
  useInterestReadings,
  useOpenContract,
} from './funding-scanner'
import {
  GhostAsset,
  SWEPT_ROWS,
  Shimmer,
  SkeletonStatus,
  useGhostBases,
} from './funding-skeletons'
import type { InterestReading } from './funding-scanner'
import type { FundingCell, FundingRow } from '@/lib/futures/funding-rows'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import { LeadNumber } from '@/components/panes/figures'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { fundingHistoryKey } from '@/hooks/use-funding-rates'
import { useFittingColumns, useRoom } from '@/hooks/use-room'
import { formatCompactUsd } from '@/lib/format-price'
import {
  primaryCell,
  sortRowsByVenue,
  widestSpread,
} from '@/lib/futures/funding-rows'

/**
 * Rows the pane asks open interest for, and the rows "Widest spread" is picked
 * from.
 *
 * Most venues answer open interest one contract per call, so the figure is
 * for the part of the board that is read, not for the few hundred contracts
 * below it. The same line keeps the widest spread honest: across the whole
 * universe it is always some contract with a thousand dollars open.
 */
const LEADING_ROWS = 20

/** The least a venue's cell is worth in a board that stands beside another. */
const MIN_CELL_PX = 104
/** Fixed track widths of the roomy grid: asset, spread, open interest, gap. */
const ASSET_COL_PX = 132
const SPREAD_COL_PX = 150
const INTEREST_COL_PX = 126
const GRID_GAP_PX = 3
/** Between two boards standing side by side. */
const BLOCK_GAP_PX = 32

/** Longest spread bar, in px. */
const SPREAD_BAR_PX = 68

/**
 * The tracks, written once for the header, the rows and the skeleton.
 *
 * The venue count comes in as a CSS variable, so the widths can follow the
 * pane through container queries. Below 700px the open interest column goes
 * (the Open Interest pane has it) and the spread keeps its number, not its bar.
 */
const GRID =
  'grid gap-[3px] grid-cols-[84px_repeat(var(--venues),minmax(56px,1fr))_var(--spread)] @min-[700px]/pane:grid-cols-[132px_repeat(var(--venues),minmax(0,1fr))_var(--spread-wide)_126px]'

/**
 * What one board needs. With one or two venues answering that is a fraction of
 * the panel, and the rest used to stay empty, so the assets go on in a second
 * and a third board beside it, ranked across: BTC, ETH and BNB share a line.
 */
function blockWidth(venues: number, showSpread: boolean): number {
  const tracks = ASSET_COL_PX + venues * MIN_CELL_PX + INTEREST_COL_PX
  const spread = showSpread ? SPREAD_COL_PX : 0
  return tracks + spread + GRID_GAP_PX * (venues + 2)
}

/** The rows one of several boards draws, with their place in the ranking. */
function rowsOfBlock<T>(rows: Array<T>, block: number, blocks: number) {
  return rows
    .map((row, index) => ({ row, index }))
    .filter(({ index }) => index % blocks === block)
}

export function FundingMatrixPane() {
  const { t, i18n } = useTranslation()
  const {
    venues,
    results,
    rows,
    topCoins,
    columns,
    isPending,
    isSettling,
    desktopOnly,
    errors,
  } = useFundingScanner()
  const [sort, setSort] = useState<{
    market: string
    direction: 'asc' | 'desc'
  } | null>(null)
  const openContract = useOpenContract()
  const [roomRef, roomy] = useRoom({ width: 620, height: 430 })

  // A spread needs two quotes. One venue answering leaves a column of
  // placeholders under a header promising a carry trade, which is worse than
  // no column at all.
  const showSpread = columns.length >= 2
  const [fitRef, blocks] = useFittingColumns(
    blockWidth(columns.length, showSpread),
    BLOCK_GAP_PX,
  )
  const [scroller, setScroller] = useState<HTMLElement | null>(null)
  const blocksRef = useCallback(
    (element: HTMLElement | null) => {
      fitRef(element)
      setScroller(element)
    },
    [fitRef],
  )
  const ordered = useMemo(
    () => (sort ? sortRowsByVenue(rows, sort.market, sort.direction) : rows),
    [rows, sort],
  )
  const widest = useMemo(
    () => widestSpread(rows.slice(0, LEADING_ROWS)),
    [rows],
  )

  // The soonest settlement any visible venue publishes: the countdown is a
  // "when does this cost me something" clock, so the nearest one is the answer.
  const nextStamp = useMemo(() => nextSettlement(ordered), [ordered])

  // Markets whose sweep is still out, as a set the cells can ask about: a
  // whole column shimmers together, and the row it sits in may already be
  // real.
  const pendingMarkets = useMemo(
    () =>
      new Set(columns.filter((col) => col.pending).map((col) => col.market)),
    [columns],
  )
  const icons = useMemo(
    () =>
      new Map(
        venues.map((venue) => [venue.market, venue.plugin.manifest.icon]),
      ),
    [venues],
  )

  // Open interest is asked of the one venue each asset's basis is read from,
  // so a row costs one call instead of one per column.
  const interestCells = useMemo(() => {
    const order = answeringVenues(results).map((result) => result.market)
    const out = new Map<string, FundingCell>()
    for (const row of ordered.slice(0, LEADING_ROWS)) {
      const cell = primaryCell(row, order)
      if (cell) out.set(row.base, cell)
    }
    return out
  }, [ordered, results])
  const interestTargets = useMemo(
    () =>
      [...interestCells.values()].map((cell) => ({
        market: cell.market,
        pair: cell.pair,
        ...(cell.markPrice !== undefined ? { mark: cell.markPrice } : {}),
      })),
    [interestCells],
  )
  const { readings, isPending: interestPending } = useInterestReadings(
    venues,
    interestTargets,
    false,
  )
  const interestVenue = onlyVenue(interestCells)

  const ghostBases = useGhostBases(topCoins)
  // No venue has produced a row yet. The board still has its columns and its
  // ranking, so it draws both and shimmers the rates.
  const ghosting = ordered.length === 0
  // The stamp comes out of the rates themselves, so before they land the
  // honest answer is not "not published", it is "not yet".
  const stampPending = ghosting && (isPending || isSettling)

  if (results.length === 0 && !isPending) {
    return (
      <PaneEmpty
        action={
          <Link
            className="mt-3 text-xs underline underline-offset-4 hover:no-underline"
            to="/plugins"
          >
            {t('funding.manageConnectors')}
          </Link>
        }
        body={t('fundingMatrix.emptyBody')}
        icon={Grid3X3}
        title={t('fundingMatrix.emptyTitle')}
      />
    )
  }

  const gridStyle = {
    '--venues': columns.length,
    '--spread': showSpread ? '64px' : '0px',
    '--spread-wide': showSpread ? `${SPREAD_COL_PX}px` : '0px',
  } as React.CSSProperties

  return (
    <div className="flex h-full min-h-0 flex-col" ref={roomRef}>
      <PaneHeaderMetric>
        {roomy ? (
          t('fundingMatrix.annualized')
        ) : (
          <span className="flex min-w-0 items-center gap-1">
            <Timer className="size-3 shrink-0" />
            <span className="truncate">{t('fundingMatrix.nextPayment')}</span>
            {stampPending ? (
              <Shimmer className="h-3 w-10 rounded-sm" />
            ) : (
              <FundingCountdown toMs={nextStamp} />
            )}
          </span>
        )}
      </PaneHeaderMetric>

      {roomy && (
        <div className="mt-3 mb-3.5 flex shrink-0 items-end gap-x-8">
          <div className="min-w-0">
            <p className="mb-2 text-sm text-muted-foreground">
              {t('fundingMatrix.nextPayment')}
            </p>
            {stampPending ? (
              <Shimmer className="h-[77px] w-[260px] rounded-pick" />
            ) : (
              <LeadNumber>
                <FundingTimeLeft toMs={nextStamp} />
              </LeadNumber>
            )}
          </div>
          <div className="grid shrink-0 gap-[7px] pb-1 text-[12.5px] leading-none whitespace-nowrap text-muted-foreground">
            <Legend fill={rateTint(0.6)}>{t('fundingMatrix.longsPay')}</Legend>
            <Legend fill={rateTint(-0.6)}>
              {t('fundingMatrix.shortsPay')}
            </Legend>
          </div>
          {widest && (
            <div
              className="ml-auto min-w-0 pb-0.5 text-right"
              title={t('fundingMatrix.spreadHint')}
            >
              <p className="text-[13px] text-muted-foreground">
                {t('fundingMatrix.widest')}
              </p>
              <p className="mt-1 truncate font-display text-[21px] leading-tight font-semibold tracking-[-0.035em] text-asset-perp-text tabular-nums">
                {t('fundingMatrix.widestValue', {
                  base: widest.base,
                  value: widest.points.toFixed(1),
                })}
              </p>
            </div>
          )}
        </div>
      )}

      <VenueErrors errors={errors} />

      <div className="min-h-0 flex-1 overflow-auto" ref={blocksRef}>
        {columns.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            {t('fundingMatrix.noRows')}
          </p>
        ) : (
          <div
            aria-busy={ghosting || undefined}
            className="flex items-start"
            style={{ gap: BLOCK_GAP_PX }}
          >
            {Array.from({ length: blocks }, (_, block) => (
              <div
                className={cn(GRID, 'min-w-0 flex-1')}
                key={block}
                style={gridStyle}
              >
                <span className={HEAD}>{t('fundingMatrix.colPerp')}</span>
                {columns.map((column) => (
                  <VenueHeader
                    icon={icons.get(column.market)}
                    key={column.market}
                    label={perpVenueName(column.label)}
                    onSort={() =>
                      setSort((prev) =>
                        prev?.market === column.market
                          ? prev.direction === 'desc'
                            ? { market: column.market, direction: 'asc' }
                            : null
                          : { market: column.market, direction: 'desc' },
                      )
                    }
                    pending={column.pending}
                    sorted={
                      sort?.market === column.market ? sort.direction : null
                    }
                  />
                ))}
                <span
                  className={cn(HEAD, 'justify-end overflow-hidden')}
                  title={t('fundingMatrix.spreadHint')}
                >
                  {showSpread && t('fundingMatrix.colSpread')}
                </span>
                <span
                  className={cn(
                    HEAD,
                    'hidden justify-end pl-2 text-right whitespace-nowrap @min-[700px]/pane:flex',
                  )}
                >
                  <span className="truncate">
                    {interestVenue
                      ? t('fundingMatrix.colInterestVenue', {
                          venue: interestVenue,
                        })
                      : t('fundingMatrix.colInterest')}
                  </span>
                </span>

                {ghosting && block === 0 && (
                  <SkeletonStatus label={t('funding.loading')} />
                )}
                {ghosting ? (
                  rowsOfBlock(ghostBases, block, blocks).map(
                    ({ row: base, index }) => (
                      <GhostRow
                        base={base}
                        columns={columns.length}
                        index={index}
                        key={base ?? `ghost:${index}`}
                        logoUrl={
                          base ? (topCoins.get(base)?.logoUrl ?? null) : null
                        }
                        showSpread={showSpread}
                      />
                    ),
                  )
                ) : (
                  <MatrixRows
                    columns={columns}
                    interestCells={interestCells}
                    interestPending={interestPending}
                    onOpen={openContract}
                    pendingMarkets={pendingMarkets}
                    readings={readings}
                    rows={rowsOfBlock(ordered, block, blocks)}
                    scroller={scroller}
                    showSpread={showSpread}
                    sweptRows={SWEPT_ROWS * blocks}
                    topCoins={topCoins}
                    widest={widest}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-start gap-x-6 pt-2 text-[12.5px] leading-snug text-muted-foreground">
        {desktopOnly.length > 0 ? (
          <p className="flex min-w-0 items-start gap-[7px] @min-[900px]/pane:shrink-0">
            <Monitor aria-hidden className="mt-[1.5px] size-3.5 shrink-0" />
            {t('funding.desktopOnlyLine', {
              count: desktopOnly.length,
              venues: joinVenueNames(
                desktopOnly.map((venue) => venue.label),
                i18n.language,
              ),
            })}
          </p>
        ) : (
          !roomy && <p>{t('fundingMatrix.subtitle')}</p>
        )}
        {/* It explains the Spread column, so it goes where that goes. */}
        {showSpread && (
          <p
            className="ml-auto hidden min-w-0 truncate @min-[900px]/pane:block"
            title={t('fundingMatrix.note')}
          >
            {t('fundingMatrix.note')}
          </p>
        )}
      </div>
    </div>
  )
}

// ── Pieces ────────────────────────────────────────────────────────────

/** A header cell. It stays put while the board scrolls under it. */
const HEAD =
  'sticky top-0 z-10 flex h-[26px] min-w-0 items-center bg-card text-xs text-muted-foreground'

/** The venue every open interest figure came from, or null when they mix. */
function onlyVenue(cells: Map<string, FundingCell>): string | null {
  const names = new Set(
    [...cells.values()].map((cell) => perpVenueName(cell.venueLabel)),
  )
  return names.size === 1 ? [...names][0] : null
}

function Legend({
  fill,
  children,
}: {
  fill: string
  children: React.ReactNode
}) {
  return (
    <span className="flex items-center gap-2">
      <i className="h-3 w-[34px] rounded" style={{ background: fill }} />
      {children}
    </span>
  )
}

/**
 * A venue column header, which is also that venue's progress indicator.
 *
 * The hairline under a pending column is the only "still working" signal the
 * board needs: it is exactly as wide as the column it speaks for, so the
 * reader can see that Binance is in and KuCoin is not without reading a word.
 * Sorting is disabled while the column has nothing to sort.
 */
function VenueHeader({
  icon,
  label,
  pending,
  sorted,
  onSort,
}: {
  icon?: string | undefined
  label: string
  pending: boolean
  sorted: 'asc' | 'desc' | null
  onSort: () => void
}) {
  const { t } = useTranslation()
  const Arrow = sorted === 'asc' ? ArrowUp : ArrowDown
  return (
    <button
      className={cn(
        HEAD,
        'justify-end gap-[7px] rounded-[7px] pr-3 outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        pending ? 'cursor-default' : 'cursor-pointer hover:text-foreground',
        sorted && 'text-foreground',
      )}
      disabled={pending}
      onClick={onSort}
      title={
        pending
          ? t('funding.loading')
          : t('fundingMatrix.sortBy', { venue: label })
      }
      type="button"
    >
      {sorted && <Arrow aria-hidden className="size-3 shrink-0" />}
      {icon?.includes('/') && (
        <img
          alt=""
          className="hidden size-4 shrink-0 rounded @min-[520px]/pane:block"
          src={icon}
        />
      )}
      <span className="truncate">{label}</span>
      {pending && (
        <Shimmer className="absolute inset-x-0 bottom-0 h-0.5 rounded-full" />
      )}
    </button>
  )
}

/**
 * A row of the board before any of it is known.
 *
 * The asset is real and the rates shimmer, at the row height the real row
 * will occupy. Twelve of these ARE the loading state of this pane.
 */
function GhostRow({
  base,
  logoUrl,
  columns,
  showSpread,
  index,
}: {
  base: string | null
  logoUrl: string | null
  columns: number
  showSpread: boolean
  index: number
}) {
  return (
    <>
      <GhostAsset base={base} index={index} logoUrl={logoUrl} />
      {Array.from({ length: columns }, (_, column) => (
        <Shimmer
          className="h-[31px] w-full rounded-[7px]"
          delayIndex={index + column}
          key={column}
        />
      ))}
      <span className="flex items-center justify-end overflow-hidden">
        {showSpread && (
          <Shimmer className="h-3 w-9" delayIndex={index + columns} />
        )}
      </span>
      <span className="hidden items-center justify-end @min-[700px]/pane:flex">
        <Shimmer className="h-3 w-12" delayIndex={index + columns} />
      </span>
    </>
  )
}

/** A row and the gap under it, and the header with the same. */
const ROW_PITCH_PX = 31 + GRID_GAP_PX
const HEAD_PITCH_PX = 26 + GRID_GAP_PX
/** Rows drawn above and below the ones in sight. */
const ROWS_BEYOND = 8

/**
 * The rows of one board that are in sight.
 *
 * A venue-wide sweep lists several hundred contracts and a panel shows about
 * twenty: drawing all of them was a third of the time it took to get to the
 * perps section. What is not drawn leaves its height behind, so the scrollbar
 * and the header that sticks to the top know nothing of it.
 */
function MatrixRows({
  rows,
  scroller,
  columns,
  interestCells,
  interestPending,
  readings,
  topCoins,
  onOpen,
  pendingMarkets,
  showSpread,
  sweptRows,
  widest,
}: {
  rows: Array<{ row: FundingRow; index: number }>
  scroller: HTMLElement | null
  columns: Array<{ market: string }>
  interestCells: Map<string, FundingCell>
  interestPending: boolean
  readings: Map<string, InterestReading | null>
  topCoins: ReadonlyMap<string, { logoUrl?: string | null }>
  onOpen: (market: string, pair: string) => void
  pendingMarkets: Set<string>
  showSpread: boolean
  /** Rows that sweep while a venue is out; the ones below hold still. */
  sweptRows: number
  widest: { base: string; points: number } | null
}) {
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller,
    estimateSize: () => ROW_PITCH_PX,
    overscan: ROWS_BEYOND,
    paddingStart: HEAD_PITCH_PX,
    // Before the panel is measured: about what one shows, never all of them.
    initialRect: { width: 0, height: 480 },
  })
  const shown = virtualizer.getVirtualItems()
  const above = shown[0]?.index ?? 0
  const below = rows.length - 1 - (shown[shown.length - 1]?.index ?? -1)

  return (
    <>
      <LeftOut rows={above} />
      {shown.map(({ index: at }) => {
        const { row, index } = rows[at]
        const priced = interestCells.get(row.base)
        return (
          <MatrixRow
            columns={columns}
            interest={
              priced
                ? (readings.get(
                    fundingHistoryKey(priced.market, priced.pair),
                  ) ?? null)
                : null
            }
            interestPending={interestPending && priced !== undefined}
            key={row.base}
            logoUrl={topCoins.get(row.base)?.logoUrl ?? null}
            onOpen={onOpen}
            pendingMarkets={pendingMarkets}
            row={row}
            showSpread={showSpread}
            // A venue that is still out leaves a placeholder in EVERY row a
            // venue-wide sweep produced, which is hundreds of them in a
            // scroller a dozen rows tall.
            still={index >= sweptRows}
            widest={widest}
          />
        )
      })}
      <LeftOut rows={below} />
    </>
  )
}

/** The height of rows that are not drawn. The grid adds the last gap itself. */
function LeftOut({ rows }: { rows: number }) {
  return rows > 0 ? (
    <span
      aria-hidden
      className="col-span-full"
      style={{ height: rows * ROW_PITCH_PX - GRID_GAP_PX }}
    />
  ) : null
}

const MatrixRow = memo(function MatrixRow({
  row,
  columns,
  interest,
  interestPending,
  logoUrl,
  onOpen,
  pendingMarkets,
  showSpread,
  still,
  widest,
}: {
  row: FundingRow
  columns: Array<{ market: string }>
  interest: InterestReading | null
  interestPending: boolean
  logoUrl: string | null
  onOpen: (market: string, pair: string) => void
  pendingMarkets: Set<string>
  showSpread: boolean
  /** Below the fold: draw pending cells without the sweep. */
  still: boolean
  widest: { base: string; points: number } | null
}) {
  const { t } = useTranslation()
  const isWidest = widest?.base === row.base
  return (
    <>
      <div className="flex h-[31px] min-w-0 items-center gap-2 @min-[700px]/pane:gap-[9px]">
        <AssetMark
          base={row.base}
          className="@min-[700px]/pane:size-[22px]"
          logoUrl={logoUrl}
        />
        <span className="truncate font-display text-[13px] font-semibold tracking-[-0.02em] @min-[700px]/pane:text-sm">
          {row.base}
        </span>
      </div>
      {columns.map(({ market }) => (
        <MatrixCell
          cell={row.cells[market] ?? null}
          key={market}
          onOpen={onOpen}
          pending={pendingMarkets.has(market)}
          still={still}
        />
      ))}
      <span
        className={cn(
          'flex items-center justify-end gap-[9px] overflow-hidden font-mono text-[13px] tabular-nums',
          isWidest && 'font-semibold',
        )}
        title={t('fundingMatrix.spreadHint')}
      >
        {showSpread &&
          (row.spreadPoints === null ? (
            <NullGlyph />
          ) : (
            <>
              <i
                aria-hidden
                className={cn(
                  'hidden h-2.5 shrink-0 rounded-[5px] @min-[700px]/pane:block',
                  !still && 'fill-grow',
                  isWidest ? 'bg-field-orange' : 'bg-foreground/30',
                )}
                style={{ width: spreadBar(row.spreadPoints, widest) }}
              />
              {row.spreadPoints.toFixed(1)}
            </>
          ))}
      </span>
      <span className="hidden items-center justify-end font-mono text-[13px] text-muted-foreground tabular-nums @min-[700px]/pane:flex">
        {interest ? (
          formatCompactUsd(interest.value)
        ) : interestPending ? (
          <Shimmer className="h-3 w-12" />
        ) : null}
      </span>
    </>
  )
})

/** The bar beside a spread, against the widest one on the leading rows. */
function spreadBar(points: number, widest: { points: number } | null): string {
  const share = widest && widest.points > 0 ? points / widest.points : 0
  return `${Math.max(4, Math.min(1, share) * SPREAD_BAR_PX).toFixed(0)}px`
}

function MatrixCell({
  cell,
  onOpen,
  pending,
  still,
}: {
  cell: FundingCell | null
  onOpen: (market: string, pair: string) => void
  /** This venue is still sweeping — an empty cell is not yet a missing one. */
  pending: boolean
  still: boolean
}) {
  const { t } = useTranslation()

  if (pending && !cell) {
    return <Shimmer className="h-[31px] w-full rounded-[7px]" still={still} />
  }

  if (!cell || cell.annualized === null) {
    return (
      <span className="flex h-[31px] items-center justify-end rounded-[7px] pr-2 font-mono text-[13px] @min-[520px]/pane:pr-3">
        <NullGlyph className="opacity-50" />
      </span>
    )
  }

  return (
    <button
      className="flex h-[31px] cursor-pointer items-center justify-end rounded-[7px] pr-2 font-mono text-xs font-medium tabular-nums outline-hidden transition-shadow hover:inset-ring-[1.5px] hover:inset-ring-foreground/45 focus-visible:inset-ring-2 focus-visible:inset-ring-ring @min-[520px]/pane:pr-3 @min-[520px]/pane:text-[13px]"
      onClick={() => onOpen(cell.market, cell.pair)}
      style={{ background: rateTint(cell.annualized) }}
      title={
        cell.intervalKnown
          ? t('funding.cellHint', {
              pair: cell.pair,
              rate: ratePercent(cell.rate),
              hours: cell.intervalHours,
            })
          : t('funding.cellHintAssumed', {
              pair: cell.pair,
              rate: ratePercent(cell.rate),
              hours: cell.intervalHours,
            })
      }
      type="button"
    >
      {signedPercent(cell.annualized)}
    </button>
  )
}

/** The soonest settlement stamp on the board, or null if none is published. */
function nextSettlement(rows: Array<FundingRow>): number | null {
  let soonest: number | null = null
  const now = Date.now()
  for (const row of rows) {
    for (const cell of Object.values(row.cells)) {
      const stamp = cell.nextFundingMs
      if (stamp === undefined || stamp < now) continue
      if (soonest === null || stamp < soonest) soonest = stamp
    }
  }
  return soonest
}
