// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { QueryClient } from '@tanstack/react-query'

import { NoCandlesError, scriptCandles } from '../script-candles'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'

const target = {
  market: 'okx',
  pair: 'BTC-USDT',
  timeframe: '1h',
  bars: 3,
} as const

const bar = (ts: number): ChartBar => ({
  ts,
  open: 1,
  high: 1,
  low: 1,
  close: 1,
  volume: 1,
})

describe('scriptCandles', () => {
  test('a run takes the candles that are on the chart already', async () => {
    let asked = 0
    const candles = scriptCandles(() => {
      asked += 1
      return Promise.resolve([bar(1), bar(2), bar(3)])
    }, target)
    const client = new QueryClient()
    const shown = await client.fetchQuery(candles)
    expect(shown).toHaveLength(3)
    expect(await client.fetchQuery(candles)).toBe(shown)
    expect(asked).toBe(1)
  })

  test('an exchange without candles is told from one that did not answer', async () => {
    const client = new QueryClient()
    const none = client.fetchQuery(
      scriptCandles(() => Promise.resolve([]), target),
    )
    await expect(none).rejects.toBeInstanceOf(NoCandlesError)
    const down = client.fetchQuery(
      scriptCandles(() => Promise.reject(new Error('down')), target),
    )
    await expect(down).rejects.toThrow('down')
  })
})
