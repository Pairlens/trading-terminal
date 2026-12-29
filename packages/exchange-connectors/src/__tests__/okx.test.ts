// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** OKX's own messages, recorded on 29 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { okx } from '../exchanges/okx'
import bookFrames from './frames/okx-book.json'
import otherFrames from './frames/okx-other.json'
import reads from './frames/okx-reads.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, CandleNews, Market, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const BTC = { base: 'BTC', quote: 'USDT' }
const BTC_PERP = { ...BTC, settle: 'USDT' }
const BTC_X_PERP = { base: 'BTC', quote: 'USD', settle: 'USD' }

function start(options = {}) {
  const net = new FakeNet()
    .answer('instruments?instType=SPOT', reads.spot)
    .answer('instruments?instType=SWAP', reads.swap)
    .answer('instruments?instType=FUTURES', reads.futures)
    .answer('/market/tickers?instType=SPOT', reads.spotTickers)
    .answer('/market/tickers?instType=SWAP', reads.swapTickers)
    .answer('/market/tickers?instType=FUTURES', reads.futuresTickers)
    .answer('/public/open-interest?instType=SWAP', reads.held)
    .answer('/public/open-interest?instType=FUTURES', reads.futuresHeld)
    .answer('/public/mark-price?instType=SWAP', reads.marks)
    .answer('/public/mark-price?instType=FUTURES', reads.futuresMarks)
    .answer('/public/funding-rate?', reads.rates)
    .answer('/market/index-tickers?quoteCcy=USDT', reads.indexes)
    .answer('/market/index-tickers?quoteCcy=USD', reads.dollarIndexes)
    .answer('/public/funding-rate-history', reads.pastRates)
    .answer('/market/candles', reads.candles)
    .answer('/market/history-candles', reads.older)
  const exchange = createExchange(okx, { network: net.network, ...options })
  open = exchange
  const on = (path: string) =>
    net.sockets.find(({ url }) => url.endsWith(`/${path}`))
  const asked = (path: string) =>
    (on(path)?.sent ?? [])
      .filter((frame) => frame !== 'ping')
      .flatMap((frame) => {
        const { op, args } = JSON.parse(frame)
        return args.map(
          ({ channel, instId }: any) => `${op} ${channel}:${instId}`,
        )
      })
  return { net, exchange, on, asked }
}

const only = (channel: string): Array<any> =>
  otherFrames.flatMap(({ arg, data }: any) =>
    arg?.channel === channel ? (data ?? []) : [],
  )

describe('OKX', () => {
  it('lists its markets with what an order needs to know', async () => {
    const { exchange } = start()
    const all = await exchange.markets()
    // Left out: those settled in bitcoin itself, which count in dollars, and the
    // future that ends in January.
    expect(all.map(({ id }) => id).sort()).toEqual([
      'BTC-USDT',
      'BTC-USDT-SWAP',
      'BTC-USD_UM_XPERP-310404',
      'PEPE-USDT',
      'PEPE-USDT-SWAP',
    ])
    expect(await exchange.market(BTC)).toEqual({
      id: 'BTC-USDT',
      kind: 'spot',
      base: 'BTC',
      quote: 'USDT',
      open: true,
      price: { step: '0.1' },
      size: { step: '0.00000001', min: '0.00001', max: '9999999999' },
      contractSize: 1,
    })
    expect(await exchange.market(BTC_PERP)).toEqual({
      id: 'BTC-USDT-SWAP',
      kind: 'perp',
      base: 'BTC',
      quote: 'USDT',
      settle: 'USDT',
      open: true,
      price: { step: '0.1' },
      size: { step: '0.01', min: '0.01', max: '100000000' },
      contractSize: 0.01,
      maxLeverage: 100,
    })
    // What a European account trades. Filed as a future that ends in 2031.
    expect(await exchange.market(BTC_X_PERP)).toEqual({
      id: 'BTC-USD_UM_XPERP-310404',
      kind: 'perp',
      ...BTC_X_PERP,
      open: true,
      price: { step: '0.1' },
      size: { step: '1', min: '1', max: '100000000' },
      contractSize: 0.0001,
      maxLeverage: 50,
    })
  })

  it('asks only for the kinds somebody wants', async () => {
    const { exchange, net } = start({ kinds: ['spot'] })
    const all = await exchange.markets()
    expect(all.map(({ kind }) => kind)).toEqual(['spot', 'spot'])
    expect([...(await exchange.tickers()).keys()]).toEqual([
      'BTC-USDT',
      'PEPE-USDT',
    ])
    expect(net.asked.filter((url) => /SWAP|FUTURES/.test(url))).toEqual([])
  })

  it('has every price at once, in coins and in money', async () => {
    const { exchange } = start()
    const all = await exchange.tickers()
    const spot = all.get('BTC-USDT')!
    expect(spot.last).toBe(47801.7)
    expect(spot.change24h).toBeCloseTo((47801.7 / 48531.6 - 1) * 100, 6)
    expect(spot.worth24h).toBeCloseTo(256863547.8, 0)

    const perp = all.get('BTC-USDT-SWAP')!
    const [raw] = reads.swapTickers.data.filter(
      ({ instId }) => instId === 'BTC-USDT-SWAP',
    )
    expect(perp.volume24h).toBeCloseTo(Number(raw.volCcy24h), 1)
    expect(perp.worth24h! / perp.volume24h!).toBeCloseTo(perp.last, 1)
    expect(perp.mark).toBe(47778.6)
    expect(perp.openInterest).toBeCloseTo(34111.28, 1)

    const inDollars = all.get('BTC-USD_UM_XPERP-310404')!
    expect(inDollars.last).toBe(47965.3)
    expect(inDollars.volume24h! * inDollars.last).toBeCloseTo(
      inDollars.worth24h!,
      0,
    )
    expect(inDollars.mark).toBe(47965)
    expect(inDollars.openInterest).toBeCloseTo(1845.255, 3)
  })

  it('has what is paid next, and what was', async () => {
    const { exchange } = start()
    const all = await exchange.fundings()
    const btc = all.find(({ id }) => id === 'BTC-USDT-SWAP')!
    const raw = reads.rates.data.find(
      ({ instId }) => instId === 'BTC-USDT-SWAP',
    )!
    expect(btc).toEqual({
      id: 'BTC-USDT-SWAP',
      rate: Number(raw.fundingRate),
      everyHours: 8,
      nextAt: Number(raw.fundingTime),
      mark: 47778.6,
      index: 47803,
      ts: Number(raw.ts),
    })
    // Measured against the price in dollars, which is not the one in USDT.
    const inDollars = all.find(({ id }) => id === 'BTC-USD_UM_XPERP-310404')!
    expect(inDollars).toMatchObject({
      rate: 0.0001,
      everyHours: 8,
      mark: 47965,
      index: 47990.4,
    })
    const past = await exchange.pastFundings(BTC_PERP, 3)
    expect(past.map(({ ts }) => ts)).toEqual([
      1_798_502_400_000, 1_798_531_200_000, 1_798_560_000_000,
    ])
    expect(past[2].rate).toBe(0.0000558780909394)
  })

  it('has what was held of a future, in coins and oldest first', async () => {
    const { exchange, net } = start()
    net.answer('/open-interest-history', {
      code: '0',
      data: [
        ['1798570800000', '3158840.01', '31588.4', '1509961000'],
        ['1798567200000', '3150000', '31500', '1505000000'],
      ],
    })
    expect(await exchange.pastOpenInterest(BTC_PERP, 2)).toEqual([
      { ts: 1_798_567_200_000, openInterest: 31_500 },
      { ts: 1_798_570_800_000, openInterest: 31_588.4001 },
    ])
    expect(net.asked.at(-1)).toBe(
      'https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=BTC-USDT-SWAP&period=1H&limit=2',
    )
  })

  it('asks another address for candles from before', async () => {
    const { exchange, net } = start()
    const now = await exchange.candles(BTC, '1h', { limit: 3 })
    expect(now.map(({ ts }) => ts)).toEqual([
      1_798_563_600_000, 1_798_567_200_000, 1_798_570_800_000,
    ])
    expect(now[2]).toEqual({
      ts: 1_798_570_800_000,
      open: 47967.7,
      high: 47982.4,
      low: 47739.2,
      close: 47801.7,
      volume: 103.58443976,
    })
    const before = 1_798_500_000_000
    const older = await exchange.candles(BTC, '1h', { limit: 3, before })
    expect(older.at(-1)!.ts).toBeLessThan(before)
    expect(net.asked.at(-1)).toBe(
      'https://www.okx.com/api/v5/market/history-candles?instId=BTC-USDT&bar=1H&limit=3&after=1798500000000',
    )
  })

  it('shows the candles of a coin in spot before it knows its markets', async () => {
    const { exchange, net } = start()
    const no = () => new Response('', { status: 500 })
    net.answer('instruments?instType=SPOT', no)
    net.answer('instruments?instType=SWAP', no)
    net.answer('instruments?instType=FUTURES', no)
    expect(await exchange.candles(BTC, '1h', { limit: 3 })).not.toHaveLength(0)
    // How many coins a contract is has to be known first.
    const perp = exchange.candles(BTC_PERP, '1h', { limit: 3 })
    expect(await perp.catch(({ kind }) => kind)).toBe('network')
  })

  it('keeps the very book that OKX has', async () => {
    const [{ arg }] = bookFrames
    const thin: Market = {
      id: arg.instId,
      kind: 'perp',
      base: 'HANMI',
      quote: 'USDT',
      settle: 'USDT',
      open: true,
      price: { step: '0.01' },
      size: { step: '0.1' },
      contractSize: 1,
    }
    const { exchange, on, asked } = start({
      markets: { list: [thin], at: Date.now() },
    })
    const books: Array<Book> = []
    exchange.watchBook(thin, (book) => books.push(book))
    await until(() => asked('public').length > 0)
    expect(asked('public')).toEqual([`subscribe books:${thin.id}`])

    let compared = 0
    const byNumber = new Map<number, Book>()
    for (const { arg: from, data } of bookFrames) {
      if (from.channel !== 'books') continue
      const count = books.length
      on('public')!.says(bookFrames.find(({ data: same }) => same === data))
      expect(books).toHaveLength(count + 1)
      byNumber.set(data[0].seqId, books.at(-1)!)
    }
    // The best five of a side came apart, whole each time.
    for (const { arg: from, data } of bookFrames) {
      const ours = byNumber.get(data[0].seqId)
      if (from.channel !== 'books5' || !ours) continue
      compared++
      const five = (side: Array<Array<string>>) =>
        side.map(([price, size]) => [Number(price), Number(size)])
      expect(ours.bids.slice(0, 5)).toEqual(five(data[0].bids) as Book['bids'])
      expect(ours.asks.slice(0, 5)).toEqual(five(data[0].asks) as Book['asks'])
    }
    expect(compared).toBe(19)
  })

  it('asks for a book again that has a hole in it', async () => {
    const { exchange, on, asked } = start()
    const [first, ...rest] = bookFrames.filter(
      ({ arg }) => arg.channel === 'books',
    )
    const id = { ...(await exchange.market(BTC_PERP)), id: first.arg.instId }
    exchange.watchBook(id, () => {})
    await until(() => asked('public').length > 0)
    on('public')!.says(first, rest[1])
    await until(() => asked('public').length > 2)
    expect(asked('public').slice(1)).toEqual([
      `unsubscribe books:${id.id}`,
      `subscribe books:${id.id}`,
    ])
  })

  it('reads its trades, prices and candles', async () => {
    const { net, exchange, on, asked } = start()
    await exchange.markets()
    net.answers.clear()
    net.answer('/market/', { code: '0', data: [] })
    const trades: Array<Trade> = []
    const tickers: Array<Ticker> = []
    const candles: Array<CandleNews> = []
    exchange.watchTrades(BTC_PERP, (news) => trades.push(...news))
    exchange.watchTicker(BTC_PERP, (news) => tickers.push(news))
    exchange.watchCandles(BTC_PERP, '1m', (news) => candles.push(news))
    await until(
      () => asked('public').length === 2 && asked('business').length === 1,
    )
    on('public')!.says(...otherFrames)
    on('business')!.says(...otherFrames)

    const said = only('trades')
    expect(trades).toHaveLength(said.length)
    expect(trades[0]).toEqual({
      id: said[0].tradeId,
      price: Number(said[0].px),
      // It counts in contracts of 0.01 coins.
      size: Number(said[0].sz) / 100,
      side: said[0].side,
      ts: Number(said[0].ts),
    })
    const prices = only('tickers')
    expect(tickers.at(-1)).toMatchObject({
      last: Number(prices.at(-1).last),
      bid: Number(prices.at(-1).bidPx),
      volume24h: Number(prices.at(-1).vol24h) / 100,
    })
    await until(() => candles.length > 0)
    const last = only('candle1m').at(-1)
    expect(candles.at(-1)!.candles.at(-1)).toMatchObject({
      ts: Number(last[0]),
      close: Number(last[4]),
    })
  })

  it('says it when OKX has no such thing', async () => {
    const { net, exchange, on, asked } = start()
    net.answer('/market/candles', reads.unknown)
    const nope = { base: 'NOPE', quote: 'USDT' }
    await expect(
      exchange.candles(nope, '1h', { limit: 3 }),
    ).rejects.toMatchObject({ kind: 'unlisted' })

    const states: Array<string> = []
    const [btc] = await exchange.markets()
    exchange.watchTrades(
      { ...btc, id: 'NOPE-USDT' },
      () => {},
      ({ is }) => states.push(is),
    )
    await until(() => asked('public').length > 0)
    on('public')!.says(...otherFrames)
    expect(states.at(-1)).toBe('refused')
  })

  it('has a demo of its own, with a mark on every request', async () => {
    const { net, exchange, on, asked } = start({ paper: true })
    await exchange.markets()
    exchange.watchTicker(BTC, () => {})
    await until(() => asked('public').length > 0)
    expect(on('public')!.url).toBe('wss://wspap.okx.com/ws/v5/public')
    expect(net.sent.map(({ headers }) => headers)).toEqual(
      net.sent.map(() => ({ 'x-simulated-trading': '1' })),
    )
  })

  it('has the same prices for everybody, from where a page may read them', async () => {
    for (const region of ['ES', 'US', 'AR']) {
      const { net, exchange } = start({ region })
      await exchange.markets()
      expect(net.asked.map((url) => new URL(url).host)).toEqual([
        'www.okx.com',
        'www.okx.com',
        'www.okx.com',
      ])
      exchange.close()
    }
  })
})
