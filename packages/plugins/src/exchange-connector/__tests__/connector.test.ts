// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An exchange of our own library as the terminal sees it: which shapes come
 * out, and which errors. What Hyperliquid says is tested in the library, on its
 * own messages; here it only has to say something.
 */

import { afterEach, describe, expect, it } from 'bun:test'
import {
  isGeoRestrictedError,
  isProviderThrottledError,
  isTransportError,
} from '@pairlens/market-engine/errors'
import { ExchangeError } from '@pairlens/fast-exchange-connectors'
import {
  createHyperliquidMarketConnectorPlugin,
  hyperliquidMarketConnectorManifest,
} from '../hyperliquid'
import { appError } from '../network'
import { deviceStorage } from '../kept-markets'
import { readCachedFuturesListings } from '../market-lists'
import { fakeHyperliquid } from '../../test-utils/fake-hyperliquid'
import type { KeptMarkets } from '@pairlens/fast-exchange-connectors'
import type { MarketsStorage } from '../kept-markets'
import type {
  CapabilityId,
  PluginInstance,
} from '@pairlens/plugin-system/types'

const PAIR = 'BTC-USDC-USDC'
const HOUR = 3_600_000

const universe = [
  { name: 'BTC', szDecimals: 5, maxLeverage: 40 },
  { name: 'MATIC', szDecimals: 1, maxLeverage: 20, isDelisted: true },
  { name: 'kPEPE', szDecimals: 0, maxLeverage: 10 },
]
const context = {
  markPx: '100',
  midPx: '101',
  oraclePx: '99',
  prevDayPx: '100',
  dayNtlVlm: '5000',
  dayBaseVlm: '50',
  funding: '0.0001',
  openInterest: '20',
}
const bar = (t: number) => ({ t, o: '1', h: '3', l: '1', c: '2', v: '4' })

const noStorage: MarketsStorage = {
  read: async () => null,
  write: async () => {},
}

let plugin: PluginInstance | null = null
afterEach(() => plugin?.destroy?.())

function start(
  over?: Parameters<typeof fakeHyperliquid>[0],
  storage = noStorage,
) {
  const net = fakeHyperliquid({
    meta: { universe },
    metaAndAssetCtxs: [{ universe }, universe.map(() => context)],
    ...over,
  })
  const made = createHyperliquidMarketConnectorPlugin(
    hyperliquidMarketConnectorManifest,
    { network: net.network, storage },
  )
  plugin = made
  const about = (
    capability: CapabilityId,
    params: Record<string, unknown>,
  ) => ({
    capability,
    params,
    context: {
      pair: PAIR,
      market: 'hyperliquid',
      timeframe: '1m',
      mode: 'paper' as const,
      country: 'ES',
    },
  })
  return {
    ...net,
    ask: (capability: CapabilityId, params: Record<string, unknown> = {}) =>
      made.execute(about(capability, params)) as Promise<any>,
    hear: async (capability: CapabilityId, frame: object) => {
      const heard: Array<any> = []
      made.subscribe!(about(capability, {}), (data) => heard.push(data))
      for (let i = 0; i < 200 && heard.length === 0; i++) {
        await Bun.sleep(5)
        net.sockets.at(-1)?.says(frame)
      }
      return heard[0]
    },
  }
}

describe('what streams', () => {
  it('is a ticker with 0 for what the exchange does not say', async () => {
    const { hear } = start()
    const { type, ticker } = await hear('market-data:ticker', {
      channel: 'activeAssetCtx',
      data: { coin: 'BTC', ctx: context },
    })
    expect(type).toBe('ticker')
    expect(ticker).toMatchObject({
      last: 101,
      bid: 0,
      high24h: 0,
      volume24h: 50,
    })
    expect(ticker.change24h).toBeCloseTo(1)
  })

  it('is a whole book, a list of trades, and candles that begin with history', async () => {
    const now = Math.floor(Date.now() / 60_000) * 60_000
    const { hear } = start({
      candleSnapshot: [bar(now - 60_000), bar(now)],
    })
    const book = await hear('market-data:orderbook', {
      channel: 'l2',
      data: {
        s: {
          coin: 'BTC',
          time: 7,
          levels: [[{ px: '10', sz: '1' }], [{ px: '11', sz: '2' }]],
        },
      },
    })
    expect(book).toEqual({
      type: 'snapshot',
      bids: [[10, 1]],
      asks: [[11, 2]],
      ts: 7,
    })
    const { type, trades } = await hear('market-data:trades', {
      channel: 'trades',
      data: [
        {
          coin: 'BTC',
          side: 'A',
          px: '10',
          sz: '1',
          time: 7,
          tid: 1,
          hash: '',
        },
      ],
    })
    expect(type).toBe('update')
    expect(trades).toEqual([
      { id: '7-1', price: 10, size: 1, side: 'sell', ts: 7 },
    ])
    const candles = await hear('market-data:candles', { channel: 'none' })
    expect(candles.type).toBe('snapshot')
    expect(candles.candles).toHaveLength(2)
  })
})

describe('what is asked', () => {
  it('pages back from a moment that is not in the answer', async () => {
    const before = 1_798_560_000_000
    const { ask, asked } = start({
      candleSnapshot: [bar(before - HOUR), bar(before)],
    })
    const candles = await ask('market-data:history', {
      pair: PAIR,
      timeframe: '1h',
      limit: 1,
      endTs: before,
    })
    expect(candles.map(({ ts }: { ts: number }) => ts)).toEqual([before - HOUR])
    expect(asked.at(-1)?.req).toMatchObject({ coin: 'BTC', interval: '1h' })
  })

  it('goes back to the moment a chart begins and no further', async () => {
    const now = Date.now()
    const { ask, asked } = start({
      candleSnapshot: [bar(now - 30 * HOUR), bar(now - 5 * HOUR), bar(now)],
    })
    const candles = await ask('market-data:history', {
      pair: PAIR,
      timeframe: '1h',
      limit: 20,
      startTs: now - 10 * HOUR,
    })
    // The first says what the price was when it begins.
    expect(candles.map(({ ts }: { ts: number }) => ts)).toEqual([
      now - 30 * HOUR,
      now - 5 * HOUR,
      now,
    ])
    const asks = asked.filter(({ type }) => type === 'candleSnapshot')
    expect(asks).toHaveLength(1)
  })

  it('says no in words for what is not there', async () => {
    const { ask } = start()
    expect(
      ask('market-data:history', { pair: 'NOPE-USDC-USDC', timeframe: '1h' }),
    ).rejects.toThrow('Hyperliquid does not have NOPE/USDC:USDC')
    expect(
      ask('market-data:history', { pair: PAIR, timeframe: '7m' }),
    ).rejects.toThrow('has no candles of 7m. It has ')
  })

  it('takes one request for everything four panels want to know', async () => {
    const { ask, asked } = start()
    const funding = (params: object) =>
      ask('market-data:funding', { ...params })
    const [all, some, open, quotes] = await Promise.all([
      funding({ action: 'funding-rates' }),
      funding({ action: 'funding-rates', pairs: ['KPEPE-USDC-USDC'] }),
      funding({ action: 'open-interest', pairs: [PAIR] }),
      funding({ action: 'quotes' }),
    ])
    // Nobody can trade what is delisted.
    expect(all.entries.map(({ pair }: { pair: string }) => pair)).toEqual([
      PAIR,
      'KPEPE-USDC-USDC',
    ])
    expect(all.entries[0]).toMatchObject({
      base: 'BTC',
      quote: 'USDC',
      fundingRate: 0.0001,
      intervalHours: 1,
      intervalKnown: true,
      markPrice: 100,
      indexPrice: 99,
    })
    expect(some.entries).toHaveLength(1)
    expect(open).toMatchObject({
      supported: true,
      entries: [{ pair: PAIR, amount: 20, contractSize: 1, value: 2000 }],
    })
    expect(quotes.tickers[1]).toMatchObject({
      symbol: 'KPEPE-USDC-USDC',
      price: 101,
      volume24h: 5000,
      maxLeverage: 10,
    })
    expect(asked.map(({ type }) => type).sort()).toEqual([
      'meta',
      'metaAndAssetCtxs',
    ])
  })

  it('has a month of payments, oldest first, though one answer has 500', async () => {
    const { ask, asked } = start({
      fundingHistory: ({
        startTime,
        endTime,
      }: {
        startTime: number
        endTime: number
      }) => {
        const all: Array<object> = []
        const first = Math.ceil(startTime / HOUR) * HOUR
        for (let time = first; time <= endTime; time += HOUR) {
          all.push({ coin: 'BTC', fundingRate: '0.0001', time })
        }
        return all.slice(0, 500)
      },
    })
    const { points, intervalHours, pair } = await ask('market-data:funding', {
      action: 'funding-history',
      pair: PAIR,
      limit: 720,
    })
    expect({ pair, intervalHours }).toEqual({ pair: PAIR, intervalHours: 1 })
    expect(points).toHaveLength(720)
    expect(points.at(-1).ts - points[0].ts).toBe(719 * HOUR)
    expect(asked.filter(({ type }) => type === 'fundingHistory')).toHaveLength(
      2,
    )
  })
})

describe('the list of contracts', () => {
  it('is kept, and the next start asks for nothing', async () => {
    let kept: KeptMarkets | null = null
    const storage: MarketsStorage = {
      read: async () => kept,
      write: async (_, _kind, value) => {
        kept = value
      },
    }
    const bars = { candleSnapshot: [bar(HOUR)] }
    const first = start(bars, storage)
    await first.ask('market-data:history', { pair: PAIR, timeframe: '1h' })
    await plugin?.destroy?.()
    const next = start(bars, storage)
    await next.ask('market-data:history', { pair: PAIR, timeframe: '1h' })
    expect(next.asked.map(({ type }) => type)).not.toContain('meta')
  })

  it('is where search looks for contracts', async () => {
    // Bun has no IndexedDB, so this is a map in memory. Another file may have
    // left a list in it, which would be as good as a new one.
    const nothing = { list: [], at: 0, from: '' }
    await deviceStorage.write('hyperliquid', 'perp', nothing)
    const net = fakeHyperliquid({
      meta: { universe },
      metaAndAssetCtxs: [{ universe }, universe.map(() => context)],
    })
    plugin = createHyperliquidMarketConnectorPlugin(
      hyperliquidMarketConnectorManifest,
      { network: net.network },
    )
    await plugin.execute({
      capability: 'market-data:funding',
      params: { action: 'quotes' },
      context: {
        pair: PAIR,
        market: 'hyperliquid',
        timeframe: '1m',
        mode: 'paper',
        country: '',
      },
    })
    await Bun.sleep(5)
    const [table] = await readCachedFuturesListings([
      { exchangeId: 'hyperliquid', marketId: 'hyperliquid' },
    ])
    expect(table.venue).toBe('hyperliquid')
    expect(table.listings).toEqual([
      {
        symbol: PAIR,
        base: 'BTC',
        quote: 'USDC',
        settle: 'USDC',
        marketId: 'BTC',
        contractSize: 1,
      },
      {
        symbol: 'KPEPE-USDC-USDC',
        base: 'KPEPE',
        quote: 'USDC',
        settle: 'USDC',
        marketId: 'kPEPE',
        contractSize: 1,
      },
    ])
  })
})

describe('an error', () => {
  const of = (...[kind, message, trouble]: [any, string, object?]) =>
    appError(
      new ExchangeError(kind, 'hyperliquid', message, trouble),
      'Hyperliquid',
      'US',
    )

  it('is the one the terminal knows what to do with', () => {
    expect(isGeoRestrictedError(of('region', 'No'))).toBe(true)
    const busy = of('busy', 'Later', { status: 429, retryAfterMs: 5000 })
    expect(isProviderThrottledError(busy) && busy.retryAfterMs).toBe(5000)
    expect(
      isProviderThrottledError(of('network', 'Down', { status: 502 })),
    ).toBe(true)
    expect(isTransportError(of('network', 'Silence'))).toBe(true)
    expect(isTransportError(of('unlisted', 'Nope'))).toBe(false)
  })

  it('carries the words of the exchange', () => {
    const refused = of('refused', 'Hyperliquid said no', { said: 'Bad coin' })
    expect(String(refused)).toContain('Hyperliquid said no: Bad coin')
  })
})
