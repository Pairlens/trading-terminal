// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Which candles of the made-up market are on a picture. They are counted from
// its end, so the picture and the chart that opens out of it agree.
import type { BuiltInIndicatorType } from '@pairlens/fast-financial-charts'
import type { Cells } from './shelves'

/** So many candles before the last one, and how many from there. */
export interface Scene {
  from: number
  bars: number
}

/** A fall, a rise and a fall again. */
const SMALL: Scene = { from: 238, bars: 56 }
const BIG: Scene = { from: 294, bars: 118 }
/** After midnight, for what is counted from the day before. */
const MORNING: Scene = { from: 118, bars: 118 }

/** For one of the indicators, on a card of so many cells. */
export function sceneFor(type: BuiltInIndicatorType, cells: Cells): Scene {
  if (type === 'PivotPoints') return MORNING
  return cells === 1 ? SMALL : BIG
}
export const INDICATOR_SCENES = [SMALL, BIG, MORNING]
