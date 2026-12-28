// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What is read when a pair was named and its exchange was not. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { buildMarketTools } from '../market-tools'
import { readTarget } from '../read-target'
import { resolveTarget } from '../tool-deps'
import type {
  CopilotCandle,
  CopilotContextInfo,
  CopilotToolDeps,
} from '../tool-deps'
import { COUNTRY_KEY } from '@/lib/region-settings'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

const HOUR = 3_600_000
const NOW = Date.UTC(2026, 11, 28, 15)

const bar = (hoursAgo: number, close: number): CopilotCandle => ({
  ts: NOW - hoursAgo * HOUR,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
})
/** A coin trades all day and gains one an hour. */
const coin = Array.from({ length: 400 }, (_, i) => bar(i, 1_000 - i))
/** A share trades seven hours a day. */
const share = Array.from({ length: 60 }, (_, i) =>
  bar(Math.floor(i / 7) * 24 + (i % 7), 500 - i),
)

let asked: Array<string> = []
const deps = (focus: CopilotContextInfo): CopilotToolDeps => ({
  getCtx: () => null,
  getContextInfo: () => focus,
  getMarketData: () =>
    ({
      availableMarkets: [
        {
          marketId: 'coinbase',
          assetClasses: ['crypto-spot'],
          desktopOnly: true,
        },
        { marketId: 'alpaca', assetClasses: ['stocks'] },
        { marketId: 'okx', assetClasses: ['crypto-spot'] },
        { marketId: 'binance-futures', assetClasses: ['crypto-perp'] },
        { marketId: 'okx-futures', assetClasses: ['crypto-perp'] },
      ],
      getTimeframes: () => ['1h', '1d'],
      getCapabilities: () => [],
      fetchHistory: async (market: string, pair: string) => {
        asked.push(`${market}:${pair}`)
        return market === 'alpaca' ? share : coin
      },
    }) as unknown as ReturnType<CopilotToolDeps['getMarketData']>,
  pluginManager: {} as CopilotToolDeps['pluginManager'],
  getChartSnapshot: () => null,
})
const onApple = deps({ market: 'alpaca', pair: 'AAPL' })

beforeEach(() => {
  asked = []
})

afterEach(() => {
  localStorage.removeItem(COUNTRY_KEY)
})

describe('readTarget', () => {
  test('bitcoin is not asked of a stock broker', () => {
    expect(readTarget(onApple, { pair: 'BTC-USDT' })).toMatchObject({
      market: 'okx',
      pair: 'BTC-USDT',
    })
    // An order stays where the user is, and is refused there.
    expect(resolveTarget(onApple, { pair: 'BTC-USDT' }).market).toBe('alpaca')
  })

  test('what is on screen and what was named are taken as they are', () => {
    expect(readTarget(onApple, {})).toMatchObject({
      market: 'alpaca',
      pair: 'AAPL',
    })
    expect(
      readTarget(onApple, { market: 'coinbase', pair: 'BTC-USD' }).market,
    ).toBe('coinbase')
    const event = deps({ market: 'polymarket', pair: 'AOC-YES' })
    expect(readTarget(event, { pair: 'AOC-NO' })).toMatchObject({
      market: 'polymarket',
      pair: 'AOC-NO',
    })
  })

  test('an exchange that turns their country away is not asked', () => {
    const perp = { pair: 'BTC-USDT-USDT' }
    expect(readTarget(onApple, perp).market).toBe('binance-futures')
    localStorage.setItem(COUNTRY_KEY, 'US')
    expect(readTarget(onApple, perp).market).toBe('okx-futures')
  })
})

test('get_ticker says what a day did, on any chart', async () => {
  const daily = deps({ market: 'alpaca', pair: 'AAPL', timeframe: '1d' })
  const { get_ticker } = buildMarketTools(daily) as unknown as Record<
    string,
    { execute: (input: unknown, options: unknown) => Promise<unknown> }
  >
  const read = (pair: string) =>
    get_ticker.execute({ pair }, { toolCallId: 't', messages: [] })
  expect(await read('BTC-USDT')).toMatchObject({
    target: { market: 'okx', timeframe: '1h' },
    ticker: { last: 1_000, change: 24, high: 1_000, low: 977, volume: 24 },
  })
  // Seven hours of today, against what it closed at the day before.
  expect(await read('AAPL')).toMatchObject({
    ticker: { last: 500, change: 7, low: 494, volume: 7 },
  })
})

test('compare_pairs holds a share against a coin over the same hours', async () => {
  const { compare_pairs } = buildMarketTools(onApple) as unknown as Record<
    string,
    {
      execute: (
        input: unknown,
        options: unknown,
      ) => Promise<{ ranked: Array<Record<string, unknown>> }>
    }
  >
  const { ranked } = await compare_pairs.execute(
    { pairs: ['AAPL', 'BTC-USDT'], timeframe: '1h', lookback: 24 },
    { toolCallId: 't', messages: [] },
  )
  expect([...asked].sort()).toEqual(['alpaca:AAPL', 'okx:BTC-USDT'])
  const by = Object.fromEntries(ranked.map((row) => [row.pair, row]))
  expect(by['BTC-USDT'].market).toBe('okx')
  // Both since the same moment, which 24 candles of each are not.
  expect(by['BTC-USDT'].since).toBe(by.AAPL.since)
})
