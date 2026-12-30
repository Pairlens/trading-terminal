// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Bitvavo, for coins.
 * Written from https://docs.bitvavo.com
 *
 * What is not obvious about it:
 * - A question to its socket that names one pair it does not know is refused
 *   whole, and it does not say which of our frames that was. So each topic has
 *   one of its own.
 * - Its books come with a number for each change, one after the other. When it
 *   starts its machinery anew that count begins again on the same connection.
 * - Times of a book are in nanoseconds.
 * - A page of the past leaves out the minutes in which nothing was traded.
 * - It has weeks and months when asked and none on the socket, so both are made
 *   of days.
 * - The smallest order in coins moves with the price. It is five euros, or five
 *   dollars, written in coins.
 * - Whoever asks too often is not answered for 15 minutes.
 */

import { bitvavoAccount, bitvavoAccountSocket } from './bitvavo-account'
import { plain, refusal, says, socket } from './bitvavo-shared'
import type { Ask, BookNews, ExchangeFile, News, SocketRule } from '../format'
import type { Candle, Level, Market, Ticker, Timeframe, Trade } from '../types'
import type { Frame } from './bitvavo-shared'

type Listed = {
  market: string
  status: string
  base: string
  quote: string
  tickSize: string
  quantityDecimals: number
  minOrderInQuoteAsset: string
  maxOrderInBaseAsset: string
}

/** Null is what it writes where nothing was traded in the last 24 hours. */
type Day = {
  market: string
  timestamp: number
  open: string | null
  high: string | null
  low: string | null
  last: string | null
  bid: string | null
  ask: string | null
  volume: string | null
  volumeQuote: string | null
}

type RawTrade = {
  id: string
  timestamp: number
  amount: string
  price: string
  /** What the one did who took it. */
  side: 'buy' | 'sell'
}

type RawCandle = [
  ts: number,
  open: string,
  high: string,
  low: string,
  close: string,
  volume: string,
]

type RawBook = {
  nonce: number
  bids: Array<[price: string, size: string]>
  asks: Array<[price: string, size: string]>
  timestamp: number
}

// Reading

const market = (raw: Listed): Market => ({
  id: raw.market,
  kind: 'spot',
  base: raw.base,
  quote: raw.quote,
  open: raw.status === 'trading',
  price: { step: plain(raw.tickSize) },
  size: {
    step: (10 ** -raw.quantityDecimals).toFixed(raw.quantityDecimals),
    max: plain(raw.maxOrderInBaseAsset),
    minWorth: plain(raw.minOrderInQuoteAsset),
  },
  contractSize: 1,
})

const above0 = (value: string | null): number | null =>
  Number(value) > 0 ? Number(value) : null

function day(raw: Day): Partial<Ticker> {
  const last = above0(raw.last)
  const open = above0(raw.open)
  return {
    ...(last === null ? {} : { last }),
    bid: above0(raw.bid),
    ask: above0(raw.ask),
    high24h: above0(raw.high),
    low24h: above0(raw.low),
    change24h: last && open ? (last / open - 1) * 100 : null,
    volume24h: Number(raw.volume),
    worth24h: Number(raw.volumeQuote),
    ts: raw.timestamp,
  }
}

const trade = (raw: RawTrade): Trade => ({
  id: raw.id,
  price: Number(raw.price),
  size: Number(raw.amount),
  side: raw.side,
  ts: raw.timestamp,
})

const candle = (raw: RawCandle): Candle => ({
  ts: raw[0],
  open: Number(raw[1]),
  high: Number(raw[2]),
  low: Number(raw[3]),
  close: Number(raw[4]),
  volume: Number(raw[5]),
})

const level = ([price, size]: [string, string]): Level => [
  Number(price),
  Number(size),
]

const book = (raw: RawBook): BookNews => ({
  bids: raw.bids.map(level),
  asks: raw.asks.map(level),
  seq: raw.nonce,
  ts: Math.floor(raw.timestamp / 1e6),
})

// Its socket

type Channel = 'book' | 'candles' | 'ticker' | 'ticker24h' | 'trades'
type Wanted = { name: Channel; market: string; interval?: string }

const topicOf = ({ name, market: id, interval }: Wanted): string =>
  [name, ...(interval ? [interval] : []), id].join(':')

const hear = (name: Channel, id: string, interval?: string) => {
  const ask: Wanted = { name, market: id, interval }
  return { name: topicOf(ask), ask }
}

const frames = (action: string, all: Array<Wanted>): Array<string> =>
  all.map(({ name, market: id, interval }) =>
    says(action, {
      channels: [
        { name, markets: [id], ...(interval ? { interval: [interval] } : {}) },
      ],
    }),
  )

/** It names the pair and not the topic, so all we wanted of it are refused. */
function notListed(frame: Frame, notes: Map<string, unknown>): Array<News> {
  const no = refusal(200, frame)
  const id = /^market parameter (\S+)/i.exec(frame.error ?? '')?.[1]
  if (!no || !id) return []
  return [...notes.keys()]
    .filter((topic) => topic.endsWith(`:${id}`))
    .map((on) => ({ on, refused: no.said ?? '' }))
}

function bookNews(frame: Frame, notes: Map<string, unknown>): Array<News> {
  const on = `book:${frame.market}`
  const news = book(frame as unknown as RawBook)
  const seq = news.seq as number
  const place = `count of ${frame.market}`
  const before = notes.get(place)
  notes.set(place, seq)
  return typeof before === 'number' && seq <= before
    ? [{ lost: 'It began to count its changes anew' }]
    : [{ on, book: { ...news, after: seq - 1 } }]
}

function news(frame: Frame, notes: Map<string, unknown>): Array<News> {
  const { event, market: id } = frame
  switch (event) {
    case 'book':
      return bookNews(frame, notes)
    case 'ticker24h':
      return (frame.data as Array<Day>).map((raw) => ({
        on: `ticker24h:${raw.market}`,
        ticker: day(raw),
      }))
    // Only what changed, and at once. The other one comes every second.
    case 'ticker': {
      const { lastPrice, bestBid, bestAsk } = frame
      const ticker: Partial<Ticker> = {
        ...(lastPrice ? { last: Number(lastPrice) } : {}),
        ...(bestBid ? { bid: Number(bestBid) } : {}),
        ...(bestAsk ? { ask: Number(bestAsk) } : {}),
      }
      return [{ on: `ticker:${id}`, ticker }]
    }
    case 'trade':
      return [
        { on: `trades:${id}`, trades: [trade(frame as unknown as RawTrade)] },
      ]
    case 'candle':
      return [
        {
          on: `candles:${frame.interval}:${id}`,
          candles: (frame.candle as Array<RawCandle>).map(candle),
        },
      ]
    default:
      return frame.errorCode ? notListed(frame, notes) : []
  }
}

const prices: SocketRule = {
  ...socket(news),
  room: 100,
  pace: { frames: 50, perMs: 1_000 },
  join: (all: Array<Wanted>, _, { notes }) => {
    for (const each of all) notes.set(topicOf(each), true)
    return frames('subscribe', all)
  },
  leave: (all: Array<Wanted>, _, { notes }) => {
    for (const each of all) notes.delete(topicOf(each))
    return frames('unsubscribe', all)
  },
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
  '6h': '6h',
  '8h': '8h',
  '12h': '12h',
  '1d': '1d',
}

const get = <T>(to: string, read: (answer: any) => T, weight = 1): Ask<T> => ({
  to: `/v2${to}`,
  read,
  weight,
})

const askTrades = (id: string): Ask<Array<Trade>> =>
  get(`/${id}/trades?limit=100`, (all: Array<RawTrade>) => all.map(trade), 5)

/** The most it gives to whoever asks. On the socket there is no end to it. */
const LEVELS = 1_000

const askBook = (id: string): Ask<BookNews> =>
  get(`/${id}/book?depth=${LEVELS}`, (raw: RawBook) => ({
    ...book(raw),
    whole: true,
    upTo: LEVELS,
  }))

export const bitvavo: ExchangeFile = {
  id: 'bitvavo',
  name: 'Bitvavo',
  kinds: ['spot'],
  // It has nowhere to practise.
  rest: ({ paper }) => (paper ? null : 'https://api.bitvavo.com'),
  // Half of what it allows, as others may ask from the same address.
  budget: { weight: 500, perMs: 60_000 },
  refusal,
  sockets: { prices, account: bitvavoAccountSocket },

  markets: () => [get('/markets', (all: Array<Listed>) => all.map(market))],
  guess: (base, quote, settle) =>
    settle
      ? null
      : {
          id: `${base}-${quote}`,
          kind: 'spot',
          base,
          quote,
          open: true,
          price: {},
          size: { step: '1' },
          contractSize: 1,
        },

  timeframes: TIMEFRAMES,
  folds: { '3m': '1m', '3d': '1d', '1w': '1d', '1M': '1d' },
  candlesPerAsk: 1_440,
  candles: ({ id }, every, { limit, before }) =>
    get(
      `/${id}/candles?interval=${TIMEFRAMES[every]}&limit=${limit}` +
        (before === null ? '' : `&end=${before}`),
      (all: Array<RawCandle>) => all.map(candle),
    ),
  watchCandles: ({ id }, every) => ({
    topics: [hear('candles', id, TIMEFRAMES[every])],
  }),

  ticker: ({ id }) => get(`/ticker/24h?market=${id}`, day),
  tickers: () => ({
    asks: [get('/ticker/24h', (all) => all, 25)],
    read: ([all]: [Array<Day>]) =>
      all.map((raw) => ({ id: raw.market, ticker: day(raw) })),
  }),
  watchTicker: ({ id }) => ({
    topics: [hear('ticker24h', id), hear('ticker', id)],
  }),

  trades: ({ id }) => askTrades(id),
  // Most pairs say nothing for minutes.
  watchTrades: ({ id }) => ({
    topics: [hear('trades', id)],
    first: askTrades(id),
  }),

  book: ({ id }) => askBook(id),
  watchBook: ({ id }) => ({
    topics: [hear('book', id)],
    whole: askBook(id),
    keep: LEVELS,
  }),

  account: bitvavoAccount,
}
