// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Funding Extremes — where the crowd is paying the most to stay on, and where
 * it is being paid.
 *
 * One list, not two. The dearest and cheapest carry interleave by how far each
 * one is from flat, because a rail four rows tall spent a third of itself on
 * section headings and, with a single venue connected, put a "shorts paying"
 * heading over one row. Every row says it itself: the words after the name,
 * and orange for the side that pays more often.
 *
 * One entry per CONTRACT PER VENUE rather than per asset. "TAO on Binance" and
 * "TAO on KuCoin" are two different trades, and the gap between them is the
 * trade — collapsing them would hide the leg that pays for the other.
 *
 * **Each rate is ranked against the contract's own 30-day range**, which is the
 * difference between a screener and a rail worth reading. A perp that funds at
 * 40% a year every week of the year is not news; one that has just tripled its
 * usual rate is. `useFundingHistories` fetches a month of settled stamps per
 * candidate (one batched react-query entry, four in flight at a time) and
 * `percentileOf` places the live rate inside it, which the row draws as a
 * marker on a track. A venue that publishes no history has no track, only the
 * rate it is paying now, so a row never claims a range it has not read.
 *
 * The floor under all of it is open interest: without one the rail is a
 * permanent list of contracts with a thousand dollars open, whose funding
 * prints whatever the last trade felt like.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownUp } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'

import {
  VenuesSilent,
  perpVenueName,
  ratePercent,
  rateText,
  signedPercent,
  useFundingScanner,
  useInterestReadings,
  useOpenContract,
} from './funding-scanner'
import { FundingExtremesSkeleton, SkeletonStatus } from './funding-skeletons'
import type { FundingExtreme } from '@/lib/futures/funding-rows'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import { percentileOf } from '@/lib/futures/funding-math'
import { rankedExtremes } from '@/lib/futures/funding-rows'
import {
  fundingHistoryKey,
  useFundingHistories,
} from '@/hooks/use-funding-rates'

/**
 * Contracts taken from each end of the board.
 *
 * Sixteen candidates is the whole cost model of this pane: one 30-day history
 * and one open-interest read each, both bounded and both paced. Widening it is
 * a REST bill, not a layout change.
 */
const PER_SIDE = 8

/**
 * Open interest a contract needs before its funding is worth ranking, in USD.
 *
 * A million is low for a perp and high for dust. Below it the printed rate is
 * usually one account's position arguing with itself, and those contracts used
 * to own this rail permanently because an illiquid perp is exactly where the
 * most extreme rate lives.
 *
 * Contracts whose open interest nobody publishes are NOT filtered: a missing
 * figure is not a small one, and silently hiding a venue's whole universe
 * because it serves no OI would be the worse mistake.
 */
const MIN_OPEN_INTEREST_USD = 1_000_000

export function FundingExtremesPane() {
  const { t } = useTranslation()
  const { venues, rows, isPending, isSettling, errors } = useFundingScanner()
  const openContract = useOpenContract()

  const candidates = useMemo(() => rankedExtremes(rows, PER_SIDE), [rows])

  const contracts = useMemo(
    () =>
      candidates.map(({ cell }) => ({
        market: cell.market,
        pair: cell.pair,
        ...(cell.markPrice !== undefined ? { mark: cell.markPrice } : {}),
      })),
    [candidates],
  )
  // No `history` pass: this read is a floor test, and the 24h change it would
  // buy costs a second call per contract that nothing here renders.
  const { readings } = useInterestReadings(venues, contracts, false)

  // Histories are keyed on the CANDIDATE set, not the filtered one: the
  // open-interest answer lands after the first paint, and rebuilding the batch
  // around it would throw away a month of stamps per contract to refetch them.
  const { data: histories, isPending: ranking } = useFundingHistories(
    venues,
    contracts,
  )

  const percentiles = useMemo(() => {
    const out = new Map<string, number>()
    for (const history of histories ?? []) {
      const pct = percentileOf(
        currentRateOf(candidates, history.market, history.pair),
        history.points.map((point) => point.rate),
      )
      if (pct !== null)
        out.set(fundingHistoryKey(history.market, history.pair), pct)
    }
    return out
  }, [histories, candidates])

  const listed = useMemo(
    () =>
      candidates.filter((entry) => {
        const reading = readings.get(
          fundingHistoryKey(entry.cell.market, entry.cell.pair),
        )
        return !reading || reading.value >= MIN_OPEN_INTEREST_USD
      }),
    [candidates, readings],
  )

  // The rail ranks whatever the sweep produced, so an empty list while venues
  // are still out is a pane mid-fill rather than a pane with nothing to say.
  const loading = listed.length === 0 && (isPending || isSettling)

  if (listed.length === 0 && !loading) {
    if (rows.length === 0 && errors.length > 0) {
      return <VenuesSilent venues={errors} />
    }
    return (
      <PaneEmpty
        body={t('fundingExtremes.emptyBody')}
        icon={ArrowDownUp}
        title={t('fundingExtremes.emptyTitle')}
      />
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        <span title={t('fundingExtremes.subtitle')}>
          {t('fundingExtremes.against')}
        </span>
      </PaneHeaderMetric>

      <div
        aria-busy={loading || undefined}
        className={cn(
          '-mx-2 min-h-0 flex-1 overflow-y-auto px-2',
          !loading && EXTREMES_GRID,
        )}
      >
        {loading && (
          <>
            <SkeletonStatus label={t('funding.loading')} />
            <FundingExtremesSkeleton />
          </>
        )}
        {listed.map((entry) => (
          <ExtremeRow
            entry={entry}
            key={fundingHistoryKey(entry.cell.market, entry.cell.pair)}
            onOpen={openContract}
            percentile={
              percentiles.get(
                fundingHistoryKey(entry.cell.market, entry.cell.pair),
              ) ?? (ranking ? 'pending' : null)
            }
          />
        ))}
      </div>
    </div>
  )
}

/** One list, in as many columns as the pane has room for. */
const EXTREMES_GRID =
  'grid grid-cols-[minmax(0,1fr)] content-start gap-x-8 @min-[620px]/pane:grid-cols-2 @min-[960px]/pane:grid-cols-3'

function ExtremeRow({
  entry,
  percentile,
  onOpen,
}: {
  entry: FundingExtreme
  /** Null when the venue publishes no history to rank against. */
  percentile: number | 'pending' | null
  onOpen: (market: string, pair: string) => void
}) {
  const { t } = useTranslation()
  const { base, cell, annualized } = entry
  // The per-interval rate carries its sign here: it stands on its own at the
  // end of the line, away from the yearly figure that says which way it runs.
  const interval = t('fundingExtremes.perInterval', {
    rate: `${cell.rate > 0 ? '+' : ''}${ratePercent(cell.rate, 3)}`,
    hours: cell.intervalHours,
  })

  return (
    <button
      className="-mx-2 cursor-pointer rounded-chip px-2 pt-[9px] pb-2.5 text-left text-xs text-muted-foreground outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      onClick={() => onOpen(cell.market, cell.pair)}
      type="button"
    >
      <span className="flex items-baseline gap-2">
        <span className="max-w-[60%] shrink-0 truncate font-display text-[17px] leading-[1.1] font-semibold tracking-[-0.03em] text-foreground">
          {base}
        </span>
        <span className="min-w-0 truncate">
          {t('fundingExtremes.where', {
            venue: perpVenueName(cell.venueLabel),
            tone:
              annualized >= 0
                ? t('fundingExtremes.crowdedLong')
                : t('fundingExtremes.shortsPaying'),
          })}
        </span>
        <span
          className={cn(
            'ml-auto shrink-0 font-mono text-sm leading-none font-semibold tabular-nums',
            rateText(annualized),
          )}
        >
          {signedPercent(annualized)}
        </span>
      </span>
      {percentile === null ? (
        <span className="mt-1.5 block truncate">{interval}</span>
      ) : (
        <>
          <span
            aria-hidden
            className="relative mt-[11px] mb-[7px] block h-1.5 rounded-[3px] bg-raised"
          >
            {percentile !== 'pending' && (
              <span
                className="absolute -top-1 h-3.5 w-1.5 -translate-x-1/2 rounded-[3px] bg-foreground transition-[left] duration-500"
                style={{
                  left: `clamp(3px, ${percentile.toFixed(1)}%, calc(100% - 3px))`,
                }}
              />
            )}
          </span>
          <span className="flex justify-between gap-3">
            <span className="truncate">
              {/* The SHARE of the month this rate beats, not an ordinal:
                  "top 1%" survives translation into sixteen languages, "99th"
                  does not. */}
              {percentile === 'pending'
                ? null
                : percentile >= 50
                  ? t('fundingExtremes.rangeTop', {
                      pct: Math.max(Math.round(100 - percentile), 1),
                    })
                  : t('fundingExtremes.rangeBottom', {
                      pct: Math.max(Math.round(percentile), 1),
                    })}
            </span>
            <span className="shrink-0 tabular-nums">{interval}</span>
          </span>
        </>
      )}
    </button>
  )
}

/** The live per-interval rate a history has to be ranked against. */
function currentRateOf(
  candidates: Array<FundingExtreme>,
  market: string,
  pair: string,
): number {
  const hit = candidates.find(
    (entry) => entry.cell.market === market && entry.cell.pair === pair,
  )
  return hit ? hit.cell.rate : Number.NaN
}
