// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "What if mine is not there?" An indicator, a drawing tool and a kind of chart
// that the library does not have: the code on the page, and the same thing
// running next to it (Mine.tsx).
import { COLOR } from '../look'
import { SERIES } from '../market'
import type {
  ChartBar,
  CustomSeriesDefinition,
  CustomSeriesInput,
  DrawingPoint,
  DrawingShapeDefinition,
} from '@pairlens/fast-financial-charts'

export type OwnKind = 'indicators' | 'drawings' | 'types'

export const OWN: Record<
  OwnKind,
  {
    question: string
    answer: string
    text: string
    label: string
    code: string
  }
> = {
  indicators: {
    question: 'What if mine is not there?',
    answer: 'Write it.',
    text: 'An indicator is a function: candles go in, numbers come out. This one is the middle of the last twenty candles, and it runs on the chart next to it.',
    label:
      'A chart with an indicator that is not in the library: a gold line through the middle of the last twenty candles',
    code: `import { createCustomIndicatorPresenter }
  from '@pairlens/fast-financial-charts/indicators'

const middle = {
  type: 'custom:middle',
  pane: 'overlay',
  supportsIncremental: false,
  compute: ({ bars }) =>
    bars.map(({ ts }, i) => {
      const last = bars.slice(Math.max(0, i - 19), i + 1)
      const high = Math.max(...last.map((bar) => bar.high))
      const low = Math.min(...last.map((bar) => bar.low))
      return { ts, middle: (high + low) / 2 }
    }),
  presenter: createCustomIndicatorPresenter({
    series: [
      { key: 'middle', style: 'line', color: '#ddb049', width: 3 },
    ],
  }),
}

<FastFinancialChart
  plugins={{ indicators: [middle] }}
  indicators={[
    { type: 'custom:middle', seriesId: 'BTC-USD' },
  ]}
/>`,
  },
  drawings: {
    question: 'What if mine is not there?',
    answer: 'Paint it.',
    text: 'A drawing tool is a point and a few lines of canvas. This one is a flag. Click the chart to put up another one.',
    label:
      'A chart with a drawing tool that is not in the library: a flag that stands on a candle',
    code: `const flag = {
  type: 'custom:flag',
  pointCount: 1,
  createDefault: ({ id, seriesId, point }) => ({
    id,
    seriesId,
    type: 'custom:flag',
    points: [point],
    color: '#40c786',
    lineWidth: 3,
    visible: true,
  }),
  render: ({ ctx, drawing, toX, toY }) => {
    const [{ ts, price }] = drawing.points
    ctx.fillStyle = drawing.color
    ctx.fillRect(toX(ts), toY(price) - 64, 3, 64)
    ctx.fillRect(toX(ts), toY(price) - 64, 44, 28)
  },
  hitTest: () => null,
  getHandles: () => [],
}

<FastFinancialChart
  plugins={{ drawings: [flag] }}
  activeTool="custom:flag"
/>`,
  },
  types: {
    question: 'What if mine is not there?',
    answer: 'Paint it.',
    text: 'A kind of chart is a function that paints. This one draws a circle for every big trade, and the bigger the trade, the bigger the circle.',
    label:
      'A chart with a series that is not in the library: orange circles over the candles, one for every big trade',
    code: `const bubbles = {
  type: 'custom:bubbles',
  renderer: ({ ctx, coords, color, ...now }) => {
    ctx.fillStyle = color
    now.visibleBars.forEach(({ price, size }, i) => {
      const x = coords.indexToX(now.visibleStartIndex + i)
      const y = coords.priceToY(price)
      ctx.beginPath()
      ctx.arc(x, y, size, 0, 2 * Math.PI)
      ctx.fill()
    })
  },
}

<FastFinancialChart
  plugins={{ customSeries: [bubbles] }}
  customSeries={[
    { id: 'big', type: 'custom:bubbles', bars: trades },
  ]}
/>`,
  },
}

/** The same as the code above, for the chart next to it. */
export const flag: DrawingShapeDefinition = {
  type: 'custom:flag',
  pointCount: 1,
  createDefault: ({ id, seriesId, point }) => ({
    id,
    seriesId: seriesId ?? SERIES,
    type: 'custom:flag',
    points: [point],
    color: COLOR.green,
    lineWidth: 3,
    visible: true,
  }),
  render: ({ ctx, drawing, toX, toY }) => {
    if (!('points' in drawing)) return
    const [{ ts, price }] = drawing.points as Array<DrawingPoint>
    ctx.fillStyle = drawing.color
    ctx.fillRect(toX(ts), toY(price) - 64, 3, 64)
    ctx.fillRect(toX(ts), toY(price) - 64, 44, 28)
  },
  hitTest: () => null,
  getHandles: () => [],
}

export const middleOf = (bars: ReadonlyArray<ChartBar>) =>
  bars.map(({ ts }, at) => {
    const last = bars.slice(Math.max(0, at - 19), at + 1)
    const high = Math.max(...last.map((bar) => bar.high))
    const low = Math.min(...last.map((bar) => bar.low))
    return { ts, middle: (high + low) / 2 }
  })

export const bubbles: CustomSeriesDefinition = {
  type: 'custom:bubbles',
  renderer: ({ ctx, visibleBars, visibleStartIndex, coords, color }) => {
    ctx.fillStyle = color
    ctx.globalAlpha = 0.85
    visibleBars.forEach(({ price, size }, at) => {
      const x = coords.indexToX(visibleStartIndex + at)
      ctx.beginPath()
      ctx.arc(x, coords.priceToY(Number(price)), Number(size), 0, 2 * Math.PI)
      ctx.fill()
    })
    ctx.globalAlpha = 1
  },
}

/** Every sixth candle or so has a big trade in it. There is a place for every
 * candle, because the library counts them. */
export const bigTrades = (
  bars: ReadonlyArray<ChartBar>,
  every: number,
  big: number,
): CustomSeriesInput => ({
  id: 'big-trades',
  type: 'custom:bubbles',
  color: COLOR.orange,
  bars: bars.map(({ ts, close }, at) => ({
    ts,
    price: Math.round(close),
    size: at % every ? 0 : 6 + ((at * 7) % big),
  })),
})
