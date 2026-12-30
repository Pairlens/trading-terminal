// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Upbit in Indonesia, recorded on 30 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { upbit } from '../exchanges/upbit'
import { fitPrice } from '../fit'
import reads from './frames/upbit-reads.json'
import streams from './frames/upbit-streams.json'
import { FakeNet, until, wait } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, CandleNews, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const BTC = { base: 'BTC', quote: 'USDT' }
const YB = { base: 'YB', quote: 'BTC' }
const HOST = 'https://api.upbit.co.id/v1'

function start({ region = null as string | null } = {}) {
  const net = new FakeNet()
    .answer('/market/all', reads.markets)
    .answer('/ticker/all', reads.tickers)
    .answer(
      'USDT-NOPE',
      new Response(JSON.stringify(reads.unknown), { status: 404 }),
    )
    .answer('/ticker?', reads.ticker)
    .answer('/candles/days', reads.days)
    .answer('/candles', reads.candles)
    .answer('/trades', reads.trades)
    .answer('/orderbook', reads.book)
  const exchange = createExchange(upbit, { network: net.network, region })
  open = exchange
  const asked = () =>
    net.sockets.flatMap(({ sent }) =>
      sent
        .filter((frame) => frame !== 'PING')
        .map((frame) => JSON.parse(frame).slice(1)),
    )
  return { net, exchange, asked }
}

describe('Upbit', () => {
  it('lists its pairs, and calls coins what everybody else does', async () => {
    const { net, exchange } = start()
    const all = await exchange.markets()
    expect(all.map(({ id, base, quote }) => [id, base, quote])).toEqual([
      ['USDT-MEME2', 'MEME', 'USDT'],
      ['USDT-MET2', 'MET', 'USDT'],
      ['BTC-ETH', 'ETH', 'BTC'],
      ['USDT-ETH', 'ETH', 'USDT'],
      ['IDR-USDT', 'USDT', 'IDR'],
      ['USDT-BTC', 'BTC', 'USDT'],
      ['BTC-YB', 'YB', 'BTC'],
    ])
    expect(all[2]).toEqual({
      id: 'BTC-ETH',
      kind: 'spot',
      base: 'ETH',
      quote: 'BTC',
      open: true,
      price: { decimals: 8 },
      size: { step: '0.00000001', minWorth: '0.00005' },
      contractSize: 1,
    })
    expect(net.asked).toEqual([`${HOST}/market/all`])
  })

  it('knows the step of each price', async () => {
    const { exchange } = start()
    const all = await exchange.markets()
    const fit = (id: string, price: string) =>
      fitPrice(
        all.find((each) => each.id === id)!,
        price,
      )
    expect(fit('USDT-BTC', '48570.0849')).toBe('48570.08')
    expect(fit('USDT-ETH', '9.87654')).toBe('9.877')
    expect(fit('USDT-MEME2', '0.00039081234')).toBe('0.0003908')
    expect(fit('IDR-USDT', '18553')).toBe('18550')
    expect(fit('IDR-USDT', '812345678')).toBe('812350000')
    expect(fit('BTC-YB', '0.0000015312')).toBe('0.00000153')
  })

  it('asks the exchange of the country somebody is in', async () => {
    for (const [region, host] of [
      ['SG', 'sg-api.upbit.com'],
      ['TH', 'th-api.upbit.com'],
      ['ID', 'api.upbit.co.id'],
      ['CL', 'api.upbit.co.id'],
    ]) {
      const { net, exchange } = start({ region })
      await exchange.markets()
      expect(net.asked).toEqual([`https://${host}/v1/market/all`])
      exchange.watchTicker(BTC, () => {})
      await until(() => net.sockets.length > 0)
      expect(net.socket.url).toBe(`wss://${host}/websocket/v1`)
      exchange.close()
    }
  })

  it('has candles in UTC, and goes back from any moment', async () => {
    const { net, exchange } = start()
    const candles = await exchange.candles(BTC, '1h', { limit: 4 })
    expect(candles).toHaveLength(4)
    expect(candles.at(-1)).toEqual({
      ts: Date.UTC(2026, 11, 30, 7),
      open: 48585.36,
      high: 48615.41,
      low: 48399.87,
      close: 48399.87,
      volume: 0.0272777,
    })
    const before = Date.UTC(2026, 11, 30, 4)
    await exchange.candles(BTC, '1h', { limit: 4, before })
    await exchange.candles(BTC, '1d', { limit: 3 })
    const asked = net.asked.filter((url) => url.includes('/candles'))
    expect(asked).toEqual([
      `${HOST}/candles/minutes/60?market=USDT-BTC&count=4`,
      `${HOST}/candles/minutes/60?market=USDT-BTC&count=4&to=2026-12-30T04:00:00.000Z`,
      `${HOST}/candles/days?market=USDT-BTC&count=3`,
    ])
  })

  it('has prices, trades and a book', async () => {
    const { net, exchange } = start()
    expect(await exchange.ticker(BTC)).toMatchObject({
      last: 48399.87,
      high24h: 48754.6,
      low24h: 47800,
      volume24h: 2.05725344,
      change24h: 0.4926854,
    })
    const tickers = await exchange.tickers()
    expect(tickers.size).toBe(6)
    expect(tickers.get('USDT-MEME2')).toMatchObject({
      last: 0.0003908,
      change24h: -2.64075735,
    })
    // Of what this one of its exchanges has, or it refuses the whole question.
    expect(net.asked.at(-1)).toBe(
      `${HOST}/ticker/all?quote_currencies=USDT,BTC,IDR`,
    )
    const trades = await exchange.trades(BTC)
    expect(trades.at(-1)).toEqual({
      id: '17986149361570002',
      price: 48399.87,
      size: 0.00066154,
      side: 'sell',
      ts: 1798614936157,
    })
    const { bids, asks } = await exchange.book(BTC)
    expect([bids[0], asks[0]]).toEqual([
      [48570.08, 0.003088],
      [48580.04, 0.003088],
    ])
    await expect(
      exchange.ticker({ base: 'NOPE', quote: 'USDT' }),
    ).rejects.toMatchObject({ kind: 'unlisted' })
  })

  it('says all that it listens to in each frame', async () => {
    const { net, exchange, asked } = start()
    await exchange.markets()
    const tickers: Array<Ticker> = []
    const trades: Array<Trade> = []
    const books: Array<Book> = []
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchTrades(YB, (news) => trades.push(...news))
    await until(() => asked().length > 0 && trades.length > 0)
    const prices = [
      { type: 'ticker', codes: ['USDT-BTC'] },
      { type: 'trade', codes: ['BTC-YB'], is_only_realtime: true },
    ]
    expect(asked()).toEqual([prices])
    // A quiet pair says nothing for hours, so what there was is asked for.
    expect(trades).toHaveLength(reads.trades.length)
    exchange.watchBook(BTC, (book) => books.push(book))
    await until(() => asked().length > 1)
    expect(asked()[1]).toEqual([
      ...prices,
      { type: 'orderbook', codes: ['USDT-BTC.30'] },
    ])
    expect(net.sockets).toHaveLength(1)

    net.socket.says(streams.status, streams.ticker, streams.trade, streams.book)
    expect(tickers.at(-1)).toMatchObject({
      last: 48399.87,
      change24h: 0.4926854,
      volume24h: 2.05725344,
    })
    expect(trades.at(-1)).toEqual({
      id: '17986152176210000',
      price: 0.00000153,
      size: 12122.8,
      side: 'sell',
      ts: 1798615217621,
    })
    expect(books.at(-1)?.bids).toEqual([
      [48570.08, 0.003088],
      [48569.3, 0.02058669],
      [48361.87, 0.017],
      [48335.24, 0.15],
      [48331.75, 0.01042951],
    ])
    expect(books.at(-1)?.asks[0]).toEqual([48580.04, 0.003088])
  })

  it('leaves out the empty places of a thin book', async () => {
    const { net, exchange, asked } = start()
    const books: Array<Book> = []
    exchange.watchBook(BTC, (book) => books.push(book))
    await until(() => asked().length > 0)
    const [first] = streams.book.orderbook_units
    net.socket.says({
      ...streams.book,
      orderbook_units: [first, { ...first, bid_price: 0, bid_size: 0 }],
    })
    expect(books.at(-1)?.bids).toEqual([[48570.08, 0.003088]])
  })

  it('connects again when Upbit has hung up on a question', async () => {
    const { net, exchange, asked } = start()
    const states: Array<string> = []
    exchange.watchTicker(
      BTC,
      () => {},
      ({ is }) => states.push(is),
    )
    await until(() => asked().length > 0)
    net.socket.says(streams.ticker, streams.error)
    await until(() => net.sockets.length > 1)
    expect(states).toEqual(['starting', 'live', 'waiting'])
  })

  it('makes its candles of trades', async () => {
    const { net, exchange, asked } = start()
    const heard: Array<CandleNews> = []
    exchange.watchCandles(YB, '1h', (news) => heard.push(news))
    await until(() => asked().length > 0 && heard.length > 0)
    net.socket.says(streams.trade)
    await wait(5)
    expect(heard.at(-1)).toEqual({
      whole: false,
      candles: [
        expect.objectContaining({
          ts: Date.UTC(2026, 11, 30, 7),
          close: 0.00000153,
          volume: expect.closeTo(12122.8272777, 8),
        }),
      ],
    })
  })
})
