// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Crypto.com, recorded on 30 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { cryptocom } from '../exchanges/cryptocom'
import books from './frames/cryptocom-book.json'
import reads from './frames/cryptocom-reads.json'
import streams from './frames/cryptocom-streams.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, CandleNews, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const API = 'https://api.crypto.com/exchange/v1'
const BTC = { base: 'BTC', quote: 'USD' }

function start({ paper = false } = {}) {
  const net = new FakeNet()
    .answer('/get-instruments', reads.markets)
    .answer('/get-tickers?instrument_name', reads.ticker)
    .answer('/get-tickers', reads.tickers)
    .answer('/get-trades', reads.trades)
    .answer('/get-candlestick', reads.candles)
    .answer('/get-book', reads.book)
  const exchange = createExchange(cryptocom, { network: net.network, paper })
  open = exchange
  const asked = () =>
    net.sockets.flatMap(({ url, sent }) =>
      sent.map((frame) => ({ url, ...JSON.parse(frame) })),
    )
  return { net, exchange, asked }
}

const levels = (raw: Array<Array<string>>) =>
  raw.map(([price, size]) => [Number(price), Number(size)] as const)

const bar = (raw: (typeof reads.candles.result.data)[number]) => ({
  ts: raw.t,
  open: Number(raw.o),
  high: Number(raw.h),
  low: Number(raw.l),
  close: Number(raw.c),
  volume: Number(raw.v),
})

const PRICES = 'wss://stream.crypto.com/exchange/v1/market'

describe('Crypto.com', () => {
  it('lists its pairs and none of its futures', async () => {
    const { net, exchange } = start()
    const all = await exchange.markets()
    expect(net.asked).toEqual([`${API}/public/get-instruments`])
    expect(all.map(({ id }) => id)).toEqual([
      'BTC_USD',
      'BTC_USDT',
      'ETH_BTC',
      'ETH_USD',
      'SHIB_BTC@OEX_HK',
      'SOL_USD',
    ])
    expect(all[0]).toEqual({
      id: 'BTC_USD',
      kind: 'spot',
      base: 'BTC',
      quote: 'USD',
      open: true,
      price: { step: '0.01' },
      size: { step: '0.00001' },
      contractSize: 1,
    })
    expect(all[4]).toMatchObject({ base: 'SHIB', quote: 'BTC' })
  })

  it('knows a pair before its list is there, but for one it calls oddly', async () => {
    const { net, exchange } = start()
    let list = () => {}
    net.answer(
      '/get-instruments',
      () => new Promise((done) => (list = () => done(reads.markets))),
    )
    const hours = await exchange.candles(BTC, '1h', { limit: 3 })
    expect(hours).toEqual(reads.candles.result.data.map(bar))
    const shib = { base: 'SHIB', quote: 'BTC' }
    const later = exchange.candles(shib, '1h', { limit: 3 })
    list()
    await later
    expect(net.asked.at(-1)).toContain('instrument_name=SHIB_BTC%40OEX_HK')
  })

  it('has prices, trades and a book', async () => {
    const { net, exchange } = start()
    const [raw] = reads.ticker.result.data
    const ticker = await exchange.ticker(BTC)
    expect(ticker).toMatchObject({
      last: Number(raw.a),
      bid: Number(raw.b),
      ask: Number(raw.k),
      high24h: Number(raw.h),
      low24h: Number(raw.l),
      volume24h: Number(raw.v),
      worth24h: Number(raw.vv),
      ts: raw.t,
    })
    expect(ticker.change24h).toBeCloseTo(Number(raw.c) * 100)

    const trades = await exchange.trades(BTC)
    const [last] = reads.trades.result.data
    expect(trades.at(-1)).toEqual({
      id: last.d,
      price: Number(last.p),
      size: Number(last.q),
      side: last.s as 'buy',
      ts: last.t,
    })
    expect(trades[0].ts).toBeLessThanOrEqual(trades[1].ts)

    const book = await exchange.book({ base: 'ETH', quote: 'USD' })
    const [{ bids, asks }] = reads.book.result.data
    expect(book).toMatchObject({ bids: levels(bids), asks: levels(asks) })
    expect(net.asked.at(-1)).toBe(
      `${API}/public/get-book?instrument_name=ETH_USD&depth=50`,
    )
  })

  it('counts a day in what is paid with, where Crypto.com counts dollars', async () => {
    const { exchange } = start()
    const all = await exchange.tickers()
    expect(all.has('BTCUSD-PERP')).toBe(false)
    expect(all.get('BTC_USD')?.worth24h).toBe(226_610_831.76)
    // Its own figure for this pair is 700547.42, in dollars.
    expect(all.get('ETH_BTC')?.worth24h).toBeCloseTo(453.2361 * 0.032356)
    expect(all.get('2Z_USD')).toMatchObject({ last: 0.01242, volume24h: 0 })
  })

  it('says when it does not have a pair', async () => {
    const { net, exchange } = start()
    net.answer(
      '/get-tickers?instrument_name',
      new Response(JSON.stringify(reads.unknown), { status: 400 }),
    )
    await expect(
      exchange.ticker({ base: 'NOPE', quote: 'USD' }),
    ).rejects.toMatchObject({ kind: 'unlisted' })
  })

  it('reads the past up to the moment before a candle', async () => {
    const { net, exchange } = start()
    await exchange.candles(BTC, '1w', { limit: 5, before: 1_798_603_200_000 })
    expect(net.asked.at(-1)).toBe(
      `${API}/public/get-candlestick?instrument_name=BTC_USD&timeframe=7D&count=5&end_ts=1798603199999`,
    )
  })

  it('listens to a pair, and the first of it comes at once', async () => {
    const { net, exchange, asked } = start()
    const tickers: Array<Ticker> = []
    const trades: Array<Trade> = []
    const candles: Array<CandleNews> = []
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchCandles(BTC, '1m', (news) => candles.push(news))
    const channels = () => asked().flatMap(({ params }) => params.channels)
    await until(() => channels().length > 2)
    expect(net.sockets.map(({ url }) => url)).toEqual([PRICES])
    expect(channels().sort()).toEqual([
      'candlestick.1m.BTC_USD',
      'ticker.BTC_USD',
      'trade.BTC_USD',
    ])
    const { socket } = net
    socket.says(streams.ticker, streams.nextTicker)
    const [raw] = streams.nextTicker.result.data
    expect(tickers.at(-1)).toMatchObject({
      last: Number(raw.a),
      bid: Number(raw.b),
      ask: Number(raw.k),
      ts: raw.t,
    })
    socket.says(streams.trades, streams.nextTrade)
    const [trade] = streams.nextTrade.result.data
    expect(trades.at(-1)).toEqual({
      id: trade.d,
      price: Number(trade.p),
      size: Number(trade.q),
      side: 'buy',
      ts: trade.t,
    })
    socket.says(streams.candles, streams.nextCandle)
    await until(() => candles.length > 1)
    expect(candles.at(-1)?.candles.at(-1)).toEqual(
      bar(streams.nextCandle.result.data[0]),
    )
  })

  it('says that it is there when Crypto.com asks', async () => {
    const { net, exchange, asked } = start()
    exchange.watchTicker(BTC, () => {})
    await until(() => asked().length > 0)
    net.socket.says({ id: 1587523073344, method: 'public/heartbeat', code: 0 })
    expect(asked().at(-1)).toEqual({
      url: PRICES,
      id: 1587523073344,
      method: 'public/respond-heartbeat',
    })
  })

  it('says what it will not send', async () => {
    const { net, exchange, asked } = start()
    const states: Array<any> = []
    exchange.watchTicker(
      { ...(await exchange.market(BTC)), id: 'NOPE_USD' },
      () => {},
      (state) => states.push(state),
    )
    await until(() => asked().length > 0)
    net.socket.says(streams.refused)
    expect(states.at(-1)).toMatchObject({
      is: 'refused',
      error: { said: 'Unknown symbol (40003)' },
    })
  })

  it('keeps a book as Crypto.com does', async () => {
    const { net, exchange, asked } = start()
    let last: Book | null = null
    const seen: Array<number> = []
    exchange.watchBook({ base: 'SOL', quote: 'USD' }, (book) => {
      last = book
      seen.push(book.bids.length)
    })
    await until(() => asked().length > 0)
    expect(asked()[0].params).toEqual({
      channels: ['book.SOL_USD.50'],
      book_subscription_type: 'SNAPSHOT_AND_UPDATE',
      book_update_frequency: 10,
    })
    expect(books.frames.length).toBeGreaterThan(20)
    net.socket.says(...books.frames)
    // What somebody was told who came to listen at that moment.
    const [{ bids, asks }] = books.check.result.data
    expect(last as Book | null).toMatchObject({
      bids: levels(bids),
      asks: levels(asks),
    })
    expect(Math.max(...seen)).toBeLessThanOrEqual(50)
  })

  it('begins a book anew when a message is missing', async () => {
    const { net, exchange, asked } = start()
    exchange.watchBook({ base: 'SOL', quote: 'USD' }, () => {})
    await until(() => asked().length > 0)
    const [yes, first, , third] = books.frames
    net.socket.says(yes, first, third)
    await until(() => asked().length > 2)
    expect(asked().map(({ method }) => method)).toEqual([
      'subscribe',
      'unsubscribe',
      'subscribe',
    ])
  })

  it('has another address for practice', async () => {
    const { net, exchange, asked } = start({ paper: true })
    await exchange.ticker(BTC)
    expect(net.asked[0]).toStartWith('https://uat-api.3ona.co/exchange/v1/')
    exchange.watchTicker(BTC, () => {})
    await until(() => asked().length > 0)
    expect(net.socket.url).toBe('wss://uat-stream.3ona.co/exchange/v1/market')
  })
})
