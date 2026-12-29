// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of ByBit and ByBit Futures, recorded on 29 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { bybit } from '../exchanges/bybit'
import { bybitFutures } from '../exchanges/bybit-futures'
import books from './frames/bybit-book.json'
import futures from './frames/bybit-futures-reads.json'
import reads from './frames/bybit-reads.json'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange, ExchangeOptions } from '../core/exchange'
import type { ExchangeFile } from '../format'
import type { Book, CandleNews, Market, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const BTC = { base: 'BTC', quote: 'USDT' }
const BTC_PERP = { ...BTC, settle: 'USDT' }

const btc = (kind: Market['kind']): Market => ({
  id: 'BTCUSDT',
  kind,
  ...(kind === 'perp' ? BTC_PERP : BTC),
  open: true,
  price: { step: '0.1' },
  size: { step: '0.000001' },
  contractSize: 1,
})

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
      .filter(({ op }) => op !== 'ping')
  return { net, exchange, asked }
}

const spot = (options?: ExchangeOptions) =>
  start(
    bybit,
    new FakeNet()
      .answer('/instruments-info?category=spot', reads.markets)
      .answer('/tickers?category=spot', reads.tickers),
    options,
  )

const perps = (options?: ExchangeOptions) =>
  start(
    bybitFutures,
    new FakeNet()
      .answer('status=PreLaunch', futures.waiting)
      .answer('/instruments-info?category=linear', futures.markets)
      .answer('/tickers?category=linear&symbol=', futures.ticker)
      .answer('/tickers?category=linear', futures.tickers)
      .answer('/kline', futures.candles)
      .answer('/recent-trade', futures.trades)
      .answer('/funding/history', futures.rates)
      .answer('/open-interest', futures.held),
    options,
  )

describe('ByBit', () => {
  it('lists its pairs, with what an order needs to know', async () => {
    const { net, exchange } = spot()
    const all = await exchange.markets()
    expect(all).toHaveLength(2)
    expect(all[0]).toEqual({
      id: 'ETHBTC',
      kind: 'spot',
      base: 'ETH',
      quote: 'BTC',
      open: true,
      price: { step: '0.00001' },
      size: {
        step: '0.00001',
        min: '0.00001',
        max: '120',
        minWorth: '0.000065',
      },
      contractSize: 1,
    })
    expect(net.asked).toEqual([
      'https://api.bybit.com/v5/market/instruments-info?category=spot',
    ])
  })

  it('has every price at once', async () => {
    const { exchange } = spot()
    expect((await exchange.tickers()).get('XLMBTC')).toEqual({
      last: 0.000002286,
      bid: 0.000002276,
      ask: 0.000002284,
      high24h: 0.00000229,
      low24h: 0.000002254,
      volume24h: 21678.9,
      worth24h: 0.0495742299,
      change24h: 0.57,
      mark: null,
      index: null,
      funding: null,
      openInterest: null,
      ts: reads.tickers.time,
    })
  })

  it('hears of trades, prices and candles, and asks for each by itself', async () => {
    const { net, exchange, asked } = spot({
      markets: keptList(bybit, [btc('spot')]),
    })
    const trades: Array<Trade> = []
    const tickers: Array<Ticker> = []
    const candles: Array<CandleNews> = []
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchCandles(BTC, '1m', (news) => candles.push(news))
    await until(() => asked().length === 4)
    expect(net.sockets.map(({ url }) => url)).toEqual([
      'wss://stream.bybit.com/v5/public/spot',
    ])
    expect(asked()).toEqual(
      [
        'publicTrade.BTCUSDT',
        'tickers.BTCUSDT',
        'orderbook.1.BTCUSDT',
        'kline.1.BTCUSDT',
      ].map((name) => ({ req_id: name, op: 'subscribe', args: [name] })),
    )
    net.socket.says(...reads.frames)
    expect(trades).toEqual([
      {
        id: '2290000001324949208',
        price: 48115.9,
        size: 0.041566,
        side: 'buy',
        ts: 1_798_582_328_172,
      },
      expect.objectContaining({ id: '2290000001324949209', size: 0.000104 }),
    ])
    // The price from one stream, the best bid and ask from another.
    expect(tickers.at(-1)).toMatchObject({
      last: 48116.9,
      change24h: -1.29,
      bid: 48115.8,
      ask: 48115.9,
    })
    expect(candles.at(-1)!.candles).toEqual([
      {
        ts: 1_798_582_260_000,
        open: 48128.5,
        high: 48141.7,
        low: 48115.3,
        close: 48116.9,
        volume: 5.890967,
      },
    ])
  })

  it('goes on with the others when one market does not exist', async () => {
    const { net, exchange, asked } = spot({
      markets: keptList(bybit, [
        btc('spot'),
        { ...btc('spot'), id: 'NOPEUSDT', base: 'NOPE' },
      ]),
    })
    const states: Array<string> = []
    const note =
      (name: string) =>
      ({ is }: { is: string }) =>
        states.push(`${name} ${is}`)
    exchange.watchTicker(BTC, () => {}, note('BTC'))
    exchange.watchTrades({ ...BTC, base: 'NOPE' }, () => {}, note('NOPE'))
    await until(() => asked().length === 3)
    net.socket.says(
      {
        success: false,
        ret_msg: 'Invalid symbol :[publicTrade.NOPEUSDT]',
        req_id: 'publicTrade.NOPEUSDT',
        op: 'subscribe',
      },
      {
        success: false,
        ret_msg: 'error:already subscribed,topic:tickers.BTCUSDT',
        req_id: 'tickers.BTCUSDT',
        op: 'subscribe',
      },
      ...reads.frames.slice(0, 1),
    )
    expect(states).toEqual([
      'BTC starting',
      'NOPE starting',
      'NOPE refused',
      'BTC live',
    ])
  })

  it('knows both of the ways its ping is answered', () => {
    const { read, ping } = bybit.sockets.prices
    expect(ping!.frame()).toBe('{"op":"ping"}')
    for (const answer of [
      { success: true, ret_msg: 'pong', op: 'ping' },
      { op: 'pong', args: ['1798584010032'] },
    ]) {
      expect(read(answer, null as never)).toEqual(['pong'])
    }
  })

  it('is another company in Europe, and one test network for all', async () => {
    const urls = [
      [{ region: 'ES' }, 'api.bybit.eu', 'stream.bybit.eu'],
      [{ region: 'NO' }, 'api.bybit.eu', 'stream.bybit.eu'],
      [{ region: 'CH' }, 'api.bybit.com', 'stream.bybit.com'],
      [{ region: 'AR' }, 'api.bybit.com', 'stream.bybit.com'],
      [{}, 'api.bybit.com', 'stream.bybit.com'],
      [
        { region: 'ES', paper: true },
        'api-testnet.bybit.com',
        'stream-testnet.bybit.com',
      ],
    ] as const
    for (const [options, rest, stream] of urls) {
      const { net, exchange, asked } = spot(options)
      await exchange.markets()
      exchange.watchTicker({ base: 'ETH', quote: 'BTC' }, () => {})
      await until(() => asked().length > 0)
      expect(new URL(net.asked[0]).host).toBe(rest)
      expect(new URL(net.socket.url).host).toBe(stream)
      exchange.close()
    }
  })

  it('says what kind of no it was', async () => {
    const no = (retCode: number, retMsg: string) => ({
      retCode,
      retMsg,
      result: {},
      time: 1,
    })
    const cases: Array<[unknown, string]> = [
      [reads.unknown, 'unlisted'],
      [reads.badSymbol, 'unlisted'],
      [no(10003, 'API key is invalid.'), 'key'],
      [no(10006, 'Too many visits.'), 'busy'],
      [no(10016, 'Internal server error.'), 'network'],
      [no(10009, 'IP has been banned.'), 'region'],
    ]
    for (const [answer, kind] of cases) {
      const { net, exchange } = spot({
        markets: keptList(bybit, [btc('spot')]),
      })
      net.answer('/kline', answer)
      await expect(
        exchange.candles(BTC, '1h', { limit: 3 }),
      ).rejects.toMatchObject({ kind })
      exchange.close()
    }
  })

  it('tells a country it does not serve from asking too much', async () => {
    const door = (words: string) => () => new Response(words, { status: 403 })
    const blocked =
      'The Amazon CloudFront distribution is configured to block access from your country.'
    for (const [words, kind] of [
      [blocked, 'region'],
      ['access too frequent', 'busy'],
    ]) {
      const { net, exchange } = spot()
      net.answers.clear()
      net.answer('/instruments-info', door(words))
      await expect(exchange.markets()).rejects.toMatchObject({ kind })
      exchange.close()
    }
  })
})

describe('ByBit Futures', () => {
  it('lists what has no end, and what trades before it is listed', async () => {
    const { net, exchange } = perps()
    const all = await exchange.markets()
    expect(
      all.map(({ id, base, settle, open: isOpen }) => [
        id,
        base,
        settle,
        isOpen,
      ]),
    ).toEqual([
      ['BTCUSDT', 'BTC', 'USDT', true],
      ['1000PEPEUSDT', '1000PEPE', 'USDT', true],
      ['BTCPERP', 'BTC', 'USDC', true],
      ['OPENAIUSDT', 'OPENAI', 'USDT', true],
    ])
    expect(await exchange.market(BTC_PERP)).toEqual({
      id: 'BTCUSDT',
      kind: 'perp',
      base: 'BTC',
      quote: 'USDT',
      settle: 'USDT',
      open: true,
      price: { step: '0.1' },
      size: { step: '0.001', min: '0.001', max: '1500', minWorth: '5' },
      contractSize: 1,
      maxLeverage: 150,
    })
    expect(net.asked).toEqual(
      ['', '&status=PreLaunch'].map(
        (more) =>
          `https://api.bybit.com/v5/market/instruments-info?category=linear${more}&limit=1000`,
      ),
    )
  })

  it('is not open while there is only an auction', async () => {
    const { net, exchange } = perps()
    const [raw] = futures.waiting.result.list
    net.answer('status=PreLaunch', {
      ...futures.waiting,
      result: {
        list: [{ ...raw, preListingInfo: { curAuctionPhase: 'CallAuction' } }],
        nextPageCursor: '',
      },
    })
    const all = await exchange.markets()
    expect(all.at(-1)).toMatchObject({ id: 'OPENAIUSDT', open: false })
  })

  it('has the same prices for everybody', async () => {
    const { net, exchange } = perps({ region: 'ES' })
    await exchange.tickers()
    expect(new URL(net.asked[0]).host).toBe('api.bybit.com')
  })

  it('has every price, with what is held counted once', async () => {
    const { exchange } = perps()
    const said = futures.tickers.result.list.find(
      ({ symbol }) => symbol === 'BTCUSDT',
    )!
    expect((await exchange.tickers()).get('BTCUSDT')).toMatchObject({
      last: Number(said.lastPrice),
      bid: Number(said.bid1Price),
      ask: Number(said.ask1Price),
      mark: Number(said.markPrice),
      index: Number(said.indexPrice),
      funding: Number(said.fundingRate),
      openInterest: Number(said.singleOpenInterest),
    })
    expect(Number(said.openInterest)).toBeCloseTo(
      2 * Number(said.singleOpenInterest),
      1,
    )
  })

  it('has what is paid next, and what was', async () => {
    const { net, exchange } = perps()
    const all = await exchange.fundings()
    // One that ends pays nothing.
    expect(all.map(({ id }) => id).sort()).toEqual(['BTCPERP', 'BTCUSDT'])
    expect(all.find(({ id }) => id === 'BTCUSDT')).toMatchObject({
      everyHours: 8,
      nextAt: 1_798_588_800_000,
    })
    expect(await exchange.pastFundings(BTC_PERP, 3)).toEqual([
      { ts: 1_798_502_400_000, rate: 0.00001421 },
      { ts: 1_798_531_200_000, rate: 0.00001765 },
      { ts: 1_798_560_000_000, rate: 0.00000632 },
    ])
    expect(await exchange.pastOpenInterest(BTC_PERP, 3)).toEqual([
      { openInterest: 32702.385, ts: 1_798_574_400_000 },
      { openInterest: 32778.018, ts: 1_798_578_000_000 },
      { openInterest: 32811.157, ts: 1_798_581_600_000 },
    ])
    expect(net.asked.at(-1)).toEndWith('&intervalTime=1h&limit=3')
  })

  it('has candles from before, and the last trades', async () => {
    const { net, exchange } = perps()
    const before = 1_798_585_200_000
    const all = await exchange.candles(BTC_PERP, '1h', { limit: 3, before })
    expect(all.at(-1)).toEqual({
      ts: 1_798_581_600_000,
      open: 48110.4,
      high: 48209.9,
      low: 48033.2,
      close: 48144.6,
      volume: 859.287,
    })
    expect(all[0].ts).toBeLessThan(all[1].ts)
    expect(net.asked.at(-1)).toBe(
      `https://api.bybit.com/v5/market/kline?category=linear&symbol=BTCUSDT&interval=60&limit=3&end=${before - 1}`,
    )
    const trades = await exchange.trades(BTC_PERP)
    expect(trades.map(({ side, price }) => [side, price])).toContainEqual([
      'sell',
      48144.3,
    ])
  })

  it('keeps what a message about a price leaves out', async () => {
    const { net, exchange, asked } = perps()
    const tickers: Array<Ticker> = []
    exchange.watchTicker(BTC_PERP, (news) => tickers.push(news))
    await until(() => asked().length > 0)
    expect(asked().map(({ args }) => args)).toEqual([['tickers.BTCUSDT']])
    const [whole, change] = futures.frames
    net.socket.says(whole)
    expect(tickers.at(-1)).toMatchObject({
      last: 48091.7,
      mark: 48092.68,
      openInterest: 32753.907,
      change24h: -1.2334,
    })
    expect(change).toMatchObject({ type: 'delta' })
    net.socket.says({
      ...change,
      data: { symbol: 'BTCUSDT', markPrice: '48093.00' },
    })
    expect(tickers.at(-1)).toMatchObject({ last: 48091.7, mark: 48093 })
  })
})

describe.each([
  ['spot', bybit, 'spot'],
  ['futures', bybitFutures, 'perp'],
] as const)('a book of %s', (name, file, kind) => {
  const { frames, best } = books[name]

  it('has the best prices that ByBit tells on another stream', async () => {
    const net = new FakeNet()
    const { exchange, asked } = start(file, net, {
      markets: keptList(file, [btc(kind)]),
    })
    let told: Book | null = null
    exchange.watchBook(btc(kind), (book) => (told = book))
    await until(() => asked().length > 0)
    let checked = 0
    for (const [at, frame] of frames.entries()) {
      net.socket.says(frame)
      const wanted = best.find(({ after }) => after === at)
      if (!wanted) continue
      // Not the size of them, which can change in between.
      expect(told!.bids[0][0]).toBe(Number(wanted.b[0][0]))
      expect(told!.asks[0][0]).toBe(Number(wanted.a[0][0]))
      checked++
    }
    expect(checked).toBe(best.length)
    expect(told!.bids).toHaveLength(200)
    // Nobody had to be asked for the whole of it.
    expect(net.asked).toEqual([])
  })

  it('is asked for again after a gap', async () => {
    const net = new FakeNet()
    const { exchange, asked } = start(file, net, {
      markets: keptList(file, [btc(kind)]),
    })
    exchange.watchBook(btc(kind), () => {})
    await until(() => asked().length > 0)
    net.socket.says(frames[0], frames[1], frames[3])
    await until(() => asked().length > 1)
    expect(asked().at(-1)).toMatchObject({ args: ['orderbook.200.BTCUSDT'] })
  })
})
