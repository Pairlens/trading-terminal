// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of MEXC, recorded on 30 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { Packed } from '../core/protobuf'
import { mexc } from '../exchanges/mexc'
import books from './frames/mexc-book.json'
import reads from './frames/mexc-reads.json'
import streams from './frames/mexc-streams.json'
import { fromText } from './packed'
import { FakeNet, until, wait } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, CandleNews, Market, Ticker } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const API = 'https://api.mexc.com/api/v3'
const BTC = { base: 'BTC', quote: 'USDT' }
const HOUR = 3_600_000

function start({ paper = false } = {}) {
  const net = new FakeNet()
    .answer('/exchangeInfo', { symbols: reads.markets })
    .answer('/ticker/24hr?', reads.ticker)
    .answer('/ticker/24hr', reads.tickers)
    .answer('/depth?symbol=ZENUSDT', books.first)
    .answer('/depth', reads.book)
    .answer('interval=1M', reads.months)
    .answer('/klines', reads.candles)
  const exchange = createExchange(mexc, { network: net.network, paper })
  open = exchange
  const joined = () =>
    net.sockets.flatMap(({ sent }) =>
      sent
        .map((frame) => JSON.parse(frame))
        .filter(({ method }) => method === 'SUBSCRIPTION')
        .flatMap(({ params }) => params as Array<string>),
    )
  return { net, exchange, joined }
}

/** One that is not in the list we kept. */
const pair = (base: string): Market => {
  const made = mexc.guess?.(base, 'USDT')
  if (!made) throw new Error('No such pair')
  return made
}

const levels = (raw: Array<Array<string>>) =>
  raw.map(([price, size]) => [Number(price), Number(size)] as const)

describe('MEXC', () => {
  it('lists its pairs, with names of every kind', async () => {
    const { net, exchange } = start()
    const all = await exchange.markets()
    const by = (id: string) => all.find((each) => each.id === id)
    expect(by('BTCUSDT')).toEqual({
      id: 'BTCUSDT',
      kind: 'spot',
      base: 'BTC',
      quote: 'USDT',
      open: true,
      price: { step: '0.01' },
      size: { step: '0.00000001', min: '0.000001', minWorth: '1' },
      contractSize: 1,
      own: { band: 0.005 },
    })
    expect(by('SOLUSDC')?.own).toMatchObject({ onlyLimit: true })
    // A program may not trade it.
    expect(by('PALMAIUSDT')?.open).toBe(false)
    await exchange.ticker({ base: '奶蛙', quote: 'USDT' })
    await exchange.ticker({ base: 'OIL(USOON)', quote: 'USDT' })
    expect(net.asked).toEqual([
      `${API}/exchangeInfo`,
      `${API}/ticker/24hr?symbol=%E5%A5%B6%E8%9B%99USDT`,
      `${API}/ticker/24hr?symbol=OIL(USOON)USDT`,
    ])
  })

  it('has one coin under another name than everybody', async () => {
    const { net, exchange } = start()
    const [first] = reads.markets
    net.answer('/exchangeInfo', {
      symbols: [{ ...first, symbol: 'STEPNUSDT', baseAsset: 'STEPN' }],
    })
    expect(await exchange.markets()).toMatchObject([
      { id: 'STEPNUSDT', base: 'GMT', quote: 'USDT' },
    ])
  })

  it('has prices and a book, and no trades', async () => {
    const { net, exchange } = start()
    const raw = reads.ticker
    expect(await exchange.ticker(BTC)).toMatchObject({
      last: Number(raw.lastPrice),
      bid: Number(raw.bidPrice),
      ask: Number(raw.askPrice),
      change24h: Number((Number(raw.priceChangePercent) * 100).toFixed(4)),
      volume24h: Number(raw.volume),
      worth24h: Number(raw.quoteVolume),
    })
    expect((await exchange.tickers()).size).toBe(reads.tickers.length)
    const book = await exchange.book(BTC)
    expect(book.bids).toEqual(levels(reads.book.bids) as never)
    expect(book.asks).toEqual(levels(reads.book.asks) as never)
    expect(net.asked.at(-1)).toBe(`${API}/depth?symbol=BTCUSDT&limit=1000`)
    await expect(exchange.trades(BTC)).rejects.toThrow('last trades')
    expect(() => exchange.watchTrades(BTC, () => {})).toThrow('trades')
  })

  it('has candles, and looks back only with both ends', async () => {
    const { net, exchange } = start()
    const candles = await exchange.candles(BTC, '1h', { limit: 3 })
    const [ts, first, high, low, close, volume] = reads.candles.at(-1)!
    expect(candles.at(-1)).toEqual({
      ts: Number(ts),
      open: Number(first),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(volume),
    })
    const before = Number(reads.candles[0][0])
    await exchange.candles(BTC, '1h', { limit: 200, before })
    expect(net.asked.slice(1)).toEqual([
      `${API}/klines?symbol=BTCUSDT&interval=60m&limit=3`,
      `${API}/klines?symbol=BTCUSDT&interval=60m&startTime=${before - 200 * HOUR}&endTime=${before}&limit=500`,
    ])
    const months = await exchange.candles(BTC, '1M', { limit: 3 })
    expect(months.map(({ ts: at }) => new Date(at).getUTCDate())).toEqual([
      1, 1, 1,
    ])
  })

  it('hears of prices and candles in its packed words', async () => {
    const { net, exchange, joined } = start()
    const tickers: Array<Ticker> = []
    const candles: Array<CandleNews> = []
    await exchange.markets()
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchCandles(BTC, '1m', (news) => candles.push(news))
    await until(() => joined().length > 2 && candles.length > 0)
    expect(net.sockets).toHaveLength(1)
    expect(net.socket.url).toBe('wss://wbs-api.mexc.com/ws')
    expect(joined().sort()).toEqual([
      'spot@public.aggre.bookTicker.v3.api.pb@100ms@BTCUSDT',
      'spot@public.kline.v3.api.pb@BTCUSDT@Min1',
      'spot@public.miniTicker.v3.api.pb@BTCUSDT@24H',
    ])
    net.socket.says(
      streams.some,
      ...[streams.day, streams.best, streams.candle].map(fromText),
    )
    expect(tickers.at(-1)).toMatchObject({
      last: 48253.48,
      bid: 48249.23,
      ask: 48249.24,
      high24h: 49294.82,
      low24h: 47743.65,
      change24h: -1.23,
      volume24h: 3675.13705163,
      worth24h: 177747241.23,
    })
    await until(() => candles.length > 1)
    expect(candles.at(-1)?.candles.at(-1)).toEqual({
      ts: 1_798_599_480_000,
      open: 48240.29,
      high: 48261,
      low: 48240.28,
      close: 48253.48,
      volume: 0.47738829,
    })
  })

  it('says which pair it will not send', async () => {
    const { net, exchange, joined } = start()
    const states: Array<{ is: string }> = []
    exchange.watchTicker(
      pair('NOPE'),
      () => {},
      (state) => states.push(state),
    )
    await until(() => joined().length > 1)
    net.socket.says(streams.pong, streams.some)
    expect(states.at(-1)).toMatchObject({
      is: 'refused',
      error: { said: 'Not subscribed successfully' },
    })
  })

  it('keeps a book as the exchange does', async () => {
    const { net, exchange, joined } = start()
    const byNumber = new Map<number, Book>()
    let last: Book | null = null
    exchange.watchBook(pair('ZEN'), (book) => (last = book))
    await until(() => joined().length > 0)
    expect(joined()).toEqual([
      'spot@public.aggre.depth.v3.api.pb@100ms@ZENUSDT',
    ])
    net.socket.says(streams.joined)
    // A hundred levels at once, and all of them when the first change is there.
    const asked = (limit: number) =>
      net.asked.includes(`${API}/depth?symbol=ZENUSDT&limit=${limit}`)
    await until(() => last !== null)
    expect([asked(100), asked(1_000)]).toEqual([true, false])
    const [change, ...changes] = books.changes.map(fromText)
    net.socket.says(change)
    await until(() => asked(1_000))
    await wait(5)
    for (const frame of changes) {
      net.socket.says(frame)
      const news = new Packed(new Uint8Array(frame)).one(313)
      if (last) byNumber.set(Number(news?.text(5)), last)
    }
    // Its own first 20 levels at the same moment.
    expect(books.checks).toHaveLength(3)
    for (const { seq, bids, asks } of books.checks) {
      const ours = byNumber.get(seq)
      expect(ours?.bids.slice(0, 20)).toEqual(levels(bids) as never)
      expect(ours?.asks.slice(0, 20)).toEqual(levels(asks) as never)
    }
  })

  it('has nowhere to practise, and shows the real prices then', async () => {
    const { net, exchange } = start({ paper: true })
    await exchange.ticker(BTC)
    expect(net.asked[0]).toStartWith(`${API}/`)
  })
})
