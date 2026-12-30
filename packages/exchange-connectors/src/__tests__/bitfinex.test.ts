// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Bitfinex, recorded on 30 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { bitfinex } from '../exchanges/bitfinex'
import { idOf } from '../exchanges/bitfinex-shared'
import books from './frames/bitfinex-book.json'
import reads from './frames/bitfinex-reads.json'
import streams from './frames/bitfinex-streams.json'
import { FakeNet, until, wait } from './pretend'
import type { Exchange } from '../core/exchange'
import type { FakeSocket } from './pretend'
import type { Book, CandleNews, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const API = 'https://api-pub.bitfinex.com/v2'
const LIST = `${API}/conf/pub:list:pair:exchange,pub:info:pair`
const BTC = { base: 'BTC', quote: 'USD' }

function start({ paper = false, isWebPage = false } = {}) {
  const net = new FakeNet()
    .answer('/conf/', reads.markets)
    .answer('/tickers?', reads.tickers)
    .answer('/ticker/', reads.ticker)
    .answer('/trades/', reads.trades)
    .answer('/candles/', reads.candles)
    .answer('/book/', reads.book)
  const exchange = createExchange(bitfinex, {
    network: { ...net.network, isWebPage },
    paper,
  })
  open = exchange
  const asked = () =>
    net.sockets.flatMap(({ sent }) => sent.map((frame) => JSON.parse(frame)))
  /** Says hello, which it does before anybody may ask. */
  const greet = async (): Promise<FakeSocket> => {
    await until(() => net.sockets.length > 0)
    await wait(5)
    net.socket.says(streams.info, streams.conf)
    return net.socket
  }
  /** Waits until so many things were asked for or left. */
  const topics = async (count: number) => {
    const all = () =>
      asked().filter(({ event }) => /subscribe$/.test(String(event)))
    await until(() => all().length >= count)
    return all()
  }
  return { net, exchange, asked, greet, topics }
}

const bar = ([ts, open, close, high, low, volume]: Array<number>) => ({
  ts,
  open,
  high,
  low,
  close,
  volume,
})

describe('Bitfinex', () => {
  it('lists its pairs by the names everybody knows', async () => {
    const { net, exchange } = start()
    const all = await exchange.markets()
    expect(net.asked).toEqual([LIST])
    expect(all.map(({ id, base, quote }) => [id, `${base}-${quote}`])).toEqual([
      ['tALGUSD', 'ALGO-USD'],
      ['tBCHN:USD', 'BCH-USD'],
      ['tBTC:XAUT', 'BTC-XAUT'],
      ['tBTCUSD', 'BTC-USD'],
      ['tBTCUST', 'BTC-USDT'],
      ['tDSHUSD', 'DASH-USD'],
      ['tETH2X:ETH', 'ETH2X-ETH'],
      ['tETHBTC', 'ETH-BTC'],
      ['tIOTUSD', 'IOTA-USD'],
      ['tSHIB:USD', 'SHIB-USD'],
    ])
    expect(all[3]).toEqual({
      id: 'tBTCUSD',
      kind: 'spot',
      base: 'BTC',
      quote: 'USD',
      open: true,
      price: { figures: 5, decimals: 8, wholeToo: true },
      size: { step: '0.00000001', min: '0.00004', max: '2000.0' },
      contractSize: 1,
    })
    // What it would guess is what the list says.
    for (const { id, base, quote } of all) expect(idOf(base, quote)).toBe(id)
  })

  it('knows a pair before its list is there', async () => {
    const { net, exchange } = start()
    net.answer('/conf/', () => new Promise(() => {}))
    const dash = { base: 'DASH', quote: 'USDT' }
    const hours = await exchange.candles(dash, '1h', { limit: 4 })
    expect(hours).toEqual(reads.candles.map(bar).reverse())
    expect(net.asked.at(-1)).toBe(
      `${API}/candles/trade:1h:tDSHUST/hist?limit=4&sort=-1`,
    )
  })

  it('has prices, trades and a book', async () => {
    const { exchange } = start()
    const [bid, , ask, , , by, last, volume, high, low] = reads.ticker
    const ticker = await exchange.ticker(BTC)
    expect(ticker).toMatchObject({
      last,
      bid,
      ask,
      high24h: high,
      low24h: low,
      volume24h: volume,
      worth24h: volume * last,
      change24h: by * 100,
    })
    const all = await exchange.tickers()
    expect(all.get('tSHIB:USD')?.last).toBeCloseTo(0.0000031, 6)
    expect(all.has('tBTCF0:USTF0')).toBe(false)
    expect(all.has('fUSD')).toBe(false)

    const trades = await exchange.trades(BTC)
    const [id, ts, amount, price] = reads.trades[0]
    expect(trades.at(-1)).toEqual({
      id: String(id),
      price,
      size: Math.abs(amount),
      side: amount < 0 ? 'sell' : 'buy',
      ts,
    })

    const [bestBid, , , bestAsk] = reads.book
    const book = await exchange.book(BTC)
    expect(book.bids).toHaveLength(3)
    expect(book.bids[0]).toEqual([bestBid[0], bestBid[2]])
    expect(book.asks[0]).toEqual([bestAsk[0], -bestAsk[2]])
  })

  it('says when it does not have a pair', async () => {
    const { net, exchange } = start()
    net.answer(
      '/ticker/',
      new Response(JSON.stringify(reads.unknown), { status: 500 }),
    )
    await expect(exchange.ticker(BTC)).rejects.toMatchObject({
      kind: 'unlisted',
      said: 'symbol: invalid (10020)',
    })
  })

  it('leaves it alone for a minute when it was asked too often', async () => {
    const { net, exchange } = start()
    net.answer(
      '/ticker/',
      new Response('{"error":"ERR_RATE_LIMIT"}', { status: 429 }),
    )
    await expect(exchange.ticker(BTC)).rejects.toMatchObject({
      kind: 'busy',
      retryAfterMs: 60_000,
    })
  })

  it('reads weeks that begin on a Monday, up to a moment', async () => {
    const { net, exchange } = start()
    await exchange.candles(BTC, '1w', { limit: 5, before: 1_798_416_000_000 })
    expect(net.asked.at(-1)).toBe(
      `${API}/candles/trade:1W:tBTCUSD/hist?limit=5&sort=-1&end=1798415999999`,
    )
  })

  it('is not for a web page', async () => {
    const { net, exchange } = start({ isWebPage: true })
    await expect(exchange.ticker(BTC)).rejects.toMatchObject({
      kind: 'needs-app',
    })
    expect(net.asked).toEqual([])
  })

  it('asks for nothing before it says hello', async () => {
    const { exchange, asked, greet, topics } = start()
    exchange.watchTicker(BTC, () => {})
    await wait(30)
    expect(asked().filter(({ event }) => event !== 'ping')).toEqual([])
    await greet()
    await topics(1)
    expect(asked().filter(({ event }) => event !== 'ping')).toEqual([
      { event: 'conf', flags: 537_034_752 },
      {
        event: 'subscribe',
        channel: 'ticker',
        symbol: 'tBTCUSD',
        subId: 'ticker:tBTCUSD',
      },
    ])
  })

  it('listens to a pair, and the first of it comes at once', async () => {
    const { exchange, greet, topics } = start()
    const tickers: Array<Ticker> = []
    const trades: Array<Trade> = []
    const candles: Array<CandleNews> = []
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchCandles(BTC, '1m', (news) => candles.push(news))
    const socket = await greet()
    const names = (await topics(3)).map(({ subId }) => subId)
    expect(names.sort()).toEqual([
      'candles:trade:1m:tBTCUSD',
      'ticker:tBTCUSD',
      'trades:tBTCUSD',
    ])
    socket.says(...streams.ticker, streams.nextTicker, streams.heartbeat)
    const [, day, ts] = streams.nextTicker as [number, Array<number>, number]
    expect(tickers).toHaveLength(2)
    expect(tickers.at(-1)).toMatchObject({ bid: day[0], last: day[6], ts })

    socket.says(...streams.trades, ...streams.nextTrade)
    const [, , [id, at, amount, price]] = streams.nextTrade[0] as [
      number,
      string,
      Array<number>,
    ]
    expect(trades).toHaveLength(4)
    expect(trades.at(-1)).toEqual({
      id: String(id),
      price,
      size: -amount,
      side: 'sell',
      ts: at,
    })

    socket.says(...streams.candles, streams.nextCandle)
    await until(() => candles.length > 1)
    const [, minute] = streams.nextCandle as [number, Array<number>]
    expect(
      candles
        .flatMap((news) => news.candles)
        .filter((each) => each.ts === minute[0])
        .at(-1),
    ).toEqual(bar(minute))
  })

  it('says what it will not send', async () => {
    const { exchange, greet, topics } = start()
    const states: Array<any> = []
    exchange.watchTicker(
      { ...(await exchange.market(BTC)), id: 'tNOPE' },
      () => {},
      (state) => states.push(state),
    )
    const socket = await greet()
    await topics(1)
    socket.says(streams.refused)
    expect(states.at(-1)).toMatchObject({
      is: 'refused',
      error: { said: 'symbol: invalid (10300)' },
    })
  })

  it('leaves by the number it was told, and waits for that number', async () => {
    const { exchange, greet, topics } = start()
    const stop = exchange.watchTicker(BTC, () => {})
    exchange.watchTrades(BTC, () => {})
    const socket = await greet()
    await topics(2)
    socket.says(streams.ticker[0])
    stop()
    const { chanId } = streams.ticker[0] as { chanId: number }
    expect((await topics(3)).at(-1)).toEqual({ event: 'unsubscribe', chanId })

    // Gone again before Bitfinex had said its number.
    const second = exchange.watchTicker(BTC, () => {})
    await topics(4)
    second()
    await wait(30)
    expect(await topics(4)).toHaveLength(4)
    socket.says(streams.ticker[0])
    expect((await topics(5)).at(-1)).toEqual({ event: 'unsubscribe', chanId })
  })

  it('takes somebody back who left before the number came', async () => {
    const { exchange, greet, topics } = start()
    const told: Array<Ticker> = []
    exchange.watchTrades(BTC, () => {})
    const stop = exchange.watchTicker(BTC, () => {})
    const socket = await greet()
    await topics(2)
    stop()
    await wait(30)
    exchange.watchTicker(BTC, (news) => told.push(news))
    await wait(30)
    socket.says(...streams.ticker)
    expect(told).toHaveLength(1)
    expect(await topics(2)).toHaveLength(2)
  })

  it('keeps a book that adds up to what Bitfinex says', async () => {
    const { exchange, greet, topics } = start()
    const seen: Record<string, Array<Book>> = { BTC: [], SHIB: [] }
    for (const base of Object.keys(seen)) {
      exchange.watchBook({ base, quote: 'USD' }, (book) =>
        seen[base].push(book),
      )
    }
    const socket = await greet()
    expect((await topics(2))[0]).toMatchObject({
      channel: 'book',
      prec: 'P0',
      freq: 'F0',
      len: '100',
    })
    const sums = books.frames.filter(
      (frame) => Array.isArray(frame) && frame[1] === 'cs',
    )
    expect(sums).toHaveLength(6)
    socket.says(...books.frames)
    await wait(30)
    // One that does not add up is left and asked for anew.
    expect(await topics(2)).toHaveLength(2)
    for (const all of Object.values(seen)) {
      expect(all.length).toBeGreaterThan(5)
      for (const { bids, asks } of all) {
        expect(bids[0][0]).toBeLessThan(asks[0][0])
        expect(bids.length).toBeLessThanOrEqual(100)
      }
    }
  })

  it('begins a book anew that does not add up', async () => {
    const { exchange, greet, topics } = start()
    exchange.watchBook(BTC, () => {})
    const socket = await greet()
    await topics(1)
    const { chanId } = books.frames[0] as { chanId: number }
    const its = books.frames.filter(
      (frame) => Array.isArray(frame) && frame[0] === chanId,
    )
    socket.says(books.frames[0], its[0], [chanId, 'cs', 12_345, 1])
    expect((await topics(3)).map(({ event }) => event)).toEqual([
      'subscribe',
      'unsubscribe',
      'subscribe',
    ])
  })

  it('goes to another connection when this one is about to end', async () => {
    const { net, exchange, greet, topics } = start()
    exchange.watchTicker(BTC, () => {})
    const socket = await greet()
    await topics(1)
    socket.says({ event: 'info', code: 20060, msg: 'Entering maintenance' })
    expect(socket.closed).toBe(false)
    socket.says({ event: 'info', code: 20051, msg: 'Stop/Restart' })
    await until(() => net.sockets.length > 1)
    expect(net.sockets).toHaveLength(2)
  })

  it('has pairs of its own for practice', async () => {
    const { net, exchange } = start({ paper: true })
    const all = await exchange.markets()
    expect(all.map(({ id, base, quote }) => [id, base, quote])).toEqual([
      ['tTESTBTC:TESTUSD', 'BTC', 'USD'],
      ['tTESTBTC:TESTUSDT', 'BTC', 'USDT'],
    ])
    await exchange.ticker(BTC)
    expect(net.asked.at(-1)).toBe(`${API}/ticker/tTESTBTC:TESTUSD`)
  })
})
