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
import { isCustomIndicatorType } from './custom-indicator-registry'
import { mainValue } from './indicator-look'
import {
  resolveIndicatorRequest,
  unknownIndicator,
} from './resolve-indicator-request'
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
function pointsOf(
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

// ── For the assistant ────────────────────────────────────────────────

export type IndicatorRequest = {
  type: string
  /** Said the way `add_indicator` takes it: a 200 EMA is `period: 200`. */
  period?: number
  params?: Record<string, string | number | boolean>
}

export type IndicatorReading =
  | {
      type: string
      params: IndicatorParams
      /** The newest first, like the candles they are read next to. */
      values: Array<IndicatorValuePoint>
    }
  | { type: string; error: string }

/** Six digits say all there is to an average, and cost half as much to send. */
const rounded = (point: IndicatorValuePoint): IndicatorValuePoint =>
  Object.fromEntries(
    Object.entries(point).map(([key, value]) => [
      key,
      key !== 'ts' && typeof value === 'number' && Number.isFinite(value)
        ? Number(value.toPrecision(6))
        : value,
    ]),
  ) as IndicatorValuePoint

/** The same numbers a chart would draw, for a pair that is on no chart. */
export function readIndicator(
  { type: name, period, params }: IndicatorRequest,
  bars: ReadonlyArray<ChartBar>,
  most: number,
): IndicatorReading {
  const unknown = unknownIndicator(name)
  if (unknown) return { type: name, error: unknown }
  const known = resolveIndicatorRequest(name, { period, params })
  if (isCustomIndicatorType(known.type))
    return {
      type: name,
      error:
        "This is one of the user's own scripts, which only runs on a chart. Add it with add_indicator and read it with get_chart_indicators.",
    }
  const now = bars.at(-1)?.ts ?? 0
  const values = (pointsOf(known.type, known.params ?? {}, bars) ?? [])
    // Some draw ahead of the last candle, and most need a few to begin.
    .filter((point) => point.ts <= now && mainValue(point) !== null)
    .slice(-most)
    .map(rounded)
    .reverse()
  return values.length > 0
    ? { type: known.type, params: known.params ?? {}, values }
    : { type: known.type, error: 'Not enough candles for it on this one.' }
}
