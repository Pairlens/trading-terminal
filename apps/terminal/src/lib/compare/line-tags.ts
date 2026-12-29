// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Where the name of a compared line goes, at the end of it. */
import { firstAtOrAfter } from './compare-moves'
import type { TimeSpan } from './compare-moves'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'

/** What the chart leaves free above and below a line on a scale of its own. */
const AIR = 0.05

/**
 * How high a price is on a scale of its own, which fills the chart from its
 * lowest low to its highest high in view.
 */
export function ownScaleY(
  bars: ReadonlyArray<ChartBar>,
  span: TimeSpan,
  price: number,
  {
    height,
    inverted,
    logarithmic,
  }: { height: number; inverted: boolean; logarithmic: boolean },
): number {
  let low = Infinity
  let high = -Infinity
  const end = firstAtOrAfter(bars, span.to + 1)
  for (let i = firstAtOrAfter(bars, span.from); i < end; i++) {
    low = Math.min(low, bars[i].low)
    high = Math.max(high, bars[i].high)
  }
  const on = (value: number) =>
    logarithmic && low > 0 ? Math.log(value) : value
  const spread = on(high) - on(low)
  if (!(spread > 0)) return height / 2
  const share = ((on(price) - on(low)) / spread + AIR) / (1 + 2 * AIR)
  return height * (inverted ? share : 1 - share)
}

/**
 * Moves tags that would lie on each other apart, as little as it takes, and
 * keeps all of them on the chart. In the order they were given.
 */
export function placeTags(
  tops: ReadonlyArray<number>,
  /** From the top of one to the top of the next. */
  step: number,
  height: number,
): Array<number> {
  const order = tops
    .map((top, index) => ({ top: Math.max(0, top), index }))
    .sort((a, b) => a.top - b.top || a.index - b.index)
  for (let i = 1; i < order.length; i++) {
    order[i].top = Math.max(order[i].top, order[i - 1].top + step)
  }
  // What was pushed out at the bottom pushes back.
  let floor = height - step
  for (let i = order.length - 1; i >= 0; i--) {
    order[i].top = Math.max(0, Math.min(order[i].top, floor))
    floor = order[i].top - step
  }
  const placed = new Array<number>(tops.length)
  for (const { top, index } of order) placed[index] = top
  return placed
}
