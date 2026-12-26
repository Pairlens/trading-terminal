// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// All 91 indicators of the library, with the numbers you can turn. A test
// compares this list with the library's own.
import { SERIES } from '../market'
import type { Look } from '../look'
import type {
  BuiltInIndicatorType,
  IndicatorInstanceInput,
} from '@pairlens/fast-financial-charts'

/** A number of an indicator, and how far its slider goes. */
export interface Dial {
  key: string
  name: string
  start: number
  min: number
  max: number
  step: number
}

export interface Indicator {
  type: BuiltInIndicatorType
  name: string
  /** On the price, or in a pane of its own under it. */
  pane: 'overlay' | 'separate'
  dials: ReadonlyArray<Dial>
}

const dial = (
  key: string,
  name: string,
  start: number,
  max = Math.max(60, start * 3),
  min = 2,
  step = 1,
): Dial => ({ key, name, start, min, max, step })
const length = (start: number, max?: number) =>
  dial('period', 'Length', start, max)
const width = (key: string, start: number) =>
  dial(key, 'Width', start, 5, 0.5, 0.1)
const fast = (start: number) => dial('fast', 'Fast', start, 40)
const slow = (start: number) => dial('slow', 'Slow', start, 100)

const on = (
  type: BuiltInIndicatorType,
  name: string,
  ...dials: Array<Dial>
): Indicator => ({ type, name, pane: 'overlay', dials })
const under = (
  type: BuiltInIndicatorType,
  name: string,
  ...dials: Array<Dial>
): Indicator => ({ type, name, pane: 'separate', dials })

export const GROUPS: ReadonlyArray<{
  name: string
  indicators: ReadonlyArray<Indicator>
}> = [
  {
    name: 'Moving averages',
    indicators: [
      on('EMA', 'EMA', length(21, 200)),
      on('SMA', 'SMA', length(20, 200)),
      on('WMA', 'WMA', length(20, 200)),
      on('DEMA', 'DEMA', length(20, 200)),
      on('TEMA', 'TEMA', length(20, 200)),
      on('HMA', 'Hull', length(9, 100)),
      on('VWAP', 'VWAP'),
      on('VWMA', 'VWMA', length(20, 200)),
      on(
        'ALMA',
        'ALMA',
        length(9, 100),
        dial('offset', 'Offset', 0.85, 1, 0, 0.05),
        dial('sigma', 'Sigma', 6, 12, 1),
      ),
      on('KAMA', 'KAMA', length(10, 100), fast(2), slow(30)),
      on('SMMA', 'SMMA', length(7, 100)),
      on('LSMA', 'LSMA', length(25, 200)),
      on('McGinleyDynamic', 'McGinley', length(14, 100)),
      on('MovingAverageHamming', 'Hamming', length(20, 200)),
      on('MovingAverageChannel', 'MA channel', length(20, 200)),
      on('MovingAverageMultiple', 'Five averages'),
      on('GuppyMMA', 'Guppy'),
    ],
  },
  {
    name: 'Bands and channels',
    indicators: [
      on('BollingerBands', 'Bollinger', length(20, 100), width('stdDev', 2)),
      on('DonchianChannels', 'Donchian', length(20, 100)),
      on('KeltnerChannels', 'Keltner', length(20, 100), width('multiplier', 2)),
      on(
        'Envelopes',
        'Envelopes',
        length(20, 100),
        dial('deviation', 'Width in %', 1, 10, 0.2, 0.1),
      ),
      on('PriceChannel', 'Price channel', length(20, 100)),
    ],
  },
  {
    name: 'Trend',
    indicators: [
      on('SuperTrend', 'SuperTrend', length(10, 50), width('multiplier', 3)),
      on(
        'Ichimoku',
        'Ichimoku cloud',
        dial('tenkanPeriod', 'Turning', 9, 40),
        dial('kijunPeriod', 'Base', 26, 80),
        dial('senkouBPeriod', 'Cloud', 52, 120),
      ),
      on(
        'ParabolicSAR',
        'Parabolic SAR',
        dial('afStep', 'Step', 0.02, 0.1, 0.005, 0.005),
        dial('afMax', 'Most', 0.2, 0.5, 0.05, 0.05),
      ),
      on('Alligator', 'Alligator'),
      on('WilliamsFractal', 'Fractals', length(2, 10)),
      on('ZigZag', 'Zig zag', dial('deviation', 'Turns in %', 1, 10, 0.2, 0.1)),
      on(
        'ChandeKrollStop',
        'Chande Kroll stop',
        dial('atrPeriod', 'Length', 10, 50),
      ),
      on(
        'MACross',
        'MA cross',
        dial('fastPeriod', 'Fast', 9, 50),
        dial('slowPeriod', 'Slow', 21, 100),
      ),
      on(
        'EMACross',
        'EMA cross',
        dial('fastPeriod', 'Fast', 9, 50),
        dial('slowPeriod', 'Slow', 21, 100),
      ),
      on(
        'MAWithEMACross',
        'MA with EMA cross',
        dial('smaPeriod', 'SMA', 10, 50),
        dial('emaPeriod', 'EMA', 21, 100),
      ),
    ],
  },
  {
    name: 'Momentum',
    indicators: [
      under('RSI', 'RSI', length(14, 60)),
      under(
        'MACD',
        'MACD',
        fast(12),
        slow(26),
        dial('signal', 'Signal', 9, 40),
      ),
      under(
        'Stochastic',
        'Stochastic',
        dial('kPeriod', 'Length', 14, 60),
        dial('smooth', 'Smooth', 3, 12, 1),
      ),
      under(
        'StochRSI',
        'Stochastic RSI',
        dial('rsiPeriod', 'RSI', 14, 60),
        dial('stochPeriod', 'Length', 14, 60),
      ),
      under('WilliamsR', 'Williams %R', length(14)),
      under('CCI', 'CCI', length(20)),
      under('MFI', 'Money flow', length(14)),
      under('Momentum', 'Momentum', length(10)),
      under('ROC', 'Rate of change', length(12)),
      under('Aroon', 'Aroon', length(25)),
      under('ADX', 'ADX', length(14)),
      under('DirectionalMovement', 'Directional movement', length(14)),
      under('TRIX', 'TRIX', length(15)),
      under('BBPercent', 'Bollinger %B', length(20), width('stdDev', 2)),
      under('AwesomeOscillator', 'Awesome', fast(5), slow(34)),
      under('AcceleratorOscillator', 'Accelerator', fast(5), slow(34)),
      under('ChoppinessIndex', 'Choppiness', length(14)),
      under('FisherTransform', 'Fisher', length(9)),
      under('VortexIndicator', 'Vortex', length(14)),
      under(
        'UltimateOscillator',
        'Ultimate',
        dial('period1', 'Short', 7, 30),
        dial('period2', 'Middle', 14, 60),
        dial('period3', 'Long', 28, 100),
      ),
      under(
        'CoppockCurve',
        'Coppock',
        dial('longPeriod', 'Long', 14, 60),
        dial('shortPeriod', 'Short', 11, 40),
      ),
      under('KST', 'KST'),
      under('ElderForceIndex', 'Elder force', length(13)),
      under('DPO', 'DPO', length(20)),
      under('CMO', 'CMO', length(9)),
      under('RVI', 'RVI', length(10)),
      under(
        'TSI',
        'TSI',
        dial('longPeriod', 'Long', 25, 80),
        dial('shortPeriod', 'Short', 13, 40),
      ),
      under(
        'SMIErgodic',
        'SMI Ergodic',
        dial('longPeriod', 'Long', 20, 80),
        dial('shortPeriod', 'Short', 5, 40),
      ),
      under('ConnorsRSI', 'Connors RSI', dial('rsiPeriod', 'RSI', 3, 20)),
      under('BalanceOfPower', 'Balance of power', length(14)),
      under('RelativeVolatilityIndex', 'Relative volatility', length(10)),
      under('MassIndex', 'Mass index', dial('sumPeriod', 'Length', 25, 60)),
      under('PriceOscillator', 'Price oscillator', fast(12), slow(26)),
      under('TrendStrengthIndex', 'Trend strength', length(14)),
      under('RankCorrelationIndex', 'Rank correlation', length(14)),
    ],
  },
  {
    name: 'Volume',
    indicators: [
      under('Volume', 'Volume'),
      under('OBV', 'OBV'),
      under('AD', 'A/D'),
      under('CMF', 'Chaikin money flow', length(20)),
      under('ChaikinOscillator', 'Chaikin oscillator', fast(3), slow(10)),
      under('KlingerOscillator', 'Klinger', fast(34), slow(55)),
      under('PVT', 'PVT'),
      under('EaseOfMovement', 'Ease of movement', length(14)),
      under('VolumeOscillator', 'Volume oscillator', fast(5), slow(10)),
      under('NetVolume', 'Net volume'),
    ],
  },
  {
    name: 'Volatility',
    indicators: [
      under('ATR', 'ATR', length(14)),
      under('BBWidth', 'Bollinger width', length(20), width('stdDev', 2)),
      under('HistoricalVolatility', 'Historical', length(20)),
      under('StandardDeviation', 'Standard deviation', length(20)),
      under('ChaikinVolatility', 'Chaikin', dial('emaPeriod', 'Length', 10)),
      on('PivotPoints', 'Pivot points'),
      on('FiftyTwoWeekHighLow', '52 week high and low', length(252, 400)),
    ],
  },
  {
    name: 'Statistics',
    indicators: [
      on('LinearRegressionCurve', 'Regression curve', length(25, 200)),
      under('LinearRegressionSlope', 'Regression slope', length(25)),
      on('AveragePrice', 'Average price'),
      on('MedianPrice', 'Median price'),
      on('TypicalPrice', 'Typical price'),
      under('AccumulativeSwingIndex', 'Swing index'),
      under('MajorityRule', 'Majority rule', length(14)),
    ],
  },
]

export const ALL: ReadonlyArray<Indicator> = GROUPS.flatMap(
  ({ indicators }) => indicators,
)
const BY_TYPE = new Map(ALL.map((one) => [one.type, one]))
export const indicatorOf = (type: BuiltInIndicatorType) => BY_TYPE.get(type)!

/** An indicator that is on the chart. */
export interface Worn {
  type: BuiltInIndicatorType
  /** The numbers somebody turned. The rest are the ones it starts with. */
  params?: Readonly<Record<string, number>>
  /** Which of the inks of the look it is drawn in. */
  ink: number
}

export const paramsOf = ({ type, params }: Worn): Record<string, number> => ({
  ...Object.fromEntries(
    indicatorOf(type).dials.map((one) => [one.key, one.start]),
  ),
  ...params,
})

export const inkOf = (look: Look, ink: number) =>
  look.inks[ink % look.inks.length]

/** The way the library wants it. */
export const instanceOf = (
  one: Worn,
  look: Look,
): IndicatorInstanceInput & { id: string } => ({
  id: one.type,
  type: one.type,
  seriesId: SERIES,
  pane: indicatorOf(one.type).pane,
  params: paramsOf(one),
  color: inkOf(look, one.ink),
})

/** Everybody who looks for "%b" or "moving" finds something. */
export function find(words: string): typeof GROUPS {
  const wanted = words.trim().toLowerCase()
  if (!wanted) return GROUPS
  const has = (text: string) => text.toLowerCase().includes(wanted)
  return GROUPS.flatMap(({ name, indicators }) => {
    const found = has(name)
      ? indicators
      : indicators.filter((one) => has(one.name) || has(one.type))
    return found.length ? [{ name, indicators: found }] : []
  })
}

/** The ones with a button of their own wear the colour of that button. */
const USUAL: { [Type in BuiltInIndicatorType]?: number } = {
  EMA: 0,
  BollingerBands: 1,
  RSI: 2,
  Volume: 6,
}

/** Every one that is not on it yet, each in the first ink nobody else wears. */
export function add(
  worn: ReadonlyArray<Worn>,
  ...types: ReadonlyArray<BuiltInIndicatorType>
): ReadonlyArray<Worn> {
  const fresh = types.filter((type) => !worn.some((one) => one.type === type))
  const taken = new Set([
    ...worn.map(({ ink }) => ink),
    ...fresh.flatMap((type) => USUAL[type] ?? []),
  ])
  let free = 0
  return [
    ...worn,
    ...fresh.map((type) => {
      if (type in USUAL) return { type, ink: USUAL[type]! }
      while (taken.has(free)) free += 1
      taken.add(free)
      return { type, ink: free }
    }),
  ]
}

export const without = (
  worn: ReadonlyArray<Worn>,
  type: BuiltInIndicatorType,
) => worn.filter((one) => one.type !== type)
