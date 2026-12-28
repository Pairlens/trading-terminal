// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  computeSignalsWithRegime,
  findRecentSignal,
} from '@pairlens/strategy-engine/compute'
import { loadCandles } from './candles'
import type { PluginManager } from '@pairlens/plugin-system/manager'

/** What the chart's own signals are worked out from. */
const CANDLES = 300

export async function signals(
  manager: PluginManager,
  ask: { market: string; pair: string; timeframe: string; lookback: number },
) {
  const { market, pair, timeframe, lookback } = ask
  const candles = await loadCandles(manager, {
    market,
    pair,
    timeframe,
    limit: CANDLES,
  })
  const [regime, signal] = computeSignalsWithRegime(candles)
  return {
    market,
    pair,
    timeframe,
    candles: candles.length,
    regime: regime ?? null,
    /** On the newest candle, which may still be forming. */
    signal: signal ?? null,
    /** The newest one within the last `lookback` candles. */
    recentSignal: findRecentSignal(candles, lookback) ?? null,
  }
}
