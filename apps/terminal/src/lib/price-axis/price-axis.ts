// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the price axis of a chart shows, and how it is spaced.
 *
 * To whoever reads a chart these are two questions: price, market cap or how
 * far it moved, and evenly spaced or logarithmic. The chart library has one
 * setting for half of both (`PriceScaleMode`), market cap is another, and lines
 * that are compared bring a third. They used to be three controls that knew
 * nothing of each other, so "Price" was lit over an axis of percentages.
 *
 * Here they are one answer. How it is spaced belongs to the money: percentages
 * are evenly spaced, as everywhere else, and going back to prices finds the
 * logarithm where it was left.
 */
import type {
  CompareMode,
  PriceScaleMode,
} from '@pairlens/fast-financial-charts/types'
import type { ChartValue } from '@/lib/market-cap/cap-scale'

export type AxisReading = ChartValue | 'percent' | 'index'

/** Everything that is remembered about the axis, as it is saved. */
export type AxisChoice = {
  scaleMode: PriceScaleMode
  value: ChartValue
  compareMode: CompareMode
  /** Whether prices were logarithmic when the axis left them. */
  logPrices: boolean
}

export type AxisSituation = {
  /** More than one line is drawn. */
  comparing: boolean
  /** Somebody knows the supply, so there is a market cap to show. */
  hasCap: boolean
  /**
   * How compared lines were drawn the last time the axis was in money. A scale
   * each before that, with the first one's on the axis: on one axis of prices
   * bitcoin presses everything beside it flat.
   */
  moneyCompare: MoneyCompare
}

export type MoneyCompare = Exclude<CompareMode, 'indexed'>

const isMoney = (reading: AxisReading): reading is ChartValue =>
  reading === 'price' || reading === 'marketCap'

/** What is written on the axis right now. */
export function axisReading(
  { scaleMode, value, compareMode }: AxisChoice,
  { comparing, hasCap }: AxisSituation,
): AxisReading {
  // Compared lines share one axis, whatever the chart itself is set to.
  if (comparing && compareMode === 'indexed') return 'percent'
  if (comparing && compareMode === 'price') return 'price'
  if (scaleMode === 'percentage') return 'percent'
  if (scaleMode === 'indexedTo100') return 'index'
  return value === 'marketCap' && hasCap ? 'marketCap' : 'price'
}

/** Whether the axis is logarithmic right now. */
export function isLogAxis(
  { scaleMode, compareMode }: AxisChoice,
  { comparing }: AxisSituation,
): boolean {
  if (comparing && compareMode === 'indexed') return false
  return scaleMode === 'logarithmic'
}

const pricesOf = (choice: AxisChoice): PriceScaleMode => {
  if (choice.scaleMode === 'normal' || choice.scaleMode === 'logarithmic') {
    return choice.scaleMode
  }
  return choice.logPrices ? 'logarithmic' : 'normal'
}

/** Compared lines in percent have no money on their axis, so they leave it. */
const withMoney = (
  { compareMode }: AxisChoice,
  { comparing, moneyCompare }: AxisSituation,
): CompareMode =>
  comparing && compareMode === 'indexed' ? moneyCompare : compareMode

/** The choice after somebody asked for something else on the axis. */
export function showOnAxis(
  choice: AxisChoice,
  reading: AxisReading,
  situation: AxisSituation,
): AxisChoice {
  if (isMoney(reading)) {
    const compareMode = withMoney(choice, situation)
    // Lines on one axis of prices cannot be read in the first one's supply.
    const apart = situation.comparing && reading === 'marketCap'
    return {
      ...choice,
      value: reading,
      scaleMode: pricesOf(choice),
      compareMode: apart ? 'dual-axis' : compareMode,
    }
  }
  // Only the lines change. Without them the chart is as it was before.
  if (situation.comparing) return { ...choice, compareMode: 'indexed' }
  return {
    ...choice,
    scaleMode: reading === 'percent' ? 'percentage' : 'indexedTo100',
    logPrices: pricesOf(choice) === 'logarithmic',
  }
}

/** The choice after Log was switched. It is about money, so it brings it back. */
export function spaceAxis(
  choice: AxisChoice,
  log: boolean,
  situation: AxisSituation,
): AxisChoice {
  return {
    ...choice,
    scaleMode: log ? 'logarithmic' : 'normal',
    logPrices: log,
    compareMode: withMoney(choice, situation),
  }
}

/** The one word the chart library and the assistant have for all of it. */
export function applyScaleMode(
  choice: AxisChoice,
  mode: PriceScaleMode,
  situation: AxisSituation,
): AxisChoice {
  if (mode === 'percentage') return showOnAxis(choice, 'percent', situation)
  if (mode === 'indexedTo100') return showOnAxis(choice, 'index', situation)
  return spaceAxis(choice, mode === 'logarithmic', situation)
}
