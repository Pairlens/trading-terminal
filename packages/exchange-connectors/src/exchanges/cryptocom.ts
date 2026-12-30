// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Crypto.com Exchange, for coins.
 * Written from https://exchange-developer.crypto.com/exchange/v1
 *
 * What is not obvious about it:
 * - It asks whether we are there every 30 seconds and hangs up when nobody
 *   answers within five.
 * - The first thing it tells of a topic is the past: the last trades, the last
 *   300 candles, the whole book.
 * - A book is told in changes a hundred times a second. Each has a number, and
 *   the number of the one before it.
 * - One frame that asks for more than about 200 topics is never answered, not
 *   even with a no.
 * - What was traded in a day is told in dollars, whatever a pair is paid in.
 * - The change of a day is a fraction.
 * - Its past goes by the moment a candle began, and that moment is in it.
 * - Its test network is for institutions it has invited.
 */

import { cryptocomAccount, cryptocomAccountSocket } from './cryptocom-account'
import { above0, homeOf, refusal, socket } from './cryptocom-shared'
import type { Ask, BookNews, ExchangeFile, News, Stream } from '../format'
import type { Candle, Level, Market, Ticker, Timeframe, Trade } from '../types'

type Instrument = {
  symbol: string
  inst_type: string
  base_ccy: string
  quote_ccy: string
  price_tick_size: string
  qty_tick_size: string
  tradable: boolean
}
type RawTicker = {
  i: string
  /** The last price. */
  a: string | null
  b: string | null
  k: string | null
  h: string | null
  l: string | null
  c: string | null
  v: string
  /** In dollars. */
  vv: string
  t: number
}
type RawTrade = {
  d: string
  p: string
  q: string
  /** Small letters when it is asked, and capitals when it tells. */
  s: string
  t: number
}
type RawCandle = Record<'o' | 'h' | 'l' | 'c' | 'v', string> & { t: number }
type RawLevels = Array<[price: string, size: string, orders: string]>
type RawBook = {
  bids: RawLevels
  asks: RawLevels
  t: number
  u?: number
}
type RawChange = {
  update: Pick<RawBook, 'bids' | 'asks'>
  t: number
  /** Its number, and that of the one before it. */
  u: number
  pu: number
}

// Reading

const market = (raw: Instrument): Market => ({
  id: raw.symbol,
  kind: 'spot',
  base: raw.base_ccy,
  quote: raw.quote_ccy,
  open: raw.tradable,
  price: { step: raw.price_tick_size },
  size: { step: raw.qty_tick_size },
  contractSize: 1,
})

const ticker = (raw: RawTicker): Partial<Ticker> => ({
  ...(raw.a === null ? {} : { last: Number(raw.a) }),
  bid: above0(raw.b),
  ask: above0(raw.k),
  high24h: above0(raw.h),
  low24h: above0(raw.l),
  change24h: raw.c === null ? null : Number(raw.c) * 100,
  volume24h: Number(raw.v),
  worth24h: raw.i.endsWith('_USD')
    ? Number(raw.vv)
    : Number(raw.v) * Number(raw.a),
  ts: raw.t,
})

const trade = (raw: RawTrade): Trade => ({
  id: raw.d,
  price: Number(raw.p),
  size: Number(raw.q),
  side: raw.s.toLowerCase() === 'buy' ? 'buy' : 'sell',
  ts: raw.t,
})

/** Newest first is how it lists them. */
const trades = (all: Array<RawTrade>): Array<Trade> => all.map(trade).reverse()

const candle = (raw: RawCandle): Candle => ({
  ts: raw.t,
  open: Number(raw.o),
  high: Number(raw.h),
  low: Number(raw.l),
  close: Number(raw.c),
  volume: Number(raw.v),
})

const levels = (all: RawLevels): Array<Level> =>
  all.map(([price, size]) => [Number(price), Number(size)])

const book = ({ bids, asks, t: ts, u }: RawBook): BookNews => ({
  whole: true,
  bids: levels(bids),
  asks: levels(asks),
  ...(u === undefined ? {} : { seq: Number(u) }),
  ts,
})

const change = ({ update, t: ts, u, pu }: RawChange): BookNews => ({
  bids: levels(update.bids),
  asks: levels(update.asks),
  seq: Number(u),
  after: Number(pu),
  ts,
})

function read(on: string, channel: string, data: Array<any>): Array<News> {
  switch (channel) {
    case 'ticker':
      return data.map((raw) => ({ on, ticker: ticker(raw) }))
    case 'trade':
      return [{ on, trades: trades(data) }]
    case 'candlestick':
      return [{ on, candles: data.map(candle) }]
    case 'book':
      return data.map((raw) => ({ on, book: book(raw) }))
    case 'book.update':
      return data.map((raw) => ({ on, book: change(raw) }))
    default:
      return []
  }
}

// Asking

const TIMEFRAMES: Partial<Record<Timeframe, string>> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '2h': '2h',
  '4h': '4h',
  '12h': '12h',
  '1d': '1D',
  '1w': '7D',
  '1M': '1M',
}

const CANDLES = 300
const DEPTH = '50'

const get = <T>(
  what: string,
  about: Record<string, string>,
  read: (all: Array<any>) => T,
): Ask<T> => {
  const said = new URLSearchParams(about).toString()
  return {
    to: `/public/get-${what}${said && `?${said}`}`,
    read: ({ result }) => read(result.data),
  }
}

const hear = (name: string, where = 'prices'): Stream<never> => ({
  topics: [{ name, ask: name, socket: where }],
})

const prices = socket('market', ({ subscription, channel, data }) =>
  read(subscription, channel, data),
)

export const cryptocom: ExchangeFile = {
  id: 'cryptocom',
  name: 'Crypto.com',
  kinds: ['spot'],
  rest: homeOf,
  // A price may be asked a hundred times a second, and most of an account 30.
  budget: { weight: 30, perMs: 1_000 },
  refusal,
  sockets: {
    // One connection takes 400.
    prices: { ...prices, room: 200, perFrame: 50 },
    // A busy book is a hundred frames a second.
    books: { ...prices, room: 30, perFrame: 30 },
    account: cryptocomAccountSocket,
  },

  markets: () => [
    get('instruments', {}, (all: Array<Instrument>) =>
      all.filter(({ inst_type }) => inst_type === 'CCY_PAIR').map(market),
    ),
  ],
  // One that is paid in bitcoin goes by another name than the others do.
  guess: (base, quote, settle) =>
    settle || quote === 'BTC'
      ? null
      : {
          id: `${base}_${quote}`,
          kind: 'spot',
          base,
          quote,
          open: true,
          price: {},
          size: { step: '1' },
          contractSize: 1,
        },

  timeframes: TIMEFRAMES,
  folds: { '3m': '1m', '6h': '2h', '8h': '4h', '3d': '1d' },
  candlesPerAsk: CANDLES,
  writesQuiet: true,
  candles: ({ id }, every, { limit, before }) =>
    get(
      'candlestick',
      {
        instrument_name: id,
        timeframe: String(TIMEFRAMES[every]),
        count: String(limit),
        ...(before === null ? {} : { end_ts: String(before - 1) }),
      },
      (all: Array<RawCandle>) => all.map(candle),
    ),
  watchCandles: ({ id }, every) =>
    hear(`candlestick.${TIMEFRAMES[every]}.${id}`),

  ticker: ({ id }) =>
    get('tickers', { instrument_name: id }, ([raw]) => ticker(raw)),
  tickers: () => ({
    asks: [get('tickers', {}, (all) => all)],
    read: ([all]: [Array<RawTicker>]) =>
      all
        // The others are futures.
        .filter(({ i }) => i.includes('_'))
        .map((raw) => ({ id: raw.i, ticker: ticker(raw) })),
  }),
  watchTicker: ({ id }) => hear(`ticker.${id}`),

  trades: ({ id }) =>
    get('trades', { instrument_name: id, count: '100' }, trades),
  watchTrades: ({ id }) => hear(`trade.${id}`),

  book: ({ id }) =>
    get('book', { instrument_name: id, depth: DEPTH }, ([raw]) => book(raw)),
  watchBook: ({ id }) => ({
    ...hear(`book.${id}.${DEPTH}`, 'books'),
    keep: Number(DEPTH),
  }),

  account: cryptocomAccount,
}
