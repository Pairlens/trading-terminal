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
import { assertCandleConformant } from '../../test-utils/conformance'
import { fetchOhlcv, historyStart } from '../ohlcv-client'
import { clearPoolCache, resolvePool } from '../pool-resolver'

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
  it('finds SOL/USDC by mint even when the busiest pools have drained', async () => {
    // On Jan 1 the first eleven pools by volume held less than a cent each.
    // The twelfth held $16M. Model the page cut at the venue, before bestPool.
    const mint = 'So11111111111111111111111111111111111111112'
    const pair = `${mint}-USDC`
    const row = (
      id: string,
      symbol: string,
      volume: number,
      liquidity: number,
    ) => ({
      id,
      volume_usd_24h: volume,
      liquidity_usd: liquidity,
      tokens: [
        { id: mint, symbol: 'SOL' },
        { id: symbol, symbol },
      ],
    })
    const pools = [
      ...Array.from({ length: 11 }, (_, i) =>
        row(`drained-${i}`, 'OTHER', 65_000_000 - i * 1_000_000, 0.00007),
      ),
      row('active', 'USDC', 39_000_000, 16_000_000),
      // Liquidity alone would pick a pool with almost no trades.
      row('idle', 'USDC', 1, 20_000_000),
    ]
    const calls: Array<URL> = []
    globalThis.fetch = mock(async (input: unknown) => {
      const url = new URL(String(input))
      if (url.hostname !== 'api.dexpaprika.com') {
        return new Response(null, { status: 404 })
      }
      calls.push(url)
      const query = url.searchParams
      if (url.pathname.endsWith('/pools/search')) {
        const key =
          query.get('order_by') === 'liquidity_usd'
            ? 'liquidity_usd'
            : 'volume_usd_24h'
        const results = [...pools]
          .sort((a, b) => b[key] - a[key])
          .slice(0, Number(query.get('limit')))
        return Response.json({ results })
      }
      const id = url.pathname.split('/').at(4)
      const pool = pools.find((p) => p.id === id)
      if (!pool) return new Response(null, { status: 404 })
      if (!url.pathname.endsWith('/ohlcv')) {
        // The pool page names SOL second even though the search listed it first.
        return Response.json({
          ...pool,
          base_token_id: pool.tokens[1].id,
          quote_token_id: mint,
        })
      }
      const start = Number(query.get('start'))
      const count = pool.id === 'active' ? 24 : 1
      return Response.json(
        Array.from({ length: count }, (_, i) => ({
          time_open: new Date((start + i * HOUR) * 1000).toISOString(),
          open: 60,
          high: 62,
          low: 59,
          close: 61,
          volume: 100,
        })),
      )
    }) as unknown as typeof fetch

    const candles = await fetchOhlcv(pair, '1h', 300)
    expect(candles).toHaveLength(24)
    for (const [i, candle] of candles.entries()) {
      assertCandleConformant(candle)
      expect(candle.ts).toBe(candles[0].ts + i * HOUR * 1000)
    }
    expect(candles.at(-1)?.ts).toBe(Math.floor(NOW / HOUR) * HOUR * 1000)
    expect((await resolvePool(pair))?.id).toBe('active')
    expect(calls.map((url) => url.pathname)).toEqual([
      '/networks/solana/pools/search',
      '/networks/solana/pools/active',
      '/networks/solana/pools/active/ohlcv',
    ])
    expect(Object.fromEntries(calls[0].searchParams)).toEqual({
      token_address: mint,
      order_by: 'liquidity_usd',
      sort: 'desc',
      detailed: 'true',
      limit: '100',
    })
    expect(calls[2].searchParams.get('inversed')).toBe('true')
  })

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
