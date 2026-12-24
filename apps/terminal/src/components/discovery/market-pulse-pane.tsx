// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The whole market in one strip, above the board that explains it.
 *
 * Every figure here is derived from the top-coins snapshot the movers table
 * and the sector tape already read, so the three panes together cost the board
 * one REST call rather than three. Fear & Greed is the one exception, and it
 * reuses the Fear & Greed pane's own query key — same cache entry, so putting
 * both on a board costs one fetch and they can never disagree.
 *
 * Nothing on the strip streams. It is context for the minute, not the second,
 * and a headline that re-renders at socket rate would put five setState
 * origins above a table of six hundred rows.
 */
import { useContext, useMemo } from 'react'
import { Activity } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import { usePluginFetch, usePluginQuery } from '@pairlens/plugin-sdk'
import type { FearGreedResponse } from '@pairlens/shared/instrument-types'

import type { MarketPulse } from '@/lib/spot-market-stats'
import {
  useTopCoinsSnapshot,
  useTopCoinsSnapshotState,
} from '@/hooks/use-top-coins-snapshot'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import {
  breadthCells,
  summarizeMarket,
  summarizePairBreadth,
} from '@/lib/spot-market-stats'
import { LayoutContext } from '@/lib/layout/context'
import { classificationKey } from '@/lib/fear-greed'
import { hasPaneType } from '@/lib/layout/reducer'
import { formatCompactUsd } from '@/lib/format-price'
import { fetchFearGreedWithFallback } from '@/lib/public-market-data'
import {
  Caption,
  Figure,
  LeadNumber,
  SplitBar,
  TrackBar,
} from '@/components/panes/figures'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import { formatMove, moveClass } from '@/lib/format-move'

import './market-pulse.css'

type Breadth = {
  advancing: number
  declining: number
  total: number
  /** Counted over listed pairs, rather than over the snapshot's coins. */
  onPairs: boolean
}

export function MarketPulsePane() {
  const { t } = useTranslation()
  const coins = useTopCoinsSnapshot()
  const state = useTopCoinsSnapshotState()
  // The scanner and the markets rail already hold this map, so breadth over
  // listed pairs costs the board nothing extra — and it counts what the
  // connected venues actually list rather than the capitalisation ranking.
  const quotes = useBulkTickerQuotes()

  const pulse = useMemo(() => summarizeMarket(coins.values()), [coins])
  const breadth = useMemo((): Breadth => {
    const pairs = summarizePairBreadth(quotes.values())
    // No venue has answered yet (a fresh profile, every connector still
    // handshaking): the snapshot's own breadth is the honest stand-in rather
    // than a tile reading "0 up 0 down".
    return pairs.total > 0
      ? { ...pairs, onPairs: true }
      : {
          advancing: pulse.advancing,
          declining: pulse.declining,
          total: pulse.breadthCount,
          onPairs: false,
        }
  }, [quotes, pulse])

  if (state === 'unavailable') {
    return (
      <PaneEmpty
        icon={Activity}
        title={t('marketPulse.emptyTitle')}
        body={t('marketPulse.emptyBody')}
      />
    )
  }

  const loading = state === 'loading'

  // Two shapes of one panel, and the stylesheet picks by width AND height. With
  // room to read it is a page: the size of the market leads and grows with the
  // panel, and the rest explains it. Low and wide, across the top of a board,
  // it is a strip of five equal figures.
  return (
    <div className="market-pulse">
      <PulsePage pulse={pulse} breadth={breadth} loading={loading} />
      <PulseStrip pulse={pulse} breadth={breadth} loading={loading} />
    </div>
  )
}

type PulseProps = { pulse: MarketPulse; breadth: Breadth; loading: boolean }

function PulsePage({ pulse, breadth, loading }: PulseProps) {
  const { t } = useTranslation()
  // The board next to a Fear and Greed panel already says it, larger.
  const layout = useContext(LayoutContext)?.layout
  const hasFearGreedPane = !!layout && hasPaneType(layout, 'fear-greed')

  if (loading) {
    return (
      <div className="market-pulse-page">
        <div className="market-pulse-half">
          <div className="h-16 w-3/4 animate-pulse rounded-chip bg-well" />
          <div className="h-16 animate-pulse rounded-chip bg-well" />
        </div>
        <div className="market-pulse-half">
          <div className="h-24 animate-pulse rounded-chip bg-well" />
        </div>
      </div>
    )
  }

  return (
    <div
      className="market-pulse-page"
      data-mood={hasFearGreedPane ? undefined : ''}
    >
      <div className="market-pulse-half">
        <div>
          <LeadNumber className="market-pulse-lead">
            {formatCompactUsd(pulse.totalCap)}
          </LeadNumber>
          <p className="mt-2 flex items-baseline gap-[7px]">
            {pulse.capChange24hPct !== null && (
              <Figure className={moveClass(pulse.capChange24hPct)}>
                {formatMove(pulse.capChange24hPct)}
              </Figure>
            )}
            <Caption>{t('marketPulse.totalCap24h')}</Caption>
          </p>
        </div>

        <div className="market-pulse-pair grid grid-cols-2 gap-3.5">
          <div className="min-w-0">
            <Caption className="block truncate">
              {t('marketPulse.volume24h')}
            </Caption>
            <Figure className="market-pulse-figure mt-1 block">
              {formatCompactUsd(pulse.totalVolume24h)}
            </Figure>
            {turnoverPct(pulse) !== null && (
              <>
                <TrackBar
                  percent={turnoverPct(pulse) ?? 0}
                  className="mt-2 mb-1.5"
                />
                <Caption className="block">
                  {t('marketPulse.turnover', {
                    pct: turnoverPct(pulse)?.toFixed(1),
                  })}
                </Caption>
              </>
            )}
          </div>
          <div className="min-w-0">
            <Caption className="block truncate">
              {t('marketPulse.dominance')}
            </Caption>
            <Figure className="market-pulse-figure mt-1 block">
              {dominance(pulse)}
            </Figure>
            {pulse.btcDominancePct !== null && (
              <>
                <TrackBar
                  percent={pulse.btcDominancePct}
                  fill="bg-field-gold"
                  className="mt-2 mb-1.5"
                />
                <Caption className="block">
                  {t('marketPulse.ofTotalCap')}
                </Caption>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="market-pulse-half">
        <div className="market-pulse-breadth">
          <p className="flex items-baseline justify-between gap-2 text-[13.5px] font-semibold">
            {t('marketPulse.breadthTitle')}
            <Caption className="font-normal">{breadthOf(t, breadth)}</Caption>
          </p>
          {/* Above the squares: a short panel cuts what comes last, and the
              squares say the same thing. */}
          <p className="mt-1.5 flex justify-between">
            <span className="flex items-baseline gap-1.5">
              <Figure className="market-pulse-figure text-up">
                {breadth.advancing}
              </Figure>
              <Caption>{t('marketPulse.up')}</Caption>
            </span>
            <span className="flex items-baseline gap-1.5">
              <Caption>{t('marketPulse.down')}</Caption>
              <Figure className="market-pulse-figure text-down">
                {breadth.declining}
              </Figure>
            </span>
          </p>
          <BreadthWaffle breadth={breadth} />
        </div>

        {!hasFearGreedPane && <FearGreedTile />}
      </div>
    </div>
  )
}

/**
 * The market as a hundred squares: every one is a hundredth of the pairs.
 *
 * A bar says "about half"; squares can be counted, and the grey ones in the
 * middle are the pairs that did not move, which a two-sided bar has to hide.
 */
function BreadthWaffle({ breadth }: { breadth: Breadth }) {
  const { t } = useTranslation()
  const cells = breadthCells(breadth)
  if (!cells) return null
  return (
    <div
      role="img"
      aria-label={t('marketPulse.breadthLabel', {
        up: breadth.advancing,
        down: breadth.declining,
      })}
      className="market-pulse-squares mt-2 mb-2 grid grid-cols-20 gap-[3px]"
    >
      {Array.from({ length: 100 }, (_, i) => (
        <i
          key={i}
          className={cn(
            'aspect-square rounded-[3px]',
            i < cells.up
              ? 'bg-up'
              : i < 100 - cells.down
                ? 'bg-raised'
                : 'bg-down',
          )}
        />
      ))}
    </div>
  )
}

function PulseStrip({ pulse, breadth, loading }: PulseProps) {
  const { t } = useTranslation()
  return (
    <div className="market-pulse-strip">
      <Tile label={t('marketPulse.totalCap')} loading={loading}>
        <Value>{formatCompactUsd(pulse.totalCap)}</Value>
        {pulse.capChange24hPct !== null && (
          <Caption className="mt-1 block truncate text-[12px] leading-tight">
            <span
              className={cn('font-semibold', moveClass(pulse.capChange24hPct))}
            >
              {formatMove(pulse.capChange24hPct)}
            </span>{' '}
            {t('marketPulse.window24h')}
          </Caption>
        )}
      </Tile>

      <Tile label={t('marketPulse.volume24h')} loading={loading}>
        <Value>{formatCompactUsd(pulse.totalVolume24h)}</Value>
        {turnoverPct(pulse) !== null && (
          // Not "versus the 30-day average", which no snapshot field can
          // support. Volume over capitalisation is the share of the market
          // that changed hands today, and it is exactly measurable here.
          <Caption className="mt-1 block truncate text-[12px] leading-tight">
            {t('marketPulse.turnover', { pct: turnoverPct(pulse)?.toFixed(1) })}
          </Caption>
        )}
      </Tile>

      <Tile label={t('marketPulse.dominance')} loading={loading}>
        <Value>{dominance(pulse)}</Value>
        {pulse.btcDominancePct !== null && (
          <TrackBar
            percent={pulse.btcDominancePct}
            fill="bg-field-gold"
            className="mt-1.5"
          />
        )}
      </Tile>

      {/* Breadth is counted over listed pairs when the venue tape is in, and
          over the snapshot when it is not. The label says which, because
          "598 pairs" and "213 assets" are answers to different questions. */}
      <Tile
        label={`${t('marketPulse.breadthTitle')}, ${breadthOf(t, breadth)}`}
        loading={loading}
      >
        <p className="flex items-baseline gap-1 overflow-hidden">
          <Value className="text-up">{breadth.advancing}</Value>
          <Caption className="text-[12px]">{t('marketPulse.up')}</Caption>
          <Value className="ml-1 text-down">{breadth.declining}</Value>
          <Caption className="text-[12px]">{t('marketPulse.down')}</Caption>
        </p>
        {breadth.advancing + breadth.declining > 0 && (
          <SplitBar
            className="mt-1.5 h-2"
            upPercent={
              (breadth.advancing / (breadth.advancing + breadth.declining)) *
              100
            }
          />
        )}
      </Tile>

      <FearGreedTile />
    </div>
  )
}

function turnoverPct(pulse: MarketPulse): number | null {
  return pulse.totalCap > 0
    ? (pulse.totalVolume24h / pulse.totalCap) * 100
    : null
}

function dominance(pulse: MarketPulse): string {
  return pulse.btcDominancePct === null
    ? '--'
    : `${pulse.btcDominancePct.toFixed(1)}%`
}

function breadthOf(
  t: ReturnType<typeof useTranslation>['t'],
  breadth: Breadth,
): string {
  return breadth.onPairs
    ? t('marketPulse.pairsCount', { count: breadth.total })
    : t('marketPulse.assetsCount', { count: breadth.total })
}

function Tile({
  label,
  loading,
  children,
}: {
  label: string
  loading?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col">
      <Caption className="mb-1 truncate text-[12px] leading-tight">
        {label}
      </Caption>
      {loading ? (
        <div className="h-6 w-24 animate-pulse rounded-pick bg-well" />
      ) : (
        children
      )}
    </div>
  )
}

function Value({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return <Figure className={cn('text-[24px]', className)}>{children}</Figure>
}

/**
 * The one tile with its own source.
 *
 * Same query key as the Fear & Greed pane (both panes belong to the same
 * plugin, so `usePluginQuery` namespaces them identically), which is what
 * makes putting both on one board free.
 *
 * When neither the App Server nor the public fallback answers, the tile keeps
 * its slot and prints a dash. Dropping it used to leave four tiles stretched
 * across five columns, which reads as a design with one fewer number rather
 * than as a source that is down.
 */
function FearGreedTile() {
  const { t } = useTranslation()
  const apiFetch = usePluginFetch()

  const { data, isLoading } = usePluginQuery<FearGreedResponse>({
    queryKey: ['fear-greed'],
    queryFn: () => fetchFearGreedWithFallback(apiFetch),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    retry: 1,
  })

  const latest = data?.latest ?? null

  return (
    <Tile label={t('marketPulse.fearGreed')} loading={isLoading}>
      {latest ? (
        <>
          <p className="flex items-baseline gap-1.5">
            <Value>{latest.value}</Value>
            <Caption className="truncate">
              {t(
                classificationKey(latest.valueClassification),
                latest.valueClassification,
              )}
            </Caption>
          </p>
          <Tooltip>
            <TooltipTrigger render={<div className="mt-1.5" />}>
              <TrackBar percent={latest.value} />
            </TooltipTrigger>
            <TooltipContent>{t('marketPulse.fearGreedTooltip')}</TooltipContent>
          </Tooltip>
        </>
      ) : (
        <Tooltip>
          <TooltipTrigger render={<span className="w-fit" />}>
            <Value className="text-muted-foreground">--</Value>
          </TooltipTrigger>
          <TooltipContent>{t('marketPulse.fearGreedMissing')}</TooltipContent>
        </Tooltip>
      )}
    </Tile>
  )
}
