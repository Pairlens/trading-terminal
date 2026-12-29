// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How a chart writes the numbers it draws.
 *
 * One answer for the axis, the crosshair, the row of the bar, the indicators,
 * the menu and a measurement, so none of them says a price beside an axis of
 * market caps.
 */
import type { CapScale } from './cap-scale'
import { formatQuickMeasureDelta } from '@/lib/chart-quick-measure'
import {
  formatChartPrice,
  formatPredictionChartPrice,
} from '@/lib/format-price'

export type ChartText = {
  /** A value of the chart, where the axis stands beside it. */
  value: (price: number) => string
  /** The same where it stands alone. A cap has its price behind it. */
  named: (price: number) => string
  /** How far it is from one price to another, with its sign. */
  move: (delta: number, from: number) => string
}

const UNITS: ReadonlyArray<[number, string]> = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
]

/** Enough to tell two lines of a zoomed in axis apart. */
const DIGITS = 5

/**
 * `$1.7612T`, `$98.452B`, `$45.312K`. Always five figures, so an axis lines up
 * and never needs more room than a price does.
 */
export function formatMarketCap(value: number, sign: string): string {
  if (!Number.isFinite(value)) return '--'
  // Rounded first: 999,999 is a million, and not "1000.0K".
  const size = Number(Math.abs(value).toPrecision(DIGITS))
  const minus = value < 0 && size >= 0.005 ? '-' : ''
  const [unit, letter] = UNITS.find(([from]) => size >= from) ?? [1, '']
  const shown = size / unit
  const whole = shown >= 100 ? 3 : shown >= 10 ? 2 : 1
  const decimals = letter ? DIGITS - whole : 2
  return `${minus}${sign}${shown.toFixed(decimals)}${letter}`
}

export function chartText({
  prediction,
  cap,
}: {
  /** A probability, written in cents. */
  prediction: boolean
  /** Set when the chart is read in market cap. */
  cap: CapScale | null
}): ChartText {
  const price = prediction ? formatPredictionChartPrice : formatChartPrice
  if (!cap) {
    return {
      value: price,
      named: price,
      move: (delta, from) => formatQuickMeasureDelta(delta, from, prediction),
    }
  }
  const value = (at: number) => formatMarketCap(at * cap.supply, cap.sign)
  return {
    value,
    named: (at) => `${value(at)} (${price(at)})`,
    move: (delta) => `${delta > 0 ? '+' : ''}${value(delta)}`,
  }
}
