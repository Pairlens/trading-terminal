// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Gate, for coins.
 * Written from https://www.gate.com/docs/developers/apiv4/en/ and
 * https://www.gate.com/docs/developers/apiv4/ws/en/
 *
 * What is not obvious about it:
 * - Gate EU and Gate US are exchanges of their own, with other pairs, other
 *   prices and other accounts behind the same API. This is the big one.
 * - More than a hundred levels of a book are half a minute old when they come.
 * - Nothing older than ten thousand candles is told, whatever their length, and
 *   a question that reaches further back is refused whole.
 * - "30d" is a month of the calendar. Weeks begin on a Monday.
 * - `v` of a candle on the socket is money and `a` is coins. In a list the
 *   money comes second and the coins seventh.
 * - The change over 24 hours becomes the change since midnight as soon as a
 *   question names a time zone.
 * - A web page may read all of this, and nothing that needs a key.
 */

import { SPAN_MS } from '../format'
import { gateAccount, gateAccountNews } from './gate-account'
import {
  above0,
  ask,
  coinOf,
  join,
  leave,
  momentOf,
  nameOf,
  named,
  noOf,
  refusal,
  theirNameOf,
} from './gate-shared'
import type { GateFrame } from './gate-shared'
import type { ExchangeFile, News, Stream } from '../format'
import type { Candle, Level, Market, Ticker, Timeframe, Trade } from '../types'

type GatePair = {
  id: string
  base: string
  quote: string
  min_base_amount?: string
  max_base_amount?: string
  min_quote_amount?: string
  amount_precision: number
  precision: number
  trade_status: string
  /** The dollars that one book is traded in, where it is one for several. */
  trade_quotes?: Array<string> | null
}
type GateTicker = {
  currency_pair: string
  last: string
  lowest_ask: string
  highest_bid: string
  change_percentage: string
  base_volume: string
  quote_volume: string
  high_24h: string
  low_24h: string
}
type GateTrade = {
  id: number | string
  create_time_ms: string
  side: 'buy' | 'sell'
  amount: string
  price: string
  currency_pair: string
}
type GateCandle = [
  opened: string,
  money: string,
  close: string,
  high: string,
  low: string,
  open: string,
  coins: string,
  ...rest: Array<unknown>,
]
type GateCandleNews = Record<'t' | 'o' | 'h' | 'l' | 'c' | 'a' | 'n', string>
type GateLevels = Array<[price: string, size: string]>
type GateBook = {
  id: number
  update: number
  bids: GateLevels
  asks: GateLevels
}
type GateBookNews = {
  s: string
  t: number
  /** The whole book, not what changed in it. */
  full?: boolean
  /** The first and the last number of what this covers. */
  U?: number
  u: number
  b?: GateLevels
  a?: GateLevels
}

/** One of the last digit it takes: 0.01 for two of them. */
const stepOf = (digits: number): string =>
  digits > 0 ? `0.${'0'.repeat(digits - 1)}1` : '1'

const market = (raw: GatePair): Market => ({
  id: raw.id,
  kind: 'spot',
  base: coinOf(raw.base),
  quote: coinOf(raw.quote),
  // Some can only be bought or only be sold for a while.
  open: raw.trade_status !== 'untradable',
  price: { step: stepOf(raw.precision) },
  size: {
    step: stepOf(raw.amount_precision),
    min: raw.min_base_amount,
    max: raw.max_base_amount,
    minWorth: raw.min_quote_amount,
  },
  contractSize: 1,
  ...(raw.trade_quotes ? { own: { hasSeveralQuotes: true } } : {}),
})

const ticker = (raw: GateTicker): Partial<Ticker> => ({
  last: Number(raw.last),
  bid: above0(raw.highest_bid),
  ask: above0(raw.lowest_ask),
  high24h: above0(raw.high_24h),
  low24h: above0(raw.low_24h),
  change24h: Number(raw.change_percentage),
  volume24h: Number(raw.base_volume),
  worth24h: Number(raw.quote_volume),
})

const trade = (raw: GateTrade): Trade => ({
  id: String(raw.id),
  price: Number(raw.price),
  size: Number(raw.amount),
  side: raw.side,
  ts: momentOf(raw.create_time_ms),
})

const candle = ([ts, , close, high, low, open, coins]: GateCandle): Candle => ({
  ts: Number(ts) * 1000,
  open: Number(open),
  high: Number(high),
  low: Number(low),
  close: Number(close),
  volume: Number(coins),
})

const candleNews = (raw: GateCandleNews): Candle => ({
  ts: Number(raw.t) * 1000,
  open: Number(raw.o),
  high: Number(raw.h),
  low: Number(raw.l),
  close: Number(raw.c),
  volume: Number(raw.a),
})

const levels = (all: GateLevels = []): Array<Level> =>
  all.map(([price, size]) => [Number(price), Number(size)])

// Streams

const topic = (channel: string, ...payload: Array<string>): Stream<never> => ({
  topics: [{ name: nameOf(channel, payload), ask: { channel, payload } }],
})

const TICKERS = 'spot.tickers'
const TRADES = 'spot.trades'
const CANDLES = 'spot.candlesticks'
const BOOKS = 'spot.obu'

/** The deeper of the two it has. It comes ten times a second, the other fifty. */
const LEVELS = 400

function news(frame: GateFrame): Array<News> {
  const { channel, event, payload, result, error, time_ms: ts } = frame
  if (channel === 'spot.pong') return ['pong']
  if (event === 'subscribe') {
    if (!payload) return []
    const on = nameOf(channel, payload)
    return [error ? { on, ...noOf(error) } : { on, joined: true }]
  }
  if (event !== 'update') return []
  switch (channel) {
    case TICKERS: {
      const raw = result as GateTicker
      const on = nameOf(channel, [raw.currency_pair])
      return [{ on, ticker: { ...ticker(raw), ts } }]
    }
    case TRADES: {
      const raw = result as GateTrade
      return [
        { on: nameOf(channel, [raw.currency_pair]), trades: [trade(raw)] },
      ]
    }
    case CANDLES: {
      const raw = result as GateCandleNews
      return [{ on: nameOf(channel, [raw.n]), candles: [candleNews(raw)] }]
    }
    case BOOKS: {
      const raw = result as GateBookNews
      return [
        {
          on: nameOf(channel, [raw.s]),
          book: {
            whole: raw.full,
            bids: levels(raw.b),
            asks: levels(raw.a),
            from: raw.U,
            seq: raw.u,
            ts: raw.t,
          },
        },
      ]
    }
    default:
      return gateAccountNews(channel, result)
  }
}

// Questions

const TIMEFRAMES: Partial<Record<Timeframe, string>> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '4h': '4h',
  '8h': '8h',
  '1d': '1d',
  '1w': '7d',
  '1M': '30d',
}

/** So many candles back it goes, and no further, less a few for the clock. */
const REACH = 10_000 - 10

const askPrice = (id: string) =>
  ask(`/spot/tickers?${named(id)}`, ([raw]: [GateTicker]) => ticker(raw))

const askTrades = (id: string) =>
  ask(`/spot/trades?${named(id)}&limit=100`, (all: Array<GateTrade>) =>
    all.map(trade),
  )

export const gate: ExchangeFile = {
  id: 'gate',
  name: 'Gate',
  kinds: ['spot'],
  rest: ({ paper }) =>
    paper
      ? 'https://api-testnet.gateapi.io/api/v4'
      : 'https://api.gateio.ws/api/v4',
  // 200 in ten seconds for each address by itself. We count them together.
  budget: { weight: 200, perMs: 10_000 },
  refusal,
  sockets: {
    all: {
      url: ({ paper }) =>
        paper
          ? 'wss://ws-testnet.gate.com/v4/ws/spot'
          : 'wss://api.gateio.ws/ws/v4/',
      ping: {
        everyMs: 15_000,
        frame: () =>
          JSON.stringify({
            time: Math.floor(Date.now() / 1000),
            channel: 'spot.ping',
          }),
      },
      room: 100,
      join,
      leave,
      read: news,
    },
  },

  markets: () => [
    ask('/spot/currency_pairs', (all: Array<GatePair>) => all.map(market)),
  ],
  guess: (base, quote, settle) => {
    const names = [theirNameOf(base), theirNameOf(quote)]
    if (settle || names.includes(null)) return null
    return {
      id: names.join('_'),
      kind: 'spot',
      base,
      quote,
      open: true,
      price: {},
      size: { step: '1' },
      contractSize: 1,
    }
  },

  timeframes: TIMEFRAMES,
  folds: { '3m': '1m', '2h': '1h', '6h': '1h', '12h': '4h', '3d': '1d' },
  candlesPerAsk: 1_000,
  writesQuiet: true,
  candles: ({ id }, every, { limit, before }) => {
    const end = before ?? Date.now() + SPAN_MS[every]
    const first = Date.now() - REACH * SPAN_MS[every]
    const there = Math.floor((end - first) / SPAN_MS[every])
    if (there <= 0) return null
    const params = [
      named(id),
      `interval=${TIMEFRAMES[every]}`,
      `limit=${Math.min(limit, there)}`,
      // The candle that begins at this second comes along.
      ...(before === null ? [] : [`to=${Math.ceil(before / 1000) - 1}`]),
    ]
    return ask(
      `/spot/candlesticks?${params.join('&')}`,
      (all: Array<GateCandle>) => all.map(candle),
    )
  },
  watchCandles: ({ id }, every) =>
    topic(CANDLES, TIMEFRAMES[every] as string, id),

  ticker: ({ id }) => askPrice(id),
  tickers: () => ({
    asks: [ask('/spot/tickers', (all) => all)],
    read: ([all]: [Array<GateTicker>]) =>
      all.map((raw) => ({ id: raw.currency_pair, ticker: ticker(raw) })),
  }),
  watchTicker: ({ id }) => ({ ...topic(TICKERS, id), first: askPrice(id) }),

  trades: ({ id }) => askTrades(id),
  watchTrades: ({ id }) => ({ ...topic(TRADES, id), first: askTrades(id) }),

  book: ({ id }) =>
    ask(
      `/spot/order_book?${named(id)}&limit=100&with_id=true`,
      (raw: GateBook) => ({
        whole: true,
        bids: levels(raw.bids),
        asks: levels(raw.asks),
        seq: raw.id,
        ts: raw.update,
      }),
    ),
  watchBook: ({ id }) => topic(BOOKS, `ob.${id}.${LEVELS}`),

  account: gateAccount,
}
