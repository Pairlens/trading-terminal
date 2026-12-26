// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the perps boards draw while the venues are still answering.
 *
 * The rule these follow: a loading pane keeps its own shape. Every skeleton
 * here is the real layout with the numbers taken out, at the real row height
 * and the real column widths, so the moment data lands nothing moves. A line
 * of prose saying "reading funding rates" does the opposite — it tells the
 * reader to wait, tells them nothing about what for, and then reflows the pane
 * out from under them when the answer arrives.
 *
 * Two things are real even before a venue answers, and using them is most of
 * the effect. The VENUE COLUMNS are known from the installed connectors, so
 * the board can name the exchanges it is waiting on. The ASSET COLUMN comes
 * from the top-coins ranking, which lands well before any exchange sweep, so
 * the rows carry the logo and ticker a reader is looking for while the rates
 * fill in beside them. What shimmers is only what is genuinely unknown.
 */
import { useMemo } from 'react'

import { AssetMark } from './funding-scanner'
import type { TopCoin } from '@pairlens/shared/instrument-types'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'

/**
 * The shimmer block and its screen-reader line live in
 * `components/panes/pane-skeletons` now that the prediction boards draw them
 * too. Re-exported here because every futures pane imports them from this
 * module and the definition moving is not a reason to touch four panes.
 */
export { Shimmer, SkeletonStatus }

/** Rows a skeleton draws before it knows how many there will be. */
export const GHOST_ROWS = 12

/**
 * Rows deep into a scroller that keep the sweep.
 *
 * Roughly a tall pane's worth. Past it the placeholder is still drawn, just
 * not animated.
 */
export const SWEPT_ROWS = 16

/** Nobody lists a perpetual on the dollar. */
const DOLLAR = /^(USD|DAI$|FDUSD$|PYUSD$)/i

/**
 * The assets a skeleton row is labelled with.
 *
 * Real symbols, in ranking order, because they are the ones the venues are
 * about to answer for: the ghost board and the real board start with the same
 * dozen tickers, so the swap is the rates appearing rather than the pane
 * redrawing. An empty ranking degrades to unlabelled rows rather than to
 * invented tickers.
 */
export function useGhostBases(
  topCoins: Map<string, TopCoin>,
  count = GHOST_ROWS,
): Array<string | null> {
  return useMemo(() => {
    const ranked = [...topCoins.values()]
      .filter((coin) => !DOLLAR.test(coin.symbol))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, count)
    if (ranked.length === 0) return Array.from({ length: count }, () => null)
    return ranked.map((coin) => coin.symbol.toUpperCase())
  }, [topCoins, count])
}

/**
 * The asset cell of a skeleton row: the real mark and ticker when the ranking
 * is in, a shimmering disc and pill when it is not.
 */
export function GhostAsset({
  base,
  logoUrl,
  index,
}: {
  base: string | null
  logoUrl?: string | null
  index: number
}) {
  if (!base) {
    return (
      <div className="flex h-[31px] min-w-0 items-center gap-2">
        <Shimmer className="size-5 shrink-0 rounded-full" delayIndex={index} />
        <Shimmer className="h-3 w-12" delayIndex={index} />
      </div>
    )
  }
  return (
    <div className="flex h-[31px] min-w-0 items-center gap-2 @min-[700px]/pane:gap-[9px]">
      <AssetMark
        base={base}
        className="@min-[700px]/pane:size-[22px]"
        logoUrl={logoUrl ?? null}
      />
      <span className="truncate font-display text-[13px] font-semibold tracking-[-0.02em] text-muted-foreground @min-[700px]/pane:text-sm">
        {base}
      </span>
    </div>
  )
}

/** A basis row and its list, shared by the pane and its skeleton. */
export const BASIS_GRID =
  'grid gap-x-8 @min-[620px]/pane:grid-cols-2 @min-[960px]/pane:grid-cols-3'
export const BASIS_ROW =
  '-mx-2 grid grid-cols-[52px_minmax(0,1fr)_78px] items-center gap-x-2.5 gap-y-1 rounded-chip px-2 pt-[5px] pb-1.5 text-left'

/** An open interest row, shared by the pane and its skeleton. */
export const OI_ROW =
  '-mx-2 grid h-7 w-[calc(100%+16px)] grid-cols-[minmax(48px,auto)_minmax(0,1fr)_58px_54px] items-center gap-2.5 rounded-pick px-2 text-left'

/**
 * Basis Monitor, mid-flight: the names are real, the bar and the three numbers
 * are not known yet.
 */
export function BasisMonitorSkeleton({
  rows = 10,
  bases,
}: {
  rows?: number
  bases: Array<string | null>
}) {
  return (
    <div className={BASIS_GRID}>
      {Array.from({ length: rows }, (_, index) => (
        <div className={BASIS_ROW} key={index}>
          <span className="truncate font-display text-[13.5px] leading-none font-semibold tracking-[-0.02em] text-muted-foreground">
            {bases[index] ?? <Shimmer className="h-3 w-9" delayIndex={index} />}
          </span>
          <Shimmer className="h-3 w-full rounded" delayIndex={index} />
          <Shimmer className="ml-auto h-3 w-14" delayIndex={index} />
          <span className="col-span-3 flex justify-between">
            <Shimmer className="h-[11px] w-20" delayIndex={index} />
            <Shimmer className="h-[11px] w-20" delayIndex={index} />
          </span>
        </div>
      ))}
    </div>
  )
}

/**
 * OI leaders, mid-flight.
 *
 * The rows are ranked by size, so the skeleton bars step down: a column of
 * equal bars would promise a flat board and then rearrange itself. The step is
 * cosmetic and says only "these are sorted", which they will be.
 */
export function OpenInterestSkeleton({
  rows = 5,
  bases,
}: {
  rows?: number
  bases: Array<string | null>
}) {
  return (
    <div>
      {Array.from({ length: rows }, (_, index) => (
        <div className={OI_ROW} key={index}>
          <span className="truncate font-display text-[13.5px] font-semibold tracking-[-0.02em] text-muted-foreground">
            {bases[index] ?? (
              <Shimmer className="h-3 w-10" delayIndex={index} />
            )}
          </span>
          <Shimmer
            className="h-3.5 rounded-[3px]"
            delayIndex={index}
            style={{ width: `${100 - index * 14}%` }}
          />
          <Shimmer className="ml-auto h-3 w-12" delayIndex={index} />
          <Shimmer className="ml-auto h-3 w-10" delayIndex={index} />
        </div>
      ))}
    </div>
  )
}

/**
 * Funding Extremes, mid-flight: the name line, the 30-day track and the line
 * under it, at the height the real row takes. The marker is left off the
 * track: where it sits is the one thing this pane is about.
 */
export function FundingExtremesSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div>
      {Array.from({ length: rows }, (_, index) => (
        <div className="pt-[9px] pb-2.5" key={index}>
          <div className="flex items-center justify-between">
            <Shimmer className="h-[17px] w-32" delayIndex={index} />
            <Shimmer className="h-3.5 w-16" delayIndex={index} />
          </div>
          <Shimmer
            className="mt-[11px] mb-[7px] h-1.5 w-full rounded-[3px]"
            delayIndex={index}
          />
          <div className="flex justify-between">
            <Shimmer className="h-3 w-36" delayIndex={index} />
            <Shimmer className="h-3 w-24" delayIndex={index} />
          </div>
        </div>
      ))}
    </div>
  )
}
