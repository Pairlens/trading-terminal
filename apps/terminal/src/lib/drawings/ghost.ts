// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a tool would leave on the candles that are on screen, for whoever only
 * points at it. It is laid over real highs and lows, so it reads as an example
 * and not as a picture of one.
 */
import { createDrawing } from '@pairlens/fast-financial-charts/drawings'

import { BY_HAND, OPEN_ENDED } from './tools'
import type { DrawingTool } from './tools'
import type {
  DrawingObject,
  DrawingPoint,
} from '@pairlens/fast-financial-charts/types'

type Bar = { ts: number; high: number; low: number; close: number }

/** The part of the window it lies in. The tray covers the left of it. */
const FROM = 0.34
const TO = 0.8

/** Fewer candles than this have no highs and lows to speak of. */
const FEWEST_BARS = 12

const OPEN_POINTS = 6
const HAND_POINTS = 28

/** These go from a level to the one the trade is about, so the way matters. */
const WAY: Partial<Record<string, 'up' | 'down'>> = {
  'long-position': 'up',
  'short-position': 'down',
}

/** One side runs along two lows, the third point says how far the other is. */
const PARALLEL = new Set(['channel', 'fib-channel', 'rotated-rectangle'])

const highOf = (bars: ReadonlyArray<Bar>): DrawingPoint => {
  const bar = bars.reduce((best, one) => (one.high > best.high ? one : best))
  return { ts: bar.ts, price: bar.high }
}

const lowOf = (bars: ReadonlyArray<Bar>): DrawingPoint => {
  const bar = bars.reduce((best, one) => (one.low < best.low ? one : best))
  return { ts: bar.ts, price: bar.low }
}

/** The window in as many parts, a low and a high by turns. */
const swings = (
  bars: ReadonlyArray<Bar>,
  count: number,
  isUp: boolean,
): Array<DrawingPoint> =>
  Array.from({ length: count }, (_, index) => {
    const part = bars.slice(
      Math.floor((index * bars.length) / count),
      Math.floor(((index + 1) * bars.length) / count),
    )
    return (index % 2 === 0) === isUp ? lowOf(part) : highOf(part)
  })

/** A stroke that a hand would make, along the middle of the candles. */
const stroke = (bars: ReadonlyArray<Bar>): Array<DrawingPoint> => {
  const top = highOf(bars).price
  const bottom = lowOf(bars).price
  return Array.from({ length: HAND_POINTS }, (_, index) => {
    const share = index / (HAND_POINTS - 1)
    const bar = bars[Math.round(share * (bars.length - 1))]
    const wave = 0.5 + 0.16 * Math.sin(share * 9) + 0.12 * (share - 0.5)
    return { ts: bar.ts, price: bottom + (top - bottom) * wave }
  })
}

const pointsFor = (
  { key, points }: DrawingTool,
  bars: ReadonlyArray<Bar>,
): Array<DrawingPoint> => {
  if (points === BY_HAND) return stroke(bars)
  if (points === 1) return [highOf(bars)]
  if (PARALLEL.has(key)) {
    const [first, middle, last] = [0, 1, 2].map((part) =>
      bars.slice(
        Math.floor((part * bars.length) / 3),
        Math.floor(((part + 1) * bars.length) / 3),
      ),
    )
    return [lowOf(first), lowOf(last), highOf(middle)]
  }
  const isRising = bars[bars.length - 1].close >= bars[0].close
  const way = WAY[key]
  return swings(
    bars,
    points === OPEN_ENDED ? OPEN_POINTS : points,
    way ? way === 'up' : isRising || points > 2,
  )
}

export function ghostOf(
  tool: DrawingTool,
  bars: ReadonlyArray<Bar>,
  window: { startIndex: number; endIndex: number },
  look: Record<string, unknown> = {},
): DrawingObject | null {
  const first = Math.max(0, Math.floor(window.startIndex))
  const last = Math.min(bars.length - 1, Math.ceil(window.endIndex))
  const width = window.endIndex - window.startIndex
  const seen = bars.slice(
    Math.max(first, Math.round(window.startIndex + width * FROM)),
    Math.min(last, Math.round(window.startIndex + width * TO)) + 1,
  )
  if (seen.length < FEWEST_BARS) return null
  return createDrawing(
    tool.tool as Parameters<typeof createDrawing>[0],
    pointsFor(tool, seen),
    { ...tool.meta, ...look },
  )
}
