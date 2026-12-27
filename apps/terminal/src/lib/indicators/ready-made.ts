// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the three ready-made strategies did on the candles of the pictures.
 *
 * The strategies are Python (`lib/python/examples.ts`), and a card cannot wait
 * for Python to start. These answer the same questions with the same numbers,
 * and what they answer goes through the real backtester: the same fills, fees,
 * stops and targets as the page behind the card. The test next to this holds
 * them to what the scripts themselves said on these candles.
 */
import {
  crossesOver,
  crossesUnder,
  ema,
  highestBefore,
  lowestBefore,
  rsi,
  sma,
} from './script-math'
import { runBacktest } from './backtest'
import type { BacktestSignals, BacktestTrade } from './backtest'
import type { Line } from './script-math'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type { CustomIndicatorStrategySpec } from '@pairlens/shared/plugin-types'

type Played<TLines extends string> = {
  trades: Array<BacktestTrade>
  lines: Record<TLines, Line>
}

const play = (
  bars: Array<ChartBar>,
  signals: BacktestSignals,
  spec: Pick<
    CustomIndicatorStrategySpec,
    'positionSize' | 'allowShort' | 'risk'
  >,
) =>
  runBacktest(bars, signals, {
    initialCapital: 10_000,
    fee: 0.001,
    slippage: 0,
    ...spec,
  }).trades

const closesOf = (bars: Array<ChartBar>) => bars.map((bar) => bar.close)

/** Long above the cross of two averages, short under it. */
export function emaCross(bars: Array<ChartBar>): Played<'fast' | 'slow'> {
  const closes = closesOf(bars)
  const fast = ema(closes, 21)
  const slow = ema(closes, 55)
  const up = crossesOver(fast, slow)
  const down = crossesUnder(fast, slow)
  let side = 0
  const position = Float64Array.from(closes, (_, i) => {
    if (up[i]) side = 1
    else if (down[i]) side = -1
    return side
  })
  return {
    lines: { fast, slow },
    trades: play(
      bars,
      { position },
      {
        positionSize: 1,
        allowShort: true,
        risk: { stopLoss: 0.03, takeProfit: 0.06 },
      },
    ),
  }
}

/** Buys when the RSI comes back from under 30, only above its long trend. */
export function rsiReversion(bars: Array<ChartBar>): Played<'rsi' | 'trend'> {
  const closes = closesOf(bars)
  const value = rsi(closes, 14)
  const trend = ema(closes, 200)
  const back = crossesOver(value, 30)
  return {
    lines: { rsi: value, trend },
    trades: play(
      bars,
      {
        entries: Float64Array.from(back, (yes, i) =>
          closes[i] > (trend[i] ?? Infinity) ? yes : 0,
        ),
        exits: Float64Array.from(crossesUnder(value, 70)),
      },
      {
        positionSize: 0.1,
        allowShort: false,
        risk: { stopLoss: 0.04, takeProfit: 0.08 },
      },
    ),
  }
}

/** Buys a close over the last 20 highs on heavy volume, and trails it. */
export function breakout(bars: Array<ChartBar>): Played<'upper' | 'lower'> {
  const closes = closesOf(bars)
  const volumes = bars.map((bar) => bar.volume)
  const usual = sma(volumes, 20)
  const upper = highestBefore(
    bars.map((bar) => bar.high),
    20,
  )
  const lower = lowestBefore(
    bars.map((bar) => bar.low),
    10,
  )
  return {
    lines: { upper, lower },
    trades: play(
      bars,
      {
        entries: Float64Array.from(closes, (close, i) =>
          close > (upper[i] ?? Infinity) &&
          volumes[i] > (usual[i] ?? Infinity) * 1.2
            ? 1
            : 0,
        ),
        exits: Float64Array.from(closes, (close, i) =>
          close < (lower[i] ?? -Infinity) ? 1 : 0,
        ),
      },
      {
        positionSize: 0.25,
        allowShort: false,
        risk: { stopLoss: 0.03, trailingStop: 0.05 },
      },
    ),
  }
}
