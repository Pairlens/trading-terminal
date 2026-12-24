// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Basis Monitor — the perp against the spot it tracks.
 *
 * Both legs come out of the funding payload the matrix above already fetched:
 * the mark IS the perp price the venue funds against, and the index IS its
 * reference spot. Reading them from anywhere else would introduce a second
 * source of truth that disagreed with the funding column beside it.
 *
 * One row per asset, quoted by ONE venue: a basis is a property of a contract
 * against its own index, so averaging across venues would produce a number no
 * venue publishes. The venue picked is the first in the connected order that
 * serves both legs, because a venue with no index has no basis to show at all.
 *
 * The pane prints the gap in bps and nothing else. It used to carry the same
 * gap annualised to the next stamp, which is arithmetically true and reads as
 * broken: a 4 bps discount eight hours out prints as -196% a year, because the
 * extrapolation assumes a spread that closes at every settlement instead
 * compounds. The carry a trader can actually collect is the funding matrix
 * above, which is measured rather than extrapolated.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Scale } from 'lucide-react'

import {
  NullGlyph,
  VenuesSilent,
  answeringVenues,
  perpVenueName,
  useFundingScanner,
  useOpenContract,
} from './funding-scanner'
import {
  BASIS_GRID,
  BASIS_ROW,
  BasisMonitorSkeleton,
  SkeletonStatus,
  useGhostBases,
} from './funding-skeletons'
import type { FundingCell } from '@/lib/futures/funding-rows'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { formatChartPrice } from '@/lib/format-price'
import { basisAxis, basisBps } from '@/lib/futures/funding-math'
import { primaryCell } from '@/lib/futures/funding-rows'

/** Assets on the board. The pane is a glance, not a screener. */
const ROW_LIMIT = 12

type BasisRow = {
  base: string
  cell: FundingCell
  bps: number | null
}

export function BasisMonitorPane() {
  const { t } = useTranslation()
  const { results, rows, topCoins, isPending, isSettling, errors } =
    useFundingScanner()
  const openContract = useOpenContract()
  const ghostBases = useGhostBases(topCoins, ROW_LIMIT)

  const order = useMemo(
    () => answeringVenues(results).map((r) => r.market),
    [results],
  )

  const basisRows = useMemo((): Array<BasisRow> => {
    const out: Array<BasisRow> = []
    for (const row of rows) {
      const cell = primaryCell(row, order)
      if (!cell) continue
      out.push({
        base: row.base,
        cell,
        bps: basisBps(cell.markPrice, cell.indexPrice),
      })
      if (out.length >= ROW_LIMIT) break
    }
    return out
  }, [rows, order])

  // Rows come out of the same sweep the matrix reads, so "none yet" and "none
  // at all" are a venue apart. Only the second one is an empty state; the
  // first is this pane with its numbers still out.
  const loading = basisRows.length === 0 && (isPending || isSettling)

  // One axis for the whole pane: bars are only worth comparing on one scale.
  const axis = useMemo(
    () => basisAxis(basisRows.map((row) => row.bps)),
    [basisRows],
  )
  const venueNames = new Set(
    basisRows.map((row) => perpVenueName(row.cell.venueLabel)),
  )

  if (basisRows.length === 0 && !loading) {
    if (rows.length === 0 && errors.length > 0) {
      return <VenuesSilent venues={errors} />
    }
    return (
      <PaneEmpty
        body={t('basisMonitor.emptyBody')}
        icon={Scale}
        title={t('basisMonitor.emptyTitle')}
      />
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {venueNames.size === 1
          ? t('basisMonitor.againstOn', { venue: [...venueNames][0] })
          : t('basisMonitor.against')}
      </PaneHeaderMetric>

      <div
        aria-busy={loading || undefined}
        className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2"
      >
        {loading ? (
          <>
            <SkeletonStatus label={t('funding.loading')} />
            <BasisMonitorSkeleton bases={ghostBases} rows={ROW_LIMIT} />
          </>
        ) : (
          <div className={BASIS_GRID}>
            {basisRows.map((row) => (
              <BasisRowView
                axis={axis}
                key={row.base}
                onOpen={openContract}
                row={row}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function BasisRowView({
  row,
  axis,
  onOpen,
}: {
  row: BasisRow
  axis: { zero: number; perBps: number }
  onOpen: (market: string, pair: string) => void
}) {
  const { t } = useTranslation()
  const { cell, bps } = row

  return (
    <button
      className={`${BASIS_ROW} cursor-pointer outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`}
      onClick={() => onOpen(cell.market, cell.pair)}
      type="button"
      title={t('basisMonitor.rowHint', {
        pair: cell.pair,
        venue: cell.venueLabel,
      })}
    >
      <span className="truncate font-display text-[13.5px] leading-none font-semibold tracking-[-0.02em]">
        {row.base}
      </span>
      {/* A premium grows right from the zero line and a discount left, so the
          side says the sign before the number does. */}
      <span aria-hidden className="relative block h-3">
        {bps !== null && (
          <span
            className={
              bps >= 0
                ? 'fill-grow absolute inset-y-0 min-w-[3px] rounded bg-field-orange'
                : 'fill-grow absolute inset-y-0 min-w-[3px] rounded bg-foreground/35'
            }
            style={{
              width: `${(Math.abs(bps) * axis.perBps).toFixed(1)}%`,
              ...(bps >= 0
                ? { left: `${axis.zero}%` }
                : { right: `${100 - axis.zero}%` }),
            }}
          />
        )}
      </span>
      <span className="text-right font-mono text-[12.5px] leading-none font-medium tabular-nums">
        {bps === null ? (
          <NullGlyph />
        ) : (
          t('basisMonitor.bps', {
            value: `${bps > 0 ? '+' : ''}${bps.toFixed(1)}`,
          })
        )}
      </span>
      <span className="col-span-3 flex justify-between gap-3 text-[11.5px] leading-none text-muted-foreground tabular-nums">
        <span>
          {cell.indexPrice != null
            ? t('basisMonitor.spot', {
                price: formatChartPrice(cell.indexPrice),
              })
            : t('basisMonitor.spotMissing')}
        </span>
        <span>
          {cell.markPrice != null ? (
            t('basisMonitor.perp', { price: formatChartPrice(cell.markPrice) })
          ) : (
            <NullGlyph />
          )}
        </span>
      </span>
    </button>
  )
}
