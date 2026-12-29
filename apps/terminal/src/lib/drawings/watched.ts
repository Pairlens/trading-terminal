// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The lines of a drawing that a price can come to, the way an alert keeps them.
 *
 * On the chart a slanted line is straight over candles, and an alert only knows
 * the clock. Where candles are missing the two part, so a line is handed over
 * from the last candle on: from there both go the same way.
 */
import { linePriceAt } from '@pairlens/notification-engine/line-touch'
import { levelsOf, priceOfLevel, reachOf, reachPatch } from './style-of'
import type {
  DrawingObject,
  DrawingPoint,
} from '@pairlens/fast-financial-charts/types'
import type {
  LineTouchData,
  WatchedLine,
} from '@pairlens/notification-engine/line-touch'

export type ChartTime = {
  /** The candles on the chart, oldest first. */
  bars: ReadonlyArray<{ ts: number }>
  /** How long one of them is, in ms. */
  step: number
  /** The price scale is logarithmic. */
  isLog: boolean
}

/** Far enough apart that nothing is lost in the last digits. */
const STRIDE = 100

/**
 * Whether an alert makes sense for it. A stock is not traded at night, so
 * nobody can say what a slanted line is worth by the clock.
 */
export function canBeWatched(
  drawing: DrawingObject,
  isTradedAllDay: boolean,
): boolean {
  switch (drawing.type) {
    case 'hline':
    case 'hray':
    case 'fibonacci':
      return true
    case 'line':
    case 'ray':
    case 'xline':
    case 'channel': {
      const [a, b] = drawing.points
      if (a.ts === b.ts) return false
      return isTradedAllDay || a.price === b.price
    }
    default:
      return false
  }
}

/** Which of the candles a moment is, with what is left over as a fraction. */
function slotOf({ bars, step }: ChartTime, ts: number): number {
  if (bars.length === 0) return ts / step
  const last = bars.length - 1
  if (ts <= bars[0].ts) return (ts - bars[0].ts) / step
  if (ts >= bars[last].ts) return last + (ts - bars[last].ts) / step
  let low = 0
  let high = last
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (bars[middle].ts <= ts) low = middle
    else high = middle
  }
  return low + (ts - bars[low].ts) / (bars[high].ts - bars[low].ts)
}

/** The same line, told by two moments from the last candle on. */
function handOver(
  [a, b]: [DrawingPoint, DrawingPoint],
  time: ChartTime,
): WatchedLine['points'] {
  const { bars, step, isLog } = time
  if (bars.length === 0 || a.price === b.price) return [a, b]
  const tall = isLog ? Math.log : (price: number) => price
  const priceOf = isLog ? Math.exp : (height: number) => height
  const last = bars.length - 1
  const from = slotOf(time, a.ts)
  const slope =
    (tall(b.price) - tall(a.price)) / (slotOf(time, b.ts) - from || 1)
  const at = (slot: number) => ({
    ts: bars[last].ts + (slot - last) * step,
    price: priceOf(tall(a.price) + slope * (slot - from)),
  })
  // The other one on the side where it is dearer: a price is never below zero.
  const ends: WatchedLine['points'] = [
    at(last),
    at(last + (slope > 0 ? STRIDE : -STRIDE)),
  ]
  return ends.every(({ price }) => price > 0) ? ends : [a, b]
}

const level = (
  price: number,
  more: Omit<WatchedLine, 'points'> = {},
): WatchedLine => ({
  points: [
    { ts: 0, price },
    { ts: 1, price },
  ],
  ...more,
})

type Ends = Pick<WatchedLine, 'from' | 'until'>

/** Where a line of two points starts and ends, by how far it goes on. */
function endsOf(
  [a, b]: [DrawingPoint, DrawingPoint],
  extend: 'none' | 'left' | 'right' | 'both',
): Ends {
  if (extend === 'both') return {}
  if (extend === 'none') {
    return { from: Math.min(a.ts, b.ts), until: Math.max(a.ts, b.ts) }
  }
  // "Right" is on past the second point, also when that one is the older.
  const start = extend === 'right' ? a : b
  return a.ts <= b.ts === (extend === 'right')
    ? { from: start.ts }
    : { until: start.ts }
}

const extendOf = (drawing: DrawingObject) => {
  if (drawing.type === 'channel') return drawing.extend ?? 'none'
  const reach = reachOf(drawing)
  return reach ?? 'left'
}

/** How high the third point of a channel is above the line of the other two. */
function parallelOf(
  [a, b, c]: [DrawingPoint, DrawingPoint, DrawingPoint],
  time: ChartTime,
): [DrawingPoint, DrawingPoint] {
  const tall = time.isLog ? Math.log : (price: number) => price
  const priceOf = time.isLog ? Math.exp : (height: number) => height
  const from = slotOf(time, a.ts)
  const share = (slotOf(time, c.ts) - from) / (slotOf(time, b.ts) - from || 1)
  const under = tall(a.price) + (tall(b.price) - tall(a.price)) * share
  const by = tall(c.price) - under
  const moved = ({ ts, price }: DrawingPoint) => ({
    ts,
    price: priceOf(tall(price) + by),
  })
  return [moved(a), moved(b)]
}

function linesOf(drawing: DrawingObject, time: ChartTime): Array<WatchedLine> {
  switch (drawing.type) {
    case 'hline':
      return [level(drawing.price)]
    case 'hray':
      return [level(drawing.price, { from: drawing.ts })]
    case 'fibonacci':
      return levelsOf(drawing).map((one) =>
        level(priceOfLevel(drawing, one), { label: String(one) }),
      )
    case 'line':
    case 'ray':
    case 'xline': {
      const points = drawing.points
      return [
        {
          points: handOver(points, time),
          ...endsOf(points, extendOf(drawing)),
        },
      ]
    }
    case 'channel': {
      const [a, b] = drawing.points
      const ends = endsOf([a, b], extendOf(drawing))
      return [
        { points: handOver([a, b], time), ...ends },
        { points: handOver(parallelOf(drawing.points, time), time), ...ends },
      ]
    }
    default:
      return []
  }
}

/** What an alert on this drawing waits for. Null for one that has no line. */
export function watchedOf(
  drawing: DrawingObject,
  time: ChartTime,
): LineTouchData | null {
  const lines = linesOf(drawing, time).filter(({ points }) =>
    points.every(({ price }) => price > 0),
  )
  if (lines.length === 0) return null
  return {
    drawingId: drawing.id,
    drawing: drawing.type,
    ...(drawing.label && { name: drawing.label }),
    lines,
    ...(time.isLog && { isLog: true }),
  }
}

/**
 * What has to change about a line before an alert on it means anything: one
 * that ends before now goes on to the right, where it is watched.
 */
export function towardsNow(
  drawing: DrawingObject,
  now: number,
): Partial<DrawingObject> | null {
  if (
    drawing.type !== 'line' &&
    drawing.type !== 'ray' &&
    drawing.type !== 'channel'
  ) {
    return null
  }
  const [a, b, c] = drawing.points
  const { until } = endsOf([a, b], extendOf(drawing))
  if (until === undefined || until > now) return null
  if (drawing.type === 'channel') {
    return {
      extend: 'right',
      points: a.ts <= b.ts ? [a, b, c] : [b, a, c],
    } as Partial<DrawingObject>
  }
  return {
    ...reachPatch('right'),
    points: a.ts <= b.ts ? [a, b] : [b, a],
  } as Partial<DrawingObject>
}

const isNear = (a: number | null, b: number | null) =>
  a === null || b === null ? a === b : Math.abs(a - b) <= Math.abs(a) * 1e-7

const DAY = 86_400_000

/** Whether two of them would ring at the same prices from now on. */
export function areSameLines(
  was: LineTouchData,
  is: LineTouchData,
  now: number,
): boolean {
  return (
    was.name === is.name &&
    was.drawing === is.drawing &&
    Boolean(was.isLog) === Boolean(is.isLog) &&
    was.lines.length === is.lines.length &&
    was.lines.every((line, index) => {
      const other = is.lines[index]
      return (
        line.label === other.label &&
        line.from === other.from &&
        line.until === other.until &&
        [now, now + DAY].every((at) => {
          const bare = { from: undefined, until: undefined }
          return isNear(
            linePriceAt({ ...line, ...bare }, at, was.isLog),
            linePriceAt({ ...other, ...bare }, at, is.isLog),
          )
        })
      )
    })
  )
}
