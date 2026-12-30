// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Bitfinex, for coins.
 * Written from https://docs.bitfinex.com
 *
 * What is not obvious about it:
 * - It answers in lists without names. What a number means is where it stands.
 * - A price has five figures, before the point too: above 100,000 bitcoin moves
 *   in steps of 10.
 * - On a socket it gives each topic a number, and leaves the topic only when it
 *   is told that number.
 * - The first thing it tells of a topic is what there is: the last trades, the
 *   last candles, the whole book. After that a list in a list is one change.
 * - A trade is told twice, first as 'te' and a moment later as 'tu'.
 * - Weeks are `1W`. It answers to `7D` too, with weeks that begin on a Thursday
 *   and miss days.
 * - It leaves out the minutes in which nothing was traded.
 * - Asked too often, it answers nobody at that internet address for a minute.
 * - People practise at the same address, on pairs of their own (`TESTBTC`), with
 *   prices of their own.
 */

import { crc32 } from '../core/crc32'
import {
  bitfinexAccount,
  bitfinexAccountSocket,
  bitfinexPaperAccount,
} from './bitfinex-account'
import {
  PRICES,
  coinsOf,
  idOf,
  isPractice,
  refusal,
  sideOf,
  troubleWith,
} from './bitfinex-shared'
import type { Ask, BookNews, ExchangeFile, Line, News, Stream } from '../format'
import type {
  Book,
  Candle,
  Level,
  Market,
  Ticker,
  Timeframe,
  Trade,
} from '../types'

type RawPair = [
  pair: string,
  about: [_: unknown, _: unknown, _: unknown, min: string, max: string],
]
type RawTicker = [
  bid: number,
  bidSize: number,
  ask: number,
  askSize: number,
  change: number,
  /** A fraction. */
  changeBy: number,
  last: number,
  volume: number,
  high: number,
  low: number,
]
type RawTrade = [id: number, ts: number, amount: number, price: number]
type RawCandle = [
  ts: number,
  open: number,
  close: number,
  high: number,
  low: number,
  volume: number,
]
/** Bids are above zero and asks below. With no orders left a level is gone. */
type RawLevel = [price: number, orders: number, amount: number]

// Reading

/** Sizes have as many digits after the point as this. */
const SIZE_STEP = '0.00000001'

const market = ([pair, [, , , min, max]]: RawPair): Market => {
  const [base, quote] = coinsOf(pair)
  return {
    id: `t${pair}`,
    kind: 'spot',
    base,
    quote,
    open: true,
    price: { figures: 5, decimals: 8, wholeToo: true },
    size: { step: SIZE_STEP, min, max },
    contractSize: 1,
  }
}

const above0 = (value: number): number | null => (value > 0 ? value : null)

const ticker = (raw: RawTicker, ts?: number): Partial<Ticker> => {
  const [bid, , ask, , , changeBy, last, volume, high, low] = raw
  return {
    ...(last > 0 ? { last } : {}),
    bid: above0(bid),
    ask: above0(ask),
    high24h: above0(high),
    low24h: above0(low),
    change24h: changeBy * 100,
    volume24h: volume,
    worth24h: volume * last,
    ...(ts === undefined ? {} : { ts }),
  }
}

const trade = ([id, ts, amount, price]: RawTrade): Trade => ({
  id: String(id),
  price,
  size: Math.abs(amount),
  side: sideOf(amount),
  ts,
})

const candle = ([ts, open, close, high, low, volume]: RawCandle): Candle => ({
  ts,
  open,
  high,
  low,
  close,
  volume,
})

function book(raw: Array<RawLevel>): BookNews {
  const levels = (sign: 1 | -1): Array<Level> =>
    raw
      .filter(([, , amount]) => amount * sign > 0)
      .map(([price, orders, amount]) => [
        price,
        orders === 0 ? 0 : Math.abs(amount),
      ])
  return { bids: levels(1), asks: levels(-1) }
}

/** What it says the best 25 of each side add up to. */
const ADDED_UP = 25

function checksum({ bids, asks }: Pick<Book, 'bids' | 'asks'>): number {
  const said: Array<number> = []
  for (let at = 0; at < ADDED_UP; at++) {
    if (at < bids.length) said.push(...bids[at])
    if (at < asks.length) said.push(asks[at][0], -asks[at][1])
  }
  return crc32(said.join(':'))
}

// Its socket

type Channel = 'ticker' | 'trades' | 'candles' | 'book'
type PriceAsk = { name: string; about: Record<string, string> }
type Hello = {
  event: string
  /** Our name for the topic. */
  subId?: string
  chanId?: number
  channel?: Channel
  code?: number
  msg?: string
}
type Told = [channel: number, what: unknown, ...rest: Array<unknown>]

/** Times, sums of a book, and all of its changes of one moment in one frame. */
const FLAGS = 32_768 + 131_072 + 536_870_912

/** It hangs up, or is back after a repair and has forgotten who listens. */
const GOES_AWAY = [20051, 20061]
const ASKED_TWICE = 10301

/** What we know of a topic while it has no number. */
const COMING = 'coming'
const UNWANTED = 'unwanted'

const forget = (chanId: unknown): string =>
  JSON.stringify({ event: 'unsubscribe', chanId })

function join({ name, about }: PriceAsk, { notes }: Line): Array<string> {
  // It is still busy with the last time we asked.
  const isComing = notes.get(name) === UNWANTED
  notes.set(name, COMING)
  return isComing
    ? []
    : [JSON.stringify({ event: 'subscribe', ...about, subId: name })]
}

function leave({ name }: PriceAsk, { notes }: Line): Array<string> {
  const chanId = notes.get(name)
  if (chanId === undefined) return []
  if (chanId === COMING || chanId === UNWANTED) {
    notes.set(name, UNWANTED)
    return []
  }
  notes.delete(name)
  notes.delete(String(chanId))
  return [forget(chanId)]
}

type Topic = { on: string; channel: Channel; isNew: boolean }

function hello(said: Hello, { answer, notes }: Line): Array<News> {
  const { event, subId: on, chanId, channel, code = 0, msg = '' } = said
  switch (event) {
    case 'info':
      if (GOES_AWAY.includes(code)) return [{ lost: `${msg} (${code})` }]
      if (code) return []
      answer(JSON.stringify({ event: 'conf', flags: FLAGS }))
      return ['ready']
    case 'pong':
      return ['pong']
    case 'subscribed': {
      if (!on || !channel) return []
      if (notes.get(on) === UNWANTED) {
        notes.delete(on)
        answer(forget(chanId))
        return []
      }
      notes.set(on, chanId)
      notes.set(String(chanId), { on, channel, isNew: true } satisfies Topic)
      return []
    }
    case 'error':
      if (!on || code === ASKED_TWICE) return []
      notes.delete(on)
      return [{ on, refused: `${msg} (${code})`, kind: troubleWith(code, msg) }]
    default:
      return []
  }
}

/** The time stands at the end, and its number among all frames before it. */
const timeOf = (rest: Array<unknown>): number => Number(rest.at(-1))

function news(frame: Told, { notes }: Line): Array<News> {
  const [chanId, what, ...rest] = frame
  const topic = notes.get(String(chanId)) as Topic | undefined
  if (!topic || what === 'hb') return []
  const { on, channel, isNew } = topic
  if (what === 'cs') {
    const sum = Number(rest[0]) >>> 0
    return [
      { on, book: { bids: [], asks: [], checksum: sum, ts: timeOf(rest) } },
    ]
  }
  if (what === 'te') return [{ on, trades: [trade(rest[0] as RawTrade)] }]
  // It has told that one already.
  if (what === 'tu' || !Array.isArray(what)) return []
  topic.isNew = false
  const ts = timeOf(rest)
  const isList = what.length === 0 || Array.isArray(what[0])
  switch (channel) {
    case 'ticker':
      return [{ on, ticker: ticker(what as RawTicker, ts) }]
    case 'trades':
      // Newest first is how it lists them.
      return isList ? [{ on, trades: what.map(trade).reverse() }] : []
    case 'candles':
      return [{ on, candles: (isList ? what : [what]).map(candle) }]
    case 'book': {
      const levels = book(isList ? what : [what])
      return [{ on, book: { ...levels, whole: isNew, ts } }]
    }
  }
}

// Asking

const TIMEFRAMES: Partial<Record<Timeframe, string>> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '6h': '6h',
  '12h': '12h',
  '1d': '1D',
  '1w': '1W',
  '1M': '1M',
}

const CANDLES = 1_000
const LEVELS = 100

/** `weight` where it may be asked less often than 90 times a minute. */
const get = <T>(
  to: string,
  about: Record<string, string>,
  read: (answer: any) => T,
  weight = 1,
): Ask<T> => {
  const said = new URLSearchParams(about).toString()
  return { to: `${to}${said && `?${said}`}`, read, weight }
}

const hear = (
  channel: Channel,
  about: Record<string, string>,
): Stream<never> => {
  const { symbol, key } = about
  const name = `${channel}:${symbol ?? key}`
  return {
    topics: [{ name, ask: { name, about: { channel, ...about } } }],
  }
}

const pairs = (isPaper: boolean): Array<Ask<Array<Market>>> => [
  get(
    '/conf/pub:list:pair:exchange,pub:info:pair',
    {},
    ([names, about]: [Array<string>, Array<RawPair>]) => {
      const listed = new Set(names)
      return about
        .filter(([pair]) => listed.has(pair) && isPractice(pair) === isPaper)
        .map(market)
    },
  ),
]

export const bitfinex: ExchangeFile = {
  id: 'bitfinex',
  name: 'Bitfinex',
  kinds: ['spot'],
  rest: () => PRICES,
  needsApp: true,
  budget: { weight: 90, perMs: 60_000 },
  refusal,
  sockets: {
    prices: {
      url: () => 'wss://api-pub.bitfinex.com/ws/2',
      waits: true,
      ping: { everyMs: 20_000, frame: () => '{"event":"ping","cid":1}' },
      room: 25,
      join: (asks: Array<PriceAsk>, _, line) =>
        asks.flatMap((ask) => join(ask, line)),
      leave: (asks: Array<PriceAsk>, _, line) =>
        asks.flatMap((ask) => leave(ask, line)),
      read: (frame: Hello | Told, line) =>
        Array.isArray(frame) ? news(frame, line) : hello(frame, line),
    },
    account: bitfinexAccountSocket,
  },

  markets: () => pairs(false),
  guess: (base, quote, settle) =>
    settle
      ? null
      : {
          id: idOf(base, quote),
          kind: 'spot',
          base,
          quote,
          open: true,
          price: {},
          size: { step: SIZE_STEP },
          contractSize: 1,
        },

  timeframes: TIMEFRAMES,
  folds: { '3m': '1m', '2h': '1h', '4h': '1h', '8h': '1h', '3d': '1d' },
  candlesPerAsk: CANDLES,
  candles: ({ id }, every, { limit, before }) =>
    get(
      `/candles/trade:${TIMEFRAMES[every]}:${id}/hist`,
      {
        limit: String(limit),
        sort: '-1',
        ...(before === null ? {} : { end: String(before - 1) }),
      },
      (all: Array<RawCandle>) => all.map(candle),
      3,
    ),
  watchCandles: ({ id }, every) =>
    hear('candles', { key: `trade:${TIMEFRAMES[every]}:${id}` }),

  ticker: ({ id }) => get(`/ticker/${id}`, {}, (raw: RawTicker) => ticker(raw)),
  tickers: () => ({
    asks: [get('/tickers', { symbols: 'ALL' }, (all) => all, 3)],
    read: ([all]: [Array<[id: string, ...raw: RawTicker]>]) =>
      all
        // The others are loans and futures.
        .filter(([id]) => id.startsWith('t') && !id.includes('F0'))
        .map(([id, ...raw]) => ({ id, ticker: ticker(raw) })),
  }),
  watchTicker: ({ id }) => hear('ticker', { symbol: id }),

  trades: ({ id }) =>
    get(
      `/trades/${id}/hist`,
      { limit: '100', sort: '-1' },
      (all: Array<RawTrade>) => all.map(trade).reverse(),
      6,
    ),
  watchTrades: ({ id }) => hear('trades', { symbol: id }),

  book: ({ id }) =>
    get(`/book/${id}/P0`, { len: String(LEVELS) }, (all: Array<RawLevel>) => ({
      ...book(all),
      whole: true,
    })),
  watchBook: ({ id }) => ({
    ...hear('book', {
      symbol: id,
      prec: 'P0',
      freq: 'F0',
      len: String(LEVELS),
    }),
    keep: LEVELS,
    checksum,
  }),

  account: bitfinexAccount,

  atPractice: {
    markets: () => pairs(true),
    guess: undefined,
    account: bitfinexPaperAccount,
  },
}
