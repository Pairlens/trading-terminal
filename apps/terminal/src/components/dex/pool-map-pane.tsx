// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The selected chain's pools as a map: area for size, colour for the day.
 *
 * A ranked table answered "which pool is top" and nothing else. The shape a
 * chain actually has — two pools carrying most of the volume and a tail that
 * rounds to nothing — is a picture, and reading it off sorted rows means
 * comparing numbers by eye. The tiles do it at a glance, and the four modes are
 * four different questions about the same twenty pools.
 *
 * Two rules the map cannot drop. Tiles key on the POOL ADDRESS, so a chain
 * listing two pools for two different tokens both ticking as PYTH draws two
 * tiles rather than one that flickers between them. And a pool with no
 * publishable liquidity figure is off the map entirely: sizing by volume alone
 * put a six-thousand-dollar pool with a bot pointed at it on the largest tile.
 * The full listing, dust included, stays one click away.
 *
 * Colour is the move and nothing else: how green or red says how hard, and the
 * figure at the foot of the tile says it again in digits.
 *
 * A click selects (feeding the detail and flow panes beside it); a double click
 * opens the pair. Both pin the base token's ADDRESS, never its ticker.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Droplets,
  RotateCw,
} from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import type { TFunction } from 'i18next'
import type { PoolListingEntry } from '@pairlens/shared/instrument-types'

import type { SelectedPool } from '@/lib/dex/discovery-store'
import type { PoolTileMode } from '@/lib/dex/pool-math'
import {
  PANE_ROW_BUTTON,
  PANE_TABLE_BODY,
  PaneEmpty,
  PaneErrorBanner,
  Th,
} from '@/components/panes/pane-primitives'
import { TreemapGrid } from '@/components/panes/treemap-grid'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { ShareBar } from '@/components/dex/dex-pane-primitives'
import { PoolMapSkeleton } from '@/components/dex/dex-skeletons'
import { DISCOVERY_POOL_LISTING, usePoolListing } from '@/hooks/use-pool-stats'
import { useDexChains } from '@/hooks/use-dex-chains'
import { useDexDiscoveryStore } from '@/lib/dex/discovery-store'
import {
  MOVE_FULL_PCT,
  comparePoolsByTurnover,
  isRankablePool,
  measurableReserveUsd,
  moveHeat,
  poolTileFit,
  poolTileKey,
  tileSizeFor,
  titleCaseVenue,
  volumeToTvl,
} from '@/lib/dex/pool-math'
import { poolChartTarget } from '@/lib/dex/pool-link'
import { track } from '@/lib/analytics-events'
import { formatCompactUsd, formatPrice } from '@/lib/format-price'

/** Rows drawn in the full listing. Deeper than the pane shows without a scroll. */
const MAX_ROWS = 60
/**
 * Tiles on the map. Past this the smallest tiles are colour with no room for a
 * label, which is what the listing behind the footer is for.
 */
const MAX_TILES = 14

/** Volume first: it is the question most people open a chain asking. */
const MODES: ReadonlyArray<PoolTileMode> = [
  'volume',
  'liquidity',
  'trades',
  'turnover',
]

export function PoolMapPane() {
  const { t } = useTranslation()
  const chain = useDexDiscoveryStore((s) => s.chain)
  const selected = useDexDiscoveryStore((s) => s.selectedPool)
  const userPicked = useDexDiscoveryStore((s) => s.userPicked)
  const selectPool = useDexDiscoveryStore((s) => s.selectPool)
  const autoSelectPool = useDexDiscoveryStore((s) => s.autoSelectPool)
  const chains = useDexChains()
  const navigate = useNavigate()

  const [mode, setMode] = useState<PoolTileMode>('volume')
  const [view, setView] = useState<'map' | 'list'>('map')

  const chainRow = chains.find((c) => c.market === chain) ?? null
  const chainName = chainRow?.displayName ?? chain ?? ''
  // The volume ranking, three pages deep: on bot-heavy chains the provider's
  // trending page holds almost none of the real top pools, and the quality bar
  // needs a wide enough net to keep a full mosaic after it strips the fakes.
  const {
    pools,
    isLoading,
    deepening,
    revalidating,
    error,
    throttled,
    retrying,
    retry,
  } = usePoolListing(chain, true, DISCOVERY_POOL_LISTING)

  // A listing with no trade counts anywhere is a provider that does not
  // publish them, and a mode that would draw an empty map is worse than a mode
  // that is not offered.
  const hasTradeCounts = useMemo(
    () => pools.some((pool) => pool.trades24h != null),
    [pools],
  )
  const modes = useMemo(
    () => (hasTradeCounts ? MODES : MODES.filter((m) => m !== 'trades')),
    [hasTradeCounts],
  )
  const activeMode = modes.includes(mode) ? mode : 'volume'

  /** Map candidates: past the quality floor, sized by the active mode. */
  const tiles = useMemo(() => {
    const sized = pools
      .filter(isRankablePool)
      .map((pool) => ({ pool, size: tileSizeFor(pool, activeMode) }))
      .filter((entry) => entry.size > 0)
    sized.sort((a, b) => b.size - a.size)
    return sized.slice(0, MAX_TILES).map((entry) => entry.pool)
  }, [pools, activeMode])

  /** The full listing, dust included, ranked the way the table always was. */
  const rows = useMemo(() => {
    const sorted = pools.slice()
    if (activeMode === 'volume')
      sorted.sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0))
    else if (activeMode === 'liquidity')
      sorted.sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))
    else if (activeMode === 'trades')
      sorted.sort((a, b) => tradeCount(b) - tradeCount(a))
    else sorted.sort(comparePoolsByTurnover)
    return sorted.slice(0, MAX_ROWS)
  }, [pools, activeMode])

  const peakRatio = useMemo(() => {
    let peak = 0
    for (const pool of rows) {
      const ratio = volumeToTvl(pool.volume24hUsd, pool.reserveUsd)
      if (ratio !== null && ratio > peak) peak = ratio
    }
    return peak
  }, [rows])

  /**
   * The board's own default.
   *
   * Without it this map opened beside a detail pane reading "No pool selected"
   * and a flow pane reading "Pick a pool", which is a discovery board asking to
   * be told what to discover. Seeded from the deepest-volume pool regardless of
   * the active mode, because that is the pool a chain is about. A click sets
   * `userPicked` and the store stops listening.
   */
  const listed = useMemo(
    () => new Set(pools.map((pool) => pool.address)),
    [pools],
  )
  const needsSeed =
    selected === null || (!userPicked && !listed.has(selected.address))
  const topByVolume = useMemo(() => {
    let top: PoolListingEntry | null = null
    for (const pool of pools) {
      if (!isRankablePool(pool)) continue
      if (!top || (pool.volume24hUsd ?? 0) > (top.volume24hUsd ?? 0)) top = pool
    }
    return top
  }, [pools])

  useEffect(() => {
    if (!chain || !needsSeed || !topByVolume) return
    autoSelectPool(toSelection(topByVolume, chain))
  }, [chain, needsSeed, topByVolume, autoSelectPool])

  const handleSelect = useCallback(
    (pool: PoolListingEntry) => {
      if (chain) selectPool(toSelection(pool, chain))
    },
    [chain, selectPool],
  )

  const handleActivate = useCallback(
    (pool: PoolListingEntry) => {
      const target = chain ? poolChartTarget(pool, chain) : null
      if (target) void navigate(target)
    },
    [chain, navigate],
  )

  // The store carries the Pairlens market id, the tile key carries the
  // provider's network slug, and the two are not the same string (Solana is
  // `jupiter` here and `solana` there). Resolved through the listing rather
  // than rebuilt from either one.
  const selectedTileKey = useMemo(() => {
    if (!selected) return null
    const match = tiles.find((pool) => pool.address === selected.address)
    return match ? poolTileKey(match) : null
  }, [tiles, selected])

  const sizeOf = useCallback(
    (pool: PoolListingEntry) => tileSizeFor(pool, activeMode),
    [activeMode],
  )
  const describe = useCallback(
    (pool: PoolListingEntry) =>
      [
        pool.name,
        titleCaseVenue(pool.dexName),
        ...tileFigures(t, pool, activeMode),
        pool.change24hPct === null
          ? t('poolMap.noMove')
          : t('poolDetail.change24h', { value: signedMove(pool) }),
      ]
        .filter(Boolean)
        .join(', '),
    [t, activeMode],
  )

  if (!chain) {
    return (
      <PaneEmpty
        icon={Droplets}
        title={t('poolMap.noChainTitle')}
        body={t('poolMap.noChainBody')}
      />
    )
  }

  const listView = view === 'list'
  const empty = listView ? rows.length === 0 : tiles.length === 0
  /** The provider answered, and the map's floor is what emptied it. */
  const belowFloor = !listView && empty && pools.length > 0
  /**
   * The provider did not answer, and nothing arrived to draw.
   *
   * This is the state the board used to have no name for. A rate limit reached
   * the pane as an empty listing, the map said "the data provider listed
   * nothing for this chain", and the reader was told a fact about Arbitrum
   * that was really a fact about our request budget. Three panes then sat idle
   * behind it, because the map is what seeds the selection they read.
   */
  const refused = empty && pools.length === 0 && (error !== null || retrying)
  /**
   * What the reader is told about the refusal.
   *
   * A throttle writes its own sentence and it is a good one. Everything else
   * arrives as plumbing — "All candidates for capability 'market-data:
   * pool-stats' failed. Primary error: HTTP 404" — which is a fine thing to
   * find in a console and not a thing to put in front of someone looking for
   * a pool.
   */
  const refusalBody = retrying
    ? t('poolMap.retryingBody')
    : throttled && error
      ? error
      : t('poolMap.unavailableBody')

  return (
    <div className="flex h-full flex-col">
      <EmptyMapReport
        chain={chain}
        outcome={
          !empty || isLoading || retrying
            ? null
            : refused
              ? 'provider_refused'
              : belowFloor
                ? 'below_quality_bar'
                : 'no_pools_listed'
        }
      />

      <PaneHeaderMetric>
        {chainName ? (
          <span className="mr-2.5 text-foreground">{chainName}</span>
        ) : null}
        {/* What the map is still doing, where it is doing something the tiles
            cannot show. Deepening means page one is drawn and the ranking is
            still widening; refreshing means these tiles were restored from the
            last visit and a live read is in flight. Neither is a loading
            state, and neither may look like one. */}
        {deepening
          ? t('poolMap.deepening')
          : revalidating
            ? t('poolMap.refreshing')
            : listView
              ? null
              : t(MODE_LEGEND[activeMode])}
      </PaneHeaderMetric>

      <div className="flex shrink-0 flex-wrap items-center gap-0.5 pb-2">
        {modes.map((key) => (
          <button
            aria-pressed={activeMode === key}
            className={cn(PICK, activeMode === key && PICK_ON)}
            key={key}
            onClick={() => setMode(key)}
            type="button"
          >
            {t(MODE_LABEL[key])}
          </button>
        ))}
        <span className="ml-auto" />
        {listView ? null : <MoveScale />}
        <button
          className={cn(PICK, 'ml-1')}
          onClick={() => setView(listView ? 'map' : 'list')}
          type="button"
        >
          {listView ? <ArrowLeft aria-hidden className="size-3.5" /> : null}
          {listView ? t('poolMap.backToMap') : t('poolMap.morePools')}
        </button>
      </div>

      {/* A banner ABOVE data the reader can still use. With nothing to draw the
          refusal is the whole state, and it says so in the middle of the pane
          instead of as a strip over an empty box that contradicts it. */}
      {error && !refused ? (
        <div className="pb-2">
          <PaneErrorBanner venue={chainName} message={error} />
        </div>
      ) : null}

      {isLoading && !refused ? (
        <PoolMapSkeleton chainName={chainName || null} />
      ) : empty ? (
        // Three different nothings. The provider REFUSING is one, and it is the
        // only one that is about us rather than about the chain. The provider
        // answering with no pools is the second. A chain whose every pool sits
        // under the map's own quality floor is the third, and telling the
        // reader "no pools returned" there would blame the provider for a
        // filter we applied — that one keeps its way through to the unfiltered
        // listing.
        refused ? (
          <PaneEmpty
            icon={Droplets}
            title={
              retrying
                ? t('poolMap.retryingTitle')
                : t('poolMap.unavailableTitle')
            }
            body={refusalBody}
            action={
              retrying ? null : (
                <button
                  type="button"
                  onClick={retry}
                  className={cn(PANE_ROW_BUTTON, 'mt-3 h-7 gap-1.5')}
                >
                  <RotateCw className="size-3" aria-hidden="true" />
                  {t('poolMap.retry')}
                </button>
              )
            }
          />
        ) : belowFloor ? (
          <PaneEmpty
            icon={Droplets}
            title={t('poolMap.belowFloorTitle')}
            body={t('poolMap.belowFloorBody')}
            action={
              <button
                type="button"
                onClick={() => setView('list')}
                className={cn(PANE_ROW_BUTTON, 'mt-3 h-7')}
              >
                {t('poolMap.morePools')}
              </button>
            }
          />
        ) : (
          <PaneEmpty
            icon={Droplets}
            title={t('poolMap.emptyTitle')}
            body={t('poolMap.emptyBody')}
          />
        )
      ) : listView ? (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className={cn('w-full border-collapse', PANE_TABLE_BODY)}>
            {/* `bg-card`, not `bg-background`: the pane sits on the column's
                card, and a background-coloured band scrolling under the rows
                is the wrong surface. */}
            <thead className="sticky top-0 z-10 bg-card">
              <tr>
                <Th className="w-2/5">{t('poolMap.columns.pool')}</Th>
                <Th align="right">{t('poolMap.columns.price')}</Th>
                <Th align="right">{t('poolMap.columns.change')}</Th>
                <Th align="right">{t('poolMap.columns.volume')}</Th>
                <Th align="right">{t('poolMap.columns.liquidity')}</Th>
                <Th align="right">{t('poolMap.columns.turnover')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((pool) => (
                <PoolRow
                  key={poolTileKey(pool)}
                  pool={pool}
                  market={chain}
                  peakRatio={peakRatio}
                  selected={selected?.address === pool.address}
                  onSelect={() => handleSelect(pool)}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <TreemapGrid
          data={tiles}
          describe={describe}
          keyOf={poolTileKey}
          onActivate={handleActivate}
          onSelect={handleSelect}
          paint={paintTile}
          selected={selectedTileKey}
          sizeOf={sizeOf}
        >
          {(pool, box, on) => (
            <PoolTile box={box} mode={activeMode} on={on} pool={pool} />
          )}
        </TreemapGrid>
      )}
    </div>
  )
}

/**
 * Reports an empty map once per chain and outcome, and renders nothing.
 *
 * A leaf component rather than an effect in the pane, for the reason the render
 * profiler pins elsewhere in the terminal: the pane re-renders on every listing
 * refresh and every mode toggle, and an effect there would have to re-run its
 * dependency check each time. This subscribes to nothing.
 */
function EmptyMapReport({
  chain,
  outcome,
}: {
  chain: string
  outcome: 'provider_refused' | 'below_quality_bar' | 'no_pools_listed' | null
}) {
  const reported = useRef<string | null>(null)

  useEffect(() => {
    if (outcome === null) {
      // A chain that recovered can report again if it empties later.
      reported.current = null
      return
    }
    const key = `${chain}:${outcome}`
    if (reported.current === key) return
    reported.current = key
    track('dex_pool_map_empty', { chain, outcome })
  }, [chain, outcome])

  return null
}

/** The fill for a day's move. Both sides start from the same neutral step. */
function moveTint(change: number | null): string {
  const side = (change ?? 0) >= 0 ? 'var(--up-fill)' : 'var(--down-fill)'
  return `color-mix(in oklab, ${side} ${moveHeat(change).toFixed(0)}%, var(--raised))`
}

function paintTile(pool: PoolListingEntry) {
  return {
    background: moveTint(pool.change24hPct),
    // From here on the fill is the theme's money colour more than it is the
    // neutral one, and takes the ink that was chosen to read on it.
    ...(moveHeat(pool.change24hPct) > 66 ? { color: 'var(--money-ink)' } : {}),
  }
}

function signedMove(pool: PoolListingEntry): string {
  const change = pool.change24hPct ?? 0
  return `${change > 0 ? '+' : ''}${change.toFixed(1)}%`
}

/** A move without its sign, which the arrow carries. A token up fifty times has
 *  no use for the decimal. */
function moveSize(change: number): string {
  const size = Math.abs(change)
  return size >= 1000
    ? `${Math.round(size).toLocaleString()}%`
    : `${size.toFixed(1)}%`
}

/** Past a thousand times its own liquidity a pool's volume is painted, and how
 *  many thousands says nothing more. */
function ratioText(ratio: number): string {
  return ratio > 999 ? '>999' : ratio.toFixed(1)
}

/** What a tile's area stands for, then the liquidity behind it. */
function tileFigures(
  t: TFunction,
  pool: PoolListingEntry,
  mode: PoolTileMode,
): Array<string> {
  const ratio = volumeToTvl(pool.volume24hUsd, pool.reserveUsd)
  const reserve = measurableReserveUsd(pool.reserveUsd)
  const volume =
    pool.volume24hUsd === null ? null : formatCompactUsd(pool.volume24hUsd)
  const depth =
    reserve === null
      ? null
      : t('dexChains.liquidityValue', { value: formatCompactUsd(reserve) })
  const lead =
    mode === 'volume'
      ? volume && t('poolMap.volumeValue', { value: volume })
      : mode === 'trades'
        ? t('poolMap.tradesValue', {
            count: tradeCount(pool),
            value: tradeCount(pool).toLocaleString(),
          })
        : mode === 'turnover'
          ? ratio === null
            ? null
            : t('poolMap.turnoverLine', { value: ratioText(ratio) })
          : null
  return [lead, depth].filter((line): line is string => Boolean(line))
}

/** One tile's words, at the size its box allows. */
function PoolTile({
  pool,
  mode,
  box,
  on,
}: {
  pool: PoolListingEntry
  mode: PoolTileMode
  box: { width: number; height: number }
  on: boolean
}) {
  const { t } = useTranslation()
  const change = pool.change24hPct
  const moveText = change === null ? '' : moveSize(change)
  const fit = poolTileFit(pool.name, moveText.length, box.width, box.height)
  if (fit.layout === 'bare') return null

  const Arrow = (change ?? 0) >= 0 ? ArrowUp : ArrowDown
  const row = fit.layout === 'row'
  const move =
    change === null ? null : (
      <span
        className="flex shrink-0 items-center gap-[0.08em] font-display leading-[0.9] font-semibold tracking-[-0.05em] tabular-nums"
        style={{ fontSize: fit.move }}
      >
        {Math.abs(change) >= 0.05 ? (
          <Arrow
            aria-hidden
            className="size-[0.82em] shrink-0"
            strokeWidth={3}
          />
        ) : null}
        {moveText}
      </span>
    )

  return (
    <span
      className={cn(
        'absolute inset-0 flex',
        row ? 'items-center justify-between gap-2' : 'flex-col items-start',
      )}
      style={{ padding: row ? `0 ${fit.padding}px` : fit.padding }}
    >
      <span
        className={cn(
          '-mx-[0.22em] rounded-[0.24em] px-[0.22em] pb-[0.1em] font-display leading-[0.95] font-semibold tracking-[-0.045em] transition-colors',
          row ? 'min-w-0' : 'max-w-[calc(100%+0.44em)] shrink-0',
          fit.nameLines === 2 ? 'line-clamp-2' : 'truncate',
          // The pool the rest of the board is about, marked where the reader
          // looks for its name.
          on && 'bg-field-iris text-ink',
        )}
        style={{ fontSize: fit.name }}
      >
        {pool.name}
      </span>
      {row ? (
        move
      ) : (
        <>
          <span className="mt-1 w-full text-[12.5px] leading-4 opacity-80">
            {[titleCaseVenue(pool.dexName), ...tileFigures(t, pool, mode)]
              .filter(Boolean)
              .slice(0, fit.details)
              .map((line) => (
                <span className="block truncate" key={line}>
                  {line}
                </span>
              ))}
          </span>
          <span className="mt-auto">{move}</span>
        </>
      )}
    </span>
  )
}

/** What the colours mean, from a hard fall to a hard rise. */
function MoveScale() {
  return (
    <span
      aria-hidden
      className="hidden items-center gap-2 px-1 font-mono text-[11.5px] text-muted-foreground @min-[640px]/pane:flex"
    >
      -{MOVE_FULL_PCT}%
      <span className="flex gap-0.5">
        {[-15, -7, -2, 0, 2, 7, 15].map((change) => (
          <i
            className="h-2.5 w-[18px] rounded-[3px]"
            key={change}
            style={{ background: moveTint(change) }}
          />
        ))}
      </span>
      +{MOVE_FULL_PCT}%
    </span>
  )
}

/** What size and colour stand for, per mode. */
const MODE_LEGEND: Record<PoolTileMode, string> = {
  volume: 'poolMap.legendVolume',
  liquidity: 'poolMap.legendLiquidity',
  trades: 'poolMap.legendTrades',
  turnover: 'poolMap.legendTurnover',
}

/** Where the turnover bar is full. A pool of dust with a bot on it turns over a
 *  hundred thousand times a day, and scaled to that every real one is a dot. */
const FULL_RATIO = 20

const MODE_LABEL: Record<PoolTileMode, string> = {
  volume: 'poolMap.sortVolume',
  liquidity: 'poolMap.sortLiquidity',
  trades: 'poolMap.sortTrades',
  turnover: 'poolMap.sortTurnover',
}

function tradeCount(pool: PoolListingEntry): number {
  const counts = pool.trades24h
  return counts ? counts.buys + counts.sells : 0
}

/**
 * A listing row carried over to the panes that follow the selection.
 *
 * Identity AND the row's own figures. The detail pane paints those figures
 * straight away instead of holding a column of dashes over a provider round
 * trip — they are the same numbers the tile the user just clicked is drawn
 * from, so the board cannot contradict itself while it waits.
 */
function toSelection(pool: PoolListingEntry, market: string): SelectedPool {
  return {
    market,
    address: pool.address,
    name: pool.name,
    dexName: pool.dexName,
    baseAddress: pool.baseAddress,
    baseSymbol: pool.baseSymbol,
    quoteSymbol: pool.quoteSymbol,
    listed: {
      priceUsd: pool.priceUsd,
      change24hPct: pool.change24hPct,
      volume24hUsd: pool.volume24hUsd,
      reserveUsd: pool.reserveUsd,
      trades24h: pool.trades24h ?? null,
      fdvUsd: pool.fdvUsd ?? null,
    },
  }
}

function PoolRow({
  pool,
  market,
  peakRatio,
  selected,
  onSelect,
}: {
  pool: PoolListingEntry
  market: string
  peakRatio: number
  selected: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const ratio = volumeToTvl(pool.volume24hUsd, pool.reserveUsd)
  const reserveUsd = measurableReserveUsd(pool.reserveUsd)
  const change = pool.change24hPct
  const target = poolChartTarget(pool, market)

  return (
    <tr
      onClick={onSelect}
      // Single click selects, double click opens: the detail pane is the cheap
      // look and the pair route is the commitment, so the row does not spend a
      // navigation on someone scanning the board.
      onDoubleClick={() => target && void navigate(target)}
      aria-selected={selected}
      className={cn(
        'cursor-pointer transition-colors hover:bg-well [&>td:first-child]:rounded-l-pick [&>td:first-child]:pl-2 [&>td:last-child]:rounded-r-pick',
        selected && 'bg-raised hover:bg-raised',
      )}
    >
      <td className="max-w-0 pr-3">
        <div className="flex items-baseline gap-2 font-sans">
          <span className="truncate font-display text-[13.5px] font-semibold tracking-[-0.02em]">
            {pool.name}
          </span>
          <span className="shrink-[3] truncate text-xs text-muted-foreground">
            {titleCaseVenue(pool.dexName)}
          </span>
          <PoolChartLink pool={pool} market={market} />
        </div>
      </td>
      <td className="pr-3 text-right">
        {pool.priceUsd === null ? '—' : formatPrice(pool.priceUsd)}
      </td>
      <td
        className={cn(
          'pr-3 text-right',
          change === null
            ? 'text-muted-foreground'
            : change >= 0
              ? 'text-up'
              : 'text-down',
        )}
      >
        {change === null
          ? '—'
          : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`}
      </td>
      <td className="pr-3 text-right">
        {pool.volume24hUsd === null ? '—' : formatCompactUsd(pool.volume24hUsd)}
      </td>
      <td className="pr-3 text-right">
        {reserveUsd === null ? '—' : formatCompactUsd(reserveUsd)}
      </td>
      <td className="w-[112px]">
        {ratio === null ? (
          <span className="block text-right text-muted-foreground">—</span>
        ) : (
          <div className="flex items-center gap-1.5">
            <ShareBar
              fraction={ratio / Math.min(peakRatio, FULL_RATIO)}
              tone={ratio >= 1 ? 'accent' : 'muted'}
            />
            <span className="w-11 shrink-0 text-right">
              {t('poolMap.turnoverValue', { value: ratioText(ratio) })}
            </span>
          </div>
        )}
      </td>
    </tr>
  )
}

/** The row's explicit way out to the pair, for anyone not double-clicking. */
function PoolChartLink({
  pool,
  market,
}: {
  pool: PoolListingEntry
  market: string
}) {
  const { t } = useTranslation()
  const target = poolChartTarget(pool, market)
  if (!target) return null

  return (
    <Link
      {...target}
      onClick={(event) => event.stopPropagation()}
      title={t('poolMap.openPair')}
      aria-label={t('poolMap.openPair')}
      className="shrink-0 self-center rounded-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowUpRight className="size-3.5" />
    </Link>
  )
}
