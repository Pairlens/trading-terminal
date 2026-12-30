// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Kalshi, recorded on 30 December 2026. */
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test'
import { createExchange } from '../core/exchange'
import { kalshi } from '../exchanges/kalshi'
import reads from './frames/kalshi-reads.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, CandleNews, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => {
  open?.close()
  setSystemTime()
})

const HOST = 'https://external-api-read.kalshi.com/trade-api/v2'
const SEARCH = 'https://api.elections.kalshi.com/v1/search/series'
/** Whether the Fed's rate is above 4.5% at the end of 2027. */
const [FED] = reads.markets.markets
const YES = { outcome: FED.ticker }
const NO = { outcome: `${FED.ticker}-NO` }
/** Bitcoin in a quarter of an hour, with three steps for its price. */
const [UP] = reads.updown.events[0].markets
/** One the Fed has answered long ago. */
const [OLD] = reads.old.markets

const missing = () =>
  new Response(JSON.stringify(reads.unknown), { status: 404 })
const RECORDED = Date.parse('2026-12-30T01:30:00Z')

function start({ at = RECORDED, isWebPage = false } = {}) {
  setSystemTime(at)
  const net = new FakeNet()
    .answer(`/historical/markets/${OLD.ticker}/candles`, reads.oldCandles)
    .answer(`/historical/markets/${OLD.ticker}`, { market: OLD })
    .answer('/historical/trades', reads.oldTrades)
    .answer('/historical/markets?', reads.old)
    .answer(`/markets/${FED.ticker}/orderbook`, reads.book)
    .answer(`/markets/${FED.ticker}`, { market: FED })
    .answer(`/markets/${UP.ticker}`, { market: UP })
    .answer('/markets/trades', reads.trades)
    .answer('/markets/candlesticks', reads.candles)
    .answer('/markets?', reads.markets)
    .answer('/markets/', missing)
    .answer(`/events/${reads.event.event.event_ticker}`, reads.event)
    .answer(`/events/${reads.oldEvent.event.event_ticker}`, reads.oldEvent)
    .answer('/events?', reads.updown)
    .answer('/events/', missing)
    .answer('query=', reads.search)
    .answer('category=Crypto', () => new Response('', { status: 500 }))
    .answer('category=', reads.category)
  const exchange = createExchange(kalshi, {
    network: { ...net.network, isWebPage },
  })
  open = exchange
  return { net, exchange }
}

describe('Kalshi', () => {
  it('has a market for each answer to a question', async () => {
    const { net, exchange } = start()
    const yes = await exchange.market(YES)
    expect(yes).toEqual({
      id: FED.ticker,
      kind: 'outcome',
      base: FED.ticker,
      quote: 'USD',
      open: true,
      price: { step: '0.01', below: '1' },
      size: { step: '0.01' },
      contractSize: 1,
      outcome: {
        label: 'Yes',
        question: FED.title,
        event: FED.event_ticker,
        endsAt: Date.parse(FED.close_time),
        paid: null,
      },
      own: {
        ticker: FED.ticker,
        side: 'yes',
        opensAt: Date.parse(FED.open_time),
      },
    })
    expect(await exchange.market(NO)).toMatchObject({
      id: NO.outcome,
      outcome: { label: 'No', question: FED.title },
      own: { ticker: FED.ticker, side: 'no' },
    })
    // One answer has both of them in it.
    expect(net.asked).toEqual([`${HOST}/markets/${FED.ticker}`])
  })

  it('turns the steps of a price around for a No', async () => {
    const { exchange } = start()
    const question = { ...UP, price_ranges: UP.price_ranges.slice(0, 2) }
    const yes = await exchange.market({ outcome: UP.ticker })
    expect(yes.price).toEqual({
      below: '1',
      ladder: [
        { from: '0.9', step: '0.001' },
        { from: '0.1', step: '0.01' },
        { from: '0', step: '0.001' },
      ],
    })
    // The question alone would be the same every quarter of an hour.
    expect(yes.outcome?.question).toBe(
      'BTC price up in next 15 mins? · Target Price: $48,539.68',
    )
    const lopsided = start()
    lopsided.net.answer(`/markets/${UP.ticker}`, { market: question })
    const no = await lopsided.exchange.market({ outcome: `${UP.ticker}-NO` })
    expect(no.price.ladder).toEqual([
      { from: '0.9', step: '0.001' },
      { from: '0.1', step: '0.01' },
    ])
  })

  it('finds a question whose own name ends like a No', async () => {
    const { net, exchange } = start()
    const saints = { ...FED, ticker: 'KXSB-27-NO' }
    net.answers = new Map([
      ['/markets/KXSB-27-NO', [{ market: saints }]],
      ...net.answers,
    ])
    const yes = await exchange.market({ outcome: 'KXSB-27-NO' })
    expect(yes).toMatchObject({ outcome: { label: 'Yes' } })
    expect(net.asked).toEqual([
      `${HOST}/markets/KXSB-27`,
      `${HOST}/markets/KXSB-27-NO`,
    ])
    const no = await exchange.market({ outcome: 'KXSB-27-NO-NO' })
    expect(no).toMatchObject({ outcome: { label: 'No' } })
    expect(net.asked).toHaveLength(2)
  })

  it('looks in the archive for what is long over', async () => {
    const { net, exchange } = start()
    const no = await exchange.market({ outcome: `${OLD.ticker}-NO` })
    expect(no).toMatchObject({
      open: false,
      outcome: { label: 'No', paid: 1 },
      own: { isOld: true },
    })
    const [first, second, third] = net.asked
    expect([first, second]).toEqual([
      `${HOST}/markets/${OLD.ticker}`,
      `${HOST}/markets/${OLD.ticker}-NO`,
    ])
    expect(third).toBe(
      `${HOST}/historical/markets?limit=1000&tickers=${OLD.ticker},${OLD.ticker}-NO`,
    )
    const trades = await exchange.trades({ outcome: OLD.ticker })
    expect(trades).toHaveLength(2)
    const candles = await exchange.candles(
      { outcome: `${OLD.ticker}-NO` },
      '1h',
      {
        limit: 3,
      },
    )
    const [, , last] = reads.oldCandles.candlesticks
    expect(candles.at(-1)).toEqual({
      ts: last.end_period_ts * 1_000 - 3_600_000,
      open: 0.99,
      high: 0.99,
      low: 0.99,
      close: 0.99,
      volume: Number(last.volume),
    })
    // Its last hour began while it was still open, not when somebody looks.
    const asked = new URL(net.asked.at(-1)!)
    expect(asked.pathname).toEndWith(
      `/historical/markets/${OLD.ticker}/candlesticks`,
    )
    expect(Number(asked.searchParams.get('end_ts'))).toBe(
      Date.parse(OLD.close_time) / 1_000 + 3_600,
    )
    const book = await exchange.book({ outcome: OLD.ticker })
    expect(book).toMatchObject({ bids: [], asks: [] })
  })

  it('says when there is no such question', async () => {
    const { net, exchange } = start()
    net.answer('/historical/markets?', { markets: [], cursor: '' })
    expect(exchange.market({ outcome: 'NOPE' })).rejects.toMatchObject({
      kind: 'unlisted',
    })
  })

  it('has candles, and names them by their beginning', async () => {
    const { net, exchange } = start()
    const candles = await exchange.candles(YES, '1h', { limit: 5 })
    const at = (time: string) => Date.parse(`2026-12-${time}:00Z`)
    expect(candles.slice(-4)).toEqual([
      // Nobody traded in this hour, so it stands where the one before ended.
      flat(at('29T22:00'), 0.63),
      bar(at('29T23:00'), [0.64, 0.67, 0.62, 0.63], 219.98),
      flat(at('30T00:00'), 0.63),
      bar(at('30T01:00'), [0.64, 0.67, 0.64, 0.67], 75.3),
    ])
    const [url] = net.asked.slice(-1)
    const query = new URL(url).searchParams
    expect(Object.fromEntries(query)).toEqual({
      market_tickers: FED.ticker,
      start_ts: String(at('29T21:30') / 1_000 + 1),
      end_ts: String(at('30T02:30') / 1_000),
      period_interval: '60',
      include_latest_before_start: 'true',
    })
    await exchange.candles(YES, '1h', { limit: 5, before: at('29T10:00') })
    const past = new URL(net.asked[2]).searchParams
    expect(past.get('end_ts')).toBe(String(at('29T10:00') / 1_000))
    expect(past.has('include_latest_before_start')).toBe(false)
  })

  it('turns candles around for a No', async () => {
    const { exchange } = start()
    const [yes] = (await exchange.candles(YES, '1h', { limit: 1 })).slice(-1)
    const [no] = (await exchange.candles(NO, '1h', { limit: 1 })).slice(-1)
    expect(no).toEqual({
      ts: yes.ts,
      open: expect.closeTo(1 - yes.open, 9),
      high: expect.closeTo(1 - yes.low, 9),
      low: expect.closeTo(1 - yes.high, 9),
      close: 0.33,
      volume: yes.volume,
    })
  })

  it('knows what a question costs that nobody trades', async () => {
    const { net, exchange } = start({ at: Date.parse('2026-12-30T08:55:20Z') })
    net.answer('/markets/candlesticks', reads.quiet)
    const candles = await exchange.candles(YES, '1m', { limit: 60 })
    expect(candles).not.toBeEmpty()
    expect(new Set(candles.map(({ close }) => close))).toEqual(new Set([0.91]))
  })

  it('counts no trade twice in the candle that stands in front', async () => {
    const { net, exchange } = start({ at: Date.parse('2026-12-30T09:39:20Z') })
    const candle = (time: string, open: string | null) => ({
      end_period_ts: Date.parse(`2026-12-30T${time}:00Z`) / 1_000,
      volume_fp: open ? '412.52' : '311.72',
      price: {
        open_dollars: open,
        high_dollars: open,
        low_dollars: open,
        close_dollars: open,
        previous_dollars: '0.2400',
      },
    })
    // As it came on that day: 311.72 were traded in the minute before 09:12.
    net.answer('/markets/candlesticks', {
      markets: [
        { candlesticks: [candle('09:13', null), candle('09:16', '0.2400')] },
      ],
    })
    const candles = await exchange.candles(YES, '1m', { limit: 27 })
    expect(candles.map(({ close, volume }) => [close, volume])).toEqual([
      [0.24, 0],
      [0.24, 412.52],
    ])
  })

  it('looks an hour further back for a day', async () => {
    const { net, exchange } = start()
    const before = Date.UTC(2026, 10, 1, 4)
    await exchange.candles(YES, '1d', { limit: 5, before })
    const asked = new URL(net.asked[1]).searchParams
    expect(asked.get('end_ts')).toBe(String(before / 1_000 + 3_600))
  })

  it('asks for nothing from before a question was put', async () => {
    const { net, exchange } = start()
    await exchange.market(YES)
    const before = Date.parse(FED.open_time)
    expect(await exchange.candles(YES, '1d', { limit: 5, before })).toEqual([])
    expect(net.asked).toHaveLength(1)
  })

  it('has prices for both answers', async () => {
    const { exchange } = start()
    expect(await exchange.ticker(YES)).toMatchObject({
      last: 0.64,
      bid: 0.63,
      ask: 0.64,
      volume24h: 793.91,
      worth24h: null,
      openInterest: 22209.13,
      change24h: expect.closeTo((-0.02 / 0.66) * 100, 9),
    })
    expect(await exchange.ticker(NO)).toMatchObject({
      last: 0.36,
      bid: 0.36,
      ask: 0.37,
      change24h: expect.closeTo((0.02 / 0.34) * 100, 9),
    })
    // It writes 0 for a bid that is not there, and 1 for an ask.
    const { bid, ask } = await exchange.ticker({ outcome: UP.ticker })
    expect({ bid, ask }).toEqual({ bid: 0.999, ask: null })
  })

  it('has trades, seen from the answer that is asked about', async () => {
    const { exchange } = start()
    const [bought, sold] = reads.trades.trades
    const yes = await exchange.trades(YES)
    const no = await exchange.trades(NO)
    const pick = (all: Array<Trade>, id: string) =>
      all.find((each) => each.id === id)
    expect(pick(yes, bought.trade_id)).toEqual({
      id: bought.trade_id,
      price: 0.64,
      size: 1.52,
      side: 'buy',
      ts: Date.parse(bought.created_time),
    })
    expect(pick(no, bought.trade_id)).toMatchObject({
      price: 0.36,
      side: 'sell',
    })
    expect(pick(yes, sold.trade_id)).toMatchObject({
      price: 0.62,
      side: 'sell',
    })
    expect(pick(no, sold.trade_id)).toMatchObject({ price: 0.38, side: 'buy' })
  })

  it('makes one book of the bids for both answers', async () => {
    const { exchange } = start()
    const yes = await exchange.book(YES)
    expect(yes.bids.slice(0, 2)).toEqual([
      [0.63, 11.25],
      [0.62, 4],
    ])
    expect(yes.asks.slice(0, 2)).toEqual([
      [0.64, 20],
      [0.65, 10],
    ])
    const no = await exchange.book(NO)
    expect(no.bids.slice(0, 2)).toEqual([
      [0.36, 20],
      [0.35, 10],
    ])
    expect(no.asks.slice(0, 2)).toEqual([
      [0.37, 11.25],
      [0.38, 4],
    ])
  })

  it('asks again and again for whoever is watching', async () => {
    const { net, exchange } = start()
    const seen: {
      book?: Book
      ticker?: Ticker
      trades?: Array<Trade>
      candles?: CandleNews
    } = {}
    exchange.watchBook(YES, (book) => (seen.book = book))
    exchange.watchTicker(YES, (ticker) => (seen.ticker = ticker))
    exchange.watchTrades(YES, (trades) => (seen.trades = trades))
    exchange.watchCandles(YES, '1h', (candles) => (seen.candles = candles))
    await until(() => Object.keys(seen).length === 4)
    expect(seen.book?.bids[0]).toEqual([0.63, 11.25])
    expect(seen.ticker?.last).toBe(0.64)
    expect(seen.trades).toHaveLength(4)
    expect(seen.candles?.whole).toBe(true)
    expect(net.sockets).toBeEmpty()
  })

  it('lets no web page ask', async () => {
    const { net, exchange } = start({ isWebPage: true })
    expect(exchange.ticker(YES)).rejects.toMatchObject({ kind: 'needs-app' })
    expect(net.asked).toBeEmpty()
  })
})

const flat = (ts: number, price: number) =>
  bar(ts, [price, price, price, price], 0)
const bar = (
  ts: number,
  [first, high, low, close]: Array<number>,
  volume: number,
) => ({
  ts,
  open: first,
  high,
  low,
  close,
  volume,
})

describe('What there is to bet on at Kalshi', () => {
  it('is looked up by its name', async () => {
    const { net, exchange } = start()
    const { event } = reads.event
    const [found] = await exchange.events({ id: event.event_ticker })
    expect(net.asked).toEqual([
      `${HOST}/events/${event.event_ticker}?with_nested_markets=true`,
    ])
    const [raw] = event.markets
    expect(found).toMatchObject({
      id: event.event_ticker,
      title: event.title,
      category: 'Economics',
      picture: null,
      oneWinner: false,
      endsAt: Date.parse(raw.close_time),
      worth: null,
    })
    expect(found.volume).toBeCloseTo(
      event.markets.reduce((sum, each) => sum + Number(each.volume_fp), 0),
      2,
    )
    expect(found.markets[0]).toEqual({
      id: raw.ticker,
      question: raw.title,
      shortName: 'Above 1.00%',
      picture: null,
      rules: `${raw.rules_primary}\n\n${raw.rules_secondary}`,
      source: null,
      strike: 1,
      outcomes: [
        {
          id: raw.ticker,
          name: raw.ticker,
          label: 'Yes',
          price: 0.92,
          bid: 0.92,
          ask: 0.95,
          change24h: 0,
        },
        {
          id: `${raw.ticker}-NO`,
          name: `${raw.ticker}-NO`,
          label: 'No',
          price: 0.08,
          bid: 0.05,
          ask: 0.08,
          change24h: 0,
        },
      ],
      state: 'open',
      opensAt: Date.parse(raw.open_time),
      endsAt: Date.parse(raw.close_time),
      startsAt: null,
      measuresFrom: null,
      volume: 3851.61,
      worth: null,
      volume24h: 473.82,
      worth24h: null,
      liquidity: null,
      openInterest: 2843.59,
    })
  })

  it('is looked up in the archive when it is over', async () => {
    const { net, exchange } = start()
    const id = reads.oldEvent.event.event_ticker
    const [found] = await exchange.events({ id })
    expect(net.asked.at(-1)).toBe(
      `${HOST}/historical/markets?limit=1000&event_ticker=${id}`,
    )
    expect(found).toMatchObject({ oneWinner: true })
    const [yes, no] = found.markets[0].outcomes
    expect(found.markets[0].state).toBe('settled')
    // What it paid, and not what somebody gave for it in the last minute.
    expect([yes.price, no.price]).toEqual([0, 1])
    expect([yes.change24h, no.change24h]).toEqual([null, null])
  })

  it('is nothing when Kalshi does not know it', async () => {
    const { exchange } = start()
    expect(await exchange.events({ id: 'NOPE' })).toEqual([])
  })

  it('comes again and again for a series', async () => {
    const { net, exchange } = start()
    const [found] = await exchange.events({ series: 'KXBTC15M' }, 8)
    expect(net.asked).toEqual([
      `${HOST}/events?series_ticker=KXBTC15M&status=open&with_nested_markets=true&limit=8`,
    ])
    expect(found.markets[0]).toMatchObject({
      strike: 48539.68,
      opensAt: Date.parse('2026-12-30T08:15:00Z'),
      endsAt: Date.parse('2026-12-30T08:30:00Z'),
    })
  })

  it('is searched for by its words and its category', async () => {
    const { net, exchange } = start()
    const all = await exchange.events({ text: 'fed decision' }, 2)
    expect(all.map(({ id }) => id)).toEqual(
      reads.search.current_page.slice(0, 2).map((each) => each.event_ticker),
    )
    const [raw] = reads.search.current_page[0].markets
    expect(all[0].markets[0]).toMatchObject({
      id: raw.ticker,
      question: `${raw.title} · ${raw.yes_subtitle}`,
      shortName: raw.yes_subtitle,
      // Kalshi counts both sides of a trade here. 107,360 in the search was
      // 53,680 contracts on the question's own page, on 30 December 2026.
      volume: raw.volume / 2,
      rules: null,
    })
    await exchange.events({ category: 'Climate and Weather' })
    expect(net.asked).toEqual([
      `${SEARCH}?query=fed+decision&page_size=2&status=open`,
      `${SEARCH}?category=Climate+and+Weather&page_size=40&status=open`,
    ])
  })

  it('is the best of each category when nobody says which', async () => {
    const { net, exchange } = start()
    const found = await exchange.events({ busy: true })
    // One category that fails takes none of the others away.
    expect(net.asked).toHaveLength(16)
    // Each event once, though it is in several.
    expect(found.map(({ id }) => id)).toEqual(
      reads.category.current_page.map((each) => each.event_ticker),
    )
  })

  it('is an error when nobody answers', async () => {
    const { net, exchange } = start()
    net.answer('category=', () => new Response('', { status: 503 }))
    expect(exchange.events({ busy: true })).rejects.toMatchObject({
      kind: 'network',
    })
  })
})
