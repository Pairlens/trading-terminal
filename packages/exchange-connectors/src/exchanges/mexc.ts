// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * MEXC, for coins.
 * Written from https://www.mexc.com/api-docs/spot-v3/introduction
 *
 * What is not obvious about it:
 * - No web page may read a word of it, not even prices.
 * - What its socket says is packed, and the numbers of the fields are in
 *   `mexc-shared.ts`. Only the answers to what we ask there are text.
 * - Its trades have a side and it means nothing. On 30 December 2026 we held them
 *   against the best bid and ask, on seven pairs, only while the book stood
 *   still: those that sold hit the ask as often as those that bought. So there
 *   are no trades here.
 * - A question for candles until some moment gets the newest ones, as if it had
 *   said nothing. Only with a beginning as well does it look back, and then the
 *   first of them come and not the last. The end is not in the answer.
 * - A minute without a trade is in its history. Candles of a minute go back 30
 *   days, those of 5 to 30 minutes a year, the others to the start.
 * - The change of a day on its socket is since midnight in some time zone, or
 *   over 24 hours for whoever asks for the zone `24H`.
 * - The price of one pair by request takes as much of the budget as all of them.
 * - A book by request ends after so many levels, and its stream does not.
 */

import { SPAN_MS } from '../format'
import { mexcAccount, mexcAccountSocket } from './mexc-account'
import {
  ENVELOPE,
  HOST,
  above0,
  coinOf,
  get,
  named,
  plain,
  refusal,
  socket,
} from './mexc-shared'
import type { Packed } from '../core/protobuf'
import type { Ask, BookNews, ExchangeFile, News, Topic } from '../format'
import type { Candle, Level, Market, Ticker, Timeframe } from '../types'

type MexcMarket = {
  symbol: string
  /** "1" is open. */
  status: string
  /** By a program, that is. Whoever sits there may all the same. */
  isSpotTradingAllowed: boolean
  baseAsset: string
  quoteAsset: string
  /** How many decimals a size has, and a price. */
  baseAssetPrecision: number
  quotePrecision: number
  /** Not a precision: the smallest size, and the least an order is worth. */
  baseSizePrecision: string
  quoteAmountPrecision: string
  orderTypes: Array<string>
  filters: Array<{ filterType: string; bidMultiplierUp?: string }>
}
type MexcCandle = [
  opened: number,
  open: string,
  high: string,
  low: string,
  close: string,
  volume: string,
  ...rest: Array<unknown>,
]
type MexcDay = {
  symbol: string
  lastPrice: string
  /** A fraction, whatever it is called. */
  priceChangePercent: string
  bidPrice: string | null
  askPrice: string | null
  highPrice: string
  lowPrice: string
  volume: string
  quoteVolume: string | null
  closeTime: number
}
type MexcBook = {
  lastUpdateId: number
  bids: Array<[price: string, size: string]>
  asks: Array<[price: string, size: string]>
  timestamp?: number
}

const stepOf = (decimals: number): string =>
  decimals > 0 ? `0.${'0'.repeat(decimals - 1)}1` : '1'

/** When it names no band. The widest it has. */
const NO_BAND = '0.5'

function market(raw: MexcMarket): Market {
  const min = above0(raw.baseSizePrecision)
  const minWorth = above0(raw.quoteAmountPrecision)
  const band = raw.filters.find(
    ({ filterType }) => filterType === 'PERCENT_PRICE_BY_SIDE',
  )
  return {
    id: raw.symbol,
    kind: 'spot',
    base: coinOf(raw.baseAsset),
    quote: raw.quoteAsset,
    open: raw.status === '1' && raw.isSpotTradingAllowed,
    price: { step: stepOf(raw.quotePrecision) },
    size: {
      step: stepOf(raw.baseAssetPrecision),
      ...(min ? { min: plain(raw.baseSizePrecision) } : {}),
      ...(minWorth ? { minWorth: plain(raw.quoteAmountPrecision) } : {}),
    },
    contractSize: 1,
    own: {
      band: Number(band?.bidMultiplierUp ?? NO_BAND),
      ...(raw.orderTypes.includes('MARKET') ? {} : { onlyLimit: true }),
    },
  }
}

const candle = (raw: MexcCandle): Candle => ({
  ts: raw[0],
  open: Number(raw[1]),
  high: Number(raw[2]),
  low: Number(raw[3]),
  close: Number(raw[4]),
  volume: Number(raw[5]),
})

const inPercent = (fraction: string): number =>
  Number((Number(fraction) * 100).toFixed(4))

const day = (raw: MexcDay): Partial<Ticker> => ({
  last: Number(raw.lastPrice),
  bid: above0(raw.bidPrice),
  ask: above0(raw.askPrice),
  high24h: above0(raw.highPrice),
  low24h: above0(raw.lowPrice),
  change24h: inPercent(raw.priceChangePercent),
  volume24h: Number(raw.volume),
  worth24h: raw.quoteVolume === null ? null : Number(raw.quoteVolume),
  ts: raw.closeTime,
})

const level = ([price, size]: [string, string]): Level => [
  Number(price),
  Number(size),
]

const bookOf = (symbol: string, levels: number): Ask<BookNews> =>
  get(`/depth?${named(symbol)}&limit=${levels}`, 3, (raw: MexcBook) => ({
    whole: true,
    bids: raw.bids.map(level),
    asks: raw.asks.map(level),
    seq: raw.lastUpdateId,
    upTo: levels,
    ts: raw.timestamp,
  }))

// What it streams

const topic = (kind: string, ...about: Array<string>): Topic => {
  const name = ['spot', `public.${kind}.v3.api.pb`, ...about].join('@')
  return { name, ask: name, socket: 'prices' }
}

const levels = (side: Array<Packed>): Array<Level> =>
  side.map((each): Level => [Number(each.text(1)), Number(each.text(2))])

const change = (raw: Packed, ts: number): BookNews => ({
  asks: levels(raw.each(1)),
  bids: levels(raw.each(2)),
  from: Number(raw.text(4)),
  seq: Number(raw.text(5)),
  ts,
})

const candleNews = (raw: Packed): Candle => ({
  // In seconds, and everything else of theirs is in milliseconds.
  ts: raw.number(2) * 1_000,
  open: Number(raw.text(3)),
  close: Number(raw.text(4)),
  high: Number(raw.text(5)),
  low: Number(raw.text(6)),
  volume: Number(raw.text(7)),
})

const dayNews = (raw: Packed, ts: number): Partial<Ticker> => ({
  last: Number(raw.text(2)),
  change24h: inPercent(raw.text(4)),
  high24h: above0(raw.text(5)),
  low24h: above0(raw.text(6)),
  // The other way round than one would think.
  worth24h: Number(raw.text(7)),
  volume24h: Number(raw.text(8)),
  ts,
})

const best = (raw: Packed): Partial<Ticker> => ({
  bid: above0(raw.text(1)),
  ask: above0(raw.text(3)),
})

function news(message: Packed, on: string): News | null {
  const ts = message.number(ENVELOPE.sentAt) || Date.now()
  const said = (field: number) => message.one(field)
  const book = said(ENVELOPE.book)
  if (book) return { on, book: change(book, ts) }
  const bestNow = said(ENVELOPE.best)
  if (bestNow) return { on, ticker: { ...best(bestNow), ts } }
  const dayNow = said(ENVELOPE.day)
  if (dayNow) return { on, ticker: dayNews(dayNow, ts) }
  const bar = said(ENVELOPE.candle)
  return bar && { on, candles: [candleNews(bar)] }
}

/** What its socket calls them. Requests have other names for the same. */
const ON_SOCKET: Partial<Record<Timeframe, string>> = {
  '1m': 'Min1',
  '5m': 'Min5',
  '15m': 'Min15',
  '30m': 'Min30',
  '1h': 'Min60',
  '4h': 'Hour4',
  '8h': 'Hour8',
  '1d': 'Day1',
  '1w': 'Week1',
  '1M': 'Month1',
}

const PER_ASK = 500
/** The longest month. One of 30 days would leave some of them out. */
const MONTH_MS = 31 * SPAN_MS['1d']

export const mexc: ExchangeFile = {
  id: 'mexc',
  name: 'MEXC',
  kinds: ['spot'],
  // It has nowhere to practise. A paper order is looked over by the real one.
  rest: () => HOST,
  needsApp: true,
  budget: { weight: 300, perMs: 10_000 },
  sockets: {
    prices: socket(() => 'wss://wbs-api.mexc.com/ws', news),
    account: mexcAccountSocket,
  },
  refusal,

  markets: () => [
    get('/exchangeInfo', 25, ({ symbols }: { symbols: Array<MexcMarket> }) =>
      symbols.map(market),
    ),
  ],
  guess: (base, quote, settle) =>
    settle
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

  timeframes: {
    '1m': '1m',
    '5m': '5m',
    '15m': '15m',
    '30m': '30m',
    '1h': '60m',
    '4h': '4h',
    '8h': '8h',
    '1d': '1d',
    '1w': '1W',
    '1M': '1M',
  },
  folds: { '2h': '1h' },
  candlesPerAsk: PER_ASK,
  writesQuiet: true,
  candles: ({ id }, every, { limit, before }) => {
    const about = `/klines?${named(id)}&interval=${mexc.timeframes[every]}`
    const read = (all: Array<MexcCandle>) => all.map(candle)
    if (before === null) return get(`${about}&limit=${limit}`, 1, read)
    const from = before - limit * (every === '1M' ? MONTH_MS : SPAN_MS[every])
    return get(
      `${about}&startTime=${from}&endTime=${before}&limit=${PER_ASK}`,
      1,
      read,
    )
  },
  watchCandles: ({ id }, every) => ({
    topics: [topic('kline', id, ON_SOCKET[every] ?? '')],
  }),

  ticker: ({ id }) => get(`/ticker/24hr?${named(id)}`, 25, day),
  tickers: () => ({
    asks: [get('/ticker/24hr', 25, (all) => all)],
    read: ([all]: [Array<MexcDay>]) =>
      all.map((raw) => ({ id: raw.symbol, ticker: day(raw) })),
  }),
  // It says the day once a second, also of a pair that nobody trades. So there
  // is no need to ask for the first one.
  watchTicker: ({ id }) => ({
    topics: [
      topic('miniTicker', id, '24H'),
      topic('aggre.bookTicker', '100ms', id),
    ],
  }),

  book: ({ id }) => bookOf(id, 1_000),
  watchBook: ({ id }) => ({
    topics: [topic('aggre.depth', '100ms', id)],
    first: bookOf(id, 100),
    whole: bookOf(id, 1_000),
  }),

  account: mexcAccount,
}
