// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Gate, recorded on 30 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { gate } from '../exchanges/gate'
import books from './frames/gate-book.json'
import reads from './frames/gate-reads.json'
import streams from './frames/gate-streams.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, CandleNews, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const API = 'https://api.gateio.ws/api/v4'
const BTC = { base: 'BTC', quote: 'USDT' }
const MINUTE = 60_000

function start({ paper = false } = {}) {
  const net = new FakeNet()
    .answer('/currency_pairs', reads.pairs)
    .answer('/tickers?', reads.tickers.slice(0, 1))
    .answer('/tickers', reads.tickers)
    .answer('/trades', reads.trades)
    .answer('/order_book', reads.book)
    .answer('interval=30d', reads.months)
    .answer('/candlesticks', reads.candles)
  const exchange = createExchange(gate, { network: net.network, paper })
  open = exchange
  const asked = () =>
    net.sockets.flatMap(({ sent }) =>
      sent.map((frame) => {
        const { time, ...rest } = JSON.parse(frame)
        expect(Math.abs(time - Date.now() / 1000)).toBeLessThan(5)
        return rest
      }),
    )
  return { net, exchange, asked }
}

const levels = (raw: Array<Array<string>>) =>
  raw.map(([price, size]) => [Number(price), Number(size)] as const)

describe('Gate', () => {
  it('lists its pairs, a coin with a Chinese name too', async () => {
    const { net, exchange } = start()
    const all = await exchange.markets()
    expect(all.find(({ id }) => id === 'BTC_USDT')).toEqual({
      id: 'BTC_USDT',
      kind: 'spot',
      base: 'BTC',
      quote: 'USDT',
      open: true,
      price: { step: '0.1' },
      size: { step: '0.000001', min: '0.000001', max: '100', minWorth: '3' },
      contractSize: 1,
    })
    // One book for several dollars.
    expect(all.find(({ id }) => id === 'ETH_USD')?.own).toEqual({
      hasSeveralQuotes: true,
    })
    expect(all.filter((each) => !each.open).map(({ id }) => id)).toEqual([
      'USDT_USD',
    ])
    await exchange.ticker({ base: '牛来', quote: 'USDT' })
    expect(net.asked).toEqual([
      `${API}/spot/currency_pairs`,
      `${API}/spot/tickers?currency_pair=%E7%89%9B%E6%9D%A5_USDT`,
    ])
  })

  it('calls a coin what everybody else calls it', async () => {
    const [pair] = reads.pairs
    const { net, exchange } = start()
    net.answer(
      '/currency_pairs',
      ['NANO', 'BIFI', 'TRAC'].map((base) => ({
        ...pair,
        id: `${base}_USDT`,
        base,
        quote: 'USDT',
      })),
    )
    const all = await exchange.markets()
    expect(all.map(({ id, base }) => [id, base])).toEqual([
      ['NANO_USDT', 'XNO'],
      ['BIFI_USDT', 'BITCOINFILE'],
      ['TRAC_USDT', 'TRAC'],
    ])
    // Also when somebody asks before the list is there.
    const idOf = (base: string) => gate.guess?.(base, 'USDT')?.id
    expect(idOf('XNO')).toBe('NANO_USDT')
    expect(idOf('BITCOINFILE')).toBe('BIFI_USDT')
    // That is Beefy to everybody else, which is not here.
    expect(idOf('BIFI')).toBeUndefined()
  })

  it('has prices, trades and a book, and never names a time zone', async () => {
    const { net, exchange } = start()
    const [raw] = reads.tickers
    expect(await exchange.ticker(BTC)).toMatchObject({
      last: Number(raw.last),
      bid: Number(raw.highest_bid),
      ask: Number(raw.lowest_ask),
      change24h: Number(raw.change_percentage),
      volume24h: Number(raw.base_volume),
      worth24h: Number(raw.quote_volume),
    })
    expect((await exchange.tickers()).size).toBe(reads.tickers.length)
    const trades = await exchange.trades(BTC)
    const last = reads.trades[0]
    expect(trades.at(-1)).toEqual({
      id: last.id,
      price: Number(last.price),
      size: Number(last.amount),
      side: last.side as 'buy',
      ts: Math.floor(Number(last.create_time_ms)),
    })
    const book = await exchange.book(BTC)
    expect(book.bids).toEqual(levels(reads.book.bids) as never)
    expect(book.asks).toEqual(levels(reads.book.asks) as never)
    // More than a hundred levels are half a minute old when they come.
    expect(net.asked.at(-1)).toBe(
      `${API}/spot/order_book?currency_pair=BTC_USDT&limit=100&with_id=true`,
    )
    expect(net.asked.join()).not.toContain('timezone')
  })

  it('has candles, with a month as long as the month was', async () => {
    const { net, exchange } = start()
    const candles = await exchange.candles(BTC, '1h', { limit: 3 })
    const [ts, , close, high, low, first, coins] = reads.candles.at(-1)!
    expect(candles.at(-1)).toEqual({
      ts: Number(ts) * 1000,
      open: Number(first),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(coins),
    })
    expect(net.asked.slice(1)).toEqual([
      `${API}/spot/candlesticks?currency_pair=BTC_USDT&interval=1h&limit=3`,
    ])
    const months = await exchange.candles(BTC, '1M', { limit: 3 })
    expect(months.map(({ ts: at }) => new Date(at).getUTCDate())).toEqual([
      1, 1, 1,
    ])
  })

  it('asks no further back than it is told anything', async () => {
    const { net, exchange } = start()
    const now = Math.floor(Date.now() / MINUTE) * MINUTE
    const question = (to: number) =>
      net.asked
        .map((url) => new URL(url).searchParams)
        .find((about) => about.get('to') === String(to / 1000 - 1))
    await exchange.candles(BTC, '1m', { limit: 300, before: now })
    // What begins at the second it names would come along.
    expect(question(now)?.get('limit')).toBe('300')
    const edge = now - 9_900 * MINUTE
    await exchange.candles(BTC, '1m', { limit: 300, before: edge })
    const limit = Number(question(edge)?.get('limit'))
    expect(limit).toBeGreaterThan(80)
    expect(limit).toBeLessThanOrEqual(90)
    const beyond = now - 20_000 * MINUTE
    expect(
      await exchange.candles(BTC, '1m', { limit: 300, before: beyond }),
    ).toEqual([])
    expect(question(beyond)).toBeUndefined()
  })

  it('hears of prices, trades and candles, each under its own name', async () => {
    const { net, exchange, asked } = start()
    const tickers: Array<Ticker> = []
    const trades: Array<Trade> = []
    const candles: Array<CandleNews> = []
    await exchange.markets()
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchCandles(BTC, '1m', (news) => candles.push(news))
    await until(() => asked().length > 2 && candles.length > 0)
    expect(net.sockets).toHaveLength(1)
    expect(net.socket.url).toBe('wss://api.gateio.ws/ws/v4/')
    const frame = (channel: string, ...payload: Array<string>) => ({
      channel,
      event: 'subscribe',
      payload,
    })
    expect(asked()).toEqual(
      expect.arrayContaining([
        frame('spot.tickers', 'BTC_USDT'),
        frame('spot.trades', 'BTC_USDT'),
        frame('spot.candlesticks', '1m', 'BTC_USDT'),
      ]),
    )
    net.socket.says(
      streams.joined,
      streams.ticker,
      streams.trade,
      streams.candles,
    )
    const { result: price, time_ms: ts } = streams.ticker
    expect(tickers.at(-1)).toMatchObject({
      last: Number(price.last),
      bid: Number(price.highest_bid),
      change24h: Number(price.change_percentage),
      ts,
    })
    const { result: trade } = streams.trade
    expect(trades.at(-1)).toEqual({
      id: String(trade.id),
      price: Number(trade.price),
      size: Number(trade.amount),
      side: trade.side as 'buy',
      ts: Math.floor(Number(trade.create_time_ms)),
    })
    const { result: candle } = streams.candles
    // Minutes are missing in between, so it asks for those first.
    await until(() => candles.length > 1)
    expect(candles.at(-1)?.candles.at(-1)).toEqual({
      ts: Number(candle.t) * 1000,
      open: Number(candle.o),
      high: Number(candle.h),
      low: Number(candle.l),
      close: Number(candle.c),
      // `v` is money.
      volume: Number(candle.a),
    })
  })

  it('says which pair it will not send', async () => {
    const { net, exchange, asked } = start()
    const states: Array<unknown> = []
    exchange.watchTicker(
      { id: 'NOPE_USDT', kind: 'spot', base: 'NOPE', quote: 'USDT' } as never,
      () => {},
      (state) => states.push(state),
    )
    await until(() => asked().length > 0)
    net.socket.says(streams.pong, streams.refused)
    expect(states.at(-1)).toMatchObject({
      is: 'refused',
      error: { said: 'unknown currency pair: NOPE_USDT' },
    })
  })

  it('keeps a book as the exchange does', async () => {
    const { net, exchange, asked } = start()
    const byNumber = new Map<number, Book>()
    let last: Book | null = null
    exchange.watchBook({ base: 'BONK', quote: 'USD' }, (book) => (last = book))
    await until(() => asked().length > 0)
    expect(asked()).toEqual([
      {
        channel: 'spot.obu',
        event: 'subscribe',
        payload: ['ob.BONK_USD.400'],
      },
    ])
    for (const frame of books.frames) {
      net.socket.says(frame)
      if (last) byNumber.set(frame.result.u, last)
    }
    // What it answered to a question about the same moment.
    expect(books.checks.length).toBeGreaterThan(1)
    for (const { id, bids, asks } of books.checks) {
      const ours = byNumber.get(id)
      expect(ours?.bids.slice(0, 100)).toEqual(levels(bids) as never)
      expect(ours?.asks.slice(0, 100)).toEqual(levels(asks) as never)
    }
  })

  it('practises on a site of its own', async () => {
    const { net, exchange } = start({ paper: true })
    await exchange.ticker(BTC)
    expect(net.asked[0]).toStartWith('https://api-testnet.gateapi.io/api/v4/')
    exchange.watchTicker(BTC, () => {})
    await until(() => net.sockets.length > 0)
    expect(net.socket.url).toBe('wss://ws-testnet.gate.com/v4/ws/spot')
  })
})
