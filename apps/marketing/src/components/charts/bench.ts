// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What is on the bench at the top of /charts before it grows: nine of the
// drawing tools, four of the indicators and all sixteen chart types. The rest of
// it is in ./play.
import { ALL_DRAWINGS } from './play/drawings'
import { inkOf } from './play/indicators'
import { HOUSE } from './look'
import { SERIES } from './market'
import type {
  ChartBar,
  ChartType,
  DrawingObject,
  DrawingStyleDefaults,
  DrawingToolType,
} from '@pairlens/fast-financial-charts'
import type { Hue } from '@pairlens/design-system/classes'
import type { Look } from './look'
import type { Worn } from './play/indicators'

export interface Tool {
  id: DrawingToolType
  name: string
  hint: string
  /** A path in a 19 by 19 box. */
  icon: string
}

export const TOOLS: ReadonlyArray<Tool> = [
  {
    id: 'select',
    name: 'Cursor',
    hint: 'Click a drawing to move it or change its shape.',
    icon: 'M5 3l11 6.6-4.9 1.2-2.6 4.6z',
  },
  {
    id: 'line',
    name: 'Trend line',
    hint: 'Drag between two points.',
    icon: 'M3.5 15.5L15.5 3.5M3.5 15.5h.01M15.5 3.5h.01',
  },
  {
    id: 'hline',
    name: 'Level',
    hint: 'Click a price to mark it.',
    icon: 'M2 9.5h15M6 6.5v6',
  },
  {
    id: 'rectangle',
    name: 'Zone',
    hint: 'Drag a box over the range.',
    icon: 'M3 5h13v9H3z',
  },
  {
    id: 'fibonacci',
    name: 'Fibonacci',
    hint: 'Drag from the low of the swing to the high.',
    icon: 'M2.5 3.5h14M2.5 8h14M2.5 11.5h14M2.5 15.5h14',
  },
  {
    id: 'long-position',
    name: 'Long position',
    hint: 'Drag from the entry to the target.',
    icon: 'M3 3.5h13v7H3zM3 10.5h13v5H3zM3 10.5h13',
  },
  {
    id: 'measure',
    name: 'Measure',
    hint: 'Drag to read the move in percent and bars.',
    icon: 'M2.5 12.5l10-10 4 4-10 10zM6 9l1.8 1.8M8.8 6.2L10.6 8',
  },
  {
    id: 'brush',
    name: 'Freehand',
    hint: 'Draw anywhere on the chart.',
    icon: 'M2.5 14c3-8 4.5 3 7-2s3-6 7-7',
  },
  {
    id: 'arrow',
    name: 'Arrow',
    hint: 'Drag to point at something.',
    icon: 'M3.5 15.5l12-12M8 3.5h7.5V11',
  },
]

export const UNDO = 'M6.5 4L3 7.5 6.5 11M3 7.5h8.5a4 4 0 0 1 0 8H8'
export const CLEAR = 'M3.5 5.5h12M7.5 5.5v-2h4v2M5 5.5l.7 10h7.6l.7-10'

export const TYPES: ReadonlyArray<{ value: ChartType; label: string }> = [
  { value: 'candles', label: 'Candles' },
  { value: 'heikinAshi', label: 'Heikin Ashi' },
  { value: 'hollowCandles', label: 'Hollow' },
  { value: 'bar', label: 'Bars' },
  { value: 'line', label: 'Line' },
  { value: 'stepLine', label: 'Step line' },
  { value: 'area', label: 'Area' },
  { value: 'hlcArea', label: 'HLC area' },
  { value: 'baseline', label: 'Baseline' },
  { value: 'highLow', label: 'High and low' },
  { value: 'histogram', label: 'Histogram' },
  { value: 'column', label: 'Columns' },
  { value: 'renko', label: 'Renko' },
  { value: 'lineBreak', label: 'Line break' },
  { value: 'kagi', label: 'Kagi' },
  { value: 'pointFigure', label: 'Point and figure' },
]

/** The types that leave time out, and how many of their bars fill the chart. */
export const TIMELESS: Partial<Record<ChartType, number>> = {
  renko: 96,
  lineBreak: 120,
  kagi: 40,
  pointFigure: 10,
}

/** The four indicators with a button of their own over the chart. */
export const SHORTCUTS: ReadonlyArray<{ name: string; hue: Hue; one: Worn }> = [
  { name: 'EMA 21', hue: 'gold', one: { type: 'EMA', ink: 0 } },
  { name: 'Bollinger', hue: 'cyan', one: { type: 'BollingerBands', ink: 1 } },
  { name: 'RSI', hue: 'magenta', one: { type: 'RSI', ink: 2 } },
  { name: 'Volume', hue: 'green', one: { type: 'Volume', ink: 6 } },
]

const lowest = (bars: Array<ChartBar>) =>
  bars.reduce((a, b) => (b.low < a.low ? b : a))
const highest = (bars: Array<ChartBar>) =>
  bars.reduce((a, b) => (b.high > a.high ? b : a))

export const FIRST_DRAWINGS = ['trend', 'level', 'swing']

/** The three drawings it opens with: a trend line under the two last lows, a
 * level on the last high, and a Fibonacci over the swing before it. */
export function firstDrawings(bars: Array<ChartBar>): Array<DrawingObject> {
  const before = bars.slice(-96, -48)
  const after = bars.slice(-48)
  const low = lowest(before)
  const high = highest(before)
  const lastLow = lowest(after)
  return [
    {
      id: 'trend',
      type: 'line',
      seriesId: SERIES,
      points: [
        { ts: low.ts, price: low.low },
        { ts: lastLow.ts, price: lastLow.low },
      ],
      extend: 'right',
      color: drawnWith('line', HOUSE),
      lineWidth: 2,
      visible: true,
    },
    {
      id: 'level',
      type: 'hline',
      seriesId: SERIES,
      price: highest(after).high,
      color: drawnWith('hline', HOUSE),
      lineWidth: 2,
      visible: true,
    },
    {
      id: 'swing',
      type: 'fibonacci',
      seriesId: SERIES,
      points: [
        { ts: low.ts, price: low.low },
        { ts: high.ts, price: high.high },
      ],
      levels: [0, 0.382, 0.618, 1],
      color: drawnWith('fibonacci', HOUSE),
      lineWidth: 1,
      visible: true,
    },
  ]
}

/** Which ink of the look each tool draws in. */
const INKS: Partial<Record<DrawingToolType, number>> = {
  line: 6,
  hline: 7,
  fibonacci: 2,
  rectangle: 1,
  brush: 5,
  arrow: 5,
  measure: 5,
  text: 5,
  callout: 5,
  'long-position': 6,
  'short-position': 7,
  'gann-fan': 4,
  'elliott-wave': 0,
}
export const drawnWith = (tool: DrawingToolType, look: Look) =>
  inkOf(look, INKS[tool] ?? 0)

export const drawnIn = (look: Look): DrawingStyleDefaults =>
  Object.fromEntries(
    ALL_DRAWINGS.map(({ tool }) => [
      tool,
      { color: drawnWith(tool, look), lineWidth: 2 },
    ]),
  )
