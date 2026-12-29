// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Something drawn with every tool, on the made-up market of these pages. The
// small pictures show it, and so does the chart that opens out of them.
import { SERIES } from '../market'
import type {
  ChartBar,
  DrawingObject,
  DrawingPoint,
} from '@pairlens/fast-financial-charts'
import type { Drawing } from '../play/drawings'
import type { Scene } from './scenes'

export type Tool = Drawing['tool']

/** Where on the market the examples are drawn: next to its end, and on a longer
 * stretch of it for the tools that need one. */
export const NEAR: Scene = { from: 72, bars: 72 }
export const FAR: Scene = { from: 296, bars: 160 }
const LONG: ReadonlyArray<string> = [
  'fibonacci',
  'abcd-pattern',
  'xabcd-pattern',
  'head-shoulders',
  'elliott-wave',
]
export const sceneOf = (tool: Tool) => (LONG.includes(tool) ? FAR : NEAR)

type Shape = DrawingObject extends infer One
  ? One extends DrawingObject
    ? Omit<One, 'id' | 'seriesId' | 'color' | 'visible' | 'lineWidth'> & {
        lineWidth?: number
      }
    : never
  : never

/** Something drawn with each tool. The candles are counted back from the last
 * one the market starts with, and `high` and `low` are the highest and the
 * lowest price of a few of them. */
function shapeOf(
  tool: Tool,
  /** The market as it was when the page was built. */
  bars: ReadonlyArray<ChartBar>,
): Shape {
  const at = (back: number) => bars[bars.length - back]
  const most = (from: number, to: number, side: 'high' | 'low') =>
    bars
      .slice(bars.length - from, bars.length - to)
      .reduce((a, b) =>
        (side === 'high' ? b.high > a.high : b.low < a.low) ? b : a,
      )
  const high = (from: number, to: number): DrawingPoint => {
    const bar = most(from, to, 'high')
    return { ts: bar.ts, price: bar.high }
  }
  const low = (from: number, to: number): DrawingPoint => {
    const bar = most(from, to, 'low')
    return { ts: bar.ts, price: bar.low }
  }
  // The bottom, the top after it, the dip after that, and where it is now.
  const bottom = low(68, 56)
  const top = high(40, 28)
  const dip = low(26, 10)
  const now = high(4, 0)
  const size = top.price - bottom.price
  /** So many candles back, at a share of the way from the bottom to the top. */
  const spot = (back: number, share: number): DrawingPoint => ({
    ts: at(back).ts,
    price: bottom.price + size * share,
  })

  switch (tool) {
    case 'line':
      return { type: tool, points: [bottom, dip], extend: 'right' }
    case 'ray':
      return { type: tool, points: [low(56, 48), low(14, 8)] }
    case 'xline':
      return { type: tool, points: [top, now] }
    case 'info-line':
      return { type: tool, points: [bottom, spot(5, 1)] }
    case 'trend-angle':
      return { type: tool, points: [spot(54, 0.24), spot(36, 1)] }
    case 'hline':
      return { type: tool, price: top.price }
    case 'hray':
      return { type: tool, ts: top.ts, price: top.price }
    case 'vline':
      return { type: tool, ts: top.ts }
    case 'crossline':
      return { type: tool, point: top }
    case 'fibonacci':
      return {
        type: tool,
        points: [low(296, 280), high(210, 190)],
        extend: 'none',
      }
    case 'fib-extension':
      return {
        type: tool,
        points: [bottom, spot(50, 0.42), spot(47, 0.32)],
        levels: [0, 0.618, 1, 1.618],
      }
    case 'fib-channel':
      return {
        type: tool,
        points: [bottom, dip, spot(62, 0.42)],
        levels: [0, 0.5, 1],
      }
    case 'fib-time-zone':
      return { type: tool, points: [bottom, spot(60, 0)] }
    case 'fib-wedge':
      return {
        type: tool,
        points: [bottom, spot(38, 1), spot(16, 0.06)],
        levels: [0.382, 0.618, 1],
      }
    case 'gann-fan':
      return { type: tool, points: [bottom, top] }
    case 'gann-box':
      return { type: tool, points: [bottom, spot(4, 1)] }
    case 'long-position':
      return {
        type: tool,
        points: [spot(38, 0.7), spot(14, 1.06)],
        stop: spot(38, 0.52).price,
      }
    case 'short-position':
      return {
        type: tool,
        points: [spot(44, 0.76), spot(10, 0.16)],
        stop: spot(44, 1.06).price,
      }
    case 'forecast':
      return { type: tool, points: [spot(27, 0.66), spot(9, 0.9)] }
    case 'anchored-vwap':
      return { type: tool, point: bottom }
    case 'measure':
      return { type: tool, points: [bottom, spot(14, 0.72)] }
    case 'date-range':
      return { type: tool, points: [bottom, top] }
    case 'price-date-range':
      return { type: tool, points: [bottom, spot(6, 0.62)] }
    case 'rectangle':
      return { type: tool, points: [spot(60, 1.02), spot(38, 0.66)] }
    case 'rotated-rectangle':
      return {
        type: tool,
        points: [spot(64, 0), spot(38, 0.98), spot(41, 1.1)],
      }
    case 'circle':
      return { type: tool, points: [spot(18, 0.8), spot(12, 0.8)] }
    case 'ellipse':
      return { type: tool, points: [spot(32, 1), spot(6, 0.66)] }
    case 'arc':
      return {
        type: tool,
        points: [spot(56, 0.24), spot(36, 1.5), spot(14, 0.72)],
      }
    case 'path':
      return {
        type: tool,
        points: [spot(68, 1.06), spot(50, 0.52)],
        preset: 'star',
      }
    case 'brush':
      return { type: tool, points: loop(at, spot), lineWidth: 3 }
    case 'highlighter':
      return {
        type: tool,
        points: [62, 57, 52, 47, 42, 38].map((back) => ({
          ts: at(back).ts,
          price: at(back).close,
        })),
        lineWidth: 5,
      }
    case 'arrow':
      return { type: tool, points: [spot(44, 0.12), spot(60, 0.03)] }
    case 'text':
      return {
        type: tool,
        point: spot(35, 0.56),
        content: 'Out for lunch',
        fontSize: 14,
      }
    case 'callout':
      return {
        type: tool,
        points: [spot(56, 0.24), spot(42, 0.02)],
        content: 'Somebody woke up',
      }
    case 'channel':
      return { type: tool, points: [bottom, spot(38, 0.84), spot(62, 0.22)] }
    case 'pitchfork':
      return { type: tool, points: [bottom, top, dip] }
    case 'polyline':
      return { type: tool, points: [bottom, top, dip, now] }
    case 'triangle-pattern':
      return { type: tool, points: [top, dip, spot(4, 0.8)] }
    case 'abcd-pattern':
      return {
        type: tool,
        points: [low(242, 232), high(206, 194), low(186, 176), high(166, 154)],
      }
    case 'xabcd-pattern':
      return {
        type: tool,
        points: [
          low(296, 280),
          high(254, 242),
          low(242, 232),
          high(206, 194),
          low(186, 176),
        ],
      }
    case 'head-shoulders':
      return {
        type: tool,
        points: [
          high(254, 242),
          low(242, 232),
          high(206, 194),
          low(186, 176),
          high(166, 154),
          low(150, 146),
          low(143, 138),
        ],
      }
    case 'elliott-wave':
      return {
        type: tool,
        points: [
          high(274, 268),
          low(268, 262),
          high(254, 242),
          low(242, 232),
          high(206, 194),
          low(186, 176),
          high(166, 154),
          low(143, 138),
        ],
      }
  }
}

/** A ring around the top, by somebody without a ruler. */
function loop(
  at: (back: number) => ChartBar,
  spot: (back: number, share: number) => DrawingPoint,
): Array<DrawingPoint> {
  return Array.from({ length: 34 }, (_, step) => {
    const angle = (step / 30) * Math.PI * 2 - 2
    const wide = 11 + step * 0.05 + Math.sin(step * 1.7) * 0.3
    const tall = 0.2 + step * 0.0012
    const back = Math.round(33 - Math.cos(angle) * wide)
    return {
      ts: at(back).ts,
      price: spot(back, 0.9 - Math.sin(angle) * tall).price,
    }
  })
}

export const exampleOf = (
  tool: Tool,
  bars: ReadonlyArray<ChartBar>,
  color: string,
): DrawingObject =>
  ({
    lineWidth: 2,
    ...shapeOf(tool, bars),
    id: `example:${tool}`,
    seriesId: SERIES,
    color,
    visible: true,
  }) as DrawingObject
