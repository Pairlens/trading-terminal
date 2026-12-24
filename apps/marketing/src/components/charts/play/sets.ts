// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Ready-made charts: a question about the market, and the indicators that
// answer it together.
import { FIRST_DRAWINGS } from '../bench'
import { SERIES } from '../market'
import { add } from './indicators'
import type {
  BuiltInIndicatorType,
  ChartBar,
  ChartType,
  DrawingObject,
  DrawingPoint,
} from '@pairlens/fast-financial-charts'
import type { Hue } from '@pairlens/design-system/classes'
import type { Worn } from './indicators'

export interface ChartSet {
  id: string
  name: string
  /** What is in it, in a few words. */
  of: string
  hue: Hue
  type: ChartType
  worn: ReadonlyArray<Worn>
  /** What somebody would draw on it. */
  drawings?: (bars: ReadonlyArray<ChartBar>) => ReadonlyArray<DrawingObject>
  /** A small picture of it, in a 96 by 40 box. */
  drawn: ReadonlyArray<string>
}

const wear = (
  ...types: Array<BuiltInIndicatorType | [BuiltInIndicatorType, Worn['params']]>
): ReadonlyArray<Worn> => {
  const names = types.map((one) => (typeof one === 'string' ? one : one[0]))
  return add([], ...names).map((one, at) => {
    const asked = types[at]
    return typeof asked === 'string' ? one : { ...one, params: asked[1] }
  })
}

/** Where the price turned around, by at least `share` of itself. The last one
 * is where it is now. */
export function turns(
  bars: ReadonlyArray<ChartBar>,
  share = 0.012,
): Array<DrawingPoint> {
  const found: Array<DrawingPoint> = []
  let up = true
  let end: DrawingPoint = { ts: bars[0].ts, price: bars[0].close }
  for (const { ts, high, low } of bars) {
    if (up ? high >= end.price : low <= end.price)
      end = { ts, price: up ? high : low }
    else if (
      up ? low < end.price * (1 - share) : high > end.price * (1 + share)
    ) {
      found.push(end)
      up = !up
      end = { ts, price: up ? high : low }
    }
  }
  return [...found, end]
}

const OURS = 'set:'
/** A drawing the page put there. It leaves with the set it came with. */
export const isOurs = ({ id }: DrawingObject) =>
  id.startsWith(OURS) || FIRST_DRAWINGS.includes(id)

type Shape = DrawingObject extends infer One
  ? One extends DrawingObject
    ? Omit<One, 'id' | 'seriesId' | 'color' | 'lineWidth' | 'visible'>
    : never
  : never
/** The colour comes from the look, later. */
const draw = (shape: Shape, lineWidth = 2) =>
  ({
    ...shape,
    id: `${OURS}${shape.type}`,
    seriesId: SERIES,
    color: '',
    lineWidth,
    visible: true,
  }) as DrawingObject

const MINUTES = 60_000

function chartist(bars: ReadonlyArray<ChartBar>): Array<DrawingObject> {
  const all = turns(bars.slice(-150))
  if (all.length < 5) return []
  // The biggest way up is the one worth talking about.
  const at = all
    .slice(0, -1)
    .reduce(
      (best, { price }, i) =>
        all[i + 1].price - price > all[best + 1].price - all[best].price
          ? i
          : best,
      0,
    )
  const low = all[at]
  const high = all[at + 1]
  const size = high.price - low.price
  const now = bars[bars.length - 1]
  return [
    draw({ type: 'fibonacci', points: [low, high] }, 1),
    draw({ type: 'gann-fan', points: [low, high] }, 1),
    draw({ type: 'elliott-wave', points: all.slice(-6) }),
    draw({
      type: 'callout',
      points: [
        low,
        { ts: low.ts + 34 * MINUTES, price: low.price + size * 0.16 },
      ],
      content: 'Should have bought here',
    }),
    draw({
      type: 'long-position',
      points: [
        { ts: now.ts - 16 * MINUTES, price: now.close - size * 0.2 },
        { ts: now.ts, price: now.close + size * 0.12 },
      ],
    }),
  ]
}

function levels(bars: ReadonlyArray<ChartBar>): Array<DrawingObject> {
  const all = turns(bars.slice(-150))
  if (all.length < 3) return []
  return [draw({ type: 'elliott-wave', points: all.slice(-6) })]
}

export const SETS: ReadonlyArray<ChartSet> = [
  {
    id: 'trend',
    name: 'Follow the trend',
    of: 'SuperTrend, two averages, MACD',
    hue: 'gold',
    type: 'candles',
    worn: wear('EMA', ['SMA', { period: 50 }], 'SuperTrend', 'MACD'),
    drawn: [
      'M2 34C22 30 30 30 44 20S76 8 94 5',
      'M2 38C26 36 40 32 56 25S82 15 94 13',
    ],
  },
  {
    id: 'bands',
    name: 'Inside the bands',
    of: 'Bollinger, Keltner, %B',
    hue: 'cyan',
    type: 'hollowCandles',
    worn: wear('KeltnerChannels', 'BollingerBands', 'BBPercent'),
    drawn: [
      'M2 14C20 2 34 16 50 8S78 4 94 12',
      'M2 22C20 14 34 24 50 18S78 14 94 21',
      'M2 32C20 26 34 38 50 30S78 26 94 32',
    ],
  },
  {
    id: 'cloud',
    name: 'Into the cloud',
    of: 'Ichimoku on Heikin Ashi',
    hue: 'iris',
    type: 'heikinAshi',
    worn: wear('Ichimoku', 'RSI'),
    drawn: [
      'M2 30C18 16 30 28 46 18S74 6 94 10L94 20C74 18 64 28 46 32S18 28 2 36Z',
    ],
  },
  {
    id: 'averages',
    name: 'Every average',
    of: 'Twelve kinds at once',
    hue: 'orange',
    type: 'line',
    worn: wear(
      'EMA',
      ['SMA', { period: 30 }],
      ['WMA', { period: 40 }],
      ['DEMA', { period: 50 }],
      ['TEMA', { period: 60 }],
      'HMA',
      ['VWMA', { period: 70 }],
      'ALMA',
      'KAMA',
      ['SMMA', { period: 30 }],
      ['LSMA', { period: 80 }],
      'McGinleyDynamic',
    ),
    drawn: [
      'M2 34C20 6 40 38 58 16S84 8 94 4',
      'M2 34C22 14 42 36 60 20S84 14 94 10',
      'M2 35C24 20 44 34 62 24S84 20 94 16',
      'M2 36C26 26 46 34 64 28S84 26 94 22',
    ],
  },
  {
    id: 'turns',
    name: 'Where it turns',
    of: 'Parabolic SAR, fractals, waves',
    hue: 'magenta',
    type: 'candles',
    worn: wear('ParabolicSAR', 'WilliamsFractal', 'Stochastic'),
    drawings: levels,
    drawn: ['M2 32L22 8L40 30L62 6L78 24L94 10'],
  },
  {
    id: 'volume',
    name: 'Follow the volume',
    of: 'VWMA, volume, OBV',
    hue: 'green',
    type: 'candles',
    worn: wear(['VWMA', { period: 30 }], 'Volume', 'OBV'),
    drawn: [
      'M6 38V26M18 38V18M30 38V30M42 38V12M54 38V22M66 38V6M78 38V16M90 38V24',
    ],
  },
  {
    id: 'drawn',
    name: 'Draw all over it',
    of: 'Fibonacci, Elliott, Gann, a trade',
    hue: 'cyan',
    type: 'hollowCandles',
    worn: wear('EMA'),
    drawings: chartist,
    drawn: ['M4 38L92 4M4 38L92 22M4 38L58 2', 'M4 38C28 10 44 40 60 18'],
  },
  {
    id: 'everything',
    name: 'Everything at once',
    of: 'Eleven on it, three under it',
    hue: 'gold',
    type: 'candles',
    worn: wear(
      'BollingerBands',
      'EMA',
      'GuppyMMA',
      'Ichimoku',
      'KeltnerChannels',
      'SuperTrend',
      'ParabolicSAR',
      'DonchianChannels',
      'WilliamsFractal',
      'HMA',
      ['LSMA', { period: 60 }],
      'MACD',
      'RSI',
      'Stochastic',
    ),
    drawn: [
      'M2 34C22 30 30 30 44 20S76 8 94 5',
      'M2 10C20 26 40 4 58 26S82 30 94 34',
      'M2 22H94M20 4V38M48 4V38M76 4V38',
    ],
  },
]

/** What "Surprise me" picks from: enough to look at, never a wall of lines. */
const ON: ReadonlyArray<BuiltInIndicatorType> = [
  'BollingerBands',
  'DonchianChannels',
  'EMA',
  'GuppyMMA',
  'HMA',
  'Ichimoku',
  'KeltnerChannels',
  'LinearRegressionCurve',
  'MovingAverageChannel',
  'ParabolicSAR',
  'SuperTrend',
  'VWAP',
  'ZigZag',
]
const UNDER: ReadonlyArray<BuiltInIndicatorType> = [
  'ADX',
  'Aroon',
  'AwesomeOscillator',
  'CCI',
  'CMF',
  'FisherTransform',
  'MACD',
  'OBV',
  'RSI',
  'Stochastic',
  'Volume',
  'VortexIndicator',
]
const CHARTS: ReadonlyArray<ChartType> = [
  'candles',
  'heikinAshi',
  'hollowCandles',
  'bar',
  'line',
  'area',
  'hlcArea',
  'baseline',
  'highLow',
]

const some = <T>(from: ReadonlyArray<T>, count: number): Array<T> => {
  const left = [...from]
  return Array.from(
    { length: count },
    () => left.splice(Math.floor(Math.random() * left.length), 1)[0],
  )
}

export function surprise(): Pick<ChartSet, 'type' | 'worn' | 'drawings'> {
  const types = [
    ...some(ON, 1 + Math.floor(Math.random() * 3)),
    ...some(UNDER, 1 + Math.floor(Math.random() * 2)),
  ]
  return {
    type: some(CHARTS, 1)[0],
    worn: wear(...types),
    drawings: some([levels, chartist, undefined, undefined], 1)[0],
  }
}
