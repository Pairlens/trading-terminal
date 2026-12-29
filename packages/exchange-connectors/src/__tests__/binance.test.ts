// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Binance and Binance Futures, recorded on 29 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { binance } from '../exchanges/binance'
import { binanceFutures } from '../exchanges/binance-futures'
import books from './frames/binance-book.json'
import futures from './frames/binance-futures-reads.json'
import reads from './frames/binance-reads.json'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange, ExchangeOptions } from '../core/exchange'
import type { ExchangeFile } from '../format'
import type { Book, CandleNews, Market, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const BTC = { base: 'BTC', quote: 'USDT' }
const BTC_PERP = { ...BTC, settle: 'USDT' }

function start(
  file: ExchangeFile,
  net: FakeNet,
  options: ExchangeOptions = {},
) {
  const exchange = createExchange(file, { network: net.network, ...options })
  open = exchange
  /** The streams somebody asked for, by a part of the address. */
  const asked = (part: string) =>
    net.sockets
      .filter(({ url }) => url.includes(part))
      .flatMap(({ sent }) => sent.map((frame) => JSON.parse(frame)))
      .filter(({ method }) => method !== 'GET_PROPERTY')
      .flatMap(({ method, params }) =>
        params.map((name: string) => `${method} ${name}`),
      )
  const on = (part: string) =>
    net.sockets.find(({ url }) => url.includes(part))!
  return { net, exchange, asked, on }
}

const spot = (options?: ExchangeOptions) =>
  start(
    binance,
    new FakeNet()
      .answer(
        'exchangeInfo?permissions=SPOT&showPermissionSets=false&symbolStatus=TRADING',
        reads.markets,
      )
      .answer('symbolStatus=HALT', reads.halted)
      .answer('/ticker/24hr?symbol=', reads.ticker)
      .answer('/ticker/24hr?symbolStatus', reads.tickers)
      .answer('endTime', reads.older)
      .answer('/klines', reads.candles)
      .answer('/aggTrades', reads.trades),
    options,
  )

const perps = (options?: ExchangeOptions) =>
  start(
    binanceFutures,
    new FakeNet()
      .answer('/exchangeInfo', futures.markets)
      .answer('/ticker/24hr?symbol=', futures.ticker)
      .answer('/ticker/24hr', futures.tickers)
      .answer('/premiumIndex', futures.marks)
      .answer('/fundingInfo', futures.rules)
      .answer('/fundingRate', futures.pastRates)
      .answer('/openInterest?', futures.held)
      .answer('/klines', futures.candles)
      .answer('/aggTrades', futures.trades),
    options,
  )

const only = (frames: Array<any>, event: string): Array<any> =>
  frames.flatMap(({ data }) => (data?.e === event ? [data] : []))

describe('Binance', () => {
  it('lists what is open or halted, with what an order needs to know', async () => {
    const { net, exchange } = spot()
    const all = await exchange.markets()
    expect(all.map(({ id }) => id)).toEqual([
      'BTCUSDT',
      'PEPEUSDT',
      '币安人生USDT',
    ])
    expect(all[0]).toEqual({
      id: 'BTCUSDT',
      kind: 'spot',
      base: 'BTC',
      quote: 'USDT',
      open: true,
      price: { step: '0.01' },
      size: { step: '0.00001', min: '0.00001', max: '9000', minWorth: '5' },
      contractSize: 1,
    })
    expect(all[1].price).toEqual({ step: '0.00000001' })
    // Without the parameters it is 18 MB of markets that closed years ago.
    expect(net.asked).toHaveLength(2)
    for (const url of net.asked) expect(url).toContain('symbolStatus=')
  })

  it('has every price at once, and one', async () => {
    const { exchange } = spot()
    const btc = (await exchange.tickers()).get('BTCUSDT')
    expect(btc).toEqual({
      last: 47938.39,
      bid: 47938.38,
      ask: 47938.39,
      high24h: 49299.99,
      low24h: 47735.6,
      volume24h: 19610.77596,
      worth24h: 952842884.9370306,
      change24h: -1.5,
      mark: null,
      index: null,
      funding: null,
      openInterest: null,
      ts: 1_798_577_985_005,
    })
    expect((await exchange.ticker(BTC)).last).toBe(
      Number(reads.ticker.lastPrice),
    )
  })

  it('writes a name of a coin that is not in our letters', async () => {
    const { net, exchange } = spot()
    await exchange.ticker({ base: '币安人生', quote: 'USDT' })
    expect(net.asked.at(-1)).toEndWith(
      `symbol=${encodeURIComponent('币安人生USDT')}`,
    )
  })

  it('has candles, and those from before', async () => {
    const { net, exchange } = spot()
    const now = await exchange.candles(BTC, '1h', { limit: 3 })
    expect(now.at(-1)).toEqual({
      ts: 1_798_574_400_000,
      open: 47849.37,
      high: 48000,
      low: 47830.15,
      close: 47938.39,
      volume: 929.64844,
    })
    // A chart does not wait for the list of markets.
    expect(net.asked).toEqual([
      'https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=3',
    ])
    const before = 1_798_502_400_000
    const older = await exchange.candles(BTC, '1h', { limit: 3, before })
    expect(older.at(-1)!.ts).toBeLessThan(before)
    expect(net.asked.at(-1)).toEndWith(`&limit=3&endTime=${before - 1}`)
  })

  it('hears of trades, prices and candles on one connection', async () => {
    const { net, exchange, asked } = spot()
    const trades: Array<Trade> = []
    const tickers: Array<Ticker> = []
    const candles: Array<CandleNews> = []
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchCandles(BTC, '1h', (news) => candles.push(news))
    await until(() => asked('stream').length === 3)
    expect(net.sockets.map(({ url }) => url)).toEqual([
      'wss://stream.binance.com/stream',
    ])
    // In one frame, because it hangs up on whoever sends many.
    const [{ sent }] = net.sockets
    expect(sent.map((frame) => JSON.parse(frame))).toEqual([
      {
        method: 'SUBSCRIBE',
        params: ['btcusdt@aggTrade', 'btcusdt@ticker', 'btcusdt@kline_1h'],
        id: 1,
      },
    ])
    await until(() => trades.length > 0 && candles.length > 0)
    trades.length = 0
    net.socket.says(...reads.frames)

    const said = only(reads.frames, 'aggTrade')
    expect(trades).toHaveLength(said.length)
    expect(trades[0]).toEqual({
      id: '4186160808',
      price: 47938.38,
      size: 0.00342,
      // The one who bought had been waiting.
      side: 'sell',
      ts: 1_798_577_987_649,
    })
    expect(tickers.at(-1)).toMatchObject({
      last: 47938.38,
      bid: 47938.38,
      ask: 47938.39,
      change24h: -1.485,
      ts: 1_798_577_989_014,
    })
    expect(candles.at(-1)!.candles.at(-1)).toMatchObject({
      ts: 1_798_574_400_000,
      volume: 929.6557,
    })
  })

  it('knows an answer to its ping, and leaves before a restart', async () => {
    const seen: Array<number> = []
    const { net, exchange, asked } = spot({
      onLatency: (ms) => seen.push(ms),
    })
    exchange.watchTicker(BTC, () => {})
    await until(() => asked('stream').length > 0)
    const [socket] = net.sockets
    const { ping } = binance.sockets.prices
    expect(JSON.parse(ping!.frame())).toEqual({
      method: 'GET_PROPERTY',
      params: ['combined'],
      id: 2,
    })
    socket.says({ result: true, id: 2 })
    socket.says({ e: 'serverShutdown', E: 1 })
    await until(() => net.sockets.length > 1)
    expect(socket.closed).toBe(true)
  })

  it('is another exchange for somebody in the US, but not on paper', async () => {
    const { net, exchange, asked } = spot({ region: 'US' })
    await exchange.markets()
    exchange.watchTicker(BTC, () => {})
    await until(() => asked('stream').length > 0)
    expect(net.asked[0]).toStartWith('https://api.binance.us/')
    expect(net.socket.url).toBe('wss://stream.binance.us/stream')
    exchange.close()

    const paper = spot({ region: 'US', paper: true })
    await paper.exchange.markets()
    expect(paper.net.asked[0]).toStartWith('https://testnet.binance.vision/')
  })

  it('says it when it has no such market', async () => {
    const { net, exchange } = spot()
    net.answers.clear()
    net.answer('/klines', () => Response.json(reads.unknown, { status: 400 }))
    await expect(
      exchange.candles({ base: 'NOPE', quote: 'USDT' }, '1h', { limit: 3 }),
    ).rejects.toMatchObject({ kind: 'unlisted', said: 'Invalid symbol.' })
  })
})

describe('Binance Futures', () => {
  it('lists what has no end, shares and metals too', async () => {
    const { exchange } = perps()
    const all = await exchange.markets()
    expect(all.map(({ id, open: isOpen }) => [id, isOpen])).toEqual([
      ['BTCUSDT', true],
      ['EOSUSDT', false],
      ['1000PEPEUSDT', true],
      ['ETHUSDC', true],
      ['XAUUSDT', true],
    ])
    expect(await exchange.market(BTC_PERP)).toEqual({
      id: 'BTCUSDT',
      kind: 'perp',
      base: 'BTC',
      quote: 'USDT',
      settle: 'USDT',
      open: true,
      price: { step: '0.1' },
      size: { step: '0.0001', min: '0.0001', max: '1000', minWorth: '50' },
      contractSize: 1,
    })
    const pepe = { base: '1000PEPE', quote: 'USDT', settle: 'USDT' }
    expect((await exchange.market(pepe)).contractSize).toBe(1)
  })

  it('has every price with what the index is, and no best prices', async () => {
    const { exchange } = perps()
    const btc = (await exchange.tickers()).get('BTCUSDT')!
    const mark = futures.marks.find(({ symbol }) => symbol === 'BTCUSDT')!
    expect(btc).toMatchObject({
      last: 47922.1,
      bid: null,
      ask: null,
      change24h: -1.418,
      mark: Number(mark.markPrice),
      index: Number(mark.indexPrice),
      funding: Number(mark.lastFundingRate),
      openInterest: null,
    })
  })

  it('says what is held of one contract at a time', async () => {
    const { net, exchange } = perps()
    expect(await exchange.openInterest(BTC_PERP)).toEqual({
      openInterest: Number(futures.held.openInterest),
      ts: futures.held.time,
    })
    net.answer('/openInterestHist', [
      { symbol: 'BTCUSDT', sumOpenInterest: '102.5', timestamp: 2 },
      { symbol: 'BTCUSDT', sumOpenInterest: '101', timestamp: 1 },
    ])
    expect(await exchange.pastOpenInterest(BTC_PERP, 2)).toEqual([
      { openInterest: 101, ts: 1 },
      { openInterest: 102.5, ts: 2 },
    ])
    expect(net.asked.at(-1)).toBe(
      'https://fapi.binance.com/futures/data/openInterestHist?symbol=BTCUSDT&period=1h&limit=2',
    )
  })

  it('has what is paid next, and what was', async () => {
    const { exchange } = perps()
    const all = await exchange.fundings()
    const pepe = futures.marks.find(({ symbol }) => symbol === '1000PEPEUSDT')!
    expect(all.find(({ id }) => id === '1000PEPEUSDT')).toEqual({
      id: '1000PEPEUSDT',
      rate: Number(pepe.lastFundingRate),
      everyHours: 8,
      nextAt: pepe.nextFundingTime,
      mark: Number(pepe.markPrice),
      index: Number(pepe.indexPrice),
      ts: pepe.time,
    })
    // One that has an end pays nothing.
    expect(all.find(({ id }) => id.includes('_'))).toBeUndefined()
    const past = await exchange.pastFundings(BTC_PERP, 3)
    expect(past).toEqual([
      { ts: 1_798_502_400_000, rate: 0.00006914 },
      { ts: 1_798_531_200_000, rate: 0.0001 },
      { ts: 1_798_560_000_000, rate: 0.0001 },
    ])
  })

  it('asks each stream at the address that has it', async () => {
    const { net, exchange, asked, on } = perps()
    const trades: Array<Trade> = []
    const tickers: Array<Ticker> = []
    net.answer('/depth', books.futures.whole)
    exchange.watchTrades(BTC_PERP, (news) => trades.push(...news))
    exchange.watchTicker(BTC_PERP, (news) => tickers.push(news))
    exchange.watchBook(BTC_PERP, () => {})
    await until(
      () => asked('/market').length === 2 && asked('/public').length > 0,
    )
    expect(net.sockets.map(({ url }) => url).sort()).toEqual([
      'wss://fstream.binance.com/market/stream',
      'wss://fstream.binance.com/public/stream',
    ])
    expect(asked('/public')).toEqual(['SUBSCRIBE btcusdt@depth@100ms'])
    await until(() => trades.length > 0)
    trades.length = 0
    on('/market').says(...futures.frames)
    expect(trades.map(({ id, side }) => [id, side])).toEqual([
      ['3659584092', 'sell'],
      ['3659584093', 'sell'],
    ])
    expect(tickers.at(-1)).toMatchObject({ last: 47936.9, bid: null })
  })
})

describe.each([
  ['spot', binance, 'spot'],
  ['futures', binanceFutures, 'perp'],
] as const)('a book of %s', (name, file, kind) => {
  const { frames, whole, end } = books[name]
  const changes = frames.filter((frame) => 'stream' in frame)
  const id = (changes[0] as { data: { s: string } }).data.s
  const market: Market = {
    id,
    kind,
    base: id.slice(0, -4),
    quote: id.slice(-4),
    open: true,
    price: { step: '0.01' },
    size: { step: '0.01' },
    contractSize: 1,
  }
  const read = (side: Array<Array<string>>) =>
    side.map(([price, size]) => [Number(price), Number(size)])

  // The whole book came in after some of the changes, wherever that was.
  it.each([1, 3, changes.length])(
    'is the very one that Binance has, asked for after %i changes',
    async (early) => {
      const net = new FakeNet().answer('limit=100&', whole)
      let give: (answer: unknown) => void = () => {}
      net
        .answer('limit=1000', () => new Promise((done) => (give = done)))
        .answer('limit=100', whole)
      const { exchange, asked } = start(file, net, {
        markets: keptList(file, [market]),
      })
      const told: Array<Book> = []
      exchange.watchBook(market, (book) => told.push(book))
      await until(() => asked('stream').length > 0)
      net.socket.says(...changes.slice(0, early))
      await until(() => net.asked.some((url) => url.endsWith('limit=1000')))
      give(whole)
      const count = told.length
      await until(() => told.length > count)
      net.socket.says(...changes.slice(early))
      expect(told.at(-1)).toMatchObject({
        bids: read(end.bids),
        asks: read(end.asks),
      })
      expect(net.asked.filter((url) => url.includes('1000'))).toHaveLength(1)
    },
  )
})
