// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The list of drawings as it is read: what is on top lies in front. The
 * candles are a row of their own, and what stands below it is behind them.
 */
import { layersOf } from '@pairlens/fast-financial-charts/drawings'
import type {
  DrawingLayers,
  DrawingObject,
} from '@pairlens/fast-financial-charts/types'

/** No drawing has this id: the engine makes longer ones. */
export const CANDLES_ROW = 'candles'

/** From the front to the back. */
export function rowsOf(drawings: ReadonlyArray<DrawingObject>): Array<string> {
  const { behind, inFront } = layersOf([...drawings])
  return [...inFront.reverse(), CANDLES_ROW, ...behind.reverse()]
}

/** What the chart has to know for that list, which it reads from the back. */
export function layersFrom(rows: ReadonlyArray<string>): DrawingLayers {
  const candles = rows.indexOf(CANDLES_ROW)
  return {
    inFront: rows.slice(0, candles).reverse(),
    behind: rows.slice(candles + 1).reverse(),
  }
}

export function moveRow(
  rows: ReadonlyArray<string>,
  from: number,
  to: number,
): Array<string> {
  const next = [...rows]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
