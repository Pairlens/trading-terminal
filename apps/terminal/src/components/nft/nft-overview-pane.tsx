// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where today's money went: the collections that traded the most, as bars.
 *
 * Bars and not a table, because the ranking beside this pane already prints the
 * figures. What it cannot show is the shape of the day: one collection carrying
 * nearly all of it and ten sharing it are different markets, and that is read
 * in a second from lengths and not at all from a column of digits.
 *
 * Built from the ranking the board already holds, so it costs nothing and
 * follows the chain. A provider that publishes market-wide totals gets them
 * above the bars, with the split by marketplace: volume moving from OpenSea to
 * Blur is the same market with different fees behind every fill. None of the
 * bundled ones publishes any, and a refusal is not something to tell a reader
 * who has the bars.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Gem } from 'lucide-react'

import {
  NftChangeCell,
  NftErrorBanner,
  NftPaneFallback,
  formatNftShare,
  nftMarketplaceLabelKey,
  nftPanePhase,
} from './nft-pane-primitives'
import type {
  NftCollectionSummary,
  NftMarketOverview,
} from '@pairlens/shared/nft-types'

import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { Caption, Figure, TrackBar } from '@/components/panes/figures'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import { useNftCollections, useNftOverview } from '@/hooks/use-nft-market'
import { useNftChainFilter } from '@/lib/nft/discovery-filter-store'
import {
  formatNftChange,
  formatNftCount,
  formatNftPrice,
  formatNftUsd,
} from '@/lib/nft/format'
import { useNftSelect } from '@/lib/nft/navigate'

/** More bars than this and the last ones are all the same sliver. */
const MAX_BARS = 10
/** Segments the marketplace bar draws. */
const MAX_SEGMENTS = 5

export function NftOverviewPane() {
  const { t } = useTranslation()
  const chain = useNftChainFilter()
  const select = useNftSelect()
  const { overview } = useNftOverview()
  const { collections, ...status } = useNftCollections({ chain })

  const { rows, currency, inUsd } = useMemo(
    () => volumeBars(collections),
    [collections],
  )
  const peak = rows[0]?.volume ?? 0
  const phase = nftPanePhase(status, rows.length > 0 || overview !== null)

  if (phase !== 'ready' && phase !== 'loading') {
    return (
      <NftPaneFallback
        emptyBody={t('nftOverview.emptyBody')}
        emptyTitle={t('nftOverview.emptyTitle')}
        icon={Gem}
        phase={phase}
        status={status}
      />
    )
  }

  return (
    <div
      aria-busy={phase === 'loading'}
      className="flex h-full flex-col gap-3 overflow-y-auto"
    >
      <PaneHeaderMetric>{inUsd ? 'USD' : currency}</PaneHeaderMetric>
      <NftErrorBanner phase={phase} status={status} />
      {overview && <MarketTotals overview={overview} />}

      <div className="grid shrink-0 grid-cols-1 gap-x-5 gap-y-[9px] pt-0.5 @min-[460px]/pane:grid-cols-2 @min-[820px]/pane:grid-cols-3">
        {phase === 'loading' ? (
          <>
            <SkeletonStatus label={t('nftOverview.loadingLabel')} />
            {Array.from({ length: 6 }, (_, index) => (
              <span className="block" key={index}>
                <Shimmer className="h-3 w-2/3" delayIndex={index} />
                <Shimmer
                  className="mt-[7px] h-1.5 w-full rounded"
                  delayIndex={index}
                />
              </span>
            ))}
          </>
        ) : (
          rows.map(({ row, volume }) => (
            <button
              className="group/bar min-w-0 cursor-pointer rounded-pick text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              key={`${row.chain}:${row.contract}`}
              onClick={() =>
                select({
                  chain: row.chain,
                  contract: row.contract,
                  summary: row,
                })
              }
              type="button"
            >
              <span className="flex items-baseline justify-between gap-3 text-[12.5px] leading-tight">
                <span className="truncate underline-offset-2 group-hover/bar:underline">
                  {row.name}
                </span>
                <span className="shrink-0 font-mono font-medium tabular-nums">
                  {inUsd ? formatNftUsd(volume) : formatNftPrice(volume)}
                </span>
              </span>
              <TrackBar
                className="mt-[5px] h-1.5"
                fill="bg-asset-nft"
                percent={(volume / peak) * 100}
              />
            </button>
          ))
        )}
      </div>
    </div>
  )
}

/**
 * The day's volume per collection, in one unit.
 *
 * Collections on one chain can settle in different currencies (Polygon trades
 * in POL and in WETH), and lengths only compare when the unit does. Where the
 * page mixes them it is dollars, for the rows that have dollars; otherwise the
 * chain's own currency, which is how floors are quoted.
 */
export function volumeBars(collections: Array<NftCollectionSummary>): {
  rows: Array<{ row: NftCollectionSummary; volume: number }>
  currency: string
  inUsd: boolean
} {
  const traded = collections.filter((row) => (row.volume24h ?? 0) > 0)
  const currency = traded[0]?.priceCurrency ?? ''
  const inUsd = traded.some((row) => row.priceCurrency !== currency)
  const rows = traded
    .map((row) => ({
      row,
      volume: (inUsd ? row.volume24hUsd : row.volume24h) ?? 0,
    }))
    .filter(({ volume }) => volume > 0)
    .sort((a, b) => b.volume - a.volume)
    .slice(0, MAX_BARS)
  return { rows, currency, inUsd }
}

/** The whole market, all chains, where a provider adds it up. */
function MarketTotals({ overview }: { overview: NftMarketOverview }) {
  const { t } = useTranslation()
  return (
    <div className="flex shrink-0 flex-col gap-2.5">
      <Caption>{t('nftOverview.subtitle')}</Caption>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 @min-[420px]/pane:grid-cols-4">
        <Total
          change={overview.volumeChange24h}
          label={t('nftOverview.volume')}
          value={formatNftUsd(overview.volume24hUsd)}
        />
        <Total
          label={t('nftOverview.marketCap')}
          value={formatNftUsd(overview.marketCapUsd)}
        />
        <Total
          change={overview.salesChange24h}
          label={t('nftOverview.sales')}
          value={formatNftCount(overview.sales24h)}
        />
        <Total
          label={t('nftOverview.traders')}
          value={formatNftCount(overview.traders24h)}
        />
      </div>
      <MarketplaceShare shares={overview.marketplaceShare ?? []} />
    </div>
  )
}

function Total({
  change,
  label,
  value,
}: {
  change?: number
  label: string
  value: string
}) {
  return (
    <div className="min-w-0">
      <Caption className="block truncate">{label}</Caption>
      <Figure className="mt-0.5 block truncate">{value}</Figure>
      {change == null ? null : (
        <NftChangeCell
          className="mt-1 block truncate font-mono text-xs"
          fraction={change}
          text={formatNftChange(change)}
        />
      )}
    </div>
  )
}

/** Full ink for the leader, thinner for each one after it. */
const SEGMENTS = [
  'bg-asset-nft',
  'bg-asset-nft/70',
  'bg-asset-nft/45',
  'bg-asset-nft/30',
  'bg-asset-nft/20',
]

/**
 * Where the day's volume filled, as one stacked bar.
 *
 * One bar rather than a row of percentages: the question is what share of the
 * market each venue holds, and a stack answers it without the reader adding
 * five numbers up. Absent when the provider does not publish the split,
 * because an empty bar reads as "nobody traded anywhere".
 */
function MarketplaceShare({
  shares: all,
}: {
  shares: NonNullable<NftMarketOverview['marketplaceShare']>
}) {
  const { t } = useTranslation()
  const shares = [...all]
    .sort((a, b) => b.share - a.share)
    .slice(0, MAX_SEGMENTS)
  if (shares.length === 0) return null

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex h-1.5 w-full gap-px overflow-hidden rounded bg-raised">
        {shares.map((entry, index) => (
          <span
            className={SEGMENTS[index]}
            key={entry.marketplace}
            style={{ width: `${Math.max(0, entry.share * 100)}%` }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        {shares.map((entry, index) => (
          <span className="flex items-center gap-1.5" key={entry.marketplace}>
            <span
              aria-hidden="true"
              className={`size-1.5 shrink-0 rounded-full ${SEGMENTS[index]}`}
            />
            {t(nftMarketplaceLabelKey(entry.marketplace))}
            <span className="font-mono text-foreground tabular-nums">
              {formatNftShare(entry.share)}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}
