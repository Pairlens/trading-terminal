// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Open Interest — how much money is actually in each contract, and which way it
 * moved today.
 *
 * Deliberately NOT a cross-venue sum. Pairlens sees the venues the user
 * connected, so adding them up would publish a total that is one exchange's
 * worth on a fresh install and three on a full one, under the same label. Each
 * row names the venue it measured, which is a number the reader can check.
 *
 * The list is bounded because open interest is bounded: Binance answers ONE
 * symbol per REST call, and the 24h change is a second call on top. Six rows is
 * the board's own visible depth.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BarChart3 } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'

import {
  NullGlyph,
  answeringVenues,
  perpVenueName,
  signedPercent,
  useFundingScanner,
  useInterestReadings,
  useOpenContract,
} from './funding-scanner'
import {
  OI_ROW,
  OpenInterestSkeleton,
  SkeletonStatus,
  useGhostBases,
} from './funding-skeletons'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { fundingHistoryKey } from '@/hooks/use-funding-rates'
import { formatCompactUsd } from '@/lib/format-price'
import { primaryCell } from '@/lib/futures/funding-rows'

/** Assets asked about. Every extra one is a REST call per venue, twice. */
const ROW_LIMIT = 6

export function OpenInterestPane() {
  const { t } = useTranslation()
  const { venues, results, rows, topCoins, isPending, isSettling } =
    useFundingScanner()
  const openContract = useOpenContract()
  const ghostBases = useGhostBases(topCoins, ROW_LIMIT)

  // One venue per asset: the OI question is asked of whichever venue is already
  // quoting the contract on this board, so the call count stays at one per row
  // instead of one per row per venue.
  const targets = useMemo(() => {
    const order = answeringVenues(results).map((r) => r.market)
    const out: Array<{
      base: string
      market: string
      venueLabel: string
      pair: string
      mark?: number
    }> = []
    for (const row of rows) {
      const cell = primaryCell(row, order)
      if (!cell) continue
      out.push({
        base: row.base,
        market: cell.market,
        venueLabel: perpVenueName(cell.venueLabel),
        pair: cell.pair,
        ...(cell.markPrice !== undefined ? { mark: cell.markPrice } : {}),
      })
      if (out.length >= ROW_LIMIT) break
    }
    return out
  }, [rows, results])

  const {
    readings,
    silent,
    isPending: interestPending,
  } = useInterestReadings(venues, targets, true)

  const oiRows = useMemo(
    () =>
      targets
        .flatMap((target) => {
          const reading = readings.get(
            fundingHistoryKey(target.market, target.pair),
          )
          return reading ? [{ ...target, ...reading }] : []
        })
        .sort((a, b) => b.value - a.value),
    [targets, readings],
  )

  // Two fetches deep: the funding sweep names the contracts, then open
  // interest is asked about them one venue at a time. The pane is loading
  // until BOTH are in, which is why a bare `isPending` used to flash the
  // empty state in the gap between them.
  const loading =
    oiRows.length === 0 && (isPending || isSettling || interestPending)

  if (oiRows.length === 0 && silent.length === 0 && !loading) {
    return (
      <PaneEmpty
        body={t('openInterest.emptyBody')}
        icon={BarChart3}
        title={t('openInterest.emptyTitle')}
      />
    )
  }

  const max = Math.max(...oiRows.map((r) => r.value), 1)
  // One venue answering is said once, in the header. The name goes on the rows
  // the moment they mix.
  const markets = new Set(oiRows.map((row) => row.market))
  const mixed = markets.size > 1
  // OKX keeps its series behind an address a browser may not read, so with it
  // alone there is no change to show, and a column of dashes says less than none.
  const changes = loading || oiRows.some((row) => row.change24h !== null)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {!changes
          ? mixed
            ? null
            : oiRows[0]?.venueLabel
          : markets.size === 1
            ? t('openInterest.changeOn', { venue: oiRows[0].venueLabel })
            : t('openInterest.changeLabel')}
      </PaneHeaderMetric>

      <div
        aria-busy={loading || undefined}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {loading && (
          <>
            <SkeletonStatus label={t('funding.loading')} />
            <OpenInterestSkeleton bases={ghostBases} rows={ROW_LIMIT} />
          </>
        )}

        {oiRows.map((row) => (
          <button
            className={cn(
              OI_ROW,
              !changes && 'grid-cols-[minmax(48px,auto)_minmax(0,1fr)_58px]',
              'cursor-pointer outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
            )}
            key={fundingHistoryKey(row.market, row.pair)}
            onClick={() => openContract(row.market, row.pair)}
            type="button"
          >
            <span className="min-w-0 truncate font-display text-[13.5px] font-semibold tracking-[-0.02em]">
              {row.base}
              {mixed && (
                <span className="ml-1.5 font-sans text-[11.5px] font-normal tracking-normal text-muted-foreground">
                  {row.venueLabel}
                </span>
              )}
            </span>
            <span aria-hidden className="block">
              <span
                className="fill-grow block h-3.5 min-w-1 rounded-[3px] bg-field-orange"
                style={{ width: `${((row.value / max) * 100).toFixed(1)}%` }}
              />
            </span>
            <span className="text-right font-mono text-[12.5px] font-medium tabular-nums">
              {formatCompactUsd(row.value)}
            </span>
            {changes && (
              <span
                className={cn(
                  'text-right font-mono text-[12.5px] font-medium tabular-nums',
                  row.change24h !== null &&
                    (row.change24h >= 0 ? 'text-up' : 'text-down'),
                )}
              >
                {row.change24h === null ? (
                  <NullGlyph />
                ) : (
                  signedPercent(row.change24h)
                )}
              </span>
            )}
          </button>
        ))}

        {silent.map((venue) => (
          <p
            className="pt-2 text-xs leading-snug text-muted-foreground"
            key={`silent:${venue.market}`}
          >
            {venue.label} {t('openInterest.notPublished')}
          </p>
        ))}
      </div>
    </div>
  )
}
