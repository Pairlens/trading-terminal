// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── An indicator without a chart, for the assistant ──────────────────
//
// Whatever the chart can draw can be read here, for any pair: the built-in
// ones through the chart's own engine, a script the user wrote (or got with a
// plugin) through Python. Nothing is added to a chart to know a number.

import {
  customIndicatorRegistry,
  customIndicatorSourceKey,
  isCustomIndicatorType,
} from './custom-indicator-registry'
import { mainValue } from './indicator-look'
import { LOOK_BACK, pointsOf } from './indicator-now'
import { resolveRequestSeries, toCandleArrays } from './request-data'
import {
  resolveIndicatorRequest,
  unknownIndicator,
} from './resolve-indicator-request'
import type { CustomIndicatorEntry } from './custom-indicator-registry'
import type {
  ChartBar,
  IndicatorParams,
  IndicatorValuePoint,
} from '@pairlens/fast-financial-charts/types'
import { getPythonRuntime } from '@/lib/python/python-runtime'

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

/** What the candles are of. A script may ask, and may ask for more of it. */
type Market = { market: string; pair: string; timeframe: string }

const TOO_FEW = 'Not enough candles for it on this one.'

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

/** The code last given to Python, per script. */
const registered = new Map<string, string>()

/**
 * A script's lines and marks on these candles. It runs under a name of its
 * own: what a script keeps between two runs belongs to the chart it is on.
 */
async function scriptPoints(
  { type, descriptor }: CustomIndicatorEntry,
  params: IndicatorParams,
  bars: ReadonlyArray<ChartBar>,
  market: Market,
): Promise<Array<IndicatorValuePoint>> {
  const { meta, source, modules = [] } = descriptor
  const recent = bars.slice(-LOOK_BACK)
  if (recent.length < Math.max(1, meta.minBars ?? 0)) return []
  const runtime = getPythonRuntime()
  const id = `read:${type}`
  const code = customIndicatorSourceKey(descriptor)
  if (registered.get(id) !== code) {
    await runtime.registerScript(id, source, modules)
    registered.set(id, code)
  }
  const more = await resolveRequestSeries(meta.requests, market)
  const { outputs } = await runtime.compute(
    id,
    toCandleArrays(recent),
    params,
    market.pair,
    market.timeframe,
    more,
  )
  // What the chart draws: its colours and alarms are outputs too.
  return recent.map(({ ts }, at) => {
    const point: IndicatorValuePoint = { ts }
    for (const { key } of meta.series) {
      const value = outputs[key]?.[at]
      if (value !== undefined && Number.isFinite(value)) point[key] = value
    }
    // A bar without a mark says 0, which is nothing to report.
    for (const { key } of meta.markers ?? [])
      if (outputs[key]?.[at]) point[key] = 1
    return point
  })
}

/** The same numbers a chart would draw, for a pair that is on no chart. */
export async function readIndicator(
  { type: name, period, params: asked }: IndicatorRequest,
  bars: ReadonlyArray<ChartBar>,
  market: Market,
  most: number,
): Promise<IndicatorReading> {
  const unknown = unknownIndicator(name)
  if (unknown) return { type: name, error: unknown }
  const { type, params = {} } = resolveIndicatorRequest(name, {
    period,
    params: asked,
  })
  const script = customIndicatorRegistry.get(type)
  if (!script && isCustomIndicatorType(type))
    return { type: name, error: 'This script is not installed.' }
  const called = script?.descriptor.meta.title ?? type

  let points: Array<IndicatorValuePoint>
  try {
    points = script
      ? await scriptPoints(script, params, bars, market)
      : (pointsOf(type, params, bars) ?? [])
  } catch (err) {
    const [why] = (err instanceof Error ? err.message : String(err)).split('\n')
    return { type: called, error: `The script stopped: ${why}` }
  }
  const now = bars.at(-1)?.ts ?? 0
  const values = points
    // Some draw ahead of the last candle, and most need a few to begin.
    .filter((point) => point.ts <= now && mainValue(point) !== null)
    .slice(-most)
    .map(rounded)
    .reverse()
  return values.length > 0
    ? { type: called, params, values }
    : { type: called, error: TOO_FEW }
}
