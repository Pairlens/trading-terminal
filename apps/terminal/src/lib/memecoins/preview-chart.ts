// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The chart of the coin preview, as paths.
 *
 * Not the chart library: this is eighty pixels tall, drawn again for every row
 * the pointer rests on, and nobody zooms into it. Two paths in an SVG that
 * stretches to whatever width it is given.
 */
import type { LaunchpadChart } from '@pairlens/shared/instrument-types'

export const CHART_WIDTH = 300
export const CHART_HEIGHT = 84
const PAD = 4

/** Bars there is room for. */
export const MOST_BARS = 60
/** A chart of three bars is not three walls. */
const FEWEST = 24

/**
 * The scale never closes in further than this share of the price, so that a
 * move of one per cent does not look like a rocket.
 */
const BARS_ROOM = 0.12
const LINE_ROOM = 0.05

export type PreviewBar = readonly [
  open: number,
  high: number,
  low: number,
  close: number,
]

/**
 * The bars from the coin's first to now, sixty at most.
 *
 * The feed has none for a stretch nobody traded in. The price did not move in
 * it either, so it is drawn flat: left out, an hour of silence would join up
 * into a steady climb.
 */
export function fillBars(
  { bars, barMs }: LaunchpadChart,
  now: number,
): Array<PreviewBar> {
  if (bars.length === 0) return []
  const slot = (time: number) => Math.floor(time / barMs)
  const bySlot = new Map(bars.map((bar) => [slot(bar.time), bar]))
  const last = Math.max(slot(now), slot(bars[bars.length - 1].time))
  const from = Math.max(slot(bars[0].time), last - MOST_BARS + 1)
  // What it was worth when the first of the sixty opened.
  let price = bars[0].open
  for (const bar of bars) if (slot(bar.time) < from) price = bar.close
  const out: Array<PreviewBar> = []
  for (let at = from; at <= last; at++) {
    const bar = bySlot.get(at)
    if (bar) {
      out.push([bar.open, bar.high, bar.low, bar.close])
      price = bar.close
    } else {
      out.push([price, price, price, price])
    }
  }
  return out
}

function scale(low: number, high: number, room: number) {
  const middle = (low + high) / 2
  const half = Math.max(high - low, middle * room) / 2 || 1
  const top = middle + half
  return (price: number) =>
    PAD + ((top - price) / (half * 2)) * (CHART_HEIGHT - PAD * 2)
}

const at = (value: number) => value.toFixed(1)

/** Rising bars and falling bars, a path each. */
export function barPaths(bars: ReadonlyArray<PreviewBar>): {
  up: string
  down: string
} {
  const step = CHART_WIDTH / Math.max(FEWEST, bars.length)
  const width = Math.max(2, step * 0.68)
  const y = scale(
    Math.min(...bars.map((bar) => bar[2])),
    Math.max(...bars.map((bar) => bar[1])),
    BARS_ROOM,
  )
  let up = ''
  let down = ''
  bars.forEach(([open, high, low, close], i) => {
    const x = i * step + step / 2
    const top = y(Math.max(open, close))
    const bottom = Math.max(y(Math.min(open, close)), top + 1.2)
    let path = `M${at(x - width / 2)} ${at(top)}h${at(width)}V${at(bottom)}h-${at(width)}z`
    if (high > low) {
      path += `M${at(x - 0.5)} ${at(y(high))}h1V${at(y(low))}h-1z`
    }
    if (close >= open) up += path
    else down += path
  })
  return { up, down }
}

/** The week of a coin that has one: the line, and the ground under it. */
export function linePaths(prices: ReadonlyArray<number>): {
  line: string
  area: string
  rising: boolean
} {
  const y = scale(Math.min(...prices), Math.max(...prices), LINE_ROOM)
  const points = prices.map(
    (price, i) =>
      `${at((i / (prices.length - 1)) * CHART_WIDTH)} ${at(y(price))}`,
  )
  const line = `M${points.join('L')}`
  return {
    line,
    area: `${line}L${CHART_WIDTH} ${CHART_HEIGHT}L0 ${CHART_HEIGHT}z`,
    rising: prices[prices.length - 1] >= prices[0],
  }
}
