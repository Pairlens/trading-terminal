// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// /charts/ai-tools: the 53 tools an agent gets, with what each one does and a
// call that shows it on the chart of the page. Every run starts from the same
// clean chart. A test hands all of them to the library's own executor.
import { SERIES } from '../market'
import { bigTrades } from './yours'
import type { ChartBar } from '@pairlens/fast-financial-charts'
import type { Field } from '@pairlens/design-system/classes'

/** What a run can do: what an agent can, and wait for somebody to see it. */
export interface Agent {
  bars: ReadonlyArray<ChartBar>
  call: (tool: string, params?: object) => Promise<Answer>
  /** The tool this run is about has something to work on first. */
  before: (tool: string, params?: object) => Promise<Answer>
  look: (ms?: number) => Promise<void>
  /** Marks a place on the chart, in pixels. */
  point: (place: { x?: number; y?: number }) => void
}
/** Whatever the library says. Nothing here depends on more than an id. */
export type Answer = Record<string, any> & { id: string }

export interface AiTool {
  name: string
  says: string
  run: (agent: Agent) => Promise<unknown>
}
export interface ToolShelf {
  name: string
  question: string
  answer: string
  on: Field
  tools: ReadonlyArray<AiTool>
}

const tool = (name: string, says: string, run: AiTool['run']): AiTool => ({
  name,
  says,
  run,
})
/** A tool that needs nothing but its own name and maybe some numbers. */
const simple = (name: string, says: string, params?: object) =>
  tool(name, says, ({ call }) => call(name, params))

const seriesId = SERIES
const RSI = { type: 'RSI', seriesId, pane: 'separate', color: '#929bf5' }
const EMA = {
  type: 'EMA',
  seriesId,
  params: { period: 9 },
  color: '#ddb049',
}
const BANDS = {
  type: 'BollingerBands',
  seriesId,
  params: { period: 20, stdDev: 2 },
  color: '#53cae1',
}

/** The lowest and the highest of the last candles. */
const swing = (bars: ReadonlyArray<ChartBar>) => {
  const last = bars.slice(-72)
  const low = last.reduce((a, b) => (b.low < a.low ? b : a))
  const high = last.slice(0, 46).reduce((a, b) => (b.high > a.high ? b : a))
  return {
    low: { ts: low.ts, price: low.low },
    high: { ts: high.ts, price: high.high },
  }
}
const level = (bars: ReadonlyArray<ChartBar>) => ({
  type: 'hline',
  seriesId,
  price: Math.round(swing(bars).high.price),
  color: '#ddb049',
  lineWidth: 2,
  visible: true,
})
const trend = (bars: ReadonlyArray<ChartBar>) => {
  const { low, high } = swing(bars)
  return {
    type: 'line',
    seriesId,
    points: [low, high],
    color: '#53cae1',
    lineWidth: 2,
    visible: true,
  }
}
/** A second market, which does more or less the opposite. */
export const other = (bars: ReadonlyArray<ChartBar>) => {
  const turn = (price: number) => Math.round((127_000 - price) * 50) / 1000
  return {
    id: 'ETH-USD',
    label: 'ETH-USD',
    color: '#d58be6',
    bars: bars.map(({ ts, open, high, low, close, volume }) => ({
      ts,
      open: turn(open),
      high: turn(low),
      low: turn(high),
      close: turn(close),
      volume,
    })),
  }
}
const both = (bars: ReadonlyArray<ChartBar>) => ({
  series: [
    { id: SERIES, label: SERIES, color: '#40c786', bars: [...bars] },
    other(bars),
  ],
})

const SIGN = { id: 'sign', seriesId, zOrder: 'behindSeries' }

export const AI_TOOLS: ReadonlyArray<ToolShelf> = [
  {
    name: 'Look',
    question: 'What can my agent see?',
    answer: 'Read candles and capture charts.',
    on: 'cyan',
    tools: [
      simple(
        'getChartState',
        'Everything that is on the chart: its type, indicators, drawings and which candles are in view.',
      ),
      simple(
        'getVisibleData',
        'The candles you are looking at, and not the thousands you are not.',
        { limit: 2 },
      ),
      simple(
        'takeScreenshot',
        'A picture of the chart, for a model that can see.',
        {
          includeCrosshair: false,
          includeOverlays: true,
        },
      ),
      simple('screenshot', 'The same picture, without any choices.'),
      simple('getData', 'All the candles, a page at a time.', {
        limit: 2,
        offset: 100,
      }),
      simple('getDataByIndex', 'One candle, by its number.', { index: 860 }),
      simple(
        'getCapabilities',
        'What this chart can do. The one to call first.',
      ),
    ],
  },
  {
    name: 'Indicators',
    question: 'Can my agent fine-tune the RSI?',
    answer: 'Add and adjust indicators.',
    on: 'gold',
    tools: [
      simple(
        'addIndicator',
        'Puts one of the 91 on the chart, or yours.',
        BANDS,
      ),
      tool(
        'updateIndicator',
        'Changes its numbers, its color or its place.',
        async ({ before, look, call }) => {
          const { id } = await before('addIndicator', EMA)
          await look()
          await call('updateIndicator', { id, params: { period: 50 } })
        },
      ),
      tool(
        'getIndicatorValue',
        'What it says now, or said at any moment.',
        async ({ before, look, call }) => {
          const { id } = await before('addIndicator', RSI)
          await look()
          await call('getIndicatorValue', { id })
        },
      ),
      tool(
        'removeIndicator',
        'Takes one off again.',
        async ({ before, look, call }) => {
          await before('addIndicator', BANDS)
          const { id } = await before('addIndicator', RSI)
          await look()
          await call('removeIndicator', { id })
        },
      ),
      tool(
        'removeAllIndicators',
        'Takes all of them off.',
        async ({ before, look, call }) => {
          for (const one of [BANDS, EMA, RSI]) await before('addIndicator', one)
          await look()
          await call('removeAllIndicators')
        },
      ),
    ],
  },
  {
    name: 'Drawings',
    question: 'Can it mark support levels?',
    answer: 'Draw and edit trend lines.',
    on: 'green',
    tools: [
      tool(
        'addDrawing',
        'Draws with any of the 42 tools, at a price and a time.',
        ({ bars, call }) => {
          const { low, high } = swing(bars)
          return call('addDrawing', {
            type: 'fibonacci',
            seriesId,
            points: [low, high],
            levels: [0, 0.382, 0.618, 1],
            color: '#d58be6',
            lineWidth: 2,
            visible: true,
          })
        },
      ),
      tool(
        'updateDrawing',
        'Moves it, or gives it another color.',
        async ({ bars, before, look, call }) => {
          const { id } = await before('addDrawing', trend(bars))
          await look()
          await call('updateDrawing', {
            id,
            patch: { color: '#ef852e', lineWidth: 5, extend: 'right' },
          })
        },
      ),
      tool(
        'getDrawingState',
        'Reads what is drawn, also what you drew yourself.',
        async ({ bars, before, look, call }) => {
          await before('addDrawing', level(bars))
          await look()
          await call('getDrawingState')
        },
      ),
      tool(
        'undo',
        'Takes back the last change to a drawing.',
        async ({ bars, before, look, call }) => {
          await before('addDrawing', trend(bars))
          await before('addDrawing', level(bars))
          await look()
          await call('undo')
        },
      ),
      tool(
        'redo',
        'And does it again.',
        async ({ bars, before, look, call }) => {
          await before('addDrawing', trend(bars))
          await look(500)
          await before('undo')
          await look(500)
          await call('redo')
        },
      ),
      tool(
        'removeDrawing',
        'Rubs out one of them.',
        async ({ bars, before, look, call }) => {
          await before('addDrawing', trend(bars))
          const { id } = await before('addDrawing', level(bars))
          await look()
          await call('removeDrawing', { id })
        },
      ),
      tool(
        'clearDrawings',
        'Rubs out everything.',
        async ({ bars, before, look, call }) => {
          await before('addDrawing', trend(bars))
          await before('addDrawing', level(bars))
          await look()
          await call('clearDrawings')
        },
      ),
    ],
  },
  {
    name: 'View',
    question: 'Can it zoom in on a price move?',
    answer: 'Change the chart view.',
    on: 'iris',
    tools: [
      simple('setViewport', 'Shows these candles and no others.', {
        startIndex: 838,
        endIndex: 872,
      }),
      simple('scrollToPosition', 'Glides to one candle, wherever it is.', {
        barIndex: 420,
        animated: true,
      }),
      tool(
        'scrollToLatest',
        'Comes back to now.',
        async ({ before, look, call }) => {
          await before('setViewport', { startIndex: 300, endIndex: 400 })
          await look()
          await call('scrollToLatest', { bars: 60 })
        },
      ),
      simple('fitContent', 'Everything there is, on one screen.'),
      simple('setChartType', 'Any of the 16 types.', { chartType: 'area' }),
      simple(
        'setPriceScaleMode',
        'Counts in dollars, in percent, from 100, or on a logarithmic scale.',
        { mode: 'percentage' },
      ),
      tool(
        'setCompareMode',
        'Two markets on one chart: from the same start, by price, or with a scale each.',
        async ({ bars, before, look, call }) => {
          await before('replaceSeries', both(bars))
          await look()
          await call('setCompareMode', { compareMode: 'indexed' })
        },
      ),
      simple('setTheme', 'New colors, while it runs.', {
        theme: {
          background: '#53cae1',
          axisBackground: '#53cae1',
          grid: '#3fb6cd',
          axisText: '#0d0c1c',
          upCandle: '#0d0c1c',
          downCandle: '#ffffff',
        },
      }),
    ],
  },
  {
    name: 'Prices',
    question: 'Can it update a live chart?',
    answer: 'Send live price updates.',
    on: 'orange',
    tools: [
      tool(
        'applyTick',
        'One trade. The last candle takes it in, or a new one starts.',
        ({ bars, call }) => {
          const { ts, close } = bars[bars.length - 1]
          return call('applyTick', {
            seriesId,
            ts: ts + 20_000,
            price: Math.round(close + 620),
            volume: 1.5,
          })
        },
      ),
      tool('applyTicks', 'A whole batch of them at once.', ({ bars, call }) => {
        const { ts, close } = bars[bars.length - 1]
        return call('applyTicks', {
          updates: Array.from({ length: 240 }, (_, at) => ({
            seriesId,
            ts: ts + at * 5_000,
            price: Math.round(
              close + 900 * Math.sin(at / 26) + 160 * Math.sin(at * 1.9),
            ),
            volume: 1,
          })),
        })
      }),
      tool('appendBar', 'One finished candle at the end.', ({ bars, call }) => {
        const { ts, close } = bars[bars.length - 1]
        return call('appendBar', {
          seriesId,
          bar: {
            ts: ts + 60_000,
            open: Math.round(close),
            high: Math.round(close + 900),
            low: Math.round(close - 120),
            close: Math.round(close + 760),
            volume: 90,
          },
        })
      }),
      simple('popBars', 'Takes the last ones away.', { count: 25 }),
      tool('replaceSeries', 'Another market altogether.', ({ bars, call }) =>
        call('replaceSeries', { series: [other(bars)] }),
      ),
      tool(
        'getSeriesOrder',
        'Which market is on top.',
        async ({ bars, before, look, call }) => {
          await before('replaceSeries', both(bars))
          await look()
          await call('getSeriesOrder')
        },
      ),
      tool(
        'setSeriesOrder',
        'Puts another one on top.',
        async ({ bars, before, look, call }) => {
          await before('replaceSeries', both(bars))
          await look()
          await call('setSeriesOrder', { orderedIds: ['ETH-USD', SERIES] })
        },
      ),
    ],
  },
  {
    name: 'Panes',
    question: 'Can it move an indicator below the chart?',
    answer: 'Arrange chart panes.',
    on: 'magenta',
    tools: [
      tool(
        'addPane',
        'A new pane under the price.',
        async ({ call, look, before }) => {
          await call('addPane', { id: 'strength', label: 'Strength' })
          await look(500)
          await before('addIndicator', { ...RSI, paneId: 'strength' })
        },
      ),
      tool(
        'updatePane',
        'Makes one bigger, smaller, or gives it a name.',
        async (agent) => {
          await twoPanes(agent)
          await agent.call('updatePane', {
            id: 'strength',
            patch: { stretchFactor: 3 },
          })
        },
      ),
      tool('swapPanes', 'Lets two of them trade places.', async (agent) => {
        await twoPanes(agent)
        await agent.call('swapPanes', {
          paneId1: 'strength',
          paneId2: 'volume',
        })
      }),
      tool(
        'getPaneLayout',
        'Which panes there are, and how high each one is.',
        async (agent) => {
          await twoPanes(agent)
          await agent.call('getPaneLayout')
        },
      ),
      tool(
        'removePane',
        'Closes one. The indicators in it move to the pane under the price.',
        async (agent) => {
          await twoPanes(agent)
          await agent.call('removePane', { id: 'volume' })
        },
      ),
    ],
  },
  {
    name: 'Your own',
    question: 'Can it plot my own data?',
    answer: 'Plot custom series.',
    on: 'gold',
    tools: [
      tool(
        'addCustomSeries',
        'Data in a shape of your own. These circles are big trades, painted by the code of this page.',
        ({ bars, call }) => call('addCustomSeries', bigTrades(bars, 6, 26)),
      ),
      tool(
        'updateCustomSeriesData',
        'New data for it.',
        async ({ bars, before, look, call }) => {
          const { id } = bigTrades(bars, 4, 18)
          await before('addCustomSeries', bigTrades(bars, 4, 18))
          await look()
          await call('updateCustomSeriesData', {
            id,
            bars: bigTrades(bars, 9, 60).bars,
          })
        },
      ),
      tool(
        'listCustomSeries',
        'Which ones are on the chart.',
        async ({ bars, before, look, call }) => {
          await before('addCustomSeries', bigTrades(bars, 6, 26))
          await look()
          await call('listCustomSeries')
        },
      ),
      tool(
        'removeCustomSeries',
        'Takes one off.',
        async ({ bars, before, look, call }) => {
          await before('addCustomSeries', bigTrades(bars, 6, 26))
          await look()
          await call('removeCustomSeries', { id: 'big-trades' })
        },
      ),
      simple(
        'addPrimitive',
        'A layer that your code paints, over or under the price. A tint on the last half hour, for example.',
        SIGN,
      ),
      tool(
        'listPrimitives',
        'Which layers there are.',
        async ({ before, look, call }) => {
          await before('addPrimitive', SIGN)
          await look()
          await call('listPrimitives')
        },
      ),
      tool(
        'removePrimitive',
        'Takes a layer off.',
        async ({ before, look, call }) => {
          await before('addPrimitive', SIGN)
          await look()
          await call('removePrimitive', { id: SIGN.id })
        },
      ),
    ],
  },
  {
    name: 'Places',
    question: 'How does it locate a price on screen?',
    answer: 'Map prices to pixels.',
    on: 'cyan',
    tools: [
      tool(
        'priceToCoordinate',
        'How far down the chart a price is.',
        async ({ bars, call, point }) => {
          const { y } = await call('priceToCoordinate', {
            price: Math.round(swing(bars).high.price),
          })
          point({ y })
        },
      ),
      tool(
        'coordinateToPrice',
        'Which price is that far down.',
        async ({ call, point }) => {
          await call('coordinateToPrice', { y: 160 })
          point({ y: 160 })
        },
      ),
      tool(
        'timeToCoordinate',
        'How far along the chart a moment is.',
        async ({ bars, call, point }) => {
          const { x } = await call('timeToCoordinate', {
            ts: swing(bars).high.ts,
          })
          point({ x })
        },
      ),
      tool(
        'coordinateToTime',
        'Which moment is that far along.',
        async ({ call, point }) => {
          await call('coordinateToTime', { x: 180 })
          point({ x: 180 })
        },
      ),
    ],
  },
  {
    name: 'Events',
    question: 'Can it react to a new drawing?',
    answer: 'Subscribe to chart events.',
    on: 'iris',
    tools: [
      tool(
        'subscribeEvents',
        'Asks the chart to write things down: a new drawing, say, or an indicator that is ready.',
        async ({ bars, call, look, before }) => {
          await call('subscribeEvents', {
            events: ['drawingsChange', 'indicatorComputeComplete'],
          })
          await look()
          await before('addDrawing', trend(bars))
          await look()
          await before('addIndicator', BANDS)
        },
      ),
      tool(
        'getEvents',
        'Reads what happened since the last time it asked.',
        async ({ bars, call, look, before }) => {
          await before('subscribeEvents', {
            events: ['drawingsChange', 'indicatorComputeComplete'],
          })
          await before('addDrawing', trend(bars))
          await before('addIndicator', BANDS)
          await look()
          await call('getEvents')
        },
      ),
      tool(
        'unsubscribeEvents',
        'Has heard enough.',
        async ({ before, look, call }) => {
          await before('subscribeEvents', { events: ['drawingsChange'] })
          await look()
          await call('unsubscribeEvents', { events: ['drawingsChange'] })
        },
      ),
    ],
  },
]

async function twoPanes({ before, look }: Agent) {
  await before('addPane', { id: 'strength', label: 'Strength' })
  await before('addPane', { id: 'volume', label: 'Volume' })
  await before('addIndicator', { ...RSI, paneId: 'strength' })
  await before('addIndicator', {
    type: 'Volume',
    seriesId,
    pane: 'separate',
    paneId: 'volume',
    color: '#40c786',
  })
  await look()
}
