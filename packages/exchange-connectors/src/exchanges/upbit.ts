// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Upbit, for coins: its exchanges in Singapore, Indonesia and Thailand.
 * Written from https://global-docs.upbit.com
 *
 * What is not obvious about it:
 * - A pair is written the other way round. Bitcoin for USDT is USDT-BTC.
 * - The step of a price grows with the price, except on pairs in BTC.
 * - Every frame on its socket takes the place of all that was asked before.
 * - A pair it does not know is not answered at all there.
 * - It tells each book whole, each time, 30 levels deep at most.
 * - There are candles on the socket, but no days, weeks or months. So all of them
 *   are made of trades.
 * - A page of the past leaves out the minutes in which nothing was traded.
 * - What it calls the change is since midnight UTC, and so are the high and the
 *   low. Only the volume is of 24 hours.
 * - Prices of everything are asked for by what they are in, and it refuses the
 *   whole question for a currency that this one of its exchanges does not have.
 */

import { upbitAccount } from './upbit-account'
import { upbitHost } from './upbit-hosts'
import { coinOf, idOf, momentOf, refusal } from './upbit-shared'
import type { Ask, BookNews, ExchangeFile, News, Stream } from '../format'
import type {
  Candle,
  Level,
  Market,
  PriceRule,
  Ticker,
  Timeframe,
  Trade,
} from '../types'

type UpbitTicker = {
  /** Asked for it is called one thing, and on the socket another. */
  market?: string
  code?: string
  trade_price: number
  high_price: number
  low_price: number
  /** A fraction. */
  signed_change_rate: number
  acc_trade_volume_24h: number
  acc_trade_price_24h: number
  timestamp: number
}

type UpbitTrade = {
  /** Of the trade when asked for. On the socket it is when it was sent. */
  timestamp: number
  trade_timestamp?: number
  trade_price: number
  trade_volume: number
  /** What the one did who took it. */
  ask_bid: 'ASK' | 'BID'
  sequential_id: number | string
}

type UpbitCandle = {
  candle_date_time_utc: string
  opening_price: number
  high_price: number
  low_price: number
  trade_price: number
  candle_acc_trade_volume: number
}

type UpbitBook = {
  timestamp: number
  orderbook_units: Array<{
    ask_price: number
    ask_size: number
    bid_price: number
    bid_size: number
  }>
}

type Kind = 'ticker' | 'trade' | 'orderbook'
type UpbitFrame = { type: Kind; code: string } & UpbitTicker &
  UpbitTrade &
  UpbitBook

// Markets

/** From each of these prices on, highest first, the step after it. */
const steps = (
  ...all: Array<[from: string, step: string]>
): NonNullable<PriceRule['ladder']> =>
  all.map(([from, step]) => ({ from, step }))

const BELOW_10: Array<[string, string]> = [
  ['1', '0.001'],
  ['0.1', '0.0001'],
  ['0.01', '0.00001'],
  ['0.001', '0.000001'],
  ['0.0001', '0.0000001'],
  ['0', '0.00000001'],
]

/** Held against what it says of each of its pairs on 30 December 2026. */
const LADDERS: Partial<Record<string, PriceRule['ladder']>> = {
  USDT: steps(['10', '0.01'], ...BELOW_10),
  SGD: steps(['1000', '1'], ['100', '0.1'], ['10', '0.01'], ...BELOW_10),
  IDR: steps(
    ['20000000', '10000'],
    ['10000000', '5000'],
    ['5000000', '1000'],
    ['1000000', '500'],
    ['100000', '100'],
    ['10000', '50'],
    ['1000', '10'],
    ['100', '1'],
    ['0', '0.1'],
  ),
  THB: steps(
    ['50000', '20'],
    ['25000', '10'],
    ['10000', '5'],
    ['1000', '1'],
    ['100', '0.1'],
    ['10', '0.01'],
    ['1', '0.001'],
    ['0.1', '0.0001'],
    ['0.01', '0.00001'],
    ['0', '0.000001'],
  ),
}
/** The ones it has written down. */
const SMALLEST: Partial<Record<string, string>> = {
  USDT: '0.5',
  BTC: '0.00005',
}

const market = (id: string): Market => {
  const [quote, base] = id.split('-')
  const ladder = LADDERS[quote]
  return {
    id,
    kind: 'spot',
    base: coinOf(base),
    quote,
    open: true,
    price: ladder ? { ladder } : { decimals: 8 },
    size: { step: '0.00000001', minWorth: SMALLEST[quote] },
    contractSize: 1,
  }
}

// Reading

const ticker = (raw: UpbitTicker): Partial<Ticker> => ({
  last: raw.trade_price,
  high24h: raw.high_price,
  low24h: raw.low_price,
  // In percent, without the dust that this leaves behind.
  change24h: Number((raw.signed_change_rate * 100).toPrecision(12)),
  volume24h: raw.acc_trade_volume_24h,
  worth24h: raw.acc_trade_price_24h,
  ts: raw.timestamp,
})

const trade = (raw: UpbitTrade): Trade => ({
  id: String(raw.sequential_id),
  price: raw.trade_price,
  size: raw.trade_volume,
  side: raw.ask_bid === 'BID' ? 'buy' : 'sell',
  ts: raw.trade_timestamp ?? raw.timestamp,
})

const candle = (raw: UpbitCandle): Candle => ({
  ts: momentOf(raw.candle_date_time_utc),
  open: raw.opening_price,
  high: raw.high_price,
  low: raw.low_price,
  close: raw.trade_price,
  volume: raw.candle_acc_trade_volume,
})

/** A side with fewer orders than the other one goes on with zeros. */
const isThere = ([price, size]: Level): boolean => price > 0 && size > 0

const book = ({ orderbook_units: units, timestamp }: UpbitBook): BookNews => ({
  bids: units
    .map((each): Level => [each.bid_price, each.bid_size])
    .filter(isThere),
  asks: units
    .map((each): Level => [each.ask_price, each.ask_size])
    .filter(isThere),
  whole: true,
  ts: timestamp,
})

// Its socket

type Wanted = { kind: Kind; code: string }

const LEVELS = 30

const hear = (kind: Kind, code: string): Pick<Stream<any>, 'topics'> => ({
  topics: [{ name: `${kind}:${code}`, ask: { kind, code } satisfies Wanted }],
})

function join(all: Array<Wanted>): Array<string> {
  const of = (type: Kind, more = {}) => {
    const codes = all.filter(({ kind }) => kind === type)
    return codes.length === 0
      ? []
      : [{ type, codes: codes.map(({ code }) => code), ...more }]
  }
  return [
    JSON.stringify([
      { ticket: 'prices' },
      ...of('ticker'),
      // The last one comes again with every frame we send, and counts once.
      ...of('trade', { is_only_realtime: true }),
      ...of('orderbook').map((each) => ({
        ...each,
        codes: each.codes.map((code) => `${code}.${LEVELS}`),
      })),
    ]),
  ]
}

type Other = {
  status?: string
  error?: { name: string; message: string }
}

function news(frame: UpbitFrame & Other): Array<News> {
  const { status, error, type, code } = frame
  if (status) return ['pong']
  // It hangs up after it.
  if (error) return [{ lost: `${error.message} (${error.name})` }]
  const on = `${type}:${code}`
  switch (type) {
    case 'ticker':
      return [{ on, ticker: ticker(frame) }]
    case 'trade':
      return [{ on, trades: [trade(frame)] }]
    case 'orderbook':
      return [{ on, book: book(frame) }]
    default:
      return []
  }
}

// Asking

const TIMEFRAMES: Partial<Record<Timeframe, string>> = {
  '1m': 'minutes/1',
  '3m': 'minutes/3',
  '5m': 'minutes/5',
  '15m': 'minutes/15',
  '30m': 'minutes/30',
  '1h': 'minutes/60',
  '4h': 'minutes/240',
  '1d': 'days',
  '1w': 'weeks',
  '1M': 'months',
}

/**
 * It takes ten questions a second of each kind about prices, and 30 about an
 * account. So one about prices weighs as much as three of the others.
 */
const get = <T>(to: string, read: (answer: any) => T): Ask<T> => ({
  to: `/v1${to}`,
  read,
  weight: 3,
})

const askTrades = (id: string): Ask<Array<Trade>> =>
  get(`/trades/ticks?market=${id}&count=100`, (all: Array<UpbitTrade>) =>
    all.map(trade),
  )

const EVERYTHING = '/market/all'
type Listed = { market: string }

export const upbit: ExchangeFile = {
  id: 'upbit',
  name: 'Upbit',
  kinds: ['spot'],
  rest: ({ region }) => `https://${upbitHost(region)}`,
  budget: { weight: 30, perMs: 1_000 },
  refusal,
  sockets: {
    prices: {
      url: ({ region }) => `wss://${upbitHost(region)}/websocket/v1`,
      ping: { everyMs: 20_000, frame: () => 'PING' },
      room: 100,
      // Five a second, and a hundred a minute.
      pace: { frames: 5, perMs: 3_000 },
      replaces: true,
      join,
      leave: () => [],
      read: news,
    },
  },

  markets: () => [
    get(EVERYTHING, (all: Array<Listed>) =>
      all.map((each) => market(each.market)),
    ),
  ],
  guess: (base, quote, settle) => (settle ? null : market(idOf(base, quote))),

  timeframes: TIMEFRAMES,
  folds: { '2h': '1h', '6h': '1h', '8h': '4h', '12h': '4h', '3d': '1d' },
  candlesPerAsk: 200,
  candles: ({ id }, every, { limit, before }) =>
    get(
      `/candles/${TIMEFRAMES[every]}?market=${id}&count=${limit}` +
        (before === null ? '' : `&to=${new Date(before).toISOString()}`),
      (all: Array<UpbitCandle>) => all.map(candle),
    ),

  ticker: ({ id }) =>
    get(`/ticker?markets=${id}`, ([raw]: [UpbitTicker]) => ticker(raw)),
  tickers: () => ({
    asks: [get(EVERYTHING, (all) => all)],
    more: ([all]: [Array<Listed>]) => {
      const quotes = new Set(all.map((each) => each.market.split('-')[0]))
      const list = [...quotes].join(',')
      return [get(`/ticker/all?quote_currencies=${list}`, (raws) => raws)]
    },
    read: ([, raws]: [unknown, Array<UpbitTicker>]) =>
      raws.map((raw) => ({ id: raw.market ?? '', ticker: ticker(raw) })),
  }),
  watchTicker: ({ id }) => hear('ticker', id),

  trades: ({ id }) => askTrades(id),
  // A quiet pair says nothing for hours.
  watchTrades: ({ id }) => ({ ...hear('trade', id), first: askTrades(id) }),

  book: ({ id }) =>
    get(`/orderbook?markets=${id}&count=${LEVELS}`, ([raw]: [UpbitBook]) =>
      book(raw),
    ),
  watchBook: ({ id }) => ({ ...hear('orderbook', id), keep: LEVELS }),

  account: upbitAccount,
}
