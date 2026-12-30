// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of HTX, recorded on 30 December 2026. */
import { gzipSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { htx } from '../exchanges/htx'
import { SPAN_MS } from '../format'
import books from './frames/htx-book.json'
import practice from './frames/htx-practice.json'
import reads from './frames/htx-reads.json'
import streams from './frames/htx-streams.json'
import { asSent, fromText } from './packed'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, CandleNews, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const API = 'https://api.htx.com'
const BTC = { base: 'BTC', quote: 'USDT' }
const HOUR = SPAN_MS['1h']

function start({ paper = false, isWebPage = false } = {}) {
  const net = new FakeNet()
    .answer('/v6/public/instruments', reads.markets)
    .answer('/v6/market/candles', practice.candles)
    .answer('/v6/market/tickers', practice.tickers)
    .answer('/v6/market/ticker', practice.ticker)
    .answer('/v6/market/trades', practice.trades)
    .answer('/v6/market/books', practice.book)
    .answer('/market-symbols', reads.oldMarkets)
    .answer('/detail/merged', reads.ticker)
    .answer('/market/tickers', reads.tickers)
    .answer('/history/trade', reads.trades)
    .answer('/market/depth', reads.book)
    .answer('/history/candles', reads.past)
    .answer('/kline?period=1mon', reads.months)
    .answer('/kline', reads.hours)
  const exchange = createExchange(htx, {
    network: { ...net.network, isWebPage },
    paper,
  })
  open = exchange
  const asked = () =>
    net.sockets.flatMap(({ url, sent }) =>
      sent
        .filter((frame) => frame !== 'ping')
        .map((frame) => ({ url, ...JSON.parse(frame) })),
    )
  return { net, exchange, asked }
}

/** Every word of it is a gzip file. */
const packed = (frame: unknown) =>
  asSent(gzipSync(typeof frame === 'string' ? frame : JSON.stringify(frame)))

const levels = (raw: Array<Array<string | number>>) =>
  raw.map(([price, size]) => [Number(price), Number(size)] as const)

const bar = (raw: (typeof reads.hours.data)[number]) => ({
  ts: raw.id * 1_000,
  open: raw.open,
  high: raw.high,
  low: raw.low,
  close: raw.close,
  volume: raw.amount,
})

const PRICES = 'wss://api.htx.com/ws/v6/public/market'
const BOOKS = 'wss://api.htx.com/ws/v6/public/depth'

describe('HTX', () => {
  it('lists its pairs, also the ones its older lists leave out', async () => {
    const { net, exchange } = start()
    const all = await exchange.markets()
    const find = (id: string) => all.find((each) => each.id === id)
    expect(net.asked).toEqual([
      `${API}/api/v6/public/instruments?instType=SPOT`,
    ])
    expect(find('btcusdt')).toEqual({
      id: 'btcusdt',
      kind: 'spot',
      base: 'BTC',
      quote: 'USDT',
      open: true,
      price: { step: '0.01' },
      size: { step: '0.000001', max: '1000', minWorth: '1' },
      contractSize: 1,
      own: { name: 'BTC-USDT' },
    })
    expect(find('ltcusdt')?.open).toBe(true)
    // Nobody may trade it for now.
    expect(find('wlfiusdt')?.open).toBe(false)
  })

  it('gives a web page the older list, in the same words', async () => {
    const { net, exchange } = start({ isWebPage: true })
    const all = await exchange.markets()
    expect(net.asked).toEqual([`${API}/v1/settings/common/market-symbols`])
    const app = await start().exchange.markets()
    for (const id of ['btcusdt', 'ethbtc', 'wlfiusdt']) {
      const find = (list: typeof all) => list.find((each) => each.id === id)
      expect(find(all)).toEqual(find(app) as never)
    }
    // One that is gone for good.
    expect(all.find(({ id }) => id === 'hoopusdt')?.open).toBe(false)
  })

  it('has prices, trades and a book', async () => {
    const { exchange } = start()
    const { tick, ts } = reads.ticker
    const ticker = await exchange.ticker(BTC)
    expect(ticker).toMatchObject({
      last: tick.close,
      bid: tick.bid[0],
      ask: tick.ask[0],
      high24h: tick.high,
      low24h: tick.low,
      volume24h: tick.amount,
      worth24h: tick.vol,
      ts,
    })
    expect(ticker.change24h).toBeCloseTo((tick.close / tick.open - 1) * 100)
    expect((await exchange.tickers()).size).toBe(reads.tickers.data.length)
    const trades = await exchange.trades(BTC)
    const [last] = reads.trades.data[0].data
    expect(trades.at(-1)).toEqual({
      id: String(last['trade-id']),
      price: last.price,
      size: last.amount,
      side: last.direction as 'buy',
      ts: last.ts,
    })
    const book = await exchange.book(BTC)
    expect(book.bids).toEqual(levels(reads.book.tick.bids) as never)
    expect(book.asks).toEqual(levels(reads.book.tick.asks) as never)
  })

  it('says when it does not have a pair, in both of its ways', async () => {
    const { net, exchange } = start()
    const nope = { base: 'NOPE', quote: 'USDT' }
    for (const answer of [reads.unknown, reads.unknownNew]) {
      net.answer('/detail/merged', answer)
      expect(await exchange.ticker(nope).catch((error) => error)).toMatchObject(
        { kind: 'unlisted' },
      )
    }
  })

  it('has the last candles in one place and the past in another', async () => {
    const { net, exchange } = start()
    const hours = await exchange.candles(BTC, '1h', { limit: 3 })
    expect(hours).toEqual(reads.hours.data.map(bar).reverse())
    expect(net.asked.at(-1)).toBe(
      `${API}/market/history/kline?period=60min&size=3&symbol=btcusdt`,
    )
    const before = hours[0].ts
    const past = await exchange.candles(BTC, '1h', { limit: 5, before })
    expect(past).toEqual(reads.past.data.map(bar).reverse())
    const asked = new URL(net.asked.at(-1) as string)
    expect(asked.pathname).toBe('/market/history/candles')
    const at = (name: string) => Number(asked.searchParams.get(name))
    // Both of them count.
    expect(at('to')).toBe(before / 1_000 - 1)
    expect(at('to') - at('from')).toBe((5 * HOUR) / 1_000 - 1)
  })

  it('never looks back further than it lets anybody', async () => {
    const { net, exchange } = start()
    const from = () =>
      new URL(net.asked.at(-1) as string).searchParams.get('from')
    const before = Date.UTC(2018, 0, 1)
    await exchange.candles(BTC, '1M', { limit: 500, before })
    expect(from()).toBe('1400000000')
    // Before it opened there is nothing, and nobody is asked.
    const { length } = net.asked
    const none = await exchange.candles(BTC, '1M', {
      limit: 5,
      before: Date.UTC(2014, 0, 1),
    })
    expect(none).toEqual([])
    expect(net.asked).toHaveLength(length)
  })

  it('has days and months that begin at midnight in Hong Kong', async () => {
    const { exchange } = start()
    const months = await exchange.candles(BTC, '1M', { limit: 3 })
    const there = months.map(({ ts }) => new Date(ts + 8 * HOUR))
    expect(there.map((day) => day.getUTCDate())).toEqual([1, 1, 1])
    expect(there.map((day) => day.getUTCHours())).toEqual([0, 0, 0])
  })

  it('listens to what is packed, one topic in a frame', async () => {
    const { net, exchange, asked } = start()
    const tickers: Array<Ticker> = []
    const trades: Array<Trade> = []
    const heard: Record<string, CandleNews> = {}
    await exchange.markets()
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchCandles(BTC, '1h', (news) => (heard['1h'] = news))
    exchange.watchCandles(BTC, '1w', (news) => (heard['1w'] = news))
    await until(() => asked().length > 3 && trades.length > 0)
    expect(net.sockets).toHaveLength(1)
    expect(net.socket.url).toBe(PRICES)
    expect(
      asked()
        .map(({ url: _, ...frame }) => frame)
        .sort((a, b) => (a.id < b.id ? -1 : 1)),
    ).toEqual(
      ['candle1H', 'candle1W', 'tickers', 'trades-all'].map((channel) => ({
        id: `${channel} BTC-USDT`,
        op: 'subscribe',
        args: [{ channel, instId: 'BTC-USDT' }],
      })),
    )
    // Just as they came in.
    net.socket.says(fromText(streams.pong), fromText(streams.packed))
    const [raw] = streams.ticker.data
    expect(tickers.at(-1)).toMatchObject({
      last: Number(raw.last),
      bid: Number(raw.bidPx),
      ask: Number(raw.askPx),
      volume24h: Number(raw.vol24h),
      worth24h: Number(raw.volCcy24h),
      ts: Math.floor(Number(raw.ts) / 1_000),
    })
    net.socket.says(
      packed(streams.joined),
      packed(streams.trade),
      packed(streams.week),
    )
    const [trade] = streams.trade.data
    expect(trades.at(-1)).toEqual({
      id: trade.tradeId,
      price: Number(trade.px),
      size: Number(trade.sz),
      side: trade.side as 'buy',
      ts: Math.floor(Number(trade.ts) / 1_000),
    })
    await until(() => heard['1w'] !== undefined)
    const [ts, first, high, low, close, , volume] =
      streams.week.data[0].map(Number)
    expect(heard['1w'].candles.at(-1)).toEqual({
      ts: ts * 1_000,
      open: first,
      high,
      low,
      close,
      volume,
    })
  })

  it('says what it will not send', async () => {
    const { net, exchange, asked } = start()
    const states: Array<any> = []
    await exchange.markets()
    const btc = await exchange.market(BTC)
    exchange.watchTicker(
      { ...btc, id: 'nopeusdt', own: { name: 'NOPE-USDT' } },
      () => {},
      (state) => states.push(state),
    )
    await until(() => asked().length > 0)
    net.socket.says(packed(streams.refused))
    expect(states.at(-1)).toMatchObject({
      is: 'refused',
      error: { said: 'invalid instId - NOPE-USDT' },
    })
  })

  it('keeps a book as the exchange does', async () => {
    const { net, exchange, asked } = start()
    let last: Book | null = null
    exchange.watchBook({ base: 'BTC', quote: 'USDC' }, (book) => (last = book))
    await until(() => asked().length > 0)
    expect(asked()).toEqual([
      {
        url: BOOKS,
        id: 'books400-l2 BTC-USDC',
        op: 'subscribe',
        args: [{ channel: 'books400-l2', instId: 'BTC-USDC' }],
      },
    ])
    expect(books.frames.length).toBeGreaterThan(10)
    net.socket.says(...books.frames.map(packed))
    // What somebody was told who came to listen at that moment.
    const [{ bids, asks }] = books.check.data
    expect(last as Book | null).toMatchObject({
      bids: levels(bids),
      asks: levels(asks),
    })
  })

  it('begins a book anew when a message is missing', async () => {
    const { net, exchange, asked } = start()
    exchange.watchBook({ base: 'BTC', quote: 'USDC' }, () => {})
    await until(() => asked().length > 0)
    const [first, , third] = books.frames
    net.socket.says(packed(first), packed(third))
    await until(() => asked().length > 2)
    expect(asked().map(({ op }) => op)).toEqual([
      'subscribe',
      'unsubscribe',
      'subscribe',
    ])
  })

  it('practises at an address of its own, with its own prices', async () => {
    const { net, exchange, asked } = start({ paper: true })
    const [{ bids, asks }] = practice.book.data
    expect(await exchange.ticker(BTC)).toMatchObject({
      last: 48_595.82,
      bid: 48_566.33,
      ask: 48_566.34,
      ts: 1_798_608_795_833,
    })
    expect(await exchange.book(BTC)).toMatchObject({
      bids: levels(bids),
      asks: levels(asks),
    })
    expect((await exchange.trades(BTC)).at(-1)).toMatchObject({
      price: Number(practice.trades.data[0].px),
    })
    expect([...(await exchange.tickers()).keys()]).toEqual([
      'btcusdt',
      'ethusdt',
    ])
    const candles = await exchange.candles(BTC, '1h', {
      limit: 3,
      before: 1_798_610_400_000,
    })
    expect(candles.map(({ close }) => close)).toEqual([
      48_235.94, 47_894.44, 48_595.82,
    ])
    // Its real addresses are not there.
    const HOME = 'https://testnet-api.htx.com/api/v6'
    expect(net.asked).toEqual([
      `${HOME}/public/instruments?instType=SPOT`,
      `${HOME}/market/ticker?instId=BTC-USDT`,
      `${HOME}/market/books?instId=BTC-USDT&sz=400`,
      `${HOME}/market/trades?instId=BTC-USDT&limit=100`,
      `${HOME}/market/tickers?instType=SPOT`,
      `${HOME}/market/candles?after=1798610400&bar=1H&instId=BTC-USDT&limit=3`,
    ])
    exchange.watchTicker(BTC, () => {})
    await until(() => asked().length > 0)
    expect(net.socket.url).toBe('wss://testnet-api.htx.com/ws/v6/public/market')
  })
})
