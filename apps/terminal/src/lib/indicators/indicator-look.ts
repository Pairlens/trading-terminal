// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How an indicator looks everywhere it shows up: its colour, its short name
 * and the one number it is read by.
 *
 * The list beside the chart, the name on the plot, the settings block and the
 * templates all ask here, so EMA 20 is the same word in the same colour in all
 * four.
 */
import { getIndicatorDisplayLabel } from './custom-indicator-definitions'
import { isCustomIndicatorType } from './custom-indicator-registry'
import type {
  IndicatorInstanceInput,
  IndicatorParams,
  IndicatorValuePoint,
} from '@pairlens/fast-financial-charts/types'

/**
 * The colours a line can take, in the order they are handed out.
 *
 * The same eight in dark and in light: each carries ink text, so a line, its
 * name and its settings block can all be one colour. Green and red are not
 * here, because on a chart those two mean up and down.
 */
export const INDICATOR_HUES = [
  '#929bf5',
  '#a09b95',
  '#ef852e',
  '#53cae1',
  '#d58be6',
  '#add658',
  '#ddb049',
  '#f79497',
] as const

/** The first colour nothing on the chart is using. */
export function freeHue(taken: Iterable<string | undefined>): string {
  const used = new Set<string>()
  let count = 0
  for (const color of taken) {
    if (!color) continue
    used.add(color.toLowerCase())
    count += 1
  }
  return (
    INDICATOR_HUES.find((hue) => !used.has(hue)) ??
    INDICATOR_HUES[count % INDICATOR_HUES.length]
  )
}

/**
 * Give a colour to every indicator that has none. What was saved before lines
 * had colours of their own comes back without one, and would otherwise all be
 * drawn in the engine's same blue.
 */
export function withHues<T extends { color?: string }>(
  list: ReadonlyArray<T>,
): Array<T & { color: string }> {
  const taken = list.map((entry) => entry.color)
  return list.map((entry) => {
    const color = entry.color ?? freeHue(taken)
    if (!entry.color) taken.push(color)
    return { ...entry, color }
  })
}

/** Names that do not read well as their type code. */
const SHORT_NAMES: Record<string, string> = {
  BollingerBands: 'Bollinger',
  BBPercent: 'Bollinger %B',
  BBWidth: 'Bollinger Width',
  KeltnerChannels: 'Keltner',
  DonchianChannels: 'Donchian',
  StochRSI: 'Stoch RSI',
  SuperTrend: 'SuperTrend',
  ZigZag: 'ZigZag',
  McGinleyDynamic: 'McGinley',
  WilliamsR: 'Williams %R',
  ParabolicSAR: 'SAR',
  MACross: 'MA Cross',
  EMACross: 'EMA Cross',
  MAWithEMACross: 'MA and EMA Cross',
  GuppyMMA: 'Guppy',
  MovingAverageHamming: 'Hamming MA',
  MovingAverageChannel: 'MA Channel',
  MovingAverageMultiple: 'MA ×5',
  FiftyTwoWeekHighLow: '52W High Low',
  LinearRegressionCurve: 'LinReg',
  LinearRegressionSlope: 'LinReg Slope',
  RelativeVolatilityIndex: 'Relative Volatility',
  SMIErgodic: 'SMI',
  AccumulativeSwingIndex: 'Swing Index',
  RankCorrelationIndex: 'Rank Correlation',
  TrendStrengthIndex: 'Trend Strength',
}

export function indicatorShortName(type: string): string {
  if (isCustomIndicatorType(type)) return getIndicatorDisplayLabel(type)
  return (
    SHORT_NAMES[type] ??
    // "HistoricalVolatility" is two words; "EMA" and "ADX" are one.
    type.replace(/([a-z])([A-Z])/g, '$1 $2')
  )
}

/** "EMA 20", "MACD 12 26 9": the way a trader says it out loud. */
export function indicatorChipLabel(
  type: string,
  params: IndicatorParams | undefined,
): string {
  const said = Object.values(params ?? {}).filter(
    (value) => typeof value === 'number',
  )
  return [indicatorShortName(type), ...said].join(' ')
}

/** The outputs one number can stand for, the best one first. */
const MAIN_OUTPUTS = [
  'value',
  'middle',
  'basis',
  'macd',
  'k',
  'adx',
  'pp',
  'fast',
  'sma',
  'tenkan',
  'lips',
  'stopLong',
  'aroonUp',
  'plus',
  'plusDI',
]

/** The number a point is read by, or null while there is none. */
export function mainValue(
  point: IndicatorValuePoint | null | undefined,
): number | null {
  if (!point) return null
  for (const key of MAIN_OUTPUTS) {
    const value = point[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  for (const [key, value] of Object.entries(point)) {
    if (key === 'ts') continue
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return null
}

const compact = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 2,
})

/** A number that is not a price: an oscillator, a width, a volume. */
export function formatIndicatorNumber(value: number): string {
  const size = Math.abs(value)
  if (size >= 100_000) return compact.format(value)
  const digits = size >= 1000 ? 0 : size >= 10 ? 1 : size >= 1 ? 2 : 3
  return value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

/** Two indicators are the same one when they compute the same thing. */
export function sameIndicator(
  a: Pick<IndicatorInstanceInput, 'type' | 'params'>,
  b: Pick<IndicatorInstanceInput, 'type' | 'params'>,
): boolean {
  if (a.type !== b.type) return false
  const left = a.params ?? {}
  const right = b.params ?? {}
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => left[key] === right[key])
  )
}
