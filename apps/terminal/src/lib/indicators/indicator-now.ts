// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an indicator says right now, on the candles that are on screen.
 *
 * The engine only computes what is on the chart. The list beside it answers
 * for the ones that are not there yet, with the engine's own functions, so the
 * number in the list is the number the chart shows a moment later.
 */
import { INDICATOR_COMPUTE_DISPATCH } from '@pairlens/fast-financial-charts/indicators'
import { mainValue } from './indicator-look'
import type {
  ChartBar,
  IndicatorParams,
  IndicatorValuePoint,
} from '@pairlens/fast-financial-charts/types'

type Compute = (context: {
  bars: Array<ChartBar>
  params: IndicatorParams
  timeframeMs: number
}) => Array<IndicatorValuePoint>

/** Enough candles for a 200 period average to settle, and never thousands. */
export const LOOK_BACK = 600

/**
 * An indicator on these candles, the oldest first. Null for one the engine
 * does not have: a script the user wrote runs in Python, in its own worker.
 */
export function pointsOf(
  type: string,
  params: IndicatorParams,
  bars: ReadonlyArray<ChartBar>,
): Array<IndicatorValuePoint> | null {
  const compute = (INDICATOR_COMPUTE_DISPATCH as Record<string, Compute>)[type]
  if (!compute || bars.length < 2) return null
  const recent = bars.slice(-LOOK_BACK)
  const last = recent[recent.length - 1]
  const timeframeMs = last.ts - recent[recent.length - 2].ts
  try {
    return compute({ bars: recent, params, timeframeMs })
  } catch {
    return null
  }
}

export function indicatorNow(
  type: string,
  params: IndicatorParams,
  bars: ReadonlyArray<ChartBar>,
): number | null {
  // Running every script to fill a list is not worth it: they answer once
  // drawn.
  return mainValue(pointsOf(type, params, bars)?.at(-1))
}
