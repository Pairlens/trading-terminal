// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What Binance's spot exchange and its futures exchange have in common.
 *
 * They are two APIs with addresses, limits and accounts of their own that spell
 * most things the same way. So each has a file, and this is not an exchange.
 */

import { decimal, writeDecimal } from '../core/decimal'
import { digest, hex, hmacSha256 } from '../core/hmac'
import type {
  Ask,
  BookNews,
  ExchangeFile,
  News,
  Refusal,
  Signature,
  SocketRule,
  Where,
} from '../format'
import type {
  Candle,
  Key,
  Level,
  OrderState,
  Side,
  Ticker,
  Trade,
} from '../types'

export type BinanceCandle = [
  opened: number,
  open: string,
  high: string,
  low: string,
  close: string,
  volume: string,
  ...rest: Array<unknown>,
]
export type BinanceTrade = {
  a: number
  p: string
  q: string
  T: number
  /** The one who bought had been waiting, so somebody sold to them. */
  m: boolean
}
/** Of the last 24 hours. Futures leave the best prices out. */
export type BinanceDay = {
  symbol: string
  lastPrice: string
  priceChangePercent: string
  bidPrice?: string
  askPrice?: string
  highPrice: string
  lowPrice: string
  volume: string
  quoteVolume: string
  closeTime: number
}
type BinanceDayNews = {
  E: number
  c: string
  P: string
  b?: string
  a?: string
  h: string
  l: string
  v: string
  q: string
}
export type BinanceBook = {
  lastUpdateId: number
  bids: Array<[price: string, size: string]>
  asks: Array<[price: string, size: string]>
  T?: number
}
type BinanceBookNews = {
  E: number
  U: number
  u: number
  pu?: number
  b: BinanceBook['bids']
  a: BinanceBook['asks']
}
type BinanceFilter = { filterType: string } & Record<string, string>

export const get = <T>(
  path: string,
  weight: number,
  read: (answer: any) => T,
): Ask<T> => ({ to: path, weight, read })

/** Its names go into addresses, and some of them are written in Chinese. */
export const named = (symbol: string): string =>
  `symbol=${encodeURIComponent(symbol)}`

/** Zeros at the end mean nothing: 0.01000000 is 0.01. */
export const plain = (text: string): string => writeDecimal(decimal(text))

/** Nobody bids zero. It is how Binance says that nobody bids. */
export const above0 = (text: string | undefined): number | null =>
  Number(text) > 0 ? Number(text) : null

export const candle = (raw: BinanceCandle): Candle => ({
  ts: raw[0],
  open: Number(raw[1]),
  high: Number(raw[2]),
  low: Number(raw[3]),
  close: Number(raw[4]),
  volume: Number(raw[5]),
})

/**
 * What one order took from several others at one price is one trade here. Both
 * the list and the stream count that way, with the same numbers.
 */
export const trade = ({ a, p, q, T, m }: BinanceTrade): Trade => ({
  id: String(a),
  price: Number(p),
  size: Number(q),
  side: m ? 'sell' : 'buy',
  ts: T,
})

export const day = (raw: BinanceDay): Partial<Ticker> => ({
  last: Number(raw.lastPrice),
  bid: above0(raw.bidPrice),
  ask: above0(raw.askPrice),
  high24h: above0(raw.highPrice),
  low24h: above0(raw.lowPrice),
  change24h: Number(raw.priceChangePercent),
  volume24h: Number(raw.volume),
  worth24h: Number(raw.quoteVolume),
  ts: raw.closeTime,
})

const dayNews = (raw: BinanceDayNews): Partial<Ticker> => ({
  last: Number(raw.c),
  bid: above0(raw.b),
  ask: above0(raw.a),
  high24h: above0(raw.h),
  low24h: above0(raw.l),
  change24h: Number(raw.P),
  volume24h: Number(raw.v),
  worth24h: Number(raw.q),
  ts: raw.E,
})

const level = ([price, size]: [string, string]): Level => [
  Number(price),
  Number(size),
]

/**
 * Its stream tells of changes at any price, however far away. A book that was
 * asked for ends after so many levels, so it says where that is.
 */
export const wholeBook =
  (upTo: number) =>
  (raw: BinanceBook): BookNews => ({
    whole: true,
    bids: raw.bids.map(level),
    asks: raw.asks.map(level),
    seq: raw.lastUpdateId,
    upTo,
    ts: raw.T,
  })

/** A change covers several numbers, and futures name the one before as well. */
const bookNews = (raw: BinanceBookNews): BookNews => ({
  bids: raw.b.map(level),
  asks: raw.a.map(level),
  from: raw.U,
  seq: raw.u,
  after: raw.pu,
  ts: raw.E,
})

/** One of the rules a market has for its orders. */
export const rule = (
  filters: Array<BinanceFilter>,
  ...names: Array<string>
): Record<string, string | undefined> =>
  filters.find(({ filterType }) => names.includes(filterType)) ?? {}

export const TIMEFRAMES: ExchangeFile['timeframes'] = {
  '1m': '1m',
  '3m': '3m',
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
  '3d': '3d',
  '1w': '1w',
  '1M': '1M',
}

// Its streams

/** `symbol@kind`, all in small letters. It never says that it has no such stream. */
export const stream = (symbol: string, kind: string, socket: string) => {
  const name = `${symbol.toLowerCase()}@${kind}`
  return { topics: [{ name, ask: name, socket }] }
}

/** Numbers of frames, to know the answers by. */
const ASKED = 1
const PING = 2

const spell = (method: string) => (params: Array<string>) => [
  JSON.stringify({ method, params, id: ASKED }),
]

/** Asks what kind of connection this is. That it answers is what counts. */
export const pingFrame = (id: number = PING): string =>
  JSON.stringify({ method: 'GET_PROPERTY', params: ['combined'], id })

type BinanceFrame = {
  id?: number
  stream?: string
  data?: { e: string } & Record<string, any>
  e?: string
}

function news({ stream: on, data }: BinanceFrame): Array<News> {
  if (!on || !data) return []
  switch (data.e) {
    case '24hrTicker':
      return [{ on, ticker: dayNews(data as unknown as BinanceDayNews) }]
    case 'aggTrade':
      return [{ on, trades: [trade(data as unknown as BinanceTrade)] }]
    case 'depthUpdate':
      return [{ on, book: bookNews(data as unknown as BinanceBookNews) }]
    case 'kline': {
      const { t, o, h, l, c, v } = data.k
      return [{ on, candles: [candle([t, o, h, l, c, v])] }]
    }
    default:
      return []
  }
}

/** A socket for prices. It wants few frames a second, with much in each. */
export const priceSocket = (url: (where: Where) => string): SocketRule => ({
  url,
  ping: { everyMs: 20_000, frame: () => pingFrame() },
  room: 200,
  perFrame: 100,
  // Spot hangs up after five in a second, and its own pings count.
  pace: { frames: 3, perMs: 1_000 },
  join: spell('SUBSCRIBE'),
  leave: spell('UNSUBSCRIBE'),
  read: (frame: BinanceFrame) => {
    if (frame.id === PING) return ['pong']
    // Ten minutes before it restarts, and after a day at the latest.
    if ((frame.data?.e ?? frame.e) === 'serverShutdown') {
      return [{ lost: 'Binance restarts this connection' }]
    }
    return news(frame)
  },
})

// Accounts

/** How long after we sent it a request may still arrive. */
const LATE_MS = 5_000

/** Everything goes into the address, orders too, and the signature last. */
export function signed(
  { to, headers }: Pick<Ask<unknown>, 'to' | 'headers'>,
  key: Key,
  at: number,
): Signature {
  const [path, said = ''] = to.split('?')
  const all = `${said}${said && '&'}recvWindow=${LATE_MS}&timestamp=${at}`
  return {
    to: `${path}?${all}&signature=${hex(hmacSha256(key.secret, all))}`,
    headers: { ...headers, ...whoAsks(key) },
  }
}

export const whoAsks = (key: Key): Record<string, string> => ({
  'X-MBX-APIKEY': key.apiKey,
})

type Fields = Record<string, string | number | boolean | undefined>

export const fields = (all: Fields): string =>
  Object.entries(all)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
    .join('&')

export const own = <T>(
  path: string,
  about: Fields,
  weight: number,
  read: (answer: any) => T,
): Ask<T> => {
  const query = fields(about)
  return {
    ...get(query ? `${path}?${query}` : path, weight, read),
    signed: true,
  }
}

/** Something that changes the account. */
export const act = <T>(
  method: 'POST' | 'DELETE',
  path: string,
  about: Fields,
  read: (answer: any) => T,
): Ask<T> => ({ ...own(path, about, 1, read), method, urgent: true })

const NOT_THERE = new Set([-2011, -2013])
const ABOUT_KEY = new Set([-1002, -1022, -2008, -2014, -2015])
const TOO_OFTEN = new Set([-1003, -1015])
/** "Status unknown": it may have done it all the same. */
const NOBODY_KNOWS = new Set([-1001, -1006, -1007])
/** "Server is currently overloaded": it did not, and may a moment later. */
const OVERLOADED = -1008
const CLOCK = -1021
const BOTH_WAYS = -4061
const UNLISTED = -1121

export function refusal(status: number, answer: any): Refusal | null {
  const code: unknown = answer?.code
  // A yes may have a code as well: 200.
  if (typeof code !== 'number' || code >= 0) return null
  const said: string | undefined = answer.msg || undefined
  if (code === UNLISTED) return { kind: 'unlisted', said }
  if (NOT_THERE.has(code)) return { kind: 'gone', said }
  if (TOO_OFTEN.has(code) || status === 429 || status === 418) {
    return { kind: 'busy', said }
  }
  if (code === OVERLOADED) return { kind: 'busy', said, retryAfterMs: 1_000 }
  if (NOBODY_KNOWS.has(code) || status >= 500) return { kind: 'network', said }
  if (ABOUT_KEY.has(code)) return { kind: 'key', said: `${said} (${code})` }
  if (code === CLOCK) {
    return { kind: 'refused', said: `${said} The clock of this device is off` }
  }
  if (code === BOTH_WAYS) {
    // Every order there names the side it is for, and closing is another order.
    return {
      kind: 'refused',
      said: 'This account is in hedge mode, and only one-way mode works here. It is a setting on Binance',
    }
  }
  return { kind: 'refused', said }
}

export const sideOf = (side: 'BUY' | 'SELL'): Side =>
  side === 'BUY' ? 'buy' : 'sell'

const STATES: Record<string, OrderState> = {
  FILLED: 'filled',
  CANCELED: 'cancelled',
  EXPIRED: 'cancelled',
  EXPIRED_IN_MATCH: 'cancelled',
  REJECTED: 'refused',
}
export const stateOf = (status: string): OrderState => STATES[status] ?? 'open'

/** Prices of nothing are zero, and so is a trigger that is not there. */
export const priceOrNull = (text: string | undefined): string | null =>
  above0(text) === null ? null : plain(text as string)

/** 36 letters, digits, dashes and lines. A pair puts two more behind it. */
export const ownId = (id: string): string =>
  /^[\w-]{1,34}$/.test(id) ? id : hex(digest(id).slice(0, 16))
