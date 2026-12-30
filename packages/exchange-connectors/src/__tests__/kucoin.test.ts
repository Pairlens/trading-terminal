// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of KuCoin and KuCoin Futures, recorded on 30 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { kucoin } from '../exchanges/kucoin'
import { kucoinFutures } from '../exchanges/kucoin-futures'
import books from './frames/kucoin-book.json'
import futures from './frames/kucoin-futures-reads.json'
import reads from './frames/kucoin-reads.json'
import streams from './frames/kucoin-streams.json'
import { FakeNet, until } from './pretend'
import type { FakeSocket } from './pretend'
import type { Exchange } from '../core/exchange'
import type { ExchangeFile } from '../format'
import type { Book, Candle, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const BTC = { base: 'BTC', quote: 'USDT' }
const BTC_PERP = { ...BTC, settle: 'USDT' }

function start(file: ExchangeFile, net: FakeNet) {
  const exchange = createExchange(file, { network: net.network })
  open = exchange
  const socketAt = (part: string): FakeSocket | undefined =>
    net.sockets.find(({ url }) => url.includes(part))
  /** What was asked for on the sockets with this in their address. */
  const asked = (part: string) =>
    net.sockets
      .filter(({ url }) => url.includes(part))
      .flatMap(({ sent }) => sent.map((frame) => JSON.parse(frame)))
      .filter(({ id }) => id !== 'ping')
  const opens = async (part: string, welcome: object) => {
    await until(() => socketAt(part) !== undefined)
    const socket = socketAt(part) as FakeSocket
    socket.says(welcome)
    return socket
  }
  return { net, exchange, asked, opens }
}

const spot = () =>
  start(
    kucoin,
    new FakeNet()
      .answer('/instrument', reads.markets)
      .answer('/market/candles', reads.candles)
      .answer('/ticker?tradeType=SPOT&symbol', reads.ticker)
      .answer('/ticker', reads.tickers)
      .answer('/trade?', reads.trades)
      .answer('/orderbook', reads.book)
      .answer('/bullet-public', reads.door),
  )

const perps = () =>
  start(
    kucoinFutures,
    new FakeNet()
      .answer('/instrument', futures.markets)
      .answer('/kline/query', futures.candles)
      .answer('/ticker', futures.ticker)
      .answer('/contracts/active', futures.states)
      .answer('/trade?', futures.trades)
      .answer('/orderbook', futures.book)
      .answer('/funding-rates', futures.rates)
      .answer('interval=1hour', futures.holding)
      .answer('/open-interest', futures.held)
      .answer('/bullet-public', reads.door),
  )

const NEW = 'x-push-'
const CLASSIC = 'token='
const WELCOME = { id: '1GzPIy9PkbA', type: 'welcome' }

describe('KuCoin', () => {
  it('lists its pairs', async () => {
    const { net, exchange } = spot()
    const all = await exchange.markets()
    expect(all.map(({ id }) => id)).toEqual(['BTC-USDT', 'PEPE-USDT'])
    expect(all[0]).toEqual({
      id: 'BTC-USDT',
      kind: 'spot',
      base: 'BTC',
      quote: 'USDT',
      open: true,
      price: { step: '0.1' },
      size: {
        step: '0.00000001',
        min: '0.00001',
        max: '10000000000',
        minWorth: '0.1',
      },
      contractSize: 1,
    })
    expect(net.asked).toEqual([
      'https://api.kucoin.com/api/ua/v2/market/instrument?tradeType=SPOT',
    ])
  })

  it('has candles, which come the newest first and with the close second', async () => {
    const { net, exchange } = spot()
    const before = 1_798_596_000_000
    const candles = await exchange.candles(BTC, '1h', { limit: 2, before })
    const [now, last] = reads.candles.data
    expect(candles.map(({ ts }) => ts)).toEqual([
      Number(last[0]) * 1_000,
      Number(now[0]) * 1_000,
    ])
    expect(candles[1]).toEqual({
      ts: Number(now[0]) * 1_000,
      open: Number(now[1]),
      close: Number(now[2]),
      high: Number(now[3]),
      low: Number(now[4]),
      volume: Number(now[5]),
    })
    const { searchParams } = new URL(net.asked.at(-1)!)
    expect(Object.fromEntries(searchParams)).toEqual({
      symbol: 'BTC-USDT',
      type: '1hour',
      startAt: String(before / 1_000 - 1_500 * 3_600),
      endAt: String(before / 1_000),
    })
  })

  it('has prices, trades and a book', async () => {
    const { exchange } = spot()
    const [raw] = reads.ticker.data.list
    expect(await exchange.ticker(BTC)).toMatchObject({
      last: Number(raw.lastPrice),
      bid: Number(raw.bestBidPrice),
      ask: Number(raw.bestAskPrice),
      volume24h: Number(raw.baseVolume),
      worth24h: Number(raw.quoteVolume),
      // Its own number is a part of one, and other exchanges say a percentage.
      change24h: expect.closeTo(Number(raw.priceChangePercent) * 100, 1),
    })
    expect([...(await exchange.tickers()).keys()]).toEqual([
      'BTC-USDT',
      'PEPE-USDT',
    ])
    const [first] = reads.trades.data.list
    expect(await exchange.trades(BTC)).toContainEqual({
      id: String(first.tradeId),
      price: Number(first.price),
      size: Number(first.size),
      side: first.side.toLowerCase() as Trade['side'],
      ts: Math.floor(first.ts / 1e6),
    })
    const { bids } = await exchange.book(BTC)
    expect(bids[0]).toEqual(reads.book.data.bids[0].map(Number) as never)
  })

  it('hears prices on one socket, and the day and candles on an older one', async () => {
    const { exchange, asked, opens } = spot()
    const tickers: Array<Ticker> = []
    const trades: Array<Trade> = []
    const candles: Array<Array<Candle>> = []
    await exchange.markets()
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchCandles(BTC, '1m', (news) => candles.push(news.candles))
    const prices = await opens(NEW, streams.spot.welcome)
    const figures = await opens(CLASSIC, WELCOME)
    await until(() => asked(NEW).length > 1 && asked(CLASSIC).length > 1)
    expect(prices.url).toBe('wss://x-push-spot.kucoin.com')
    // What it hands out is no address until it is written like one.
    expect(figures.url).toEndWith('?token=public%2Btoken')
    expect(asked(NEW)).toEqual([
      {
        id: 'ticker.BTC-USDT',
        action: 'SUBSCRIBE',
        tradeType: 'SPOT',
        symbol: 'BTC-USDT',
        channel: 'ticker',
      },
      {
        id: 'trade.BTC-USDT',
        action: 'SUBSCRIBE',
        tradeType: 'SPOT',
        symbol: 'BTC-USDT',
        channel: 'trade',
      },
    ])
    expect(asked(CLASSIC).map(({ topic }) => topic)).toEqual([
      '/market/snapshot:BTC-USDT',
      '/market/candles:BTC-USDT_1min',
    ])
    prices.says(streams.spot.ticker, streams.spot.trade)
    figures.says(streams.classic.day, streams.classic.candle)
    const day = streams.classic.day.data.data
    expect(tickers.at(-1)).toMatchObject({
      last: 48065.9,
      bid: 48065.8,
      ask: 48065.9,
      high24h: 49295,
      low24h: 47717.6,
      volume24h: day.vol,
      worth24h: day.volValue,
      change24h: expect.closeTo((48065.9 / 48951.6 - 1) * 100, 3),
    })
    expect(trades.at(-1)).toEqual({
      id: '25977512042053632',
      price: 48066.8,
      size: 0.00100917,
      side: 'sell',
      ts: 1_798_590_666_779,
    })
    await until(() => candles.flat().some(({ ts }) => ts === 1_798_592_520_000))
    expect(candles.flat()).toContainEqual({
      ts: 1_798_592_520_000,
      open: 48044.2,
      close: 48053.3,
      high: 48053.3,
      low: 48044.2,
      volume: 0.07781992,
    })
  })

  it('reads its new messages, which are text sent as bytes', async () => {
    const { net, exchange, opens } = spot()
    const trades: Array<Trade> = []
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    await opens(NEW, streams.spot.welcome)
    await until(() => net.socket.sent.length > 0)
    const bytes = new TextEncoder().encode(JSON.stringify(streams.spot.trade))
    net.socket.events.onMessage(bytes.buffer)
    await until(() => trades.some(({ id }) => id === '25977512042053632'))
    expect(trades.map(({ id }) => id)).toContain('25977512042053632')
  })

  it('says what kind of no it was', async () => {
    const no = (code: string, msg = 'No') => ({ code, msg })
    const cases: Array<[unknown, string]> = [
      [reads.unlisted, 'unlisted'],
      [no('400003'), 'key'],
      [no('400005'), 'key'],
      [no('400302'), 'region'],
      [no('429000'), 'busy'],
      [no('500000'), 'network'],
      [no('400100', 'Balance insufficient'), 'refused'],
    ]
    for (const [answer, kind] of cases) {
      const { net, exchange } = spot()
      net.answer('/market/candles', answer)
      await expect(
        exchange.candles(BTC, '1h', { limit: 3 }),
      ).rejects.toMatchObject({ kind })
      exchange.close()
    }
  })
})

describe('KuCoin Futures', () => {
  it('lists what has no end and is settled in dollars, bitcoin by its name', async () => {
    const { exchange } = perps()
    const all = await exchange.markets()
    expect(all.map(({ id, base, settle }) => [id, base, settle])).toEqual([
      ['XBTUSDTM', 'BTC', 'USDT'],
      ['PEPEUSDTM', 'PEPE', 'USDT'],
      ['XBTUSDCM', 'BTC', 'USDC'],
    ])
    expect(all[0]).toEqual({
      id: 'XBTUSDTM',
      kind: 'perp',
      base: 'BTC',
      quote: 'USDT',
      settle: 'USDT',
      open: true,
      price: { step: '0.1' },
      size: { step: '1', min: '1', max: '1000000' },
      contractSize: 0.001,
      maxLeverage: 125,
    })
  })

  it('counts a day in coins and everything else in contracts', async () => {
    const { exchange } = perps()
    const [raw] = futures.ticker.data.list
    const ticker = await exchange.ticker(BTC_PERP)
    expect(ticker.volume24h).toBe(Number(raw.baseVolume))
    const [trade] = futures.trades.data.list
    const trades = await exchange.trades(BTC_PERP)
    expect(trades.find(({ id }) => id === trade.tradeId)?.size).toBeCloseTo(
      Number(trade.size) / 1_000,
      9,
    )
    const { bids } = await exchange.book(BTC_PERP)
    const [[price, size]] = futures.book.data.bids
    expect(bids[0][0]).toBe(Number(price))
    expect(bids[0][1]).toBeCloseTo(Number(size) / 1_000, 9)
    const [candle] = await exchange.candles(BTC_PERP, '1h', { limit: 1 })
    expect(candle.volume).toBeCloseTo(
      Number(futures.candles.data.at(-1)![5]) / 1_000,
      9,
    )
  })

  it('has every price at once, with what is held and paid', async () => {
    const { exchange } = perps()
    const state = futures.states.data.find(({ symbol }) =>
      symbol.startsWith('XBTUSDT'),
    )!
    const all = await exchange.tickers()
    expect(all.get('XBTUSDTM')).toMatchObject({
      last: state.lastTradePrice,
      mark: state.markPrice,
      index: state.indexPrice,
      funding: state.fundingFeeRate,
      volume24h: state.volumeOf24h,
      openInterest: expect.closeTo(Number(state.openInterest) / 1_000, 6),
    })
    const fundings = await exchange.fundings()
    expect(fundings.find(({ id }) => id === 'XBTUSDTM')).toMatchObject({
      rate: state.fundingFeeRate,
      everyHours: 8,
      nextAt: state.nextFundingRateDateTime,
    })
    expect(await exchange.pastFundings(BTC_PERP, 2)).toEqual(
      futures.rates.data
        .map(({ fundingRate: rate, timepoint: ts }) => ({ rate, ts }))
        .sort((a, b) => a.ts - b.ts),
    )
  })

  it('has a price while nobody trades, from the book', async () => {
    const { net, exchange, opens } = perps()
    net.answer('/ticker', () => new Promise(() => {}))
    const heard: Array<Ticker> = []
    await exchange.markets()
    exchange.watchTicker(BTC_PERP, (news) => heard.push(news))
    const prices = await opens(NEW, streams.futures.welcome)
    const figures = await opens(CLASSIC, WELCOME)
    await until(() => prices.sent.length > 2)
    prices.says(
      streams.futures.ticker,
      streams.futures.best,
      streams.futures.mark,
    )
    figures.says(streams.classicFutures.day)
    const { volume, turnover, fundingRate } = streams.classicFutures.day.data
    expect(heard.at(-1)).toMatchObject({
      last: 48080.2,
      bid: 48072.5,
      ask: 48072.6,
      mark: 48072.99,
      index: 48090.84,
      funding: fundingRate,
      openInterest: expect.closeTo(11_742.327, 6),
      // Its socket counts each trade once, and all the rest of it twice.
      volume24h: volume * 2,
      worth24h: turnover * 2,
    })
  })

  it('has the contracts of a candle in another place than coins have them', async () => {
    const { net, exchange, opens } = perps()
    net.answer('/kline/query', { code: '200000', data: [] })
    const heard: Array<Candle> = []
    await exchange.markets()
    exchange.watchCandles(BTC_PERP, '1m', ({ candles }) =>
      heard.push(...candles),
    )
    const figures = await opens(CLASSIC, WELCOME)
    await until(() => figures.sent.length > 0)
    figures.says(streams.classicFutures.candle)
    await until(() => heard.length > 0)
    expect(heard.at(-1)).toEqual({
      ts: 1_798_592_520_000,
      open: 48062.3,
      close: 48047.6,
      high: 48062.3,
      low: 48047.6,
      volume: expect.closeTo(0.085, 9),
    })
  })
})

describe('the book of KuCoin', () => {
  const cases = [
    ['coins', spot, BTC, books.spot, streams.spot.welcome, 1],
    ['futures', perps, BTC_PERP, books.futures, streams.futures.welcome, 0.001],
  ] as const
  for (const [name, begin, market, frames, welcome, unit] of cases) {
    it(`of ${name} is all of it first, and then what changed`, async () => {
      const { exchange, asked, opens } = begin()
      const heard: Array<Book> = []
      await exchange.markets()
      exchange.watchBook(market, (book) => heard.push(book))
      const socket = await opens(NEW, welcome)
      await until(() => asked(NEW).length > 0)
      expect(asked(NEW)[0]).toMatchObject({
        channel: 'obu',
        depth: 'increment@10ms',
      })
      const kept = { b: new Map(), a: new Map() } as const
      for (const frame of frames) {
        socket.says(frame)
        const { a, b } = frame.d as Record<'a' | 'b', Array<Array<string>>>
        for (const [side, levels] of [
          ['a', a],
          ['b', b],
        ] as const) {
          for (const [price, size] of levels) {
            if (Number(size) === 0) kept[side].delete(Number(price))
            else kept[side].set(Number(price), Number(size) * unit)
          }
        }
      }
      await until(() => heard.length > 0)
      const last = heard.at(-1)!
      const best = (side: 'a' | 'b') =>
        side === 'a' ? Math.min(...kept.a.keys()) : Math.max(...kept.b.keys())
      expect(last.bids[0][0]).toBe(best('b'))
      expect(last.asks[0][0]).toBe(best('a'))
      expect(last.bids[0][1]).toBeCloseTo(kept.b.get(best('b')), 9)
    })

    it(`of ${name} is asked for anew when a piece is missing`, async () => {
      const { net, exchange, asked, opens } = begin()
      await exchange.markets()
      exchange.watchBook(market, () => {})
      const socket = await opens(NEW, welcome)
      await until(() => asked(NEW).length > 0)
      const [whole, , second] = frames
      socket.says(whole, second)
      await until(() => net.sockets.length > 1 || asked(NEW).length > 1)
      expect(asked(NEW).length + net.sockets.length).toBeGreaterThan(2)
    })
  }
})
