// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the memecoin panes draw while their feed is answering.
 *
 * They drew nothing. `SkeletonStatus` is a screen-reader line and nothing
 * else, and all seven panes rendered it alone: an empty rectangle for as long
 * as the read took, then a full board appearing at once. An empty pane is the
 * shape this board uses for "nothing is minting right now", so a board that
 * was working looked like a board that had failed, and then rebuilt itself
 * under the reader a second later.
 *
 * The rule is the one `pane-skeletons` states and the perps, prediction and
 * NFT boards already follow: a loading pane keeps its own shape. Every ghost
 * here sits inside the REAL element it stands in for — the real `<table>`, the
 * real `<Th>` row, the real `StatLine` and `FlowRow` — so the geometry cannot
 * drift from the pane it is impersonating.
 *
 * **What is already known stays real.** Column headers are furniture, not
 * data, and so are the four flow windows and every stat label. Ghosting them
 * would be inventing a wait for something that is already on screen. Only the
 * figures the feed owns are blocks.
 */
import { useLayoutEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import type { LaunchpadStage } from '@pairlens/shared/instrument-types'

import { Shimmer } from '@/components/panes/pane-skeletons'
import {
  FlowRow,
  STATS_LEAD,
  StatLine,
} from '@/components/memecoins/memecoin-pane-primitives'

/**
 * Where the pane's mask starts taking the ghosts away.
 *
 * Published from here rather than written into `.skeleton-fade`, because it
 * decides two things at once: where the stack dissolves, and how far down the
 * travelling highlight is worth running. Split across two files they drift,
 * and the seam where the sweep stops reappears in the middle of a pane that is
 * still fully opaque.
 */
export const GHOST_FADE_START = 0.42

/**
 * An estimate of a ghost row's height, deliberately low.
 *
 * A real row is 57px and 3px of air, so this under-counts by a few pixels on
 * purpose. Over-filling costs markup the mask has already taken to zero;
 * under-filling puts a hard edge back in the middle of the pane, which is the
 * whole thing being fixed here.
 */
const GHOST_ROW_HEIGHT = 54

/** A pane too short to have been measured yet still draws a stack. */
const MIN_GHOST_ROWS = 10

/** A guard rather than a design. A screen on its side is well under this. */
const MAX_GHOST_ROWS = 72

/**
 * Past this many rows the sweep stops, whatever the mask is doing.
 *
 * The highlight is a compositor layer per element and a column holds five per
 * row, so a full-height board is four columns bidding for them at once. A cap
 * rather than a fraction, because the fraction is what a tall pane grows and
 * the layers are what a tall pane cannot afford.
 */
const MAX_SWEPT_ROWS = 24

/**
 * How far down the stack the sweep runs, as a fraction of it.
 *
 * Halfway INTO the fade rather than at its start. Stopping the highlight
 * exactly where the mask begins puts the seam at nine tenths opacity, which is
 * the seam the mask was supposed to hide; by the middle of the gradient the
 * rows are at half strength and a 9% highlight under that is arithmetic
 * nobody can see.
 */
const GHOST_SWEEP_DEPTH = GHOST_FADE_START + (1 - GHOST_FADE_START) / 2

/**
 * How many ghost rows it takes to fill the pane they are drawn in.
 *
 * The count used to be 24, fixed, chosen against a pane about that tall. On a
 * full-height board it drew a block of placeholders across the top half and
 * stopped, which reads as a column that has finished and found sixteen rows,
 * not one that is still reading. Measuring costs one observer per loading
 * pane and it stops the moment the rows land.
 */
export function useGhostRowCount(
  ref: React.RefObject<HTMLElement | null>,
  active: boolean,
): number {
  const [rows, setRows] = useState(MIN_GHOST_ROWS)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element || !active) return

    const measure = () => {
      const height = element.clientHeight
      // A pane mid-animation measures 0; that is not a short pane, it is one
      // that has not been laid out yet.
      if (height <= 0) return
      const next = Math.min(
        MAX_GHOST_ROWS,
        Math.max(MIN_GHOST_ROWS, Math.ceil(height / GHOST_ROW_HEIGHT)),
      )
      setRows((prev) => (prev === next ? prev : next))
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, active])

  return rows
}

/**
 * Widths that keep a column of ghosts from reading as a bar chart.
 *
 * Tickers are ragged (`gg`, `MEMECULTURE`, `币安人生`), so a stack of identical
 * blocks is the one thing the real column never looks like. Fixed cycle rather
 * than random: a skeleton that reshuffles on every render is a second
 * animation competing with the sweep.
 */
const NAME_WIDTHS = ['46%', '68%', '32%', '58%', '74%', '40%', '62%', '52%']

/** Same idea for market caps, which run from `$100` to `$14.19B`. */
const MCAP_WIDTHS = ['w-10', 'w-12', 'w-8', 'w-14', 'w-11', 'w-12', 'w-9']

/** The rows of a launchpad column, waiting, in the real row's own grid. */
export function LaunchpadGhostRows({
  stage,
  rows = MIN_GHOST_ROWS,
  stacked = false,
}: {
  stage: LaunchpadStage
  /** What `useGhostRowCount` measured for this pane. */
  rows?: number
  /** The narrow shape: the figures under the name, as the real rows draw. */
  stacked?: boolean
}) {
  const swept = Math.min(MAX_SWEPT_ROWS, Math.ceil(rows * GHOST_SWEEP_DEPTH))
  return (
    <>
      {Array.from({ length: rows }, (_, row) => {
        const ghost = { delayIndex: row, still: row >= swept }
        const figures = (
          <>
            <Shimmer
              className={cn('h-3', MCAP_WIDTHS[row % MCAP_WIDTHS.length])}
              {...ghost}
            />
            <Shimmer
              className={cn('h-2', stage === 'legendary' ? 'w-10' : 'w-20')}
              {...ghost}
            />
          </>
        )
        return (
          <li
            className={cn(
              'mb-[3px] grid items-center gap-x-2.5',
              stage === 'graduating' && 'px-1.5',
              stacked
                ? 'grid-cols-[44px_minmax(0,1fr)_38px] py-1.5'
                : 'h-[57px] grid-cols-[44px_minmax(0,1fr)_auto_38px]',
            )}
            key={row}
          >
            <Shimmer className="size-11 rounded-[11px]" {...ghost} />
            <span className="min-w-0">
              <span className="flex h-[19px] items-center">
                <Shimmer
                  className="h-3"
                  style={{ width: NAME_WIDTHS[row % NAME_WIDTHS.length] }}
                  {...ghost}
                />
              </span>
              <span className="mt-0.5 flex h-4 items-center">
                <Shimmer
                  className="h-2"
                  style={{
                    width: NAME_WIDTHS[(row + 3) % NAME_WIDTHS.length],
                  }}
                  {...ghost}
                />
              </span>
            </span>
            {!stacked && (
              <span className="flex flex-col items-end gap-2">{figures}</span>
            )}
            <Shimmer className="size-[38px] rounded-[11px]" {...ghost} />
            {stacked && (
              <span className="col-span-2 col-start-2 mt-1.5 flex h-4 items-center justify-between">
                {figures}
              </span>
            )}
          </li>
        )
      })}
    </>
  )
}

/** The three blocks of the largest coins, waiting. */
export function LegendaryTopGhost() {
  return (
    <>
      <Shimmer className="h-[clamp(196px,77cqw,260px)] rounded-[16px]" />
      <div className="mt-2 mb-[9px] grid grid-cols-2 gap-2">
        <Shimmer className="h-[131px] rounded-board" delayIndex={1} />
        <Shimmer className="h-[131px] rounded-board" delayIndex={2} />
      </div>
    </>
  )
}

/**
 * A list of figures, waiting: the real labels with the values taken out.
 *
 * The labels are ours, not the feed's, so they are drawn rather than ghosted.
 * Half of what a reader wants from Token Stats is which figures it carries,
 * and that half is answerable immediately.
 */
export function StatLinesSkeleton({
  labels,
  valueWidths,
}: {
  labels: ReadonlyArray<string>
  /** One width class per line. A liquidity figure is not a holder count. */
  valueWidths: ReadonlyArray<string>
}) {
  return (
    <div className="min-h-0 flex-1">
      {labels.map((label, row) => (
        <StatLine key={label} label={label}>
          <Shimmer
            className={cn('h-2.5', valueWidths[row % valueWidths.length])}
            delayIndex={row}
          />
        </StatLine>
      ))}
    </div>
  )
}

/** Token Stats, waiting: the number that leads, then its lines. */
export function TokenStatsSkeleton({
  labels,
  valueWidths,
}: {
  labels: ReadonlyArray<string>
  valueWidths: ReadonlyArray<string>
}) {
  return (
    <>
      <Shimmer className={cn(STATS_LEAD, 'w-3/5 rounded-lg')} delayIndex={0} />
      <Shimmer className="mt-2 mb-3 h-3 w-20" delayIndex={1} />
      <StatLinesSkeleton labels={labels} valueWidths={valueWidths} />
    </>
  )
}

/**
 * The flow table, waiting.
 *
 * All four windows are drawn with their real labels, because 5m/1h/6h/24h is
 * the pane's structure rather than its data. A token with no trades in a
 * window drops that row when the answer lands, which is a row leaving rather
 * than the table rebuilding.
 */
export function FlowTableSkeleton({
  windowLabels,
}: {
  windowLabels: ReadonlyArray<string>
}) {
  return (
    <>
      {windowLabels.map((label, row) => (
        <FlowRow
          key={label}
          label={label}
          change={<Shimmer className="ml-auto h-2.5 w-9" delayIndex={row} />}
          volume={<Shimmer className="ml-auto h-2.5 w-12" delayIndex={row} />}
          buys={<Shimmer className="ml-auto h-2.5 w-5" delayIndex={row} />}
          bar={<Shimmer className="h-[5px] w-full" delayIndex={row} />}
          sells={<Shimmer className="h-2.5 w-5" delayIndex={row} />}
        />
      ))}
    </>
  )
}

/**
 * The line under a skeleton that says why it is still a skeleton, once the
 * wait has earned it.
 *
 * Same component and same argument as the DEX board's `PacedNote`, which this
 * deliberately mirrors rather than imports: everything behind these panes is a
 * keyless public API on a paced queue (CoinGecko's free tier is six requests a
 * minute, and the Legendary column is funded entirely out of it), so a cold
 * board is genuinely a few seconds of work rather than a stall. A reader who
 * is not told that reloads, which throws the paced queue away and starts it
 * again from cold.
 *
 * Reserved height, so the pane does not jump when the line appears four
 * seconds in.
 */
export function MemecoinPacedNote({ show }: { show: boolean }) {
  const { t } = useTranslation()
  return (
    <p
      className={cn(
        'shrink-0 pt-1.5 text-center text-[11px] leading-relaxed text-muted-foreground transition-opacity duration-500',
        show ? 'opacity-100' : 'opacity-0',
      )}
    >
      {t('memecoins.pacedNote')}
    </p>
  )
}
