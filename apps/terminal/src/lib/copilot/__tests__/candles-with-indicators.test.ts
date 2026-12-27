// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Is ETH overbought on the 4 hour?" while the chart shows something else.
 *
 * The numbers have to be the chart's own, for a pair that is on no chart, and
 * asking must never touch the chart that is open.
 */
import { afterEach, describe, expect, test } from 'bun:test'

import { buildMarketTools } from '../market-tools'
import type { CopilotCandle, CopilotToolDeps } from '../tool-deps'
import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'
import type { IndicatorReading } from '@/lib/indicators/indicator-now'
import { indicatorNow } from '@/lib/indicators/indicator-now'
import { customIndicatorRegistry } from '@/lib/indicators/custom-indicator-registry'

const HOUR = 3_600_000

const history: Array<CopilotCandle> = Array.from({ length: 600 }, (_, i) => {
  const close = 3000 + Math.sin(i / 11) * 90 + i / 3
  return {
    ts: 1.7e12 + i * HOUR,
    open: close - 4,
    high: close + 13,
    low: close - 12,
    close,
    volume: 10 + (i % 7),
  }
})

const asked: Array<number> = []

function read(indicators?: Array<unknown>, candles = history) {
  asked.length = 0
  const { get_candles } = buildMarketTools({
    getCtx: () => null,
    getContextInfo: () => ({ market: 'okx', pair: 'BTC-USDT' }),
    getMarketData: () => ({
      fetchHistory: (_m: string, _p: string, _t: string, limit: number) => {
        asked.push(limit)
        // A venue answers the newest first.
        return Promise.resolve([...candles].reverse())
      },
    }),
    pluginManager: {},
    getChartSnapshot: () => {
      throw new Error('the chart was asked')
    },
  } as unknown as CopilotToolDeps)
  return (
    get_candles as unknown as {
      execute: (
        args: unknown,
        options: unknown,
      ) => Promise<{ error?: string; indicators?: Array<IndicatorReading> }>
    }
  ).execute(
    { pair: 'ETH-USDT', timeframe: '1h', limit: 100, indicators },
    { toolCallId: 't', messages: [] },
  )
}

const valuesOf = (reading: IndicatorReading | undefined) => {
  if (!reading || 'error' in reading)
    throw new Error(reading?.error ?? 'nothing was read')
  return reading.values
}

describe('candles with indicators', () => {
  afterEach(() => customIndicatorRegistry.removeProvider('user-indicators'))

  test('the numbers are the ones a chart draws, the newest first', async () => {
    const { indicators } = await read([
      { type: 'RSI' },
      { type: 'EMA', period: 200 },
    ])
    const [rsi, ema] = indicators ?? []
    expect(rsi).toMatchObject({ type: 'RSI', params: { period: 14 } })
    expect(ema).toMatchObject({ type: 'EMA', params: { period: 200 } })
    for (const [reading, params] of [
      [rsi, { period: 14 }],
      [ema, { period: 200 }],
    ] as const) {
      const values = valuesOf(reading)
      expect(values).toHaveLength(12)
      expect(values[0].ts).toBe(history.at(-1)!.ts)
      expect(values[1].ts).toBe(history.at(-2)!.ts)
      expect(values[0].value).toBeCloseTo(
        indicatorNow(reading.type, params, history)!,
        1,
      )
    }
  })

  test('a long average gets the candles it needs, whatever was asked', async () => {
    await read([{ type: 'EMA', params: { period: 200 } }])
    expect(asked).toEqual([600])
    const plain = await read()
    expect(asked).toEqual([100])
    expect(plain.indicators).toBeUndefined()
  })

  test('nothing is drawn ahead of the last candle', async () => {
    const { indicators } = await read([{ type: 'Ichimoku' }])
    for (const { ts } of valuesOf(indicators?.[0]))
      expect(ts).toBeLessThanOrEqual(history.at(-1)!.ts)
  })

  test('one that cannot be read says why and leaves the rest', async () => {
    customIndicatorRegistry.setProviderIndicators('user-indicators', [
      {
        meta: {
          id: 'pulse',
          title: 'Pulse',
          pane: 'sub',
          inputs: [],
          series: [{ key: 'pulse', label: 'Pulse', kind: 'line' }],
        } as CustomIndicatorMeta,
        language: 'python',
        source: 'x = 1',
      },
    ])
    const { indicators } = await read([
      { type: 'Bollinger' },
      { type: 'Pulse' },
      { type: 'RSI' },
    ])
    const [unknown, script, rsi] = indicators ?? []
    expect(unknown).toMatchObject({
      error: expect.stringContaining('BollingerBands'),
    })
    // Nothing was going to be added to a chart, so do not say that it was not.
    expect(JSON.stringify(unknown)).not.toContain('added')
    expect(script).toMatchObject({
      error: expect.stringContaining('get_chart_indicators'),
    })
    expect(valuesOf(rsi)).toHaveLength(12)
  })

  test('a pair that is a few candles old says so', async () => {
    const { indicators } = await read(
      [{ type: 'EMA', params: { period: 200 } }],
      history.slice(0, 5),
    )
    expect(indicators).toEqual([
      { type: 'EMA', error: expect.stringContaining('Not enough candles') },
    ])
  })
})
