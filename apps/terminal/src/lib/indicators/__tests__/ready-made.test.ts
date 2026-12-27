// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The trades on the cards are the ones the Python strategies make. What is
 * written here came out of the scripts themselves, run on the same candles
 * with the SDK and put through the same backtester. Python does not run in
 * these tests, so the second half watches the scripts: change a number there
 * and it says which picture has to be worked out again.
 */
import { describe, expect, test } from 'bun:test'

import { HOURLY, QUARTERS } from '../picture-candles'
import { breakout, emaCross, rsiReversion } from '../ready-made'
import type { BacktestTrade } from '../backtest'
import {
  BREAKOUT_STRATEGY,
  RSI_REVERSION_STRATEGY,
  STRATEGY_EXAMPLE,
} from '@/lib/python/examples'

const told = (trades: Array<BacktestTrade>) =>
  trades.map(
    ({ direction, entryIndex, exitIndex, exitReason, pnlPercent }) =>
      `${direction} ${entryIndex} to ${exitIndex ?? 'now'}, ${exitReason ?? 'open'} ${(pnlPercent * 100).toFixed(2)}`,
  )

describe('trades', () => {
  test('EMA cross', () => {
    expect(told(emaCross(HOURLY.bars).trades)).toEqual([
      'short 96 to 116, take-profit 5.81',
      'short 117 to 124, stop-loss -3.20',
      'short 125 to 151, take-profit 5.81',
      'short 152 to 157, stop-loss -3.20',
      'short 158 to 161, stop-loss -3.20',
      'short 162 to 175, signal -2.34',
      'long 175 to 183, stop-loss -3.20',
      'long 184 to 193, signal -0.49',
      'short 193 to 203, signal -2.65',
      'long 203 to 260, signal -0.70',
      'short 260 to 300, stop-loss -3.20',
      'short 301 to 302, stop-loss -3.20',
      'long 303 to 305, stop-loss -3.20',
      'long 306 to 359, take-profit 5.79',
      'long 360 to now, open -1.08',
    ])
  })

  test('RSI reversion', () => {
    expect(told(rsiReversion(QUARTERS.bars).trades)).toEqual([
      'long 360 to 420, signal 1.83',
    ])
  })

  test('breakout', () => {
    expect(told(breakout(HOURLY.bars).trades)).toEqual([
      'long 55 to 64, signal -1.02',
      'long 70 to 90, signal -2.83',
      'long 171 to 184, signal -1.48',
      'long 206 to 226, signal 1.57',
      'long 301 to 305, trailing-stop -0.07',
      'long 306 to 318, signal -0.93',
      'long 334 to 380, signal 2.48',
    ])
  })
})

describe('the numbers are the ones in the scripts', () => {
  const says = (script: string, numbers: Array<string>) => {
    for (const number of numbers) expect(script).toContain(number)
  }

  test('EMA cross', () => {
    says(STRATEGY_EXAMPLE, [
      "input.int('fast', default=21,",
      "input.int('slow', default=55,",
      'position_size=1.0,',
      'fee=0.001,',
      'allow_short=True,',
      'stop_loss=0.03,',
      'take_profit=0.06,',
    ])
  })

  test('RSI reversion', () => {
    says(RSI_REVERSION_STRATEGY, [
      "input.int('length', default=14,",
      "input.int('oversold', default=30,",
      "input.int('overbought', default=70,",
      "input.int('trend', default=200,",
      'position_size=0.1,',
      'fee=0.001,',
      'allow_short=False,',
      'stop_loss=0.04,',
      'take_profit=0.08,',
    ])
  })

  test('breakout', () => {
    says(BREAKOUT_STRATEGY, [
      "input.int('entry_len', default=20,",
      "input.int('exit_len', default=10,",
      "input.float('vol_mult', default=1.2,",
      'position_size=0.25,',
      'fee=0.001,',
      'allow_short=False,',
      'trailing_stop=0.05,',
      'stop_loss=0.03,',
    ])
  })
})

test('the candles are whole', () => {
  for (const { bars } of [HOURLY, QUARTERS]) {
    const step = bars[1].ts - bars[0].ts
    bars.forEach((bar, i) => {
      expect(bar.ts).toBe(bars[0].ts + i * step)
      expect(bar.high).toBeGreaterThanOrEqual(Math.max(bar.open, bar.close))
      expect(bar.low).toBeLessThanOrEqual(Math.min(bar.open, bar.close))
      expect(bar.volume).toBeGreaterThan(0)
    })
  }
})
