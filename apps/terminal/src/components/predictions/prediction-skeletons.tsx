// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the prediction Discovery board draws while the venues are answering.
 *
 * The board used to answer with prose. Three of its four panes centred an icon
 * over "Reading the board" until the first venue replied, which is the same
 * shape a pane uses to say "there is nothing here" — so a board that was
 * working looked like a board that had failed, and then rebuilt itself under
 * the reader the moment the events landed. The rail was worse: it drew a real
 * "Trending 0" row, which is not a placeholder but a wrong number.
 *
 * These follow the perps boards' rule (`futures/funding-skeletons`): a loading
 * pane keeps its own shape. Every skeleton here is the real layout with the
 * unknowns taken out, at the real row height and the real column widths, so
 * the swap is data appearing rather than a pane redrawing.
 *
 * What is already known stays real, and that is most of the effect. The venue
 * block on the rail comes from the installed connectors, the search box and
 * the sort chips are furniture, and a venue that cannot answer at all says so
 * above the ghosts rather than behind them.
 */
import { Shimmer } from '@/components/panes/pane-skeletons'

/** Category rows the rail ghosts before it knows how many there will be. */
const GHOST_CATEGORIES = 8

/** Cards the board ghosts: four rows of two. */
const GHOST_CARDS = 8

/** Rows the two reading rails ghost. Roughly a tall pane's worth. */
const GHOST_RAIL_ROWS = 7

/**
 * Widths that keep a column of ghosts from reading as a bar chart.
 *
 * Category names and event questions are ragged, so a stack of identical
 * blocks is the one thing the real pane never looks like. The cycle is fixed
 * rather than random: a skeleton that reshuffles on every render is a second
 * animation competing with the sweep.
 */
const LABEL_WIDTHS = ['72%', '54%', '84%', '61%', '76%', '48%', '68%', '58%']

/**
 * The category rail, mid-flight.
 *
 * The rows are the real ones with the name and the count taken out.
 * The Trending row above them is drawn by the pane itself and stays real: it
 * is the selected filter, it is clickable now, and only its count is unknown.
 */
export function CategoryRailSkeleton({
  rows = GHOST_CATEGORIES,
}: {
  rows?: number
}) {
  return (
    <>
      {Array.from({ length: rows }, (_, index) => (
        <div className="flex h-[34px] items-center gap-2.5 px-2.5" key={index}>
          <Shimmer className="size-[17px] shrink-0" delayIndex={index} />
          <span className="flex-1">
            <Shimmer
              className="h-3"
              delayIndex={index}
              style={{ width: LABEL_WIDTHS[index % LABEL_WIDTHS.length] }}
            />
          </span>
          <Shimmer className="h-2.5 w-4 shrink-0" delayIndex={index} />
        </div>
      ))}
    </>
  )
}

/** The three answers of a ghost card, as shares of the row. */
const GHOST_ANSWERS = ['44%', '14%', '5%']

/**
 * The event board, mid-flight: the real card, in the board's own columns, with
 * the picture, the question, the month and the answers taken out.
 */
export function EventBoardSkeleton({
  cards = GHOST_CARDS,
  columns,
}: {
  cards?: number
  columns: number
}) {
  return (
    <div
      className="grid gap-2.5"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: cards }, (_, index) => (
        <div
          className="flex flex-col rounded-board bg-well px-4 pt-[15px] pb-3"
          key={index}
        >
          <div className="flex items-start gap-3">
            <Shimmer
              className="size-12 shrink-0 rounded-chip"
              delayIndex={index}
            />
            <div className="min-w-0 flex-1 space-y-2 pt-1">
              <Shimmer
                className="h-4"
                delayIndex={index}
                style={{ width: LABEL_WIDTHS[index % LABEL_WIDTHS.length] }}
              />
              <Shimmer className="h-2.5 w-2/5" delayIndex={index} />
            </div>
          </div>
          <Shimmer className="my-5 h-4" delayIndex={index} />
          <div className="grid gap-1">
            {GHOST_ANSWERS.map((width) => (
              <div className="flex h-[34px] items-center gap-2" key={width}>
                <Shimmer
                  className="h-full rounded-[9px]"
                  delayIndex={index}
                  style={{ width }}
                />
                <Shimmer className="ml-auto h-4 w-12" delayIndex={index} />
              </div>
            ))}
          </div>
          <div className="flex justify-between pt-3 pb-1">
            <Shimmer className="h-2.5 w-20" delayIndex={index} />
            <Shimmer className="h-2.5 w-28" delayIndex={index} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Odds Movers, mid-flight. The track is furniture, so it is already there. */
export function OddsMoversSkeleton({
  rows = GHOST_RAIL_ROWS,
}: {
  rows?: number
}) {
  return (
    <div className="divide-y divide-(--pane-rule)">
      {Array.from({ length: rows }, (_, index) => (
        <div className="py-2.5" key={index}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 space-y-1.5">
              <Shimmer className="h-3" delayIndex={index} />
              <Shimmer
                className="h-3"
                delayIndex={index}
                style={{ width: LABEL_WIDTHS[index % LABEL_WIDTHS.length] }}
              />
            </div>
            <Shimmer className="h-3 w-14 shrink-0" delayIndex={index} />
          </div>
          <div className="mt-2.5 h-1.5 rounded-full bg-raised" />
        </div>
      ))}
    </div>
  )
}

/** Resolving Soon, mid-flight. */
export function ResolvingSoonSkeleton({
  rows = GHOST_RAIL_ROWS,
}: {
  rows?: number
}) {
  return (
    <div className="divide-y divide-(--pane-rule)">
      {Array.from({ length: rows }, (_, index) => (
        <div className="flex items-start gap-3 py-2.5" key={index}>
          <div className="min-w-0 flex-1 space-y-1.5">
            <Shimmer className="h-3" delayIndex={index} />
            <Shimmer
              className="h-2.5"
              delayIndex={index}
              style={{ width: LABEL_WIDTHS[index % LABEL_WIDTHS.length] }}
            />
          </div>
          <Shimmer className="h-3 w-10 shrink-0" delayIndex={index} />
        </div>
      ))}
    </div>
  )
}
