// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// /charts/indicators: every indicator of the library with its whole name and
// one sentence about what its code works out. A new one without words here
// stops the build.
import { GROUPS } from '../play/indicators'
import { slugOf } from './shelves'
import type { BuiltInIndicatorType } from '@pairlens/fast-financial-charts'
import type { Indicator } from '../play/indicators'
import type { Item, Shelf } from './shelves'

const WORDS: Record<BuiltInIndicatorType, readonly [string, string]> = {
  EMA: [
    'Exponential Moving Average (EMA)',
    'An average of the closes in which the newest ones count the most.',
  ],
  SMA: [
    'Simple Moving Average (SMA)',
    'The plain average of the last closes, each one worth the same.',
  ],
  WMA: [
    'Weighted Moving Average (WMA)',
    'Every close counts a little more than the one before it.',
  ],
  DEMA: [
    'Double Exponential Moving Average (DEMA)',
    'Two EMAs in one, so it lags behind the price less than one alone.',
  ],
  TEMA: [
    'Triple Exponential Moving Average (TEMA)',
    'Three EMAs in one. It lags even less, and turns even sooner.',
  ],
  HMA: [
    'Hull Moving Average (HMA)',
    'Smooth and quick at once, out of three weighted averages.',
  ],
  VWAP: [
    'Volume Weighted Average Price (VWAP)',
    'What buyers have paid on average since the first candle, big trades counting for more.',
  ],
  VWMA: [
    'Volume Weighted Moving Average (VWMA)',
    'An average of the last closes in which busy candles count for more.',
  ],
  ALMA: [
    'Arnaud Legoux Moving Average (ALMA)',
    'Weighs the closes along a bell curve. Offset moves the bell, sigma makes it narrow or wide.',
  ],
  KAMA: [
    "Kaufman's Adaptive Moving Average (KAMA)",
    'Quick while the price is going somewhere, slow while it is only shaking.',
  ],
  SMMA: [
    'Smoothed Moving Average (SMMA)',
    'An average with a long memory. Old closes fade, and never drop out.',
  ],
  LSMA: [
    'Least Squares Moving Average (LSMA)',
    'Where a straight line through the last closes ends, candle after candle.',
  ],
  McGinleyDynamic: [
    'McGinley Dynamic',
    'An average that changes its own speed to stay close to the price.',
  ],
  MovingAverageHamming: [
    'Hamming Moving Average',
    'The middle of the window counts the most, and both ends fade out.',
  ],
  MovingAverageChannel: [
    'Moving Average Channel',
    'The average high and the average low, with the price in between.',
  ],
  MovingAverageMultiple: [
    'Multiple Moving Averages',
    'Five simple averages at once: 10, 20, 50, 100 and 200 candles long.',
  ],
  GuppyMMA: [
    'Guppy Multiple Moving Average',
    'Six quick averages against six slow ones. Twelve lines in all.',
  ],

  BollingerBands: [
    'Bollinger Bands',
    'An average with a band on each side. The bands open when the price gets restless.',
  ],
  DonchianChannels: [
    'Donchian Channels',
    'The highest high and the lowest low of the last candles, and the middle of the two.',
  ],
  KeltnerChannels: [
    'Keltner Channels',
    'An EMA with a band on each side, as far away as a couple of usual candles.',
  ],
  Envelopes: [
    'Envelopes',
    'An average, and a line the same percentage above and below it.',
  ],
  PriceChannel: [
    'Price Channel',
    'The whole range of the last candles, as a channel around the price.',
  ],

  SuperTrend: [
    'SuperTrend',
    'One line under the price while it rises. When the trend breaks, it jumps over it.',
  ],
  Ichimoku: [
    'Ichimoku Cloud',
    'Five lines out of the middles of older ranges, and a cloud between two of them.',
  ],
  ParabolicSAR: [
    'Parabolic SAR',
    'Dots that run after the price, and change sides when they catch it.',
  ],
  Alligator: [
    'Williams Alligator',
    'Three smoothed averages pushed into the future: the jaw, the teeth and the lips.',
  ],
  WilliamsFractal: [
    'Williams Fractal',
    'Marks every high and low that sticks out from the candles next to it.',
  ],
  ZigZag: [
    'Zig Zag',
    'Joins the big turns with straight lines, and leaves out every small one.',
  ],
  ChandeKrollStop: [
    'Chande Kroll Stop',
    'Two stop lines, one for a long and one for a short, that leave room for the usual candle.',
  ],
  MACross: [
    'Moving Average Cross',
    'A fast and a slow simple average, to see one cross the other.',
  ],
  EMACross: [
    'EMA Cross',
    'A fast and a slow exponential average, which cross earlier than simple ones.',
  ],
  MAWithEMACross: [
    'MA with EMA Cross',
    'A simple average against an exponential one.',
  ],

  RSI: [
    'Relative Strength Index (RSI)',
    'How much of the latest movement went up, from 0 to 100.',
  ],
  MACD: [
    'Moving Average Convergence Divergence (MACD)',
    'The distance between a fast and a slow EMA, with a signal line and bars for the gap.',
  ],
  Stochastic: [
    'Stochastic Oscillator',
    'Where the close is between the latest low and the latest high, from 0 to 100.',
  ],
  StochRSI: [
    'Stochastic RSI',
    'Where the RSI is between its own latest low and high. It swings a lot more than the RSI.',
  ],
  WilliamsR: [
    'Williams %R',
    'How far the close is from the latest high, from 0 down to -100.',
  ],
  CCI: [
    'Commodity Channel Index (CCI)',
    'How far the price has gone from its average, compared with how far it usually goes.',
  ],
  MFI: [
    'Money Flow Index (MFI)',
    'An RSI that also looks at the volume, from 0 to 100.',
  ],
  Momentum: ['Momentum', 'The price now minus the price some candles ago.'],
  ROC: [
    'Rate of Change (ROC)',
    'How many percent the price is away from where it was some candles ago.',
  ],
  Aroon: [
    'Aroon',
    'How fresh the last high and the last low are, as two lines from 0 to 100.',
  ],
  ADX: [
    'Average Directional Index (ADX)',
    'How strong a trend is, whichever way it goes, next to the two lines that say which.',
  ],
  DirectionalMovement: [
    'Directional Movement',
    'The push upwards and the push downwards, as two lines.',
  ],
  TRIX: [
    'TRIX',
    'How fast an average that was smoothed three times is changing, with a signal line.',
  ],
  BBPercent: [
    'Bollinger Bands %B',
    'Where the price is between the two Bollinger Bands.',
  ],
  AwesomeOscillator: [
    'Awesome Oscillator',
    'The middle of the last few candles against the middle of many, as green and red bars.',
  ],
  AcceleratorOscillator: [
    'Accelerator Oscillator',
    'Whether the Awesome Oscillator is speeding up or slowing down.',
  ],
  ChoppinessIndex: [
    'Choppiness Index',
    'High while the price goes sideways, low while it is travelling.',
  ],
  FisherTransform: [
    'Fisher Transform',
    'Bends the price until its turns stand out as sharp peaks.',
  ],
  VortexIndicator: [
    'Vortex Indicator',
    'One line for rising movement and one for falling. They cross when the other side takes over.',
  ],
  UltimateOscillator: [
    'Ultimate Oscillator',
    'Buying pressure over a short, a middle and a long stretch, in one line from 0 to 100.',
  ],
  CoppockCurve: [
    'Coppock Curve',
    'Two rates of change added together and smoothed. It was made to find the bottom of a long fall.',
  ],
  KST: [
    'Know Sure Thing (KST)',
    'Four rates of change, from quick to slow, in one line with a signal.',
  ],
  ElderForceIndex: [
    'Elder Force Index',
    'How far each candle moved the price, times the volume it took.',
  ],
  DPO: [
    'Detrended Price Oscillator (DPO)',
    'Takes the trend out of the price, so only its waves are left.',
  ],
  CMO: [
    'Chande Momentum Oscillator (CMO)',
    'Gains against losses over the last candles, from -100 to 100.',
  ],
  RVI: [
    'Relative Vigor Index (RVI)',
    'The bodies of the latest candles against their whole length, with a signal line.',
  ],
  TSI: [
    'True Strength Index (TSI)',
    'Momentum smoothed twice, so there is little noise left in it.',
  ],
  SMIErgodic: [
    'SMI Ergodic Oscillator',
    'Momentum smoothed twice, over shorter stretches, with a signal line to cross.',
  ],
  ConnorsRSI: [
    'Connors RSI',
    'Three in one: a short RSI, how long the streak is, and how unusual the last move was.',
  ],
  BalanceOfPower: [
    'Balance of Power',
    'Who won the candle: how far it closed from its open, out of its whole range.',
  ],
  RelativeVolatilityIndex: [
    'Relative Volatility Index',
    'An RSI for volatility: how much of the shaking happened on the way up.',
  ],
  MassIndex: [
    'Mass Index',
    'Grows while the distance between high and low is getting wider.',
  ],
  PriceOscillator: [
    'Price Oscillator (PPO)',
    'The distance between a fast and a slow EMA, in percent.',
  ],
  TrendStrengthIndex: [
    'Trend Strength Index',
    'How many of the last candles closed higher than the one before, in percent.',
  ],
  RankCorrelationIndex: [
    'Rank Correlation Index (RCI)',
    'How steadily the price has been climbing or falling, from -100 to 100.',
  ],

  Volume: ['Volume', 'How much was traded in every candle.'],
  OBV: [
    'On-Balance Volume (OBV)',
    'Adds the volume of every candle that closes higher, and takes away the others.',
  ],
  AD: [
    'Accumulation / Distribution (A/D)',
    'Adds up the volume by where in its range each candle closed.',
  ],
  CMF: [
    'Chaikin Money Flow (CMF)',
    'Volume that closed near the high against volume that closed near the low.',
  ],
  ChaikinOscillator: [
    'Chaikin Oscillator',
    'The momentum of Accumulation/Distribution: a fast EMA of it minus a slow one.',
  ],
  KlingerOscillator: [
    'Klinger Oscillator',
    'Volume that lifts the price against volume that sinks it, with a signal line.',
  ],
  PVT: [
    'Price Volume Trend (PVT)',
    'Adds up the volume, each time by how many percent the price moved.',
  ],
  EaseOfMovement: [
    'Ease of Movement',
    'How far the price gets for the volume it takes.',
  ],
  VolumeOscillator: [
    'Volume Oscillator',
    'A short average of the volume against a longer one, in percent.',
  ],
  NetVolume: [
    'Net Volume',
    'The volume of every candle, up for a rise and down for a fall.',
  ],

  ATR: [
    'Average True Range (ATR)',
    'How far the price usually travels in one candle.',
  ],
  BBWidth: [
    'Bollinger Bands Width',
    'How far apart the two Bollinger Bands are.',
  ],
  HistoricalVolatility: [
    'Historical Volatility',
    'How widely the last moves are spread, in percent.',
  ],
  StandardDeviation: [
    'Standard Deviation',
    'How far the closes are scattered around their own average.',
  ],
  ChaikinVolatility: [
    'Chaikin Volatility',
    'Whether the distance between high and low is growing or shrinking.',
  ],
  PivotPoints: [
    'Pivot Points',
    'Seven levels for today, out of the high, the low and the close of yesterday.',
  ],
  FiftyTwoWeekHighLow: [
    '52 Week High/Low',
    'The highest and the lowest price of 252 candles, which is a year of trading days.',
  ],

  LinearRegressionCurve: [
    'Linear Regression Curve',
    'Fits a straight line through the last closes, and draws where it ends.',
  ],
  LinearRegressionSlope: [
    'Linear Regression Slope',
    'How steep a straight line through the last closes is.',
  ],
  AveragePrice: [
    'Average Price',
    'Open, high, low and close of every candle, divided by four.',
  ],
  MedianPrice: [
    'Median Price',
    'The middle between the high and the low of every candle.',
  ],
  TypicalPrice: [
    'Typical Price',
    'High, low and close of every candle, divided by three.',
  ],
  AccumulativeSwingIndex: [
    'Accumulative Swing Index (ASI)',
    'Gives every candle a score for its swing, and adds the scores up.',
  ],
  MajorityRule: [
    'Majority Rule',
    'How many of the last closes the price is above, in percent.',
  ],
}

/** What somebody wants to know, and the shelf that answers it. */
const ASKED: Record<string, Pick<Shelf, 'question' | 'answer' | 'on'>> = {
  'Moving averages': {
    question: 'Which way is the price trending?',
    answer: 'moving averages.',
    on: 'cyan',
  },
  'Bands and channels': {
    question: 'Is the price outside its usual range?',
    answer: 'bands and channels.',
    on: 'magenta',
  },
  Trend: {
    question: 'Did the trend just turn?',
    answer: 'trend indicators.',
    on: 'orange',
  },
  Momentum: {
    question: 'Is the rally losing steam?',
    answer: 'momentum indicators.',
    on: 'iris',
  },
  Volume: {
    question: 'How much trading is behind the move?',
    answer: 'volume indicators.',
    on: 'green',
  },
  Volatility: {
    question: 'How much does the price swing?',
    answer: 'volatility indicators.',
    on: 'magenta',
  },
  Statistics: {
    question: 'How steep is the trend?',
    answer: 'statistical indicators.',
    on: 'cyan',
  },
}

export interface IndicatorItem extends Item<BuiltInIndicatorType> {
  indicator: Indicator
}

/** The most spectacular one of a shelf goes first, and gets the most room. */
const FIRST: ReadonlyArray<BuiltInIndicatorType> = [
  'GuppyMMA',
  'BollingerBands',
  'Ichimoku',
  'MACD',
  'Volume',
  'ATR',
  'LinearRegressionCurve',
]

export const INDICATORS: ReadonlyArray<Shelf<IndicatorItem>> = GROUPS.map(
  ({ name, indicators }) => {
    const rank = ({ type }: Indicator) => (FIRST.includes(type) ? 0 : 1)
    const { question, answer, on } = ASKED[name]
    return {
      name,
      question,
      answer: `${indicators.length} ${answer}`,
      on,
      items: [...indicators]
        .sort((a, b) => rank(a) - rank(b))
        .map((indicator) => {
          const [whole, says] = WORDS[indicator.type]
          // "Relative Strength Index (RSI)" is at #rsi, where people guess it.
          const known = /\(([^)]+)\)$/.exec(whole)?.[1]
          return {
            slug: slugOf(known ?? whole),
            name: whole,
            says,
            type: indicator.type,
            indicator,
          }
        }),
    }
  },
)
