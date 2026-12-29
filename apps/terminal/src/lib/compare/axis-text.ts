// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the price axis says.
 *
 * The chart hands over the value of its SCALE, which is a price only on a scale
 * of prices. Written as one anyway, two compared pairs met at "101.2003", which
 * is neither what they cost nor how far they moved.
 */
import type {
  CompareMode,
  PriceScaleMode,
} from '@pairlens/fast-financial-charts/types'
import { formatMove } from '@/lib/format-move'

export type AxisText = (value: number) => string

const move: AxisText = (value) => formatMove(value)
const index: AxisText = (value) => value.toFixed(2)
/** The scale counts from 100. People count from nothing. */
const indexAsMove: AxisText = (value) => formatMove(value - 100)

export function axisText({
  comparing,
  compareMode,
  priceScaleMode,
  price,
}: {
  /** More than one line is drawn. */
  comparing: boolean
  compareMode: CompareMode
  priceScaleMode: PriceScaleMode
  price: AxisText
}): AxisText {
  // Compared lines share an index or an axis of prices, whatever the scale of
  // the chart is set to. On scales of their own the axis is the first line's.
  if (comparing && compareMode === 'indexed') return indexAsMove
  if (comparing && compareMode === 'price') return price
  if (priceScaleMode === 'percentage') return move
  if (priceScaleMode === 'indexedTo100') return index
  return price
}
