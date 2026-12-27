// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Is ETH overbought on the 4 hour?" while the chart shows something else.
 *
 * The numbers have to be the chart's own, for a pair that is on no chart, and
 * asking must never touch the chart that is open.
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test'

import { buildMarketTools } from '../market-tools'
import type { CopilotCandle, CopilotToolDeps } from '../tool-deps'
import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'
import type { IndicatorReading } from '@/lib/indicators/read-indicator'
import { indicatorNow } from '@/lib/indicators/indicator-now'
import { customIndicatorRegistry } from '@/lib/indicators/custom-indicator-registry'
import { getPythonRuntime } from '@/lib/python/python-runtime'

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

  test('one it does not know says so and leaves the rest', async () => {
    const { indicators } = await read([{ type: 'Bollinger' }, { type: 'RSI' }])
    const [unknown, rsi] = indicators ?? []
    expect(unknown).toMatchObject({
      error: expect.stringContaining('BollingerBands'),
    })
    // Nothing was going to be added to a chart, so do not say that it was not.
    expect(JSON.stringify(unknown)).not.toContain('added')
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

// Python itself is not what is tested here, and booting it takes seconds.
describe('a script the user wrote', () => {
  const runtime = getPythonRuntime()
  const real = {
    registerScript: runtime.registerScript,
    compute: runtime.compute,
  }
  const given: Array<{ id: string; source: string }> = []
  const run: Array<{
    id: string
    pair: string
    bars: number
    params: unknown
  }> = []
  let answer: () => Record<string, Array<number>> = () => ({})

  const install = (source: string) =>
    customIndicatorRegistry.setProviderIndicators('user-indicators', [
      {
        meta: {
          id: 'pulse',
          title: 'Memecoin Pulse',
          pane: 'separate',
          inputs: [
            { key: 'length', kind: 'int', label: 'Length', default: 14 },
          ],
          series: [{ key: 'pulse', label: 'Pulse', kind: 'line' }],
          markers: [{ key: 'turn', shape: 'circle', position: 'above' }],
        } as unknown as CustomIndicatorMeta,
        language: 'python',
        source,
      },
    ])

  beforeAll(() => {
    runtime.registerScript = (id, source) => {
      given.push({ id, source })
      return Promise.resolve({} as CustomIndicatorMeta)
    }
    runtime.compute = (id, candles, params, pair) => {
      run.push({ id, pair, bars: candles.close.length, params })
      return Promise.resolve({
        outputs: Object.fromEntries(
          Object.entries(answer()).map(([key, list]) => [
            key,
            Float64Array.from(list),
          ]),
        ),
        palettes: {},
        durationMs: 1,
      })
    }
  })
  afterAll(() => Object.assign(runtime, real))
  beforeEach(() => {
    given.length = 0
    run.length = 0
  })
  afterEach(() => customIndicatorRegistry.removeProvider('user-indicators'))

  test('runs on the pair asked about, with the settings asked for', async () => {
    install('v1')
    answer = () => ({
      pulse: history.map((_, i) => (i < 20 ? NaN : i / 3)),
      turn: history.map((_, i) => (i === 598 ? 1 : 0)),
      // How it is coloured and when it raises an alarm say nothing here.
      'pulse:c': history.map(() => 2),
      hot: history.map(() => 1),
    })
    const { indicators } = await read([
      { type: 'memecoin pulse', params: { length: 30 } },
    ])
    expect(indicators?.[0]).toMatchObject({
      type: 'Memecoin Pulse',
      params: { length: 30 },
    })
    const values = valuesOf(indicators?.[0])
    expect(values.slice(0, 2)).toEqual([
      { ts: history[599].ts, pulse: 199.667 },
      { ts: history[598].ts, pulse: 199.333, turn: 1 },
    ])
    expect(run).toEqual([
      {
        id: 'read:custom:user-indicators:pulse',
        pair: 'ETH-USDT',
        bars: 600,
        params: { length: 30 },
      },
    ])
  })

  test('is given to Python once, and again when its code changed', async () => {
    answer = () => ({ pulse: history.map(() => 1) })
    for (const source of ['v2', 'v2', 'v3']) {
      install(source)
      await read([{ type: 'Memecoin Pulse' }])
    }
    expect(given.map(({ source }) => source)).toEqual(['v2', 'v3'])
  })

  test('one that breaks says how, and the others still answer', async () => {
    install('v4')
    answer = () => {
      throw new Error("NameError: name 'x' is not defined\n  File main.py")
    }
    const { indicators } = await read([
      { type: 'Memecoin Pulse' },
      { type: 'RSI' },
    ])
    expect(indicators?.[0]).toEqual({
      type: 'Memecoin Pulse',
      error: "The script stopped: NameError: name 'x' is not defined",
    })
    expect(valuesOf(indicators?.[1])).toHaveLength(12)
  })

  test('one that is not installed is not made up', async () => {
    const { indicators } = await read([{ type: 'custom:somebody:later' }])
    expect(indicators).toEqual([
      {
        type: 'custom:somebody:later',
        error: expect.stringContaining('not installed'),
      },
    ])
    expect(run).toEqual([])
  })
})
