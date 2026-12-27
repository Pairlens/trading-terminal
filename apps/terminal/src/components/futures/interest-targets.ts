// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which contracts each panel of the perps board asks the open interest of.
 *
 * The set is part of the request, so `discovery-warmers.tsx` has to arrive at
 * the same one as the panel it is asking for ahead of time.
 */
import { answeringVenues } from './funding-scanner'
import type { InterestTarget } from './funding-scanner'
import type { FundingVenueResult } from '@/hooks/use-funding-rates'
import type {
  FundingCell,
  FundingExtreme,
  FundingRow,
} from '@/lib/futures/funding-rows'
import { primaryCell, rankedExtremes } from '@/lib/futures/funding-rows'

/**
 * Rows the pane asks open interest for, and the rows "Widest spread" is picked
 * from.
 *
 * Most venues answer open interest one contract per call, so the figure is
 * for the part of the board that is read, not for the few hundred contracts
 * below it. The same line keeps the widest spread honest: across the whole
 * universe it is always some contract with a thousand dollars open.
 */
export const LEADING_ROWS = 20

/**
 * Sixteen candidates is the whole cost model of the extremes: one 30-day
 * history and one open-interest read each, both bounded and both paced.
 * Widening it is a REST bill, not a layout change.
 */
const EXTREMES_PER_SIDE = 8

/**
 * Rows the open interest panel asks about, by the room it has. Every extra one
 * is a REST call per venue, twice, so it goes in steps: a drag that adds a pixel
 * is not a reason to ask again.
 */
const INTEREST_ROW_STEPS = [14, 10, 6]
export const LEAST_INTEREST_ROWS = 6

export function interestRowsFor(fitting: number): number {
  return (
    INTEREST_ROW_STEPS.find((step) => step <= fitting) ?? LEAST_INTEREST_ROWS
  )
}

/** The one contract an asset's open interest is asked of. */
export function interestTargetOf(cell: FundingCell): InterestTarget {
  return {
    market: cell.market,
    pair: cell.pair,
    ...(cell.markPrice !== undefined ? { mark: cell.markPrice } : {}),
  }
}

/**
 * Up to `limit` assets by rank, each with the one venue it is already quoted by
 * on this board, so the call count stays at one per row instead of one per row
 * per venue.
 */
export function leadingCells(
  rows: ReadonlyArray<FundingRow>,
  results: Array<FundingVenueResult>,
  limit: number,
): Map<string, FundingCell> {
  const order = answeringVenues(results).map((result) => result.market)
  const cells = new Map<string, FundingCell>()
  for (const row of rows) {
    if (cells.size >= limit) break
    const cell = primaryCell(row, order)
    if (cell) cells.set(row.base, cell)
  }
  return cells
}

/** The most extreme rates on each side, before anything is filtered out. */
export function extremeCandidates(
  rows: Array<FundingRow>,
): Array<FundingExtreme> {
  return rankedExtremes(rows, EXTREMES_PER_SIDE)
}
