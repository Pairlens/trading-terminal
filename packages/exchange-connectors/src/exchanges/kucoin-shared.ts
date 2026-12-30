// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What KuCoin's coins and its futures have in common.
 *
 * It has two generations of everything next to each other, and neither can do
 * it all:
 * - The new one has the books, the trades and the lists of markets, on sockets
 *   that ask for nothing. Its candles count what was traded twice, once for who
 *   bought and once for who sold.
 * - The older one has the candles that count it once, and the figures of the
 *   last 24 hours on its socket. The address of that one is handed out.
 *
 * What was traded in 24 hours it counts twice in both, and says so. Here that
 * number is KuCoin's own.
 */

import { decimal, writeDecimal } from '../core/decimal'
import type {
  Ask,
  BookNews,
  News,
  Refusal,
  SocketAddress,
  SocketRule,
  Topic,
} from '../format'
import type { TroubleKind } from '../errors'
import type { Candle, Level, Side, Ticker, Timeframe, Trade } from '../types'

export type TradeType = 'SPOT' | 'FUTURES'

export type KucoinPrice = {
  symbol: string
  lastPrice: string
  bestBidPrice: string
  bestAskPrice: string
  open: string
  high: string
  low: string
  baseVolume: string
  quoteVolume: string
  // Of a future only.
  markPrice?: string
  indexPrice?: string
}
type KucoinTrade = {
  tradeId: string
  price: string
  size: string
  side: string
  ts: number
}
type Levels = Array<[price: string, size: string]>
type KucoinBook = { sequence: number | null; bids: Levels; asks: Levels }

/** Both of its companies say it of all of their prices, coins and futures. */
export const BUDGET = { weight: 1_800, perMs: 30_000 }

export const HOST = 'https://api.kucoin.com'

export type Fields = Record<string, string | number | boolean | undefined>

export const query = (path: string, about: Fields): string => {
  const said = Object.entries(about)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
  return said.length > 0 ? `${path}?${said.join('&')}` : path
}

export const get = <T>(
  path: string,
  about: Fields,
  weight: number,
  read: (data: any) => T,
): Ask<T> => ({
  to: query(path, about),
  weight,
  read: ({ data }) => read(data),
})

/** The new generation, which has one address for coins and futures. */
export const getNew = <T>(
  path: string,
  about: Fields,
  weight: number,
  read: (data: any) => T,
): Ask<T> => get(`${HOST}/api/ua/v2/market${path}`, about, weight, read)

// Reading

/** Zeros at the end mean nothing. Futures come as numbers. */
export const plain = (value: string | number): string =>
  writeDecimal(decimal(value))

export const above0 = (value: string | number | null | undefined) =>
  Number(value) > 0 ? Number(value) : null

export const sideOf = (side: string): Side =>
  side.toLowerCase() === 'buy' ? 'buy' : 'sell'

/** It counts moments in billionths of a second. */
export const momentOf = (ns: number | string): number =>
  Math.floor(Number(ns) / 1e6)

/** An old name for bitcoin that it never gave up. */
export const coinOf = (name: string): string => (name === 'XBT' ? 'BTC' : name)

/** Its own number for this is a share of coins and a percentage of futures. */
export function changeOf(
  last: string | number | null | undefined,
  before: string | number | null | undefined,
): number | null {
  const [now, then] = [above0(last), above0(before)]
  if (now === null || then === null) return null
  return Number(((now / then - 1) * 100).toFixed(4))
}

export const price = (raw: KucoinPrice, ts?: number): Partial<Ticker> => ({
  last: Number(raw.lastPrice),
  bid: above0(raw.bestBidPrice),
  ask: above0(raw.bestAskPrice),
  high24h: above0(raw.high),
  low24h: above0(raw.low),
  change24h: changeOf(raw.lastPrice, raw.open),
  volume24h: Number(raw.baseVolume),
  worth24h: Number(raw.quoteVolume),
  ...(raw.markPrice ? { mark: above0(raw.markPrice) } : {}),
  ...(raw.indexPrice ? { index: above0(raw.indexPrice) } : {}),
  ...(ts === undefined ? {} : { ts }),
})

const levels = (raw: Levels | null): Array<Level> =>
  (raw ?? []).map(([at, size]) => [Number(at), Number(size)])

const trade = (raw: KucoinTrade): Trade => ({
  id: String(raw.tradeId),
  price: Number(raw.price),
  size: Number(raw.size),
  side: sideOf(raw.side),
  ts: momentOf(raw.ts),
})

/** What it calls the candles it has. Its other names for them are numbers. */
export const TIMEFRAMES: Partial<Record<Timeframe, string>> = {
  '1m': '1min',
  '3m': '3min',
  '5m': '5min',
  '15m': '15min',
  '30m': '30min',
  '1h': '1hour',
  '2h': '2hour',
  '4h': '4hour',
  '6h': '6hour',
  '8h': '8hour',
  '12h': '12hour',
  '1d': '1day',
  '1w': '1week',
  '1M': '1month',
}

// What both files ask for in the same words

export const askPrice = (tradeType: TradeType, symbol: string) =>
  getNew(
    '/ticker',
    { tradeType, symbol },
    15,
    ({ ts, list }: { ts: number; list: Array<KucoinPrice> }) =>
      list.length > 0 ? price(list[0], momentOf(ts)) : {},
  )

/** The last hundred. */
export const askTrades = (tradeType: TradeType, symbol: string) =>
  getNew('/trade', { tradeType, symbol }, 3, ({ list }) => list.map(trade))

const LEVELS = 500

export const askBook = (tradeType: TradeType, symbol: string) =>
  getNew(
    '/orderbook',
    { tradeType, symbol, limit: LEVELS },
    50,
    (raw: KucoinBook): BookNews => ({
      whole: true,
      bids: levels(raw.bids),
      asks: levels(raw.asks),
    }),
  )

// The new sockets

const WHOLE_BOOK = 'increment@10ms'
const BEST = '5'

/** What a frame may be about, and what it takes to ask for it. */
const CHANNELS = {
  ticker: { channel: 'ticker' },
  trade: { channel: 'trade' },
  /** Five levels, ten times a second. */
  best: { channel: 'obu', depth: BEST },
  /** All that changes in the first 500, after all of them. */
  book: { channel: 'obu', depth: WHOLE_BOOK },
  mark: { channel: 'mark-price' },
} as const

const PRICES = 'prices'

export const topic = (
  what: keyof typeof CHANNELS,
  symbol: string,
): { topics: [Topic] } => ({
  topics: [{ name: `${what}.${symbol}`, ask: [what, symbol], socket: PRICES }],
})

export const watchBook = (symbol: string) => ({
  ...topic('book', symbol),
  keep: LEVELS,
})

type KucoinFrame = {
  id?: string
  op?: string
  message?: string
  result?: boolean
  reason?: string
  T?: string
  dp?: string
  t?: 'snapshot' | 'delta'
  d?: any
}

function bookNews({ t, d }: KucoinFrame): BookNews {
  const whole = t === 'snapshot'
  return {
    whole,
    bids: levels(d.b),
    asks: levels(d.a),
    seq: d.C,
    // Numbers go up without a hole, and one message covers several.
    ...(whole ? {} : { after: d.O - 1 }),
    ts: momentOf(d.M),
  }
}

function news(frame: KucoinFrame): Array<News> {
  const { T, dp, d } = frame
  switch (T?.split('.')[0]) {
    case 'ticker':
      return [
        {
          on: `ticker.${d.s}`,
          ticker: {
            last: Number(d.l),
            bid: above0(d.b),
            ask: above0(d.a),
            ts: momentOf(d.M),
          },
        },
      ]
    case 'trade':
      return [
        {
          on: `trade.${d.s}`,
          trades: [
            {
              id: String(d.ti),
              price: Number(d.p),
              size: Number(d.q),
              side: sideOf(d.S),
              ts: momentOf(d.M),
            },
          ],
        },
      ]
    case 'obu': {
      if (dp === WHOLE_BOOK) {
        return [{ on: `book.${d.s}`, book: bookNews(frame) }]
      }
      const [bid, ask] = [d.b, d.a].map((side) => above0(side[0]?.[0]))
      return [{ on: `best.${d.s}`, ticker: { bid, ask, ts: momentOf(d.M) } }]
    }
    case 'mark-price':
      return [
        {
          on: `mark.${d.s}`,
          ticker: {
            mark: above0(d.mp),
            index: above0(d.ip),
            openInterest: Number(d.oi),
            ts: d.ts,
          },
        },
      ]
    default:
      return []
  }
}

const PING_MS = 18_000

export const priceSocket = (tradeType: TradeType): SocketRule => {
  const spell =
    (action: 'SUBSCRIBE' | 'UNSUBSCRIBE') =>
    (asks: Array<[what: keyof typeof CHANNELS, symbol: string]>) =>
      asks.map(([what, symbol]) =>
        JSON.stringify({
          id: `${what}.${symbol}`,
          action,
          tradeType,
          symbol,
          ...CHANNELS[what],
        }),
      )
  return {
    url: () => `wss://x-push-${tradeType.toLowerCase()}.kucoin.com`,
    waits: true,
    ping: { everyMs: PING_MS, frame: () => '{"id":"ping","op":"ping"}' },
    // 600 topics, and 300 frames in ten seconds.
    room: 500,
    perFrame: 1,
    pace: { frames: 25, perMs: 1_000 },
    join: spell('SUBSCRIBE'),
    leave: spell('UNSUBSCRIBE'),
    read: (frame: KucoinFrame) => {
      if (frame.op === 'pong') return ['pong']
      if (frame.message === 'welcome') return ['ready']
      if (frame.result === false && frame.id) {
        return [{ on: frame.id, refused: frame.reason ?? 'No' }]
      }
      return news(frame)
    },
  }
}

// The older sockets

export const FIGURES = 'figures'

/** Such as `/market/snapshot:BTC-USDT`, which is also what its news says. */
export const olderTopic = (name: string): { topics: [Topic] } => ({
  topics: [{ name, ask: name, socket: FIGURES }],
})

export type OlderFrame = {
  id?: string
  type?: string
  topic?: string
  subject?: string
  code?: number | string
  data?: any
}

type Handed = {
  token: string
  instanceServers: Array<{ endpoint: string; pingInterval: number }>
}

/** Both the address for prices and the one of an account are handed out. */
export const handedOut = (path: string): Ask<SocketAddress> => ({
  to: path,
  method: 'POST',
  weight: 10,
  read: ({ data }: { data: Handed }) => {
    const [{ endpoint, pingInterval }] = data.instanceServers
    return {
      url: `${endpoint}?token=${encodeURIComponent(data.token)}`,
      pingEveryMs: pingInterval,
    }
  },
})

/** Several of one kind go into one frame, with commas between them. */
function together(names: Array<string>): Array<string> {
  const kinds = new Map<string, Array<string>>()
  for (const name of names) {
    const [kind, about] = name.split(':')
    kinds.set(kind, [...(kinds.get(kind) ?? []), about])
  }
  return [...kinds].map(([kind, about]) => `${kind}:${about.join(',')}`)
}

const spellOlder = (type: 'subscribe' | 'unsubscribe') => (all: Array<any>) =>
  together(all).map((name) =>
    JSON.stringify({ id: name, type, topic: name, response: true }),
  )

/** What there is around the news on any of them. */
export const olderSocket = (
  read: (frame: OlderFrame) => Array<News>,
): Omit<SocketRule, 'url'> => ({
  waits: true,
  ping: { everyMs: PING_MS, frame: () => '{"id":"ping","type":"ping"}' },
  // 300 or 400 topics, a hundred in one frame, a hundred frames in ten seconds.
  room: 300,
  perFrame: 50,
  pace: { frames: 8, perMs: 1_000 },
  join: spellOlder('subscribe'),
  leave: spellOlder('unsubscribe'),
  read: (frame: OlderFrame) => {
    switch (frame.type) {
      case 'pong':
        return ['pong']
      case 'welcome':
        return ['ready']
      case 'error':
        return [{ lost: String(frame.data) }]
      case 'message':
        return read(frame)
      default:
        return []
    }
  },
})

export type OlderCandle = [
  opened: string | number,
  open: string,
  close: string,
  high: string,
  low: string,
  volume: string,
  worth: string,
]

export const olderCandle = (raw: OlderCandle): Candle => ({
  ts: Number(raw[0]) * 1000,
  open: Number(raw[1]),
  close: Number(raw[2]),
  high: Number(raw[3]),
  low: Number(raw[4]),
  volume: Number(raw[5]),
})

// No

const KINDS: Array<[kind: TroubleKind, codes: Array<number>]> = [
  ['key', [400001, 400002, 400003, 400004, 400005, 400006, 400007, 400008]],
  [
    'region',
    [
      40010, 126021, 126037, 126045, 126046, 130100, 130101, 130117, 130133,
      140106, 140136, 400301, 400302, 400500,
    ],
  ],
  [
    'unlisted',
    [116054, 116190, 126004, 138004, 140100, 148000, 333003, 900001],
  ],
  ['gone', [100004, 110179, 116052, 116101, 116102, 126043]],
  ['busy', [1015, 110188, 111209, 111235, 429000, 429001, 429002]],
  // Of its own: it may have done it all the same.
  [
    'network',
    [109990, 111201, 111202, 116204, 230005, 408000, 500000, 503000, 504000],
  ],
]
const KIND_OF = new Map<string, TroubleKind>(
  KINDS.flatMap(([kind, codes]) =>
    codes.map((code) => [String(code), kind] as const),
  ),
)
const CLOCK = '400002'
/** Said of anything that is wrong with a request, so its words count. */
const WRONG = '400100'
const HEDGED = '330011'
const NO_SUCH_PAIR = /unsupported trading pair/i
/** An order that is over, whether it was done or taken back. */
const IS_OVER = /order.?not.?exist|can ?not be cancell?ed|not cancell?able/i
/** Its own words for it name an address that nobody typed. */
const ELSEWHERE = '400006'
/** How long it leaves somebody out who asked for too much. */
const BREAK_MS = 5_000

export const HEDGE_MODE =
  'This account is in hedge mode, and only one-way mode works here. It is a setting on KuCoin'

/** `more` is what its codes mean in one of the two only. */
export const refusal =
  (more: Partial<Record<string, TroubleKind>> = {}) =>
  (status: number, answer: any): Refusal | null => {
    // Of several things it can do at once it says how each went, and we only
    // ever ask for one.
    const all = [answer, answer?.data?.items?.[0]]
    const no = all.find((each) => each?.code && `${each.code}` !== '200000')
    if (!no) return null
    const code = String(no.code)
    const said: string | undefined = no.msg || undefined
    const kind = more[code] ?? KIND_OF.get(code)
    if (kind === 'busy') return { kind, said, retryAfterMs: BREAK_MS }
    if (code === CLOCK) {
      return {
        kind: 'refused',
        said: `${said ?? ''} The clock of this device is off`.trim(),
      }
    }
    if (code === HEDGED) return { kind: 'refused', said: HEDGE_MODE }
    if (code === ELSEWHERE) {
      return {
        kind: 'key',
        said: `This key only works from other addresses (${code})`,
      }
    }
    if (kind === 'key') return { kind, said: `${said} (${code})` }
    if (kind) return { kind, said }
    if (code === WRONG && NO_SUCH_PAIR.test(said ?? '')) {
      return { kind: 'unlisted', said }
    }
    if (code === WRONG && IS_OVER.test(said ?? ''))
      return { kind: 'gone', said }
    return status >= 500 ? { kind: 'network', said } : { kind: 'refused', said }
  }
