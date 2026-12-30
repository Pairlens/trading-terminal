// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Bitget, recorded on 30 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { bitget } from '../exchanges/bitget'
import { SPAN_MS } from '../format'
import books from './frames/bitget-book.json'
import reads from './frames/bitget-reads.json'
import streams from './frames/bitget-streams.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, Candle, CandleNews, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const API = 'https://api.bitget.com'
const BTC = { base: 'BTC', quote: 'USDT' }
/** Apple, as a coin. */
const SHARE = { base: 'RAAPL', quote: 'USDT' }
const HOUR = SPAN_MS['1h']

function start({ paper = false } = {}) {
  const net = new FakeNet()
    .answer('/instruments', reads.markets)
    .answer('/tickers?category=SPOT&symbol=', reads.ticker)
    .answer('/tickers', reads.tickers)
    .answer('/fills', reads.trades)
    .answer('/orderbook', reads.book)
    .answer('granularity=1M', reads.months)
    .answer('granularity=1min', reads.minutes)
    .answer('-candles', { code: '00000', data: [] })
    .answer('/candles', reads.hours)
  const exchange = createExchange(bitget, { network: net.network, paper })
  open = exchange
  const asked = () =>
    net.sockets.flatMap(({ url, sent }) =>
      sent
        .filter((frame) => frame !== 'ping')
        .map((frame) => ({ url, ...JSON.parse(frame) })),
    )
  const at = (part: string) => {
    const found = net.sockets.find(({ url }) => url.includes(part))
    if (!found) throw new Error(`Nobody went to ${part}`)
    return found
  }
  return { net, exchange, asked, at }
}

const NEWER = 'wss://ws.bitget.com/v3/ws/public'
const OLDER = 'wss://ws.bitget.com/v2/ws/public'

const levels = (raw: Array<Array<string | number>>) =>
  raw.map(([price, size]) => [Number(price), Number(size)] as const)

const candle = ([ts, ...rest]: Array<string>): Candle => {
  const [first, high, low, close, volume] = rest.map(Number)
  return { ts: Number(ts), open: first, high, low, close, volume }
}

describe('Bitget', () => {
  it('lists its pairs, and tells a coin from a share', async () => {
    const { exchange } = start()
    const all = await exchange.markets()
    const find = (id: string) => all.find((each) => each.id === id)
    expect(find('BTCUSDT')).toEqual({
      id: 'BTCUSDT',
      kind: 'spot',
      base: 'BTC',
      quote: 'USDT',
      open: true,
      price: { step: '0.01' },
      size: { step: '0.000001', minWorth: '1' },
      contractSize: 1,
      own: { band: 0.02 },
    })
    expect(find('RAAPLUSDT')).toMatchObject({
      base: 'RAAPL',
      own: { band: 0.1, isShare: true },
    })
    expect(find('RAYUSDT')?.own).toEqual({ band: 0.02 })
    // It is listed, and nobody may place an order.
    expect(find('WEETHUSDT')?.open).toBe(false)
  })

  it('does not guess what begins with an R', () => {
    expect(bitget.guess?.('BTC', 'USDT')?.id).toBe('BTCUSDT')
    expect(bitget.guess?.('RAY', 'USDT')).toBeNull()
    expect(bitget.guess?.('BTC', 'USDT', 'USDT')).toBeNull()
  })

  it('has prices, trades and a book', async () => {
    const { net, exchange } = start()
    const [raw] = reads.ticker.data
    expect(await exchange.ticker(BTC)).toMatchObject({
      last: Number(raw.lastPrice),
      bid: Number(raw.bid1Price),
      ask: Number(raw.ask1Price),
      high24h: Number(raw.highPrice24h),
      // It tells a fraction.
      change24h: Number(raw.price24hPcnt) * 100,
      volume24h: Number(raw.volume24h),
      worth24h: Number(raw.turnover24h),
      ts: Number(raw.ts),
    })
    expect((await exchange.tickers()).size).toBe(reads.tickers.data.length)
    const trades = await exchange.trades(BTC)
    const [last] = reads.trades.data
    expect(trades.at(-1)).toEqual({
      id: last.tradeId,
      price: Number(last.price),
      size: Number(last.size),
      side: last.side as 'buy',
      ts: Number(last.ts),
    })
    const book = await exchange.book(BTC)
    expect(book.bids).toEqual(levels(reads.book.data.b) as never)
    expect(book.asks).toEqual(levels(reads.book.data.a) as never)
    // A web page may ask for all of it, and for nothing with a mark on it.
    expect(net.sent.every(({ headers }) => !('paptrading' in headers))).toBe(
      true,
    )
  })

  it('says when it does not have a pair', async () => {
    const { net, exchange } = start()
    net.answer('/tickers?category=SPOT&symbol=', () => {
      return new Response(JSON.stringify(reads.unknown), { status: 400 })
    })
    expect(
      await exchange
        .ticker({ base: 'NOPE', quote: 'USDT' })
        .catch((error) => error),
    ).toMatchObject({ kind: 'unlisted' })
  })

  it('has the last candles in one place and the past in another', async () => {
    const { net, exchange } = start()
    const hours = await exchange.candles(BTC, '1h', { limit: 3 })
    expect(hours).toEqual(reads.hours.data.map(candle))
    expect(net.asked.at(-1)).toBe(
      `${API}/api/v2/spot/market/candles?symbol=BTCUSDT&granularity=1h&limit=3`,
    )
    const before = hours[0].ts
    await exchange.candles(BTC, '1h', { limit: 500, before })
    // It goes by when a candle ended, and tells 200 at once.
    expect(net.asked.at(-1)).toBe(
      `${API}/api/v2/spot/market/history-candles?symbol=BTCUSDT&granularity=1h&limit=200&endTime=${before + HOUR - 1}`,
    )
  })

  it('has months that begin at midnight in Hong Kong', async () => {
    const { exchange } = start()
    const months = await exchange.candles(BTC, '1M', { limit: 3 })
    const there = months.map(({ ts }) => new Date(ts + 8 * HOUR))
    expect(there.map((day) => day.getUTCDate())).toEqual([1, 1, 1])
    expect(there.map((day) => day.getUTCHours())).toEqual([0, 0, 0])
  })

  it('makes candles of a share that it only has of a coin', async () => {
    const { net, exchange } = start()
    const granularity = async (of: typeof BTC, every: '30m' | '3d' | '1w') => {
      await exchange.candles(of, every, { limit: 2 }).catch(() => [])
      return new URL(net.asked.at(-1) as string).searchParams.get('granularity')
    }
    await exchange.markets()
    expect(await granularity(BTC, '30m')).toBe('30min')
    expect(await granularity(SHARE, '30m')).toBe('15min')
    expect(await granularity(BTC, '3d')).toBe('3day')
    expect(await granularity(SHARE, '3d')).toBe('1day')
    expect(await granularity(SHARE, '1w')).toBe('1week')
  })

  it('makes a day of its shorter candles begin when its days do', async () => {
    const { net, exchange } = start()
    // Six days, of which the first is the 21st in Hong Kong.
    const first = Date.UTC(2026, 11, 20, 16)
    const days = Array.from({ length: 6 }, (_, i) =>
      [first + i * SPAN_MS['1d'], 1, 2, 0.5, 1.5, 10, 0, 0].map(String),
    )
    net.answer('/candles', { code: '00000', data: days })
    await exchange.markets()
    const [one, two, ...rest] = await exchange.candles(SHARE, '3d', {
      limit: 5,
    })
    // Where Bitget begins one of its own, for a coin.
    const grid = Date.UTC(2026, 11, 29, 16)
    expect((grid - one.ts) % SPAN_MS['3d']).toBe(0)
    expect(two.ts - one.ts).toBe(SPAN_MS['3d'])
    expect(rest).toEqual([])
  })

  it('listens to two generations of it, each for what it has', async () => {
    const { net, exchange, asked, at } = start()
    const tickers: Array<Ticker> = []
    const trades: Array<Trade> = []
    const minutes: Array<CandleNews> = []
    await exchange.markets()
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchCandles(BTC, '1m', (news) => minutes.push(news))
    exchange.watchCandles(BTC, '1w', () => {})
    await until(() => asked().flatMap(({ args }) => args).length > 3)
    const said = (door: string) =>
      asked()
        .filter(({ url, op }) => url === door && op === 'subscribe')
        .flatMap(({ args }) => args)
    expect(net.sockets).toHaveLength(2)
    expect(said(NEWER)).toEqual([
      { instType: 'spot', topic: 'ticker', symbol: 'BTCUSDT' },
      { instType: 'spot', topic: 'kline', symbol: 'BTCUSDT', interval: '1m' },
    ])
    expect(said(OLDER)).toEqual([
      { instType: 'SPOT', channel: 'trade', instId: 'BTCUSDT' },
      { instType: 'SPOT', channel: 'candle1W', instId: 'BTCUSDT' },
    ])
    await until(() => minutes.length > 0 && trades.length > 0)
    at('/v3/').says(streams.joined, streams.ticker, 'pong', streams.minute)
    at('/v2/').says(streams.trade, streams.week)
    const { data, ts } = streams.ticker
    expect(tickers.at(-1)).toMatchObject({
      last: Number(data[0].lastPrice),
      bid: Number(data[0].bid1Price),
      change24h: Number(data[0].price24hPcnt) * 100,
      ts,
    })
    const [trade] = streams.trade.data
    expect(trades.at(-1)).toEqual({
      id: trade.tradeId,
      price: Number(trade.price),
      size: Number(trade.size),
      side: trade.side as 'buy',
      ts: Number(trade.ts),
    })
  })

  it('reads a candle of either generation', async () => {
    const { exchange, asked, at } = start()
    const heard: Record<string, Candle | undefined> = {}
    await exchange.markets()
    for (const every of ['1m', '1w'] as const) {
      exchange.watchCandles(BTC, every, ({ candles }) => {
        heard[every] = candles.at(-1)
      })
    }
    await until(() => asked().length > 1 && Object.keys(heard).length > 1)
    const [minute] = streams.minute.data
    const last = Number(reads.minutes.data[2][0])
    const later = last + SPAN_MS['1m']
    for (const start of [last, later]) {
      at('/v3/').says({
        ...streams.minute,
        data: [{ ...minute, start: String(start) }],
      })
    }
    at('/v2/').says(streams.week)
    expect(heard['1w']).toEqual(candle(streams.week.data[0]))
    expect(heard['1m']).toEqual({
      ts: later,
      open: Number(minute.open),
      high: Number(minute.high),
      low: Number(minute.low),
      close: Number(minute.close),
      volume: Number(minute.volume),
    })
  })

  it('writes the quiet minutes of a coin and leaves out those of a share', async () => {
    const heard = async (of: typeof BTC) => {
      const { exchange, asked, at } = start()
      const news: Array<CandleNews> = []
      await exchange.markets()
      exchange.watchCandles(of, '1m', (each) => news.push(each))
      await until(() => asked().length > 0 && news.length > 0)
      const last = reads.minutes.data.map(candle).at(-1) as Candle
      const say = (start: number) => {
        const { arg, data } = streams.minute
        const symbol = `${of.base}${of.quote}`
        at('/v3/').says({
          ...streams.minute,
          arg: { ...arg, symbol },
          data: [{ ...data[0], start: String(start) }],
        })
      }
      say(last.ts)
      say(last.ts + 3 * SPAN_MS['1m'])
      exchange.close()
      return news.at(-1)?.candles.length
    }
    expect(await heard(BTC)).toBe(3)
    expect(await heard(SHARE)).toBe(1)
  })

  it('hears of a share what it has: a book of one level', async () => {
    const { exchange, asked, at } = start()
    let book: Book | null = null
    exchange.watchBook(SHARE, (news) => (book = news))
    await until(() => asked().length > 0)
    expect(asked()[0].args).toEqual([
      { instType: 'spot', topic: 'books1', symbol: 'RAAPLUSDT' },
    ])
    const { arg, data } = streams.share
    at('/v3/').says({
      ...streams.share,
      arg: { ...arg, symbol: 'RAAPLUSDT' },
    })
    expect(book as Book | null).toMatchObject({
      bids: levels(data[0].b),
      asks: levels(data[0].a),
    })
  })

  it('says what it will not send, in either generation', async () => {
    const { exchange, asked, at } = start()
    const states: Array<any> = []
    await exchange.markets()
    const nope = { ...(await exchange.market(BTC)), id: 'NOPEUSDT' }
    exchange.watchTicker(
      nope,
      () => {},
      (state) => states.push(state),
    )
    exchange.watchTrades(
      nope,
      () => {},
      (state) => states.push(state),
    )
    await until(() => asked().length > 1)
    // The newer one only says which in the middle of its sentence.
    const msg = `{"instType":"spot","symbol":"NOPEUSDT","topic":"ticker"} doesn't exist`
    at('/v3/').says({ ...streams.refused, msg })
    const { arg } = streams.refusedBefore
    at('/v2/').says({
      ...streams.refusedBefore,
      arg: { ...arg, channel: 'trade' },
    })
    const refused = states.filter(({ is }) => is === 'refused')
    expect(refused.map(({ error }) => error.said)).toEqual([
      msg,
      streams.refusedBefore.msg,
    ])
  })

  it('keeps a book as the exchange does', async () => {
    const { exchange, asked, at } = start()
    let last: Book | null = null
    exchange.watchBook({ base: 'ETH', quote: 'BTC' }, (book) => (last = book))
    await until(() => asked().length > 0)
    expect(asked()[0].args).toEqual([
      { instType: 'spot', topic: 'books', symbol: 'ETHBTC' },
    ])
    expect(books.frames.length).toBeGreaterThan(10)
    at('/v3/').says(...books.frames)
    // What somebody was told who came to listen at that moment.
    const [{ a, b }] = books.check.data
    expect(last as Book | null).toMatchObject({
      bids: levels(b),
      asks: levels(a),
    })
  })

  it('begins a book anew when a message is missing', async () => {
    const { exchange, asked, at } = start()
    const states: Array<string> = []
    exchange.watchBook(
      { base: 'ETH', quote: 'BTC' },
      () => {},
      ({ is }) => states.push(is),
    )
    await until(() => asked().length > 0)
    const [first, , third] = books.frames
    at('/v3/').says(first, third)
    await until(() => asked().length > 1)
    expect(asked().map(({ op }) => op)).toEqual([
      'subscribe',
      'unsubscribe',
      'subscribe',
    ])
  })

  it('practises next door, with a mark on every request', async () => {
    const { net, exchange } = start({ paper: true })
    await exchange.ticker(BTC)
    expect(net.sent[0].url).toStartWith(API)
    expect(net.sent[0].headers).toMatchObject({ paptrading: '1' })
    exchange.watchTicker(BTC, () => {})
    await until(() => net.sockets.length > 0)
    expect(net.socket.url).toBe('wss://wspap.bitget.com/v3/ws/public')
  })
})
