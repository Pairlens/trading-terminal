// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Coinbase, recorded on 30 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { coinbase } from '../exchanges/coinbase'
import books from './frames/coinbase-book.json'
import reads from './frames/coinbase-reads.json'
import streams from './frames/coinbase-streams.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, CandleNews, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const BTC = { base: 'BTC', quote: 'USD' }
const BTC_USDC = { base: 'BTC', quote: 'USDC' }
const HOUR = 3_600_000

function start({ isWebPage = false } = {}) {
  const net = new FakeNet()
    .answer('/market/products', reads.markets)
    .answer('/candles', reads.candles)
    .answer('/trades', reads.trades)
    .answer('/book', reads.book)
    .answer('/BTC-USD/stats', reads.day)
    .answer('/stats', reads.days)
    .answer('/products ', reads.inPage)
  const exchange = createExchange(coinbase, {
    network: { ...net.network, isWebPage },
  })
  open = exchange
  const asked = () =>
    net.sockets.flatMap(({ sent }) => sent.map((frame) => JSON.parse(frame)))
  return { net, exchange, asked }
}

describe('Coinbase', () => {
  it('lists its pairs, with the book each one trades in', async () => {
    const { net, exchange } = start()
    const all = await exchange.markets()
    expect(all.map(({ id, own, open: is }) => [id, own?.book, is])).toEqual([
      ['BTC-USD', 'BTC-USD', true],
      ['BTC-USDC', 'BTC-USD', true],
      ['ETH-EUR', 'ETH-EUR', true],
      ['USD1-USD', 'USD1-USD', true],
      ['XSGD-USDC', 'XSGD-USDC', true],
      ['DAI-USD', 'DAI-USD', false],
    ])
    expect(all[1]).toEqual({
      id: 'BTC-USDC',
      kind: 'spot',
      base: 'BTC',
      quote: 'USDC',
      open: true,
      price: { step: '0.01' },
      size: { step: '0.00000001', min: '0.00000001', minWorth: '1' },
      contractSize: 1,
      own: { book: 'BTC-USD' },
    })
    expect(net.asked).toEqual([
      'https://api.coinbase.com/api/v3/brokerage/market/products?product_type=SPOT',
    ])
  })

  it('lists the same ones in a web page, which may not read that list', async () => {
    const { net, exchange } = start({ isWebPage: true })
    const all = await exchange.markets()
    // Only a dollar book without a twin of its own is there in USDC too.
    expect(all.map(({ id, own }) => [id, own?.book])).toEqual([
      ['BTC-USD', 'BTC-USD'],
      ['BTC-USDC', 'BTC-USD'],
      ['XSGD-USDC', 'XSGD-USDC'],
      ['USD1-USD', 'USD1-USD'],
      ['USD1-USDC', 'USD1-USD'],
      ['ETH-EUR', 'ETH-EUR'],
    ])
    expect(net.asked).toEqual(['https://api.exchange.coinbase.com/products'])
  })

  it('has candles by the clock, and never asks for the last ones twice alike', async () => {
    const { net, exchange } = start()
    const [now, before] = reads.candles
    const candles = await exchange.candles(BTC, '1h', { limit: 3 })
    expect(candles.at(-1)).toEqual({
      ts: now[0] * 1_000,
      low: now[1],
      high: now[2],
      open: now[3],
      close: now[4],
      volume: now[5],
    })
    expect(candles.at(-2)?.ts).toBe(before[0] * 1_000)
    const questions = () =>
      net.asked.filter((url) => url.includes('/candles')).map((u) => new URL(u))
    const [question] = questions()
    expect(question.pathname).toBe('/products/BTC-USD/candles')
    expect(question.searchParams.get('granularity')).toBe('3600')
    expect(question.searchParams.has('start')).toBe(false)
    const end = Number(question.searchParams.get('end')) * 1_000
    expect(Date.now() - end).toBeLessThan(5_000)

    // 300 candles and not one more: it refuses a wider question.
    const moment = now[0] * 1_000
    await exchange.candles(BTC, '1h', { limit: 300, before: moment })
    const past = questions()[1].searchParams
    expect(Number(past.get('start')) * 1_000).toBe(moment - 300 * HOUR)
    expect(Number(past.get('end')) * 1_000).toBe(moment - HOUR)
  })

  it('has prices, trades and a book', async () => {
    const { exchange } = start()
    expect(await exchange.ticker(BTC)).toMatchObject({
      last: 48175.76,
      high24h: 49240,
      low24h: 47676,
      volume24h: 7197.53753262,
      change24h: expect.closeTo((48175.76 / 48906.92 - 1) * 100, 6),
    })
    const tickers = await exchange.tickers()
    expect([...tickers.keys()]).toEqual([
      'BTC-USD',
      'BTC-USDC',
      'ETH-EUR',
      'XSGD-USDC',
    ])
    expect(tickers.get('BTC-USDC')?.last).toBe(tickers.get('BTC-USD')!.last)
    const trades = await exchange.trades(BTC)
    // The one who waited was buying, so the one who came was selling.
    expect(reads.trades[0].side).toBe('buy')
    expect(trades.at(-1)).toEqual({
      id: '1205806723',
      price: 48171.5,
      size: 0.00009558,
      side: 'sell',
      ts: Date.UTC(2026, 11, 30, 1, 39, 19, 526),
    })
    const { bids, asks } = await exchange.book({ base: 'XSGD', quote: 'USDC' })
    expect(bids[0]).toEqual(reads.book.bids[0].slice(0, 2).map(Number) as never)
    expect(bids[0][0]).toBeLessThan(asks[0][0])
  })

  it('hears of a pair in USDC under the name of its book', async () => {
    const { net, exchange, asked } = start()
    const tickers: Array<Ticker> = []
    const trades: Array<Trade> = []
    await exchange.markets()
    exchange.watchTicker(BTC_USDC, (news) => tickers.push(news))
    exchange.watchTrades(BTC_USDC, (news) => trades.push(...news))
    await until(() => asked().length > 0)
    expect(net.sockets).toHaveLength(1)
    expect(asked()).toEqual([
      {
        type: 'subscribe',
        channels: [
          { name: 'ticker', product_ids: ['BTC-USD'] },
          { name: 'matches', product_ids: ['BTC-USD'] },
        ],
      },
    ])
    net.socket.says(
      streams.subscriptions,
      streams.ticker,
      // Known already, from the question that every watch begins with.
      streams.last_match,
      streams.match,
    )
    expect(tickers.at(-1)).toMatchObject({
      last: 48170.94,
      bid: 48170.94,
      ask: 48170.95,
      high24h: 49240,
      low24h: 47676,
      volume24h: 7197.6070236,
      change24h: expect.closeTo((48170.94 / 48906.92 - 1) * 100, 6),
      ts: Date.UTC(2026, 11, 30, 1, 39, 20, 112),
    })
    expect(trades).toEqual([
      {
        id: '1205806728',
        price: 48170.95,
        size: 0.00088159,
        side: 'buy',
        ts: Date.UTC(2026, 11, 30, 1, 39, 20, 159),
      },
    ])
  })

  it('says which pair it will not send', async () => {
    const { net, exchange, asked } = start()
    const states: Array<string> = []
    exchange.watchTicker(
      { id: 'NOPE-USD', kind: 'spot', base: 'NOPE', quote: 'USD' } as never,
      () => {},
      ({ is }) => states.push(is),
    )
    await until(() => asked().length > 0)
    net.socket.says(streams.error, streams.subscriptions)
    expect(states.at(-1)).toBe('refused')
  })

  it('makes its candles of trades', async () => {
    const { net, exchange, asked } = start()
    const heard: Array<CandleNews> = []
    exchange.watchCandles(BTC, '1h', (news) => heard.push(news))
    await until(() => asked().length > 0 && heard.length > 0)
    const [now] = reads.candles
    net.socket.says(streams.match)
    expect(heard.at(-1)).toEqual({
      whole: false,
      candles: [
        expect.objectContaining({
          ts: now[0] * 1_000,
          close: 48170.95,
          volume: expect.closeTo(now[5] + 0.00088159, 8),
        }),
      ],
    })
  })

  it('keeps a book as the exchange does', async () => {
    const { net, exchange, asked } = start()
    const heard: Array<Book> = []
    exchange.watchBook({ base: 'XSGD', quote: 'USDC' }, (book) =>
      heard.push(book),
    )
    await until(() => asked().length > 0)
    expect(asked()[0].channels).toEqual([
      { name: 'level2_batch', product_ids: ['XSGD-USDC'] },
    ])
    net.socket.says(...books.frames)
    // What somebody was told who came right after the last of them.
    const { bids, asks } = books.then
    const levels = (raw: Array<Array<string>>) =>
      raw.map(([price, size]) => [Number(price), Number(size)])
    expect(heard).toHaveLength(books.frames.length)
    expect(heard.at(-1)?.bids).toEqual(levels(bids) as never)
    expect(heard.at(-1)?.asks).toEqual(levels(asks) as never)
  })
})
