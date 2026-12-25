// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The candle request, against what DexPaprika serves without a key (measured
 * 2026-12-23): `start` is required and may not reach past 24 hours, and bars
 * under an hour are refused.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  setSystemTime,
} from 'bun:test'
import {
  clearTokenDirectory,
  registerToken,
} from '@pairlens/market-engine/token-directory'
import { fetchOhlcv, historyStart } from '../ohlcv-client'
import { clearPoolCache } from '../pool-resolver'

const HOUR = 3600
/** 2026-12-23 12:46:40 UTC, off every bar boundary. */
const NOW = 1_798_030_000
const realFetch = globalThis.fetch

beforeEach(() => {
  setSystemTime(new Date(NOW * 1000))
  clearPoolCache()
  clearTokenDirectory()
  registerToken({
    network: 'solana',
    symbol: 'SOL',
    address: 'So1',
    decimals: 9,
  })
})
afterEach(() => {
  setSystemTime()
  globalThis.fetch = realFetch
})

/**
 * One pool, and hourly bars from whatever `start` the client asked for. The
 * pool's page is served and not counted: `calls` is the list and the bars.
 */
function stubVenue(coins = ['So1', 'Usd1']): Array<URL> {
  const calls: Array<URL> = []
  globalThis.fetch = mock(async (input: unknown) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/pools/pool')) {
      return Response.json({
        base_token_id: coins[0],
        quote_token_id: coins[1],
        tokens: coins.map((id) => ({ id })),
      })
    }
    calls.push(url)
    if (url.pathname.endsWith('/pools/search')) {
      return Response.json({ results: [{ id: 'pool', tokens: [] }] })
    }
    const start = Number(url.searchParams.get('start'))
    const bars = []
    for (let ts = start; ts <= Date.now() / 1000; ts += HOUR) {
      const price = ts / HOUR
      bars.push({
        time_open: new Date(ts * 1000).toISOString(),
        open: price,
        high: price,
        low: price,
        close: price,
        volume: 1,
      })
    }
    return Response.json(bars)
  }) as unknown as typeof fetch
  return calls
}

describe('historyStart', () => {
  it('never reaches past the 24 hours a keyless request may read', () => {
    for (const barS of [HOUR, 4 * HOUR, 6 * HOUR, 12 * HOUR, 24 * HOUR]) {
      const start = historyStart(NOW, barS, 300)
      expect(NOW - start).toBeLessThan(24 * HOUR)
      expect(start % barS).toBe(0)
    }
    // On the boundary itself the oldest bar is dropped, not requested late.
    expect(historyStart(24 * HOUR * 100, HOUR, 300)).toBe(HOUR * (2400 - 23))
  })

  it('asks for no more bars than were wanted', () => {
    expect(historyStart(NOW, HOUR, 2)).toBe(Math.floor(NOW / HOUR - 1) * HOUR)
  })
})

describe('fetchOhlcv', () => {
  it('sends the required start and returns the day', async () => {
    const calls = stubVenue()
    const candles = await fetchOhlcv('SOL-USDC', '1h', 300)
    expect(calls[1].pathname).toBe('/networks/solana/pools/pool/ohlcv')
    expect(calls[1].searchParams.get('interval')).toBe('1h')
    expect(Number(calls[1].searchParams.get('start'))).toBeGreaterThan(0)
    expect(candles).toHaveLength(24)
  })

  it('builds 4h bars on 4h boundaries', async () => {
    const calls = stubVenue()
    const candles = await fetchOhlcv('SOL-USDC', '4h', 300)
    // 300 of these is 1,200 hourly bars, over the 1,000 the venue accepts.
    expect(calls[1].searchParams.get('limit')).toBe('24')
    expect(candles).toHaveLength(6)
    for (const candle of candles) {
      expect(candle.ts % (4 * HOUR * 1000)).toBe(0)
    }
  })

  it("asks for the other way round when the pair's coin is the second one", async () => {
    const straight = stubVenue()
    await fetchOhlcv('SOL-USDC', '1h', 300)
    expect(straight[1].searchParams.get('inversed')).toBeNull()

    clearPoolCache()
    const reversed = stubVenue(['Usd1', 'So1'])
    await fetchOhlcv('SOL-USDC', '1h', 300)
    expect(reversed[1].searchParams.get('inversed')).toBe('true')
  })

  it('refuses a pool that turns out not to hold the coin', async () => {
    stubVenue(['Btc1', 'Usd1'])
    await expect(fetchOhlcv('SOL-USDC', '1h', 300)).rejects.toThrow(
      /does not hold/,
    )
  })

  it('refuses a bar it cannot serve instead of answering empty', async () => {
    const calls = stubVenue()
    await expect(fetchOhlcv('SOL-USDC', '5m', 300)).rejects.toThrow(/5m/)
    expect(calls).toHaveLength(0)
  })
})
