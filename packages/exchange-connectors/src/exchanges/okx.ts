// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * OKX: spot, and perpetual futures settled in USDT or in dollars.
 * Written from https://www.okx.com/docs-v5/en/
 *
 * What is not obvious about it:
 * - It is three companies with one engine: Europe, the US with Australia, and
 *   the rest of the world. All of them list the same markets at the same prices
 *   (compared on 29 December 2026: 1,831 markets, no difference), but a key is
 *   known at one of them only. And only the global address lets a web page read
 *   an answer. So prices come from there for everybody, and what is signed goes
 *   to the company of the account.
 * - The perpetuals settled in dollars are called X-Perps and are filed as futures
 *   that end in five years. They pay funding like any other perpetual. A European
 *   account trades these and none of the ones in USDT. What a dollar is there
 *   (USD, USDC or USDG) is a setting of the account.
 * - Candles have a socket of their own, `business`.
 * - `candles` ends after the last 1,440 of a kind, with an empty list instead of
 *   an error. `history-candles` has all of them.
 * - From six hours up its candles begin at 16:00 UTC, midnight in Hong Kong.
 * - The checksum in a book is always 0 by now. The numbers of the messages are
 *   what counts, and they may start again from a low one.
 * - A demo account is the same address with a mark on every request, and sockets
 *   of its own.
 */

import {
  accountNews,
  companyOf,
  isAccountTopic,
  isNotLetIn,
  number,
  okxAccount,
  refusal,
  signIn,
} from './okx-account'
import type { Ask, ExchangeFile, News, SocketRule } from '../format'
import type { Candle, Level, Market, Ticker, Trade } from '../types'

type OkxMarket = {
  instId: string
  instType: 'SPOT' | 'SWAP' | 'FUTURES'
  baseCcy: string
  quoteCcy: string
  settleCcy: string
  instFamily: string
  ctType: string
  ctVal: string
  ctMult: string
  tickSz: string
  lotSz: string
  minSz: string
  maxLmtSz: string
  lever: string
  state: string
}
type OkxTicker = {
  instId: string
  instType: 'SPOT' | 'SWAP' | 'FUTURES'
  last: string
  bidPx: string
  askPx: string
  open24h: string
  high24h: string
  low24h: string
  vol24h: string
  volCcy24h: string
  ts: string
}
type OkxTrade = {
  tradeId: string
  px: string
  sz: string
  side: 'buy' | 'sell'
  ts: string
}
type OkxLevel = [price: string, size: string, ...rest: Array<string>]
type OkxBook = {
  bids: Array<OkxLevel>
  asks: Array<OkxLevel>
  ts: string
  seqId: number
  prevSeqId?: number
}
type OkxFunding = {
  instId: string
  fundingRate: string
  fundingTime: string
  nextFundingTime: string
  ts: string
}
type OkxFrame = {
  event?: string
  code?: string
  msg?: string
  arg?: { channel: string; instId?: string }
  channel?: string
  action?: 'snapshot' | 'update'
  data?: Array<any>
}

const HOUR_MS = 3_600_000

const get = <T>(
  path: string,
  weight: number,
  read: (data: any) => T,
): Ask<T> => ({
  to: `/api/v5${path}`,
  weight,
  read: ({ data }) => read(data),
})

const level = ([price, size]: OkxLevel): Level => [Number(price), Number(size)]

const candle = (raw: Array<string>): Candle => ({
  ts: Number(raw[0]),
  open: Number(raw[1]),
  high: Number(raw[2]),
  low: Number(raw[3]),
  close: Number(raw[4]),
  volume: Number(raw[5]),
})

const trade = (raw: OkxTrade): Trade => ({
  id: raw.tradeId,
  price: Number(raw.px),
  size: Number(raw.sz),
  side: raw.side,
  ts: Number(raw.ts),
})

function ticker(raw: OkxTicker): Partial<Ticker> {
  const last = Number(raw.last)
  const before = Number(raw.open24h)
  const amount = number(raw.volCcy24h)
  return {
    last,
    bid: number(raw.bidPx),
    ask: number(raw.askPx),
    high24h: number(raw.high24h),
    low24h: number(raw.low24h),
    change24h: before > 0 ? ((last - before) / before) * 100 : null,
    volume24h: number(raw.vol24h),
    // Money for spot. Coins for a future, where the other one is contracts.
    worth24h:
      raw.instType === 'SPOT' || amount === null ? amount : amount * last,
    ts: Number(raw.ts),
  }
}

/** How the family of an X-Perp ends: BTC-USD_UM_XPERP. */
const X_PERP = '_UM_XPERP'

function market(raw: OkxMarket): Array<Market> {
  const isSpot = raw.instType === 'SPOT'
  // Inverse futures are settled in the coin itself, and sizes are in dollars.
  if (!isSpot && raw.ctType !== 'linear') return []
  // The other futures end in weeks or months.
  if (raw.instType === 'FUTURES' && !raw.instFamily.endsWith(X_PERP)) return []
  const [base, quote] = isSpot
    ? [raw.baseCcy, raw.quoteCcy]
    : raw.instFamily.replace(X_PERP, '').split('-')
  return [
    {
      id: raw.instId,
      kind: isSpot ? 'spot' : 'perp',
      base,
      quote,
      ...(isSpot ? {} : { settle: raw.settleCcy }),
      open: raw.state === 'live',
      price: { step: raw.tickSz },
      size: { step: raw.lotSz, min: raw.minSz, max: raw.maxLmtSz },
      contractSize: isSpot ? 1 : Number(raw.ctVal) * Number(raw.ctMult),
      ...(isSpot ? {} : { maxLeverage: Number(raw.lever) }),
    },
  ]
}

const wholeBook = (raw: OkxBook) => ({
  whole: true,
  bids: raw.bids.map(level),
  asks: raw.asks.map(level),
  seq: raw.seqId,
  ts: Number(raw.ts),
})

/** What a frame about prices says. Nothing when it is about something else. */
function news({ arg, action, data = [] }: OkxFrame): Array<News> {
  if (!arg) return []
  const { channel, instId } = arg
  if (isAccountTopic(channel)) return accountNews(channel, data)
  const on = `${channel}:${instId}`
  if (channel.startsWith('candle')) return [{ on, candles: data.map(candle) }]
  switch (channel) {
    case 'tickers':
      return data.map((raw) => ({ on, ticker: ticker(raw) }))
    case 'trades':
      return [{ on, trades: data.map(trade) }]
    case 'books':
      return data.map((raw: OkxBook) => ({
        on,
        book:
          action === 'snapshot'
            ? wholeBook(raw)
            : { ...wholeBook(raw), whole: false, after: raw.prevSeqId },
      }))
    default:
      return []
  }
}

const spell = (op: string) => (args: Array<object>) => [
  JSON.stringify({ op, args }),
]

const socket = (path: string): SocketRule => ({
  url: (where) => {
    const suffix = { eea: 'eea', us: 'us', global: '' }[companyOf(where)]
    return `wss://ws${suffix}${where.paper ? 'pap' : ''}.okx.com/ws/v5/${path}`
  },
  // It hangs up after 30 seconds without a word from either side.
  ping: { everyMs: 18_000, frame: () => 'ping' },
  // 480 frames an hour to one connection, and 64 KB in one of them.
  perFrame: 100,
  pace: { frames: 20, perMs: 5_000 },
  join: spell('subscribe'),
  leave: spell('unsubscribe'),
  signIn,
  read: (frame: OkxFrame | 'pong') => {
    if (frame === 'pong') return ['pong']
    const { event, arg, code, msg = '' } = frame
    switch (event) {
      case undefined:
        return news(frame)
      case 'login':
        return ['ready']
      case 'subscribe':
        return arg && isAccountTopic(arg.channel)
          ? [{ on: arg.channel, joined: true }]
          : []
      case 'error': {
        if (isNotLetIn(code)) return [{ denied: `${msg} (${code})` }]
        // It names the topic in its words when it does not name it apart.
        const named = arg ?? topicIn(msg)
        return named ? [{ on: nameOf(named), refused: msg }] : []
      }
      // 30 connections of one account may listen to the same thing.
      case 'channel-conn-count-error':
        return frame.channel
          ? [
              {
                on: frame.channel,
                refused: 'Too many programs listen to this account',
              },
            ]
          : []
      // It goes away for maintenance and wants us to connect again.
      case 'notice':
        return [{ lost: msg }]
      default:
        return []
    }
  },
})

/** "Wrong URL or channel:books,instId:NOPE-USDT doesn't exist. ..." */
function topicIn(words: string): Named | null {
  const found = /channel:([^,\s]+),instId:([^,\s]+)/.exec(words)
  return found ? { channel: found[1], instId: found[2] } : null
}

type Named = { channel: string; instId?: string }

const nameOf = ({ channel, instId }: Named): string =>
  isAccountTopic(channel) ? channel : `${channel}:${instId}`

const topic = (channel: string, instId: string, on = 'public') => ({
  topics: [
    { name: `${channel}:${instId}`, ask: { channel, instId }, socket: on },
  ],
})

const PERPS = ['SWAP', 'FUTURES']
const typesOf = (kinds: Array<string>) => [
  ...(kinds.includes('spot') ? ['SPOT'] : []),
  ...(kinds.includes('perp') ? PERPS : []),
]

/** A list that comes in one part for each type. */
const lists = (path: string, weight: number, types: Array<string>) =>
  types.map((type) => get(`${path}?instType=${type}`, weight, (data) => data))

/** One thing out of several lists, by the name of the market it is about. */
const valuesOf = (rows: Array<any>, field: string) =>
  new Map<string, number | null>(
    rows
      .filter((row) => row[field] !== undefined)
      .map((row) => [row.instId, number(row[field])]),
  )

/** An index is named after the pair, without what kind of future it is for. */
const indexOf = (instId: string): string => instId.replace(/-SWAP$|_UM.*$/, '')

const TIMEFRAMES: ExchangeFile['timeframes'] = {
  '1m': '1m',
  '3m': '3m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1H',
  '2h': '2H',
  '4h': '4H',
  '6h': '6H',
  '12h': '12H',
  '1d': '1D',
  '3d': '3D',
  '1w': '1W',
  '1M': '1M',
}

const DEMO = { 'x-simulated-trading': '1' }

export const okx: ExchangeFile = {
  id: 'okx',
  name: 'OKX',
  kinds: ['spot', 'perp'],
  rest: () => 'https://www.okx.com',
  headers: ({ paper }) => (paper ? DEMO : {}),
  // Every address has a limit of its own. This is the lowest one we live with:
  // 20 requests in 2 seconds, and what may be asked twice as often counts half.
  budget: { weight: 40, perMs: 2_000 },

  sockets: {
    public: socket('public'),
    business: socket('business'),
    private: socket('private'),
  },

  refusal,

  markets: (kinds) =>
    typesOf(kinds).map((type) =>
      get(`/public/instruments?instType=${type}`, 2, (data) =>
        data.flatMap(market),
      ),
    ),
  // A contract may be any number of coins, so only spot is sure.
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
  candlesPerAsk: 300,
  writesQuiet: true,
  candles: ({ id }, every, { limit, before }) =>
    before === null
      ? get(
          `/market/candles?instId=${id}&bar=${TIMEFRAMES[every]}&limit=${limit}`,
          1,
          (data) => data.map(candle),
        )
      : get(
          `/market/history-candles?instId=${id}&bar=${TIMEFRAMES[every]}&limit=${limit}&after=${before}`,
          2,
          (data) => data.map(candle),
        ),
  watchCandles: ({ id }, every) =>
    topic(`candle${TIMEFRAMES[every]}`, id, 'business'),

  ticker: ({ id }) =>
    get(`/market/ticker?instId=${id}`, 2, ([raw]) => ticker(raw)),
  tickers: (kinds) => ({
    asks: [
      ...lists('/market/tickers', 2, typesOf(kinds)),
      ...(kinds.includes('perp')
        ? [
            ...lists('/public/open-interest', 2, PERPS),
            ...lists('/public/mark-price', 4, PERPS),
          ]
        : []),
    ],
    read: (answers: Array<Array<any>>) => {
      const rows = answers.flat()
      const open = valuesOf(rows, 'oi')
      const mark = valuesOf(rows, 'markPx')
      return rows
        .filter(({ last }) => last !== undefined)
        .map((raw: OkxTicker) => ({
          id: raw.instId,
          ticker: {
            ...ticker(raw),
            mark: mark.get(raw.instId) ?? null,
            openInterest: open.get(raw.instId) ?? null,
          },
        }))
    },
  }),
  watchTicker: ({ id }) => ({
    ...topic('tickers', id),
    first: get(`/market/ticker?instId=${id}`, 2, ([raw]) => ticker(raw)),
  }),

  trades: ({ id }) =>
    get(`/market/trades?instId=${id}&limit=100`, 1, (data) => data.map(trade)),
  watchTrades: ({ id }) => ({
    ...topic('trades', id),
    first: get(`/market/trades?instId=${id}&limit=100`, 1, (data) =>
      data.map(trade),
    ),
  }),

  book: ({ id }) =>
    get(`/market/books?instId=${id}&sz=400`, 1, ([raw]) => wholeBook(raw)),
  watchBook: ({ id }) => ({ ...topic('books', id), keep: 400 }),

  fundings: () => ({
    asks: [
      get('/public/funding-rate?instId=ANY', 2, (data) => data),
      ...lists('/public/mark-price', 4, PERPS),
      ...['USDT', 'USD'].map((quote) =>
        get(`/market/index-tickers?quoteCcy=${quote}`, 2, (data) => data),
      ),
    ],
    read: ([rates, ...others]: Array<Array<any>>) => {
      const mark = valuesOf(others.flat(), 'markPx')
      const index = valuesOf(others.flat(), 'idxPx')
      return rates.map((raw: OkxFunding) => {
        const { instId, fundingTime, nextFundingTime } = raw
        return {
          id: instId,
          rate: Number(raw.fundingRate),
          everyHours: (Number(nextFundingTime) - Number(fundingTime)) / HOUR_MS,
          nextAt: number(fundingTime),
          mark: mark.get(instId) ?? null,
          index: index.get(indexOf(instId)) ?? null,
          ts: Number(raw.ts),
        }
      })
    },
  }),
  pastFundingsPerAsk: 400,
  pastFundings: ({ id }, { limit, before }) =>
    get(
      `/public/funding-rate-history?instId=${id}&limit=${limit}${before === null ? '' : `&after=${before}`}`,
      4,
      (data: Array<{ realizedRate: string; fundingTime: string }>) =>
        data.map(({ realizedRate, fundingTime }) => ({
          rate: Number(realizedRate),
          ts: Number(fundingTime),
        })),
    ),
  // The only public address of theirs that a web page may not read. It has to be
  // the global one: the other two answer with an empty list.
  pastOpenInterest: ({ id }, hours) => ({
    ...get(
      `/rubik/stat/contracts/open-interest-history?instId=${id}&period=1H&limit=${hours}`,
      4,
      (data: Array<[ts: string, contracts: string]>) =>
        data.map(([ts, contracts]) => ({
          openInterest: Number(contracts),
          ts: Number(ts),
        })),
    ),
    needsApp: true,
  }),

  account: okxAccount,
}
