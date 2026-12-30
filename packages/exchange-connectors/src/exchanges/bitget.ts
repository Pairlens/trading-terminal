// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Bitget, for coins.
 * Written from https://www.bitget.com/api-doc/uta/intro and
 * https://www.bitget.com/api-doc/classic/intro
 *
 * What is not obvious about it:
 * - Two generations of its API stand next to each other. The newer one (`v3`)
 *   has the faster book, and no candles longer than a day on its socket. The
 *   older one (`v2`) has those, the past and the trades of everything.
 * - Most of what it lists are shares of companies as coins, such as RAAPL. They
 *   have fewer candles, a book of one level, and leave quiet minutes out. The
 *   volume it tells of them is that of the whole American market.
 * - Its days begin at 16:00 UTC, midnight in Hong Kong.
 * - A question about the past goes by when a candle ended, not when it began.
 * - A web page may read all prices, and nothing that needs a key.
 * - Bitget EU is an exchange of its own, with other keys.
 */

import { SPAN_MS } from '../format'
import { bitgetAccount, bitgetAccountNews } from './bitget-account'
import { bitgetUnifiedNews } from './bitget-unified'
import { above0, get, nameOf, ownOf, refusal, socket } from './bitget-shared'
import type { Arg, Own } from './bitget-shared'
import type { BookNews, ExchangeFile, Folds, Stream } from '../format'
import type { Candle, Level, Market, Ticker, Timeframe, Trade } from '../types'

type BitgetMarket = {
  symbol: string
  baseCoin: string
  quoteCoin: string
  pricePrecision: string
  quantityPrecision: string
  minOrderQty: string
  maxOrderQty: string
  minOrderAmount: string
  buyLimitPriceRatio: string
  status: string
  isReality: 'yes' | 'no'
}
type BitgetTicker = {
  symbol?: string
  lastPrice: string
  bid1Price: string
  ask1Price: string
  highPrice24h: string
  lowPrice24h: string
  price24hPcnt: string
  volume24h: string
  turnover24h: string
  ts?: string
}
type BitgetTrade = {
  tradeId: string
  price: string
  size: string
  side: 'buy' | 'sell'
  ts: string
}
type BitgetLevels = Array<[price: string | number, size: string | number]>
type BitgetBook = {
  a: BitgetLevels
  b: BitgetLevels
  ts: string
  seq: number
  /** The number of the message before this one. */
  pseq: number
}
type BitgetCandle = {
  start: string
  open: string
  high: string
  low: string
  close: string
  volume: string
}
type BitgetRow = [
  ts: string,
  open: string,
  high: string,
  low: string,
  close: string,
  coins: string,
  ...rest: Array<string>,
]

/** One of the last digit it takes: 0.01 for two of them. */
const stepOf = (digits: string): string =>
  Number(digits) > 0 ? `0.${'0'.repeat(Number(digits) - 1)}1` : '1'

const orNone = (size: string) => (Number(size) > 0 ? size : undefined)

const market = (raw: BitgetMarket): Market => ({
  id: raw.symbol,
  kind: 'spot',
  base: raw.baseCoin.toUpperCase(),
  quote: raw.quoteCoin.toUpperCase(),
  open: raw.status === 'online',
  price: { step: stepOf(raw.pricePrecision) },
  size: {
    step: stepOf(raw.quantityPrecision),
    min: orNone(raw.minOrderQty),
    max: orNone(raw.maxOrderQty),
    minWorth: orNone(raw.minOrderAmount),
  },
  contractSize: 1,
  own: {
    band: Number(raw.buyLimitPriceRatio),
    ...(raw.isReality === 'yes' ? { isShare: true } : {}),
  } satisfies Own,
})

const ticker = (raw: BitgetTicker): Partial<Ticker> => ({
  last: Number(raw.lastPrice),
  bid: above0(raw.bid1Price),
  ask: above0(raw.ask1Price),
  high24h: above0(raw.highPrice24h),
  low24h: above0(raw.lowPrice24h),
  change24h: Number(raw.price24hPcnt) * 100,
  volume24h: Number(raw.volume24h),
  worth24h: Number(raw.turnover24h),
  ...(raw.ts ? { ts: Number(raw.ts) } : {}),
})

const trade = (raw: BitgetTrade): Trade => ({
  id: raw.tradeId,
  price: Number(raw.price),
  size: Number(raw.size),
  side: raw.side,
  ts: Number(raw.ts),
})

const candle = (raw: BitgetCandle): Candle => ({
  ts: Number(raw.start),
  open: Number(raw.open),
  high: Number(raw.high),
  low: Number(raw.low),
  close: Number(raw.close),
  volume: Number(raw.volume),
})

const row = ([start, open, high, low, close, volume]: BitgetRow): Candle =>
  candle({ start, open, high, low, close, volume })

const levels = (all: BitgetLevels): Array<Level> =>
  all.map(([price, size]) => [Number(price), Number(size)])

const wholeBook = (raw: Pick<BitgetBook, 'a' | 'b' | 'ts'>): BookNews => ({
  whole: true,
  bids: levels(raw.b),
  asks: levels(raw.a),
  ts: Number(raw.ts),
})

// Streams

const older = (channel: string, instId: string): Stream<never> => {
  const arg: Arg = { instType: 'SPOT', channel, instId }
  return { topics: [{ name: nameOf(arg), ask: arg, socket: 'older' }] }
}

const newer = (
  topic: string,
  symbol: string,
  interval?: string,
): Stream<never> => {
  const arg: Arg = { instType: 'spot', topic, symbol, interval }
  return { topics: [{ name: nameOf(arg), ask: arg, socket: 'newer' }] }
}

const isShare = (of: Market): boolean => !!ownOf(of)?.isShare

// Questions

const CANDLES = '/api/v2/spot/market'

const TIMEFRAMES: Partial<Record<Timeframe, string>> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '30m': '30min',
  '1h': '1h',
  '4h': '4h',
  '6h': '6h',
  '12h': '12h',
  '1d': '1day',
  '3d': '3day',
  '1w': '1week',
  '1M': '1M',
}
/** Those only the older socket has, by the name it has for them. */
const LONG: Partial<Record<Timeframe, string>> = {
  '3d': 'candle3D',
  '1w': 'candle1W',
  '1M': 'candle1M',
}
/** 1h is 1H there, and 1d is 1D. */
const intervalOf = (every: Timeframe): string =>
  every.endsWith('m') ? every : every.toUpperCase()

const OF_A_SHARE: Folds = {
  '30m': '15m',
  '6h': '1h',
  '12h': '4h',
  '3d': '1d',
}

/** How many of the newest it tells at once. */
const NEWEST: Partial<Record<Timeframe, number>> = {
  '1d': 300,
  '3d': 100,
  '1w': 100,
  '1M': 100,
}

const askPrice = (id: string) =>
  get(
    '/api/v3/market/tickers',
    { category: 'SPOT', symbol: id },
    ([raw]: [BitgetTicker]) => ticker(raw),
  )

const askTrades = (id: string) =>
  get(
    `${CANDLES}/fills`,
    { symbol: id, limit: 100 },
    (all: Array<BitgetTrade>) => all.map(trade),
  )

export const bitget: ExchangeFile = {
  id: 'bitget',
  name: 'Bitget',
  kinds: ['spot'],
  rest: () => 'https://api.bitget.com',
  headers: ({ paper }): Record<string, string> =>
    paper ? { paptrading: '1' } : {},
  // Most of what we ask may be asked 20 times a second, each by itself. We
  // count them together, and 6,000 in a minute is the end of it.
  budget: { weight: 20, perMs: 1_000 },
  refusal,
  sockets: {
    newer: socket('v3', 'public', ({ arg, action, data, ts }, on) => {
      switch (arg.topic) {
        case 'ticker':
          return data.map((raw) => ({ on, ticker: { ...ticker(raw), ts } }))
        case 'kline':
          return [{ on, candles: data.map(candle) }]
        default:
          return data.map((raw: BitgetBook) => ({
            on,
            book: {
              ...wholeBook(raw),
              whole: action === 'snapshot',
              seq: raw.seq,
              ...(action === 'snapshot' ? {} : { after: raw.pseq }),
            },
          }))
      }
    }),
    older: socket('v2', 'public', ({ arg, data }, on) => [
      arg.channel === 'trade'
        ? { on, trades: data.map(trade) }
        : { on, candles: data.map(row) },
    ]),
    classic: socket('v2', 'private', bitgetAccountNews),
    unified: socket('v3', 'private', bitgetUnifiedNews),
  },

  markets: () => [
    get(
      '/api/v3/market/instruments',
      { category: 'SPOT' },
      (all: Array<BitgetMarket>) => all.map(market),
    ),
  ],
  guess: (base, quote, settle) =>
    // RAAPL is a share and RAY is a coin, and only the list knows.
    settle || base.startsWith('R')
      ? null
      : {
          id: `${base}${quote}`,
          kind: 'spot',
          base,
          quote,
          open: true,
          price: {},
          size: { step: '1' },
          contractSize: 1,
        },

  timeframes: TIMEFRAMES,
  folds: { '3m': '1m', '2h': '1h', '8h': '4h' },
  foldsOf: (of) => (isShare(of) ? OF_A_SHARE : undefined),
  daysBegin: 16 * SPAN_MS['1h'],
  candlesPerAsk: (every, before) =>
    before === null ? (NEWEST[every] ?? 1_000) : 200,
  writesQuiet: (of) => !isShare(of),
  candles: ({ id }, every, { limit, before }) => {
    const about = { symbol: id, granularity: TIMEFRAMES[every], limit }
    const read = (all: Array<BitgetRow>) => all.map(row)
    if (before === null) return get(`${CANDLES}/candles`, about, read)
    // The last one that began before then ends less than a candle after it.
    const endTime = before + SPAN_MS[every] - 1
    return get(`${CANDLES}/history-candles`, { ...about, endTime }, read)
  },
  watchCandles: ({ id }, every) => {
    const long = LONG[every]
    return long ? older(long, id) : newer('kline', id, intervalOf(every))
  },

  ticker: ({ id }) => askPrice(id),
  tickers: () => ({
    asks: [get('/api/v3/market/tickers', { category: 'SPOT' }, (all) => all)],
    read: ([all]: [Array<Required<BitgetTicker>>]) =>
      all.map((raw) => ({ id: raw.symbol, ticker: ticker(raw) })),
  }),
  watchTicker: ({ id }) => newer('ticker', id),

  trades: ({ id }) => askTrades(id),
  watchTrades: ({ id }) => ({ ...older('trade', id), first: askTrades(id) }),

  book: ({ id }) =>
    get(
      '/api/v3/market/orderbook',
      { category: 'SPOT', symbol: id, limit: 100 },
      wholeBook,
    ),
  watchBook: (of) =>
    isShare(of)
      ? newer('books1', of.id)
      : { ...newer('books', of.id), keep: 1_000 },

  account: bitgetAccount,
}
