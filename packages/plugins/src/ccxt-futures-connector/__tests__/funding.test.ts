// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The funding provider, against fakes shaped like each venue's real answer.
 *
 * What is pinned here is everything a pane would render wrongly rather than
 * loudly: the settlement period an annualised rate divides by, the refusal a
 * venue that serves one symbol per call must give when handed no list, the
 * index rows that must never reach a perp scanner, and the open-interest
 * change that has to stay ABSENT when the series cannot support one.
 */

import { describe, expect, it } from 'bun:test'
import {
  CcxtFundingProvider,
  changeOverSeries,
  parseIntervalHours,
} from '../funding'
import { parseFundingRequest } from '../funding-request'
import { okxFuturesCcxtVenue } from '../venues/okx-futures'
import type {
  BulkTickersResponse,
  FundingHistoryResponse,
  FundingSnapshotResponse,
  OpenInterestResponse,
} from '@pairlens/shared/instrument-types'
import type {
  CcxtFuturesExchangeLike,
  CcxtFuturesVenueConfig,
} from '../futures-types'

const VENUE: CcxtFuturesVenueConfig = {
  exchangeId: 'binanceusdm',
  marketId: 'binance-futures',
  displayName: 'Binance Futures',
  credentialKeys: [],
  defaultMode: 'paper',
  maxLeverage: 125,
  maxHistoryLimit: 1500,
  fundingIntervalHours: 8,
  loadExchangeClass: async () => {
    throw new Error('not used')
  },
}

function rateRow(
  symbol: string,
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    symbol,
    fundingRate: 0.0001,
    markPrice: 63_121,
    indexPrice: 63_052,
    fundingTimestamp: 1_800_000_000_000,
    timestamp: 1_799_990_000_000,
    ...over,
  }
}

/** Enough of an exchange for the provider: `has` flags plus the fetchers. */
function fakeExchange(
  has: Record<string, unknown>,
  impl: Partial<CcxtFuturesExchangeLike> = {},
  markets: Record<string, unknown> = {},
): CcxtFuturesExchangeLike {
  return { has, markets, ...impl } as unknown as CcxtFuturesExchangeLike
}

const PERP = { swap: true, base: 'BTC', quote: 'USDT' }

describe('parseIntervalHours', () => {
  it("reads ccxt's duration spelling", () => {
    expect(parseIntervalHours('8h')).toBe(8)
    expect(parseIntervalHours('1h')).toBe(1)
    expect(parseIntervalHours('4H')).toBe(4)
  })

  it('refuses anything that is not a positive whole-hour period', () => {
    // A zero or a sub-hour period would be divided by when annualising.
    expect(parseIntervalHours('0h')).toBeNull()
    expect(parseIntervalHours('30m')).toBeNull()
    expect(parseIntervalHours(undefined)).toBeNull()
    expect(parseIntervalHours(-4)).toBeNull()
  })
})

describe('parseFundingRequest', () => {
  it('defaults to a full rates sweep', () => {
    expect(parseFundingRequest({})).toEqual({ action: 'funding-rates' })
  })

  it('carries the pair list through both scoped actions', () => {
    expect(
      parseFundingRequest({
        action: 'open-interest',
        pairs: ['BTC-USDT-USDT'],
      }),
    ).toEqual({ action: 'open-interest', pairs: ['BTC-USDT-USDT'] })
  })

  it('refuses a history request with no contract', () => {
    expect(() => parseFundingRequest({ action: 'funding-history' })).toThrow()
    expect(() => parseFundingRequest({ action: 'nonsense' })).toThrow()
  })
})

describe('funding rates', () => {
  it('drops a contract the markets table does not have', async () => {
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchFundingRates: true },
      {
        fetchFundingRates: async () => ({
          a: rateRow('BTC/USDT:USDT'),
          b: rateRow('BTC/USD:UM'),
        }),
      },
      { 'BTC/USDT:USDT': PERP },
    )
    const { entries } = (await provider.handle(exchange, {
      action: 'funding-rates',
    })) as FundingSnapshotResponse
    expect(entries.map((entry) => entry.pair)).toEqual(['BTC-USDT-USDT'])
  })

  it('takes mark and index from the venue where the rows carry none', async () => {
    const venue: CcxtFuturesVenueConfig = {
      ...VENUE,
      ratePrices: async () =>
        new Map([['BTC/USDT:USDT', { markPrice: 101, indexPrice: 100 }]]),
    }
    const row = rateRow('BTC/USDT:USDT', {
      markPrice: undefined,
      indexPrice: undefined,
    })
    const exchange = fakeExchange(
      { fetchFundingRates: true },
      { fetchFundingRates: async () => ({ a: row }) },
    )
    const read = async (config: CcxtFuturesVenueConfig) =>
      (
        (await new CcxtFundingProvider(config).handle(exchange, {
          action: 'funding-rates',
        })) as FundingSnapshotResponse
      ).entries[0]
    expect(await read(venue)).toMatchObject({ markPrice: 101, indexPrice: 100 })

    // The rate still stands when they cannot be read.
    const refused = await read({
      ...venue,
      ratePrices: async () => {
        throw new Error('refused')
      },
    })
    expect(refused.fundingRate).toBe(0.0001)
    expect(refused.markPrice).toBeUndefined()
  })

  it('annualises against the venue period when the row states none', async () => {
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchFundingRates: true },
      {
        fetchFundingRates: async () => ({
          'BTC/USDT:USDT': rateRow('BTC/USDT:USDT'),
        }),
      },
      { 'BTC/USDT:USDT': PERP },
    )

    const snap = (await provider.handle(exchange, {
      action: 'funding-rates',
    })) as FundingSnapshotResponse

    expect(snap.market).toBe('binance-futures')
    expect(snap.entries).toHaveLength(1)
    const entry = snap.entries[0]
    expect(entry.pair).toBe('BTC-USDT-USDT')
    expect(entry.base).toBe('BTC')
    expect(entry.intervalHours).toBe(8)
    // The pane may want to mark it: nothing in the payload said eight hours.
    expect(entry.intervalKnown).toBe(false)
    expect(entry.markPrice).toBe(63_121)
    expect(entry.nextFundingMs).toBe(1_800_000_000_000)
  })

  it('returns the whole market, however long and in whatever order', async () => {
    const provider = new CcxtFundingProvider(VENUE)
    const markets: Record<string, unknown> = {}
    const rows: Array<Record<string, unknown>> = []
    const list = (base: string, quote: string) => {
      const symbol = `${base}/${quote}:${quote}`
      markets[symbol] = { swap: true, base, quote }
      rows.push(rateRow(symbol))
    }
    list('ETH', 'BTC')
    for (let i = 0; i < 1200; i++) list(`COIN${i}`, 'USDT')
    list('ETH', 'USDT')
    const exchange = fakeExchange(
      { fetchFundingRates: true },
      { fetchFundingRates: async () => rows },
      markets,
    )

    const snap = (await provider.handle(exchange, {
      action: 'funding-rates',
    })) as FundingSnapshotResponse
    expect(snap.entries).toHaveLength(1202)
    expect(snap.entries.at(-1)?.pair).toBe('ETH-USDT-USDT')

    const few = (await new CcxtFundingProvider(VENUE).handle(exchange, {
      action: 'funding-rates',
      limit: 3,
    })) as FundingSnapshotResponse
    expect(few.entries).toHaveLength(3)
  })

  it("prefers the row's own period, then the venue's interval table", async () => {
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchFundingRates: true, fetchFundingIntervals: true },
      {
        fetchFundingRates: async () => [
          rateRow('BTC/USDT:USDT'),
          rateRow('BLZ/USDT:USDT', { interval: '1h' }),
        ],
        // The venue lists only the contracts that deviate from its default.
        fetchFundingIntervals: async () => [
          { symbol: 'BTC/USDT:USDT', interval: '4h' },
        ],
      },
      { 'BTC/USDT:USDT': PERP, 'BLZ/USDT:USDT': { swap: true } },
    )

    const snap = (await provider.handle(exchange, {
      action: 'funding-rates',
    })) as FundingSnapshotResponse
    const byPair = new Map(snap.entries.map((e) => [e.pair, e]))
    expect(byPair.get('BTC-USDT-USDT')!.intervalHours).toBe(4)
    expect(byPair.get('BTC-USDT-USDT')!.intervalKnown).toBe(true)
    expect(byPair.get('BLZ-USDT-USDT')!.intervalHours).toBe(1)
  })

  it('drops rows for anything that is not a perp', async () => {
    // Kraken publishes reference and index series through the same feed; they
    // parse as funding rows and have no contract behind them.
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchFundingRates: true },
      {
        fetchFundingRates: async () => [
          rateRow('BTC/USDT:USDT'),
          rateRow('IN/XBTUSD'),
        ],
      },
      { 'BTC/USDT:USDT': PERP, 'IN/XBTUSD': { swap: false, index: true } },
    )

    const snap = (await provider.handle(exchange, {
      action: 'funding-rates',
    })) as FundingSnapshotResponse
    expect(snap.entries.map((e) => e.pair)).toEqual(['BTC-USDT-USDT'])
  })

  it('falls back to one call per contract, and says so when handed none', async () => {
    const asked: Array<string> = []
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      // KuCoin's shape: the plural fetcher is declared false.
      { fetchFundingRates: false, fetchFundingRate: true },
      {
        fetchFundingRate: async (symbol: string) => {
          asked.push(symbol)
          return rateRow(symbol)
        },
      },
      { 'BTC/USDT:USDT': PERP, 'ETH/USDT:USDT': { swap: true } },
    )

    const snap = (await provider.handle(exchange, {
      action: 'funding-rates',
      pairs: ['BTC-USDT-USDT', 'ETH-USDT-USDT'],
    })) as FundingSnapshotResponse
    expect(asked.sort()).toEqual(['BTC/USDT:USDT', 'ETH/USDT:USDT'])
    expect(snap.entries).toHaveLength(2)

    await expect(
      provider.handle(exchange, { action: 'funding-rates' }),
    ).rejects.toThrow(/contract list/i)
  })

  it('asks for one contract alone, and not even that after a sweep', async () => {
    const asked: Array<string> = []
    const row = (symbol: string) => ({ symbol, fundingRate: 0.0001 })
    const exchange = fakeExchange(
      { fetchFundingRate: true, fetchFundingRates: true },
      {
        fetchFundingRate: async (symbol: string) => {
          asked.push(symbol)
          return row(symbol)
        },
        fetchFundingRates: async () => {
          asked.push('all')
          return {
            'BTC/USDT:USDT': row('BTC/USDT:USDT'),
            'ETH/USDT:USDT': row('ETH/USDT:USDT'),
          }
        },
      },
      { 'BTC/USDT:USDT': PERP, 'ETH/USDT:USDT': { swap: true } },
    )
    const provider = new CcxtFundingProvider(VENUE)
    const one = async (pair: string) => {
      const { entries } = (await provider.handle(exchange, {
        action: 'funding-rates',
        pairs: [pair],
      })) as FundingSnapshotResponse
      return entries.map((entry) => entry.pair)
    }

    expect(await one('BTC-USDT-USDT')).toEqual(['BTC-USDT-USDT'])
    expect(asked).toEqual(['BTC/USDT:USDT'])
    await provider.handle(exchange, { action: 'funding-rates' })
    expect(await one('ETH-USDT-USDT')).toEqual(['ETH-USDT-USDT'])
    expect(asked).toEqual(['BTC/USDT:USDT', 'all'])
  })

  it('resolves a base hint through the venue own markets table', async () => {
    // The caller must never build a pair key for a venue that names its own
    // contracts: KuCoin says XBTUSDTM for BTC, and a guessed symbol fails as a
    // BadSymbol several layers from the mistake.
    const asked: Array<string> = []
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchFundingRates: false, fetchFundingRate: true },
      {
        fetchFundingRate: async (symbol: string) => {
          asked.push(symbol)
          return rateRow(symbol)
        },
      },
      {
        'BTC/USDT:USDT': {
          swap: true,
          linear: true,
          base: 'BTC',
          quote: 'USDT',
        },
        'BTC/USDC:USDC': {
          swap: true,
          linear: true,
          base: 'BTC',
          quote: 'USDC',
        },
        'ETH/USDT:USDT': {
          swap: true,
          linear: true,
          base: 'ETH',
          quote: 'USDT',
        },
        'BTC/USDT': { spot: true, base: 'BTC', quote: 'USDT' },
        'PEPE/USDT:USDT': {
          swap: true,
          linear: true,
          base: 'PEPE',
          quote: 'USDT',
        },
      },
    )

    await provider.handle(exchange, {
      action: 'funding-rates',
      bases: ['BTC', 'ETH', 'NOTLISTED'],
    })
    // One contract per asset, deepest settlement leg, caller's order kept.
    expect(asked).toEqual(['BTC/USDT:USDT', 'ETH/USDT:USDT'])
  })

  it('serves a repeat sweep from cache and refetches once the TTL lapses', async () => {
    let calls = 0
    let clock = 1_000
    const provider = new CcxtFundingProvider(VENUE, () => clock)
    const exchange = fakeExchange(
      { fetchFundingRates: true },
      {
        fetchFundingRates: async () => {
          calls++
          return [rateRow('BTC/USDT:USDT')]
        },
      },
      { 'BTC/USDT:USDT': PERP },
    )

    await provider.handle(exchange, { action: 'funding-rates' })
    await provider.handle(exchange, { action: 'funding-rates' })
    expect(calls).toBe(1)

    clock += 60_000
    await provider.handle(exchange, { action: 'funding-rates' })
    expect(calls).toBe(2)
  })

  it('never caches a refusal', async () => {
    // The common failure is a transient refusal; pinning it for a TTL would
    // leave the board looking broken long after the venue recovered.
    let calls = 0
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchFundingRates: true },
      {
        fetchFundingRates: async () => {
          calls++
          if (calls === 1) throw new Error('451')
          return [rateRow('BTC/USDT:USDT')]
        },
      },
      { 'BTC/USDT:USDT': PERP },
    )

    await expect(
      provider.handle(exchange, { action: 'funding-rates' }),
    ).rejects.toThrow('451')
    const snap = (await provider.handle(exchange, {
      action: 'funding-rates',
    })) as FundingSnapshotResponse
    expect(snap.entries).toHaveLength(1)
  })
})

describe('open interest', () => {
  it('reports the venue as unsupported rather than empty', async () => {
    // Kraken through ccxt, with no fallback declared: a pane must be able to
    // tell "publishes nothing" from "nothing is open".
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange({})
    const oi = (await provider.handle(exchange, {
      action: 'open-interest',
      pairs: ['BTC-USDT-USDT'],
    })) as OpenInterestResponse
    expect(oi.supported).toBe(false)
    expect(oi.entries).toEqual([])
  })

  it('filters the bulk answer down to the contracts asked for', async () => {
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchOpenInterests: true },
      {
        fetchOpenInterests: async () => ({
          'BTC/USDT:USDT': {
            symbol: 'BTC/USDT:USDT',
            openInterestAmount: 8_053_960,
            timestamp: 1_774_007_467_050,
          },
          'DOGE/USDT:USDT': {
            symbol: 'DOGE/USDT:USDT',
            openInterestAmount: 12,
          },
        }),
      },
      // KuCoin's XBTUSDTM is 0.001 BTC a contract, and only the venue's own
      // market row knows it.
      { 'BTC/USDT:USDT': { ...PERP, contractSize: 0.001 } },
    )

    const oi = (await provider.handle(exchange, {
      action: 'open-interest',
      pairs: ['BTC-USDT-USDT'],
    })) as OpenInterestResponse
    expect(oi.supported).toBe(true)
    expect(oi.entries).toEqual([
      {
        pair: 'BTC-USDT-USDT',
        base: 'BTC',
        amount: 8_053_960,
        contractSize: 0.001,
        ts: 1_774_007_467_050,
      },
    ])
  })

  it('leaves the 24h change absent when the series cannot support one', async () => {
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchOpenInterest: true, fetchOpenInterestHistory: true },
      {
        fetchOpenInterest: async (symbol: string) => ({
          symbol,
          openInterestAmount: 100,
        }),
        fetchOpenInterestHistory: async (symbol: string) =>
          symbol === 'BTC/USDT:USDT'
            ? [
                { openInterestAmount: 80, timestamp: 1 },
                { openInterestAmount: 100, timestamp: 2 },
              ]
            : // One sample: no change exists, and a bar drawn from it would be
              // indistinguishable from a real one.
              [{ openInterestAmount: 50, timestamp: 1 }],
      },
    )

    const oi = (await provider.handle(exchange, {
      action: 'open-interest',
      pairs: ['BTC-USDT-USDT', 'ETH-USDT-USDT'],
      history: true,
    })) as OpenInterestResponse
    const byPair = new Map(oi.entries.map((e) => [e.pair, e]))
    expect(byPair.get('BTC-USDT-USDT')!.change24h).toBeCloseTo(0.25, 10)
    expect(byPair.get('BTC-USDT-USDT')!.hourly).toHaveLength(2)
    expect(byPair.get('ETH-USDT-USDT')!.change24h).toBeUndefined()
  })

  it('routes through the venue fallback where one is declared', async () => {
    const provider = new CcxtFundingProvider({
      ...VENUE,
      openInterestFallback: async () =>
        ['ENJ/USD:USD', 'XBT/USD:USD'].map((symbol) => ({
          symbol,
          openInterestAmount: 72_513,
          openInterestValue: 3_146.09,
        })),
    })
    const oi = (await provider.handle(fakeExchange({}), {
      action: 'open-interest',
      pairs: ['ENJ-USD-USD'],
    })) as OpenInterestResponse
    expect(oi.supported).toBe(true)
    expect(oi.entries).toHaveLength(1)
    expect(oi.entries[0]).toMatchObject({
      pair: 'ENJ-USD-USD',
      amount: 72_513,
      value: 3_146.09,
    })
  })
})

describe('three panes asking for open interest at once', () => {
  const row = (symbol: string) => ({ symbol, openInterestAmount: 100 })
  const ask = (
    provider: CcxtFundingProvider,
    exchange: CcxtFuturesExchangeLike,
    pairs: Array<string>,
    history = false,
  ) =>
    provider.handle(exchange, {
      action: 'open-interest',
      pairs,
      ...(history ? { history } : {}),
    }) as Promise<OpenInterestResponse>

  it('asks a venue that answers for everything once', async () => {
    let calls = 0
    const exchange = fakeExchange(
      { fetchOpenInterests: true },
      {
        fetchOpenInterests: async () => {
          calls += 1
          return [row('BTC/USDT:USDT'), row('ETH/USDT:USDT')]
        },
      },
    )
    const provider = new CcxtFundingProvider(VENUE)
    const [one, other] = await Promise.all([
      ask(provider, exchange, ['BTC-USDT-USDT']),
      ask(provider, exchange, ['ETH-USDT-USDT', 'BTC-USDT-USDT'], true),
    ])
    expect(one.entries.map((e) => e.pair)).toEqual(['BTC-USDT-USDT'])
    expect(other.entries).toHaveLength(2)
    await ask(provider, exchange, ['ETH-USDT-USDT'])
    expect(calls).toBe(1)
  })

  it('asks a venue that answers one at a time once per contract', async () => {
    const asked: Array<string> = []
    const exchange = fakeExchange(
      { fetchOpenInterest: true },
      {
        fetchOpenInterest: async (symbol: string) => {
          asked.push(symbol)
          return row(symbol)
        },
      },
    )
    const provider = new CcxtFundingProvider(VENUE)
    await Promise.all([
      ask(provider, exchange, ['BTC-USDT-USDT', 'ETH-USDT-USDT']),
      ask(provider, exchange, ['BTC-USDT-USDT', 'SOL-USDT-USDT']),
    ])
    expect(asked.sort()).toEqual([
      'BTC/USDT:USDT',
      'ETH/USDT:USDT',
      'SOL/USDT:USDT',
    ])
  })

  it('asks again when the answer is old, and after a refusal', async () => {
    let clock = 0
    let calls = 0
    let broken = true
    const exchange = fakeExchange(
      { fetchOpenInterests: true },
      {
        fetchOpenInterests: async () => {
          calls += 1
          if (broken) throw new Error('503')
          return [row('BTC/USDT:USDT')]
        },
      },
    )
    const provider = new CcxtFundingProvider(VENUE, () => clock)
    const pairs = ['BTC-USDT-USDT']
    await expect(ask(provider, exchange, pairs)).rejects.toThrow('503')
    broken = false
    await ask(provider, exchange, pairs)
    expect(calls).toBe(2)
    clock = 121_000
    await ask(provider, exchange, pairs)
    expect(calls).toBe(3)
  })

  it('leaves out the series a browser is not allowed to read', async () => {
    let series = 0
    const exchange = fakeExchange(
      { fetchOpenInterests: true, fetchOpenInterestHistory: true },
      {
        fetchOpenInterests: async () => [row('BTC/USDT:USDT')],
        fetchOpenInterestHistory: async () => {
          series += 1
          return [row('BTC/USDT:USDT'), { openInterestAmount: 150 }]
        },
      },
    )
    const venue = { ...VENUE, openInterestHistoryWithoutCors: true }
    const pairs = ['BTC-USDT-USDT']
    const change = async () =>
      (await ask(new CcxtFundingProvider(venue), exchange, pairs, true))
        .entries[0].change24h

    // The desktop app and the command line have no such rule.
    expect(await change()).toBe(0.5)
    const scope = globalThis as { window?: unknown }
    const before = scope.window
    scope.window = {}
    try {
      expect(await change()).toBeUndefined()
    } finally {
      if (before === undefined) delete scope.window
      else scope.window = before
    }
    expect(series).toBe(1)
  })
})

describe('open interest at an address of OKX that has no history', () => {
  it('is read from the global one, oldest first', async () => {
    const asked: Array<string> = []
    const exchange = fakeExchange(
      { fetchOpenInterests: true, fetchOpenInterestHistory: true },
      {
        fetchOpenInterests: async () => [
          { symbol: 'BTC/USDT:USDT', openInterestAmount: 150 },
        ],
        fetchOpenInterestHistory: async () => [],
        market: () => ({ id: 'BTC-USDT-SWAP' }),
        fetch: async (url: string) => {
          asked.push(url)
          return {
            code: '0',
            data: [
              ['2', '150'],
              ['1', '100'],
            ],
          }
        },
      },
      {},
    )
    const { entries } = (await new CcxtFundingProvider(
      okxFuturesCcxtVenue,
    ).handle(exchange, {
      action: 'open-interest',
      pairs: ['BTC-USDT-USDT'],
      history: true,
    })) as OpenInterestResponse
    expect(entries[0]).toMatchObject({ change24h: 0.5, hourly: [100, 150] })
    expect(asked).toHaveLength(1)
    expect(new URL(asked[0]).searchParams.get('instId')).toBe('BTC-USDT-SWAP')
  })
})

describe('changeOverSeries', () => {
  it('is null unless both ends can be divided', () => {
    expect(changeOverSeries([])).toBeNull()
    expect(changeOverSeries([5])).toBeNull()
    expect(changeOverSeries([0, 100])).toBeNull()
  })

  it('measures the ends of the window, not the extremes inside it', () => {
    expect(changeOverSeries([100, 400, 50])).toBeCloseTo(-0.5, 10)
  })
})

describe('the price of every contract', () => {
  const rows = {
    'BTC/USDT:USDT': { last: 60_000, percentage: 1.5, quoteVolume: 9e8 },
    'NEW/USDT:USDT': { last: 0, percentage: 0 },
    'BTC/USDT:USDT-261225': { last: 61_000, percentage: 2 },
    'OLD/USDT:USDT': { last: 3, percentage: 9 },
  }
  const markets = {
    'BTC/USDT:USDT': { ...PERP, limits: { leverage: { min: 1, max: 125 } } },
    'NEW/USDT:USDT': PERP,
    'BTC/USDT:USDT-261225': { swap: false, future: true },
    'OLD/USDT:USDT': { ...PERP, active: false },
  }

  it('is one call for whoever asks, and only for perps that trade', async () => {
    let calls = 0
    const exchange = fakeExchange(
      {},
      {
        fetchTickers: async () => {
          calls++
          return rows
        },
      },
      markets,
    )
    const provider = new CcxtFundingProvider(VENUE)
    const [first] = (await Promise.all([
      provider.handle(exchange, parseFundingRequest({ action: 'quotes' })),
      provider.handle(exchange, { action: 'quotes' }),
    ])) as Array<BulkTickersResponse>
    expect(calls).toBe(1)
    expect(first).toMatchObject({
      market: 'binance-futures',
      tickers: [
        {
          symbol: 'BTC-USDT-USDT',
          price: 60_000,
          change24h: 1.5,
          volume24h: 9e8,
          maxLeverage: 125,
        },
      ],
    })
  })

  it('never prices a count of contracts', async () => {
    const answer = async (venue: CcxtFuturesVenueConfig) => {
      const exchange = fakeExchange(
        {},
        {
          fetchTickers: async () => ({
            'BTC/USDT:USDT': {
              last: 60_000,
              percentage: 1,
              baseVolume: 7_000_000,
              info: { vol24h: '7000000', volCcy24h: '70000' },
            },
          }),
        },
        markets,
      )
      const { tickers } = (await new CcxtFundingProvider(venue).handle(
        exchange,
        { action: 'quotes' },
      )) as BulkTickersResponse
      return tickers[0].volume24h
    }
    expect(await answer(VENUE)).toBeUndefined()
    expect(await answer(okxFuturesCcxtVenue)).toBe(70_000 * 60_000)
  })
})

describe('funding history', () => {
  it('returns ascending points with the period they settled on', async () => {
    const provider = new CcxtFundingProvider({
      ...VENUE,
      fundingIntervalHours: 1,
    })
    const exchange = fakeExchange(
      { fetchFundingRateHistory: true },
      {
        fetchFundingRateHistory: async () => [
          { timestamp: 30, fundingRate: 0.0002 },
          { timestamp: 10, fundingRate: 0.0001 },
          { timestamp: 20, fundingRate: -0.0003 },
        ],
      },
    )

    const history = (await provider.handle(exchange, {
      action: 'funding-history',
      pair: 'BTC-USD-USD',
    })) as FundingHistoryResponse
    expect(history.points.map((p) => p.ts)).toEqual([10, 20, 30])
    expect(history.intervalHours).toBe(1)
    expect(history.pair).toBe('BTC-USD-USD')
  })

  it('names the venue when it publishes no series', async () => {
    const provider = new CcxtFundingProvider(VENUE)
    await expect(
      provider.handle(fakeExchange({}), {
        action: 'funding-history',
        pair: 'BTC-USDT-USDT',
      }),
    ).rejects.toThrow(/Binance Futures/)
  })

  it('spends one call on a request that fits in one page', async () => {
    // The belt asks for the last couple of hundred stamps. Paging that would
    // buy nothing and cost a second unauthenticated GET per contract.
    const calls: Array<{ since: number | undefined; limit: number }> = []
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchFundingRateHistory: true },
      {
        fetchFundingRateHistory: async (
          _symbol?: string,
          since?: number,
          limit?: number,
        ) => {
          calls.push({ since, limit: limit ?? 0 })
          return [{ timestamp: 10, fundingRate: 0.0001 }]
        },
      },
    )

    await provider.handle(exchange, {
      action: 'funding-history',
      pair: 'BTC-USDT-USDT',
      limit: 200,
    })
    expect(calls).toEqual([{ since: undefined, limit: 200 }])
  })

  it('pages forward with `since` to cover a month of hourly settlement', async () => {
    // Kraken settles 720 times in thirty days and serves a few hundred stamps
    // per request, so the rail's window only exists if the reads are chained.
    const clock = 1_800_000_000_000
    const hour = 3_600_000
    const asked: Array<number | undefined> = []
    const provider = new CcxtFundingProvider(
      { ...VENUE, fundingIntervalHours: 1 },
      () => clock,
    )
    const exchange = fakeExchange(
      { fetchFundingRateHistory: true },
      {
        fetchFundingRateHistory: async (
          _symbol?: string,
          since?: number,
          limit?: number,
        ) => {
          asked.push(since)
          const from = since ?? clock - 30 * 24 * hour
          return Array.from({ length: limit ?? 0 }, (_, i) => ({
            timestamp: from + i * hour,
            fundingRate: 0.00001 * i,
          }))
        },
      },
    )

    const history = (await provider.handle(exchange, {
      action: 'funding-history',
      pair: 'BTC-USD-USD',
      limit: 720,
    })) as FundingHistoryResponse

    // 300 + 300 + 120 of a third page: three calls, each starting one
    // millisecond past the newest stamp the last one returned.
    expect(asked).toHaveLength(3)
    expect(asked[0]).toBe(clock - 30 * 24 * hour)
    expect(asked[1]).toBe(asked[0]! + 299 * hour + 1)
    expect(history.points).toHaveLength(720)
    // Ascending, deduplicated, and no stamp counted twice at a page seam.
    const stamps = history.points.map((p) => p.ts)
    expect(new Set(stamps).size).toBe(720)
    expect([...stamps].sort((a, b) => a - b)).toEqual(stamps)
  })

  it('stops early when a venue ignores `since` and repeats a page', async () => {
    // Without this guard the loop spends its whole page budget re-reading the
    // same rows and returns a window it never actually covered.
    let calls = 0
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchFundingRateHistory: true },
      {
        fetchFundingRateHistory: async (
          _symbol?: string,
          _since?: number,
          limit?: number,
        ) => {
          calls++
          return Array.from({ length: limit ?? 0 }, (_, i) => ({
            timestamp: 1_000 + i,
            fundingRate: 0.0001,
          }))
        },
      },
    )

    const history = (await provider.handle(exchange, {
      action: 'funding-history',
      pair: 'BTC-USDT-USDT',
      limit: 720,
    })) as FundingHistoryResponse
    expect(calls).toBe(2)
    expect(history.points).toHaveLength(300)
  })

  it('keeps the most recent stamps when a venue overshoots the ask', async () => {
    const provider = new CcxtFundingProvider(VENUE)
    const exchange = fakeExchange(
      { fetchFundingRateHistory: true },
      {
        fetchFundingRateHistory: async () =>
          Array.from({ length: 400 }, (_, i) => ({
            timestamp: 1_000 + i,
            fundingRate: 0.0001,
          })),
      },
    )

    const history = (await provider.handle(exchange, {
      action: 'funding-history',
      pair: 'BTC-USDT-USDT',
      limit: 100,
    })) as FundingHistoryResponse
    expect(history.points).toHaveLength(100)
    expect(history.points[history.points.length - 1].ts).toBe(1_399)
  })
})
