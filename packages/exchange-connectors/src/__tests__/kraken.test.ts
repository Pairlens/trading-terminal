// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Kraken and Kraken Futures, recorded on 29 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { crc32 } from '../core/crc32'
import { kraken } from '../exchanges/kraken'
import { krakenFutures } from '../exchanges/kraken-futures'
import { checksumOf } from '../exchanges/kraken-shared'
import books from './frames/kraken-book.json'
import futures from './frames/kraken-futures-reads.json'
import reads from './frames/kraken-reads.json'
import streams from './frames/kraken-streams.json'
import { FakeNet, until } from './pretend'
import type { Exchange, ExchangeOptions } from '../core/exchange'
import type { ExchangeFile } from '../format'
import type { Book, Candle, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const BTC = { base: 'BTC', quote: 'USD' }
const PEPE = { ...BTC, base: 'PEPE' }
const BTC_PERP = { ...BTC, settle: 'USD' }
const PEPE_PERP = { ...PEPE, settle: 'USD' }

function start(
  file: ExchangeFile,
  net: FakeNet,
  options: ExchangeOptions = {},
) {
  const exchange = createExchange(file, { network: net.network, ...options })
  open = exchange
  const asked = () =>
    net.sockets
      .flatMap(({ sent }) => sent.map((frame) => JSON.parse(frame)))
      .filter(({ method }) => method !== 'ping')
  return { net, exchange, asked }
}

const spot = (options?: ExchangeOptions) =>
  start(
    kraken,
    new FakeNet()
      .answer('/AssetPairs', reads.markets)
      .answer('/OHLC', reads.candles)
      .answer('/Depth', reads.book)
      .answer('/Trades', reads.trades),
    options,
  )

const perps = (options?: ExchangeOptions) =>
  start(
    krakenFutures,
    new FakeNet()
      .answer('/instruments', futures.markets)
      .answer('/tickers', futures.tickers)
      .answer('/orderbook', futures.book)
      .answer('/history?', futures.trades)
      .answer('/historical-funding-rates', futures.rates)
      .answer('/api/charts/v1/trade', futures.candles),
    options,
  )

describe('Kraken', () => {
  it('lists its pairs by the names everybody knows', async () => {
    const { net, exchange } = spot()
    const all = await exchange.markets()
    expect(all.map(({ id, open: isOpen }) => [id, isOpen])).toEqual([
      ['BTC/USD', true],
      ['PEPE/USD', true],
      // Orders there can only be taken back.
      ['ACA/EUR', false],
    ])
    expect(all[0]).toEqual({
      id: 'BTC/USD',
      kind: 'spot',
      base: 'BTC',
      quote: 'USD',
      open: true,
      price: { step: '0.1' },
      size: { step: '0.00000001', min: '0.00006', minWorth: '0.5' },
      contractSize: 1,
      own: { altname: 'XBTUSD', pricePlaces: 1, sizePlaces: 8 },
    })
    expect(net.asked).toEqual([
      'https://api.kraken.com/0/public/AssetPairs?assetVersion=1',
    ])
  })

  it('has both Lunas, each under the name it has everywhere else', async () => {
    const [pair] = Object.values<object>(reads.markets.result)
    const { net, exchange } = spot()
    net.answer('/AssetPairs', {
      error: [],
      result: {
        'LUNA/USD': { ...pair, base: 'LUNA', altname: 'LUNAUSD' },
        'LUNA2/USD': { ...pair, base: 'LUNA2', altname: 'LUNA2USD' },
      },
    })
    net.answer('/OHLC', { error: [], result: { 'LUNA/USD': [], last: 1 } })
    // The one from before 2022, asked for before there is a list.
    await exchange.candles({ ...BTC, base: 'LUNC' }, '1h', { limit: 2 })
    expect(net.asked.find((url) => url.includes('/OHLC'))).toContain(
      'pair=LUNA/USD',
    )
    const all = await exchange.markets()
    expect(all.map(({ id, base }) => [id, base])).toEqual([
      ['LUNA/USD', 'LUNC'],
      ['LUNA2/USD', 'LUNA'],
    ])
  })

  it('has candles, trades and a book', async () => {
    const { net, exchange } = spot()
    const candles = await exchange.candles(BTC, '1h', { limit: 2 })
    expect(candles).toEqual([
      {
        ts: 1_798_581_600_000,
        open: 48086.9,
        high: 48229.6,
        low: 47936.3,
        close: 48110.1,
        volume: 130.5270192,
      },
      expect.objectContaining({ ts: 1_798_585_200_000, close: 48161.1 }),
    ])
    expect(net.asked.at(-1)).toBe(
      'https://api.kraken.com/0/public/OHLC?pair=BTC/USD&interval=60&assetVersion=1',
    )
    const trades = await exchange.trades(BTC)
    expect(trades.map(({ id }) => id)).toContain('124018395')
    expect(trades.find(({ id }) => id === '124018395')).toEqual({
      id: '124018395',
      price: 48161.1,
      size: 0.04500883,
      side: 'buy',
      ts: 1_798_585_491_373,
    })
    const { bids, asks } = await exchange.book(BTC)
    expect(bids[0]).toEqual([48161, 0.001])
    expect(asks[0]).toEqual([48161.1, 6.859])
  })

  it('asks for candles from before by where they begin', async () => {
    const { net, exchange } = spot()
    const before = 1_798_581_600_000
    const candles = await exchange.candles(BTC, '1h', { limit: 2, before })
    expect(candles.map(({ ts }) => ts)).toEqual([
      before - 2 * 3_600_000,
      before - 3_600_000,
    ])
    // It leaves out the one it is told.
    const since = Number(new URL(net.asked.at(-1)!).searchParams.get('since'))
    expect(since * 1_000).toBe(before - 3 * 3_600_000)
  })

  it('makes candles of two hours out of two of one', async () => {
    const { net, exchange } = spot()
    const candles = await exchange.candles(BTC, '2h', { limit: 2 })
    expect(net.asked.at(-1)).toContain('interval=60')
    expect(candles).toEqual([
      {
        ts: 1_798_574_400_000,
        open: 47791.4,
        high: 48111,
        low: 47774.5,
        close: 48086.9,
        volume: expect.closeTo(179.39522615, 8),
      },
      {
        ts: 1_798_581_600_000,
        open: 48086.9,
        high: 48229.6,
        low: 47936.3,
        close: 48161.1,
        volume: expect.closeTo(133.97279775, 8),
      },
    ])
  })

  it('hears of trades, prices and candles', async () => {
    const { net, exchange, asked } = spot()
    const trades: Array<Trade> = []
    const tickers: Array<Ticker> = []
    const candles: Array<Array<Candle>> = []
    await exchange.markets()
    net.answer('/OHLC', {
      error: [],
      result: { 'BTC/USD': [[1_798_585_320, '1', '1', '1', '1', '1', '1', 1]] },
    })
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchTicker(PEPE, () => {})
    exchange.watchCandles(BTC, '1m', (news) => candles.push(news.candles))
    exchange.watchCandles(BTC, '5m', () => {})
    await until(() => asked().length === 4)
    // One connection takes one length of candle for each pair.
    expect(net.sockets.map(({ url }) => url)).toEqual(
      Array(3).fill('wss://ws.kraken.com/v2'),
    )
    expect(asked()).toEqual([
      {
        method: 'subscribe',
        params: { channel: 'trade', snapshot: true, symbol: ['BTC/USD'] },
        req_id: 2,
      },
      {
        method: 'subscribe',
        params: {
          channel: 'ticker',
          event_trigger: 'bbo',
          symbol: ['BTC/USD', 'PEPE/USD'],
        },
        req_id: 1,
      },
      ...[1, 5].map((interval, at) => ({
        method: 'subscribe',
        params: { channel: 'ohlc', interval, symbol: ['BTC/USD'] },
        req_id: 4 + at,
      })),
    ])
    const { joined, trades: first, trade, ticker } = streams.spot
    const [prices, minutes] = net.sockets
    prices.says(joined, first, trade, ticker)
    minutes.says(streams.spot.candles, streams.spot.candle)
    expect(trades).toHaveLength(5)
    expect(trades.at(-1)).toEqual({
      id: '124018421',
      price: 48136.7,
      size: 0.00152167,
      side: 'buy',
      ts: 1_798_585_521_650,
    })
    expect(tickers.at(-1)).toEqual({
      last: 48136.8,
      bid: 48136.6,
      ask: 48136.7,
      high24h: 49247.9,
      low24h: 47684,
      volume24h: 3079.96856156,
      worth24h: expect.closeTo(149_108_361.99, 1),
      change24h: -0.95,
      mark: null,
      index: null,
      funding: null,
      openInterest: null,
      ts: 1_798_585_505_720,
    })
    // It asks for the past once more, because some of it may have been missed.
    await until(() => candles.length > 1)
    expect(candles.flat()).toContainEqual({
      ts: 1_798_585_500_000,
      open: 48136.7,
      high: 48136.8,
      low: 48136.7,
      close: 48136.7,
      volume: 0.03984984,
    })
  })

  it('listens for a moment to have every price', async () => {
    const { net, exchange, asked } = spot()
    const all = exchange.tickers()
    await until(() => asked().length > 0)
    expect(asked()[0].params.symbol).toEqual(['BTC/USD', 'PEPE/USD'])
    const [raw] = streams.spot.ticker.data
    net.socket.says(streams.spot.ticker, {
      ...streams.spot.ticker,
      data: [{ ...raw, symbol: 'PEPE/USD', last: 0.000003769 }],
    })
    expect([...(await all)].map(([id, { last }]) => [id, last])).toEqual([
      ['BTC/USD', 48136.8],
      ['PEPE/USD', 0.000003769],
    ])
  })

  it('goes on with the others when one pair does not exist', async () => {
    const { net, exchange, asked } = spot()
    await exchange.markets()
    const states: Array<string> = []
    exchange.watchTicker(
      BTC,
      () => {},
      ({ is }) => states.push(`BTC ${is}`),
    )
    exchange.watchTicker(
      PEPE,
      () => {},
      ({ is }) => states.push(`PEPE ${is}`),
    )
    await until(() => asked().length > 0)
    const { refused, twice, ticker } = streams.spot
    net.socket.says(
      { ...refused, symbol: 'PEPE/USD', req_id: 1 },
      { ...twice, req_id: 1 },
      ticker,
    )
    expect(states).toEqual([
      'BTC starting',
      'PEPE starting',
      'PEPE refused',
      'BTC live',
    ])
  })

  it('says what kind of no it was', async () => {
    const no = (...error: Array<string>) => ({ error })
    const cases: Array<[unknown, string]> = [
      [reads.unlisted, 'unlisted'],
      [no('EAPI:Invalid key'), 'key'],
      [no('EGeneral:Permission denied'), 'key'],
      [no('EGeneral:Too many requests'), 'busy'],
      [no('EService: Throttled: 1798585505'), 'busy'],
      [no('EService:Unavailable'), 'network'],
      [no('EOrder:Insufficient funds'), 'refused'],
    ]
    for (const [answer, kind] of cases) {
      const { net, exchange } = spot()
      net.answer('/OHLC', answer)
      await expect(
        exchange.candles(BTC, '1h', { limit: 3 }),
      ).rejects.toMatchObject({ kind })
      exchange.close()
    }
  })

  it('takes a warning for what it is', async () => {
    const { net, exchange } = spot()
    net.answer('/Trades', { ...reads.trades, error: ['WGeneral:Slow today'] })
    expect(await exchange.trades(BTC)).toHaveLength(5)
  })
})

describe('Kraken Futures', () => {
  it('lists what has no end', async () => {
    const { net, exchange } = perps()
    const all = await exchange.markets()
    expect(all.map(({ id, base }) => [id, base])).toEqual([
      ['PF_XBTUSD', 'BTC'],
      ['PF_PEPEUSD', 'PEPE'],
      ['PF_GLDXUSD', 'GLDX'],
    ])
    expect(all[0]).toEqual({
      id: 'PF_XBTUSD',
      kind: 'perp',
      base: 'BTC',
      quote: 'USD',
      settle: 'USD',
      open: true,
      price: { step: '1' },
      size: { step: '0.0001', min: '0.0001', max: '1600' },
      contractSize: 1,
      maxLeverage: 100,
      own: { pricePlaces: 0, sizePlaces: 4 },
    })
    expect(all[1]).toMatchObject({
      price: { step: '0.0000000001' },
      // It is counted by the thousand.
      size: { step: '1000', max: '1000000000000' },
      own: { pricePlaces: 10, sizePlaces: 0 },
    })
    expect(net.asked).toEqual([
      'https://futures.kraken.com/derivatives/api/v3/instruments',
    ])
  })

  it('has every price, and what is paid each hour', async () => {
    const { exchange } = perps()
    const all = await exchange.tickers()
    expect([...all.keys()].sort()).toEqual([
      'PF_GLDXUSD',
      'PF_PEPEUSD',
      'PF_XBTUSD',
    ])
    expect(all.get('PF_XBTUSD')).toEqual({
      last: 48123,
      bid: 48123,
      ask: 48124,
      high24h: 49253,
      low24h: 47683,
      volume24h: 6147.6472,
      worth24h: 297557607.5388,
      change24h: -1.19,
      mark: 48124.70973349345,
      index: 48122.04,
      // The part of a position, and not the amount of money.
      funding: 5.31770833333e-7,
      openInterest: 2772.0756,
      ts: 1_798_586_033_070,
    })
    const fundings = await exchange.fundings()
    expect(fundings.find(({ id }) => id === 'PF_XBTUSD')).toMatchObject({
      rate: 5.31770833333e-7,
      everyHours: 1,
      nextAt: 1_798_588_800_000,
    })
    expect(await exchange.pastFundings(BTC_PERP, 2)).toEqual([
      { rate: 7.846070833333e-6, ts: 1_798_581_600_000 },
      { rate: 5.31770833333e-7, ts: 1_798_585_200_000 },
    ])
  })

  it('has candles, trades and a book, the best price first', async () => {
    const { net, exchange } = perps()
    const before = 1_798_586_040_000
    const candles = await exchange.candles(BTC_PERP, '1m', { limit: 3, before })
    expect(net.asked.at(-1)).toBe(
      'https://futures.kraken.com/api/charts/v1/trade/PF_XBTUSD/1m?count=3&to=1798586039',
    )
    expect(candles.at(-1)).toEqual({
      ts: 1_798_585_980_000,
      open: 48096,
      high: 48131,
      low: 48088,
      close: 48123,
      volume: 13.0115,
    })
    const { bids, asks } = await exchange.book(BTC_PERP)
    expect(asks[0]).toEqual([48124, 0.0601])
    expect(bids[0][0]).toBeLessThan(asks[0][0])
    expect(bids[0][0]).toBeGreaterThan(bids[1][0])
    const trades = await exchange.trades(BTC_PERP)
    expect(trades[0]).toMatchObject({ side: 'sell', price: 48107 })
  })

  it('hears of all of it on one connection', async () => {
    const { net, exchange, asked } = perps()
    await exchange.markets()
    const trades: Array<Trade> = []
    const tickers: Array<Ticker> = []
    const candles: Array<Array<Candle>> = []
    exchange.watchTrades(BTC_PERP, (news) => trades.push(...news))
    exchange.watchTicker(BTC_PERP, (news) => tickers.push(news))
    exchange.watchCandles(BTC_PERP, '1m', ({ candles: all }) =>
      candles.push(all),
    )
    exchange.watchCandles(BTC_PERP, '1h', () => {})
    await until(() => asked().length === 4)
    expect(net.sockets.map(({ url }) => url)).toEqual([
      'wss://uws.kraken.com/v2/public',
    ])
    expect(asked()[1]).toEqual({
      method: 'subscribe',
      params: {
        channel: 'ticker',
        asset_class: 'derivatives',
        symbol: ['PF_XBTUSD'],
      },
      req_id: 1,
    })
    const { joined, ticker, trade, candle } = streams.futures
    net.socket.says(joined, ticker, trade, streams.futures.candles, candle)
    expect(trades).toEqual([
      {
        id: '119894676',
        price: 48137,
        size: 0.0004,
        side: 'buy',
        ts: 1_798_585_847_444,
      },
    ])
    expect(tickers.at(-1)).toMatchObject({
      last: 48134,
      worth24h: 296991335.05550003,
      change24h: -1.13,
      mark: 48134.9062195915,
      funding: 5.31770833333e-7,
      openInterest: 2773.7923,
    })
    // The one of an hour is another topic.
    expect(candles.at(-1)).toMatchObject([
      { ts: 1_798_585_800_000, close: 48136, volume: 0.4371 },
    ])
  })

  it('knows a contract it never had', async () => {
    const { net, exchange, asked } = perps()
    net.answer('/history?', futures.unlisted)
    await expect(exchange.trades(BTC_PERP)).rejects.toMatchObject({
      kind: 'unlisted',
    })
    const states: Array<string> = []
    exchange.watchTicker(
      BTC_PERP,
      () => {},
      ({ is }) => states.push(is),
    )
    await until(() => asked().length > 0)
    const { refused } = streams.futures
    net.socket.says({
      ...refused,
      result: { ...refused.result, symbol: 'PF_XBTUSD' },
    })
    expect(states).toEqual(['starting', 'refused'])
  })
})

describe("the books of Kraken's coins and futures", () => {
  it('counts the way everybody does', () => {
    expect(crc32('123456789')).toBe(0xcbf43926)
    expect(crc32('')).toBe(0)
  })

  const cases = [
    ['coins', kraken, PEPE, books.coins],
    ['bitcoin', kraken, BTC, books.btc],
    ['futures', krakenFutures, PEPE_PERP, books.futures],
  ] as const

  it.each(cases)('add up, for %s', async (_, file, pair, frames) => {
    const { net, exchange, asked } = file === kraken ? spot() : perps()
    await exchange.markets()
    const seen: Array<Book> = []
    const states: Array<string> = []
    exchange.watchBook(
      pair,
      (book) => seen.push(book),
      ({ is }) => states.push(is),
    )
    await until(() => asked().length > 0)
    expect(asked()[0].params).toMatchObject({ channel: 'book', depth: 100 })
    net.socket.says(...frames)
    expect(seen).toHaveLength(frames.length)
    expect(states).toEqual(['starting', 'live'])
    const { bids, asks } = seen.at(-1)!
    expect(bids[0][0]).toBeLessThan(asks[0][0])
    expect(asked()).toHaveLength(1)
  })

  it.each(cases)('start again when they do not, for %s', async (...all) => {
    const [, file, pair, frames] = all
    const { net, exchange, asked } = file === kraken ? spot() : perps()
    await exchange.markets()
    const seen: Array<Book> = []
    exchange.watchBook(pair, (book) => seen.push(book))
    await until(() => asked().length > 0)
    // Some in the middle never came.
    net.socket.says(...frames.slice(0, 2), ...frames.slice(20))
    await until(() => asked().length === 3)
    expect(asked().map(({ method }) => method)).toEqual([
      'subscribe',
      'unsubscribe',
      'subscribe',
    ])
    expect(seen.length).toBeLessThan(frames.length - 18)
  })

  it('says nothing about a number a computer cannot hold', () => {
    const adds = checksumOf({ price: 1, size: 8 })!
    const one = {
      bids: [],
      asks: [[48161.1, 6.859]] as Array<[number, number]>,
    }
    expect(adds(one)).toBe(crc32('481611685900000'))
    expect(adds({ ...one, asks: [[48161.1, 12_345_678.9]] })).toBeNull()
    expect(checksumOf(null)).toBeUndefined()
  })
})
