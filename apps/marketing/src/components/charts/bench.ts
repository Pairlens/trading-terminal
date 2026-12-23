// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What is on the bench at the top of /charts: nine of the drawing tools, four of
// the indicators and all sixteen chart types.
import { COLOR } from './look'
import { SERIES } from './market'
import type {
  ChartBar,
  ChartType,
  DrawingObject,
  DrawingToolType,
  IndicatorInstanceInput,
} from '@pairlens/fast-financial-charts'
import type { Hue } from '@pairlens/design-system/classes'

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

export type IndicatorKey = 'ema' | 'bands' | 'rsi' | 'volume'

export const INDICATORS: ReadonlyArray<{
  key: IndicatorKey
  name: string
  hue: Hue
  spec: IndicatorInstanceInput
}> = [
  {
    key: 'ema',
    name: 'EMA 21',
    hue: 'gold',
    spec: {
      id: 'ema',
      type: 'EMA',
      seriesId: SERIES,
      params: { period: 21 },
      pane: 'overlay',
      color: COLOR.gold,
    },
  },
  {
    key: 'bands',
    name: 'Bollinger',
    hue: 'cyan',
    spec: {
      id: 'bands',
      type: 'BollingerBands',
      seriesId: SERIES,
      params: { period: 20, stdDev: 2 },
      pane: 'overlay',
      color: COLOR.cyan,
    },
  },
  {
    key: 'rsi',
    name: 'RSI',
    hue: 'magenta',
    spec: {
      id: 'rsi',
      type: 'RSI',
      seriesId: SERIES,
      params: { period: 14 },
      pane: 'separate',
      color: COLOR.magenta,
    },
  },
  {
    key: 'volume',
    name: 'Volume',
    hue: 'green',
    spec: {
      id: 'volume',
      type: 'Volume',
      seriesId: SERIES,
      pane: 'separate',
      color: COLOR.green,
    },
  },
]

export const indicator = (key: IndicatorKey): IndicatorInstanceInput =>
  INDICATORS.find((one) => one.key === key)!.spec

const lowest = (bars: Array<ChartBar>) =>
  bars.reduce((a, b) => (b.low < a.low ? b : a))
const highest = (bars: Array<ChartBar>) =>
  bars.reduce((a, b) => (b.high > a.high ? b : a))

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
      color: COLOR.green,
      lineWidth: 2,
      visible: true,
    },
    {
      id: 'level',
      type: 'hline',
      seriesId: SERIES,
      price: highest(after).high,
      color: COLOR.red,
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
      color: COLOR.magenta,
      lineWidth: 1,
      visible: true,
    },
  ]
}

const styled = (color: string) => ({ color, lineWidth: 2 })
export const DRAWN_IN = {
  line: styled(COLOR.green),
  hline: styled(COLOR.red),
  fibonacci: styled(COLOR.magenta),
  rectangle: styled(COLOR.cyan),
  brush: styled(COLOR.white),
  arrow: styled(COLOR.white),
  measure: styled(COLOR.white),
}
