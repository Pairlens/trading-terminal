// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What ByBit's coins and its futures have in common, which is nearly all of
 * it: one API that is told in every request which of the two is meant. They
 * are two files because their markets have the same names. BTCUSDT is a pair of
 * coins and a perpetual.
 */

import { decimal, writeDecimal } from '../core/decimal'
import { isEuropean } from '../core/europe'
import type {
  Ask,
  BookNews,
  ExchangeFile,
  News,
  Refusal,
  SocketRule,
  Where,
} from '../format'
import type { Candle, Level, Market, Side, Ticker, Trade } from '../types'

/** What a request is about, in its own word for it. */
export type Category = 'spot' | 'linear'

type BybitSide = 'Buy' | 'Sell'
type BybitCandle = [
  opened: string,
  open: string,
  high: string,
  low: string,
  close: string,
  volume: string,
  ...rest: Array<string>,
]
type BybitCandleNews = {
  start: number
  open: string
  high: string
  low: string
  close: string
  volume: string
}
type BybitTrade = {
  execId: string
  price: string
  size: string
  side: BybitSide
  time: string
}
type BybitTradeNews = {
  i: string
  T: number
  p: string
  v: string
  S: BybitSide
}
/** Coins have no more than the first eight. */
export type BybitTicker = {
  symbol: string
  lastPrice: string
  price24hPcnt: string
  highPrice24h: string
  lowPrice24h: string
  volume24h: string
  turnover24h: string
  bid1Price?: string
  ask1Price?: string
  markPrice?: string
  indexPrice?: string
  fundingRate?: string
  nextFundingTime?: string
  fundingIntervalHour?: string
  singleOpenInterest?: string
}
type BybitBook = {
  b: Array<[price: string, size: string]>
  a: Array<[price: string, size: string]>
  u: number
  ts?: number
}

// Where it is

/**
 * Coins of the ByBit company somebody is a customer of. Its European one is an
 * exchange of its own, with other pairs and other accounts.
 */
export function hostOf(category: Category, { region, paper }: Where): string {
  if (paper) return 'testnet.bybit.com'
  return category === 'spot' && isEuropean(region) ? 'bybit.eu' : 'bybit.com'
}

export const restOf =
  (category: Category) =>
  (where: Where): string =>
    `https://api${where.paper ? '-' : '.'}${hostOf(category, where)}`

export const socketOf =
  (category: Category, path: string) =>
  (where: Where): string =>
    `wss://stream${where.paper ? '-' : '.'}${hostOf(category, where)}/v5/${path}`

/** 600 requests in five seconds from one address, and then ten minutes of none. */
export const BUDGET: ExchangeFile['budget'] = { weight: 500, perMs: 5_000 }

// Requests

export type Fields = Record<string, string | number | undefined>

const query = (path: string, about: Fields): string =>
  `/v5${path}?${Object.entries(about)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
    .join('&')
    // Words in a row, as its manual writes them. The signature is of this text.
    .replaceAll('%2C', ',')}`

/** `at` is when it answered. Not every list says it itself. */
export const get = <T>(
  path: string,
  about: Fields,
  read: (result: any, at: number) => T,
): Ask<T> => ({
  to: query(path, about),
  read: ({ result, time }) => read(result, time),
})

type BybitList = { list: Array<unknown>; nextPageCursor?: string }

/**
 * A list in pages. It names a next one even when this one was the last, so one
 * that is not full ends it. The name is written for an address already.
 */
export const pages = <T>(
  path: string,
  about: Fields & { limit: number },
  read: (all: Array<any>, at: number) => T,
): Ask<T> => {
  const to = query(path, about)
  return {
    to,
    next: ({ result }: { result: BybitList }) =>
      result.nextPageCursor && result.list.length >= about.limit
        ? `${to}&cursor=${result.nextPageCursor}`
        : null,
    read: (all: Array<{ result: BybitList; time: number }>) =>
      read(
        all.flatMap(({ result }) => result.list),
        all[0].time,
      ),
  }
}

// Reading

export const plain = (text: string): string => writeDecimal(decimal(text))

/** Zero and nothing at all are both how it says that there is none. */
export const above0 = (text: string | undefined): number | null =>
  Number(text) > 0 ? Number(text) : null

export const sideOf = (side: BybitSide): Side =>
  side === 'Buy' ? 'buy' : 'sell'

const candle = (raw: BybitCandle): Candle => ({
  ts: Number(raw[0]),
  open: Number(raw[1]),
  high: Number(raw[2]),
  low: Number(raw[3]),
  close: Number(raw[4]),
  volume: Number(raw[5]),
})

const candleNews = (raw: BybitCandleNews): Candle => ({
  ts: raw.start,
  open: Number(raw.open),
  high: Number(raw.high),
  low: Number(raw.low),
  close: Number(raw.close),
  volume: Number(raw.volume),
})

const trade = (raw: BybitTrade): Trade => ({
  id: raw.execId,
  price: Number(raw.price),
  size: Number(raw.size),
  side: sideOf(raw.side),
  ts: Number(raw.time),
})

const tradeNews = (raw: BybitTradeNews): Trade => ({
  id: raw.i,
  price: Number(raw.p),
  size: Number(raw.v),
  side: sideOf(raw.S),
  ts: raw.T,
})

const number = (text: string): number => Number(text)
const TICKER: Partial<
  Record<keyof BybitTicker, [keyof Ticker, (text: string) => number | null]>
> = {
  lastPrice: ['last', number],
  bid1Price: ['bid', above0],
  ask1Price: ['ask', above0],
  highPrice24h: ['high24h', above0],
  lowPrice24h: ['low24h', above0],
  volume24h: ['volume24h', number],
  turnover24h: ['worth24h', number],
  // A share of one: -0.0123 is 1.23% down.
  price24hPcnt: [
    'change24h',
    (text) => Number((number(text) * 100).toFixed(6)),
  ],
  markPrice: ['mark', above0],
  indexPrice: ['index', above0],
  fundingRate: ['funding', number],
  // `openInterest` counts what is held twice, once for each side.
  singleOpenInterest: ['openInterest', number],
}

/** Only what it says: the stream of a future leaves out what has not changed. */
export function ticker(raw: Partial<BybitTicker>, at: number): Partial<Ticker> {
  const found: Partial<Ticker> = { ts: at }
  for (const [name, [as, read]] of Object.entries(TICKER)) {
    const text = raw[name as keyof BybitTicker]
    if (text !== undefined && text !== '') found[as] = read(text) as number
  }
  return found
}

const level = ([price, size]: [string, string]): Level => [
  Number(price),
  Number(size),
]

const LEVELS = 200

const book = (raw: BybitBook, whole: boolean, ts?: number): BookNews => ({
  bids: raw.b.map(level),
  asks: raw.a.map(level),
  whole,
  seq: raw.u,
  // Every message counts one up.
  ...(whole ? {} : { after: raw.u - 1 }),
  ts: ts ?? raw.ts,
})

export const TIMEFRAMES: ExchangeFile['timeframes'] = {
  '1m': '1',
  '3m': '3',
  '5m': '5',
  '15m': '15',
  '30m': '30',
  '1h': '60',
  '2h': '120',
  '4h': '240',
  '6h': '360',
  '12h': '720',
  '1d': 'D',
  '1w': 'W',
  '1M': 'M',
}

// The socket for prices

const topicOf = (kind: string, { id }: Market) => {
  const name = `${kind}.${id}`
  return { name, ask: name, socket: 'prices' }
}

type BybitFrame = {
  topic?: string
  type?: 'snapshot' | 'delta'
  data?: any
  ts?: number
  op?: string
  success?: boolean
  ret_msg?: string
  req_id?: string
}

function news({ topic: on = '', type, data, ts }: BybitFrame): Array<News> {
  const [kind, depth] = on.split('.')
  switch (kind) {
    case 'tickers':
      return [{ on, ticker: ticker(data, ts as number) }]
    case 'orderbook':
      if (depth === '1') {
        const [bid, ask] = [data.b, data.a].map((side) => above0(side[0]?.[0]))
        return [{ on, ticker: { bid, ask, ts } }]
      }
      return [{ on, book: book(data, type === 'snapshot', ts) }]
    case 'publicTrade':
      return [{ on, trades: data.map(tradeNews) }]
    case 'kline':
      return [{ on, candles: data.map(candleNews) }]
    default:
      return []
  }
}

export const PING: SocketRule['ping'] = {
  everyMs: 18_000,
  frame: () => '{"op":"ping"}',
}

/** Coins answer one way, and futures and accounts another. */
export const isPong = ({ op, ret_msg }: BybitFrame): boolean =>
  op === 'pong' || ret_msg === 'pong'

/** The answer has the number of the request in it, so that is its name. */
export const spell =
  (op: 'subscribe' | 'unsubscribe') =>
  (topics: Array<string>): Array<string> => [
    JSON.stringify({ req_id: topics[0], op, args: topics }),
  ]

const ASKED_TWICE = /already subscribed/i

export const priceSocket = (category: Category): SocketRule => ({
  url: socketOf(category, `public/${category}`),
  ping: PING,
  room: 200,
  // It takes all of a request or none of it, and says no to one bad name.
  perFrame: 1,
  pace: { frames: 20, perMs: 1_000 },
  join: spell('subscribe'),
  leave: spell('unsubscribe'),
  read: (frame: BybitFrame) => {
    if (isPong(frame)) return ['pong']
    if (frame.topic) return news(frame)
    const { op, success, ret_msg: said = '', req_id: on } = frame
    const isNo = op === 'subscribe' && success === false
    return isNo && on && !ASKED_TWICE.test(said) ? [{ on, refused: said }] : []
  },
})

// What both files say in the same words

export function reads(category: Category) {
  const of = ({ id }: Market) => ({ category, symbol: id })
  const priceOf = (market: Market) =>
    get('/market/tickers', of(market), ({ list }, at) => ticker(list[0], at))
  const lastTrades = (market: Market) =>
    get(
      '/market/recent-trade',
      // More of a coin are refused.
      { ...of(market), limit: category === 'spot' ? 60 : 100 },
      ({ list }) => list.map(trade),
    )
  return {
    budget: BUDGET,
    refusal,
    rest: restOf(category),
    timeframes: TIMEFRAMES,
    candlesPerAsk: 1_000,
    writesQuiet: true,
    candles: (market, every, { limit, before }) =>
      get(
        '/market/kline',
        {
          ...of(market),
          interval: TIMEFRAMES[every],
          limit,
          end: before === null ? undefined : before - 1,
        },
        ({ list }) => list.map(candle),
      ),
    watchCandles: (market, every) => ({
      topics: [topicOf(`kline.${TIMEFRAMES[every]}`, market)],
    }),
    ticker: priceOf,
    tickers: () => ({
      asks: [
        get('/market/tickers', { category }, ({ list }, at) =>
          list.map((raw: BybitTicker) => ({
            id: raw.symbol,
            ticker: ticker(raw, at),
          })),
        ),
      ],
      read: ([all]) => all,
    }),
    watchTicker: (market) => ({
      topics: [
        topicOf('tickers', market),
        // The price of a coin comes without the best bid and ask.
        ...(category === 'spot' ? [topicOf('orderbook.1', market)] : []),
      ],
    }),
    trades: lastTrades,
    watchTrades: (market) => ({
      topics: [topicOf('publicTrade', market)],
      first: lastTrades(market),
    }),
    book: (market) =>
      get('/market/orderbook', { ...of(market), limit: LEVELS }, (raw) =>
        book(raw, true),
      ),
    watchBook: (market) => ({
      topics: [topicOf(`orderbook.${LEVELS}`, market)],
      keep: LEVELS,
    }),
  } satisfies Partial<ExchangeFile>
}

// No

const ABOUT_KEY = new Set([10003, 10004, 10005, 10007, 10010, 33004])
const NOT_THERE = new Set([
  110001, 110008, 110010, 170139, 170142, 170143, 170190, 170213,
])
const UNLISTED = new Set([10029, 110074, 170121])
const NOT_HERE = new Set([10009, 10024, 110132, 170209, 170348])
const TOO_OFTEN = new Set([10006, 10018, 10429, 170222])
/** Of its own: it may have done it all the same. */
const TROUBLE = new Set([
  10000, 10016, 170001, 170007, 170032, 170146, 170147, 170234, 177002,
])
const CLOCK = 10002
/** Said of anything that is wrong with a request, so its words count. */
const WRONG = 10001
/** The leverage is what it was asked to be. */
const NO_CHANGE = 110043
/** What its door keeper wants to be left alone for. */
const TEN_MINUTES = 600_000

export function refusal(status: number, answer: any): Refusal | null {
  const code: unknown = answer?.retCode
  if (typeof code !== 'number') return atTheDoor(status, answer)
  if (code === 0 || code === NO_CHANGE) return null
  const said: string | undefined = answer.retMsg || undefined
  if (code === WRONG) return wrong(said)
  if (NOT_THERE.has(code)) return { kind: 'gone', said }
  if (UNLISTED.has(code)) return { kind: 'unlisted', said }
  if (NOT_HERE.has(code)) return { kind: 'region', said }
  // What one account may ask is counted by the second.
  if (TOO_OFTEN.has(code)) return { kind: 'busy', said, retryAfterMs: 1_000 }
  if (TROUBLE.has(code) || status >= 500) return { kind: 'network', said }
  if (ABOUT_KEY.has(code)) return { kind: 'key', said: `${said} (${code})` }
  if (code === CLOCK) {
    return { kind: 'refused', said: `${said}. The clock of this device is off` }
  }
  return { kind: 'refused', said }
}

function wrong(said = ''): Refusal {
  if (/not supported symbol|symbol invalid|invalid symbol/i.test(said)) {
    return { kind: 'unlisted', said }
  }
  if (/position idx/i.test(said)) {
    // Every order there names the side it is for, and closing is another order.
    return {
      kind: 'refused',
      said: 'This account is in hedge mode, and only one-way mode works here. It is a setting on ByBit',
    }
  }
  return { kind: 'refused', said: said || undefined }
}

/** Not from the exchange, but from who stands in front of it. */
function atTheDoor(status: number, answer: unknown): Refusal | null {
  if (status !== 403) return null
  const words = typeof answer === 'string' ? answer : JSON.stringify(answer)
  return /country/i.test(words)
    ? { kind: 'region' }
    : { kind: 'busy', retryAfterMs: TEN_MINUTES }
}
