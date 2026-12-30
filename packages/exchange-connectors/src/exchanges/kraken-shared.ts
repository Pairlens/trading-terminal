// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What Kraken's coins and its futures have in common: the messages on their
 * connections. They are two exchanges that grew into one. Requests are still
 * answered by two machines with nothing in common, and a connection speaks one
 * language, in which every question says which of the two it is about.
 */

import { crc32 } from '../core/crc32'
import { decimal, writeDecimal } from '../core/decimal'
import { troubleWith } from './kraken-refusal'
import type { BookStream, News, SocketRule, Stream, Topic } from '../format'
import type {
  Candle,
  Level,
  Market,
  Side,
  Ticker,
  Timeframe,
  Trade,
} from '../types'

/**
 * Coins that kept their name here after everybody else gave it to another one:
 * Luna and its dollar after they fell in May 2022, and the Luna that came then.
 */
const SINCE_2022: Record<string, string> = {
  LUNA: 'LUNC',
  LUNA2: 'LUNA',
  UST: 'USTC',
}
export const coinOf = (theirs: string): string => SINCE_2022[theirs] ?? theirs
export const theirNameOf = (coin: string): string =>
  Object.keys(SINCE_2022).find((theirs) => SINCE_2022[theirs] === coin) ?? coin

/** Which of the two, in the word of the connection both will share. */
export type AssetClass = 'spot' | 'derivatives'

type KrakenLevel = { price: number; qty: number }
type KrakenBook = {
  symbol: string
  bids: Array<KrakenLevel>
  asks: Array<KrakenLevel>
  checksum: number
  /** Missing from the first one of a coin. */
  timestamp?: string
}
type KrakenTrade = {
  symbol: string
  side: Side
  price: number
  qty: number
  trade_id: number
  timestamp: string
}
type KrakenCandle = {
  symbol: string
  interval_begin: string
  interval: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}
type KrakenTicker = {
  symbol: string
  bid: number
  ask: number
  last: number
  high: number
  low: number
  volume: number
  vwap: number
  change_pct: number
  timestamp: string
  // Of a future only.
  volume_quote?: number
  mark?: number
  open_interest?: number
  relative_funding_rate?: number
}

export type KrakenFrame = {
  channel?: string
  type?: 'snapshot' | 'update'
  data?: any
  method?: string
  success?: boolean
  error?: string
  /** What a refusal is about: coins say it here and futures in `result`. */
  symbol?: string
  result?: any
  req_id?: number
}

export const plain = (value: number | string): string =>
  writeDecimal(decimal(value))

/** Zero is how it says that there is none. */
export const above0 = (value: number | undefined): number | null =>
  value !== undefined && value > 0 ? value : null

export const timeOf = (text: string): number => Date.parse(text)

// Candles

/** In minutes, everywhere but on the page with a future's past. */
export const TIMEFRAMES: Partial<Record<Timeframe, string>> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '30m': '30',
  '1h': '60',
  '4h': '240',
  '1d': '1440',
  '1w': '10080',
}

/** It has none of two hours. */
export const FOLDS: Partial<Record<Timeframe, Timeframe>> = { '2h': '1h' }

const candle = (raw: KrakenCandle): Candle => ({
  ts: timeOf(raw.interval_begin),
  open: raw.open,
  high: raw.high,
  low: raw.low,
  close: raw.close,
  volume: raw.volume,
})

// The rest of what it tells

const trade = (raw: KrakenTrade): Trade => ({
  id: String(raw.trade_id),
  price: raw.price,
  size: raw.qty,
  side: raw.side,
  ts: timeOf(raw.timestamp),
})

const ticker = (raw: KrakenTicker): Partial<Ticker> => ({
  last: raw.last,
  bid: above0(raw.bid),
  ask: above0(raw.ask),
  high24h: above0(raw.high),
  low24h: above0(raw.low),
  volume24h: raw.volume,
  // Of coins it says the average price instead.
  worth24h: raw.volume_quote ?? raw.volume * raw.vwap,
  change24h: raw.change_pct,
  mark: above0(raw.mark),
  funding: raw.relative_funding_rate ?? null,
  openInterest: raw.open_interest ?? null,
  ts: timeOf(raw.timestamp),
})

const level = ({ price, qty }: KrakenLevel): Level => [price, qty]

/** All that one frame says of each market, in one piece. */
function byTopic<TRaw, T>(
  raws: Array<TRaw>,
  topicOf: (raw: TRaw) => string,
  read: (raw: TRaw) => T,
): Array<[on: string, all: Array<T>]> {
  const found = new Map<string, Array<T>>()
  for (const raw of raws) {
    const on = topicOf(raw)
    const there = found.get(on)
    if (there) there.push(read(raw))
    else found.set(on, [read(raw)])
  }
  return [...found]
}

function news({ channel, type, data }: KrakenFrame): Array<News> {
  const of = ({ symbol }: { symbol: string }) => `${channel}:${symbol}`
  switch (channel) {
    case 'ticker':
      return data.map((raw: KrakenTicker) => ({
        on: of(raw),
        ticker: ticker(raw),
      }))
    case 'trade':
      return byTopic<KrakenTrade, Trade>(data, of, trade).map(
        ([on, trades]) => ({ on, trades }),
      )
    case 'ohlc':
      return byTopic<KrakenCandle, Candle>(
        data,
        ({ interval, symbol }) => `ohlc.${interval}:${symbol}`,
        candle,
      ).map(([on, candles]) => ({ on, candles }))
    case 'book':
      return data.map((raw: KrakenBook) => ({
        on: of(raw),
        book: {
          bids: raw.bids.map(level),
          asks: raw.asks.map(level),
          whole: type === 'snapshot',
          checksum: raw.checksum,
          ...(raw.timestamp ? { ts: timeOf(raw.timestamp) } : {}),
        },
      }))
    default:
      return []
  }
}

// The order book adds up

/** It adds up the best ten, however many it sends. */
const ADDED_UP = 10
/** A computer's number is exact up to here, all its digits counted. */
const EXACT = 15

/** As it wrote the number: all its zeros, and neither a point nor the first ones. */
function digits(value: number, places: number): string | null {
  const text = value.toFixed(places).replace('.', '').replace(/^0+/, '')
  return text.length > EXACT ? null : text
}

/**
 * What it says the book adds up to is made of the digits it sent, zeros at the
 * end too. Those are as many as the market has places, and one that was guessed
 * has none to say.
 */
export const checksumOf = (
  places: { price: number; size: number } | null,
): BookStream['checksum'] =>
  places === null
    ? undefined
    : ({ bids, asks }) => {
        let text = ''
        for (const [price, size] of [
          ...asks.slice(0, ADDED_UP),
          ...bids.slice(0, ADDED_UP),
        ]) {
          const both = [digits(price, places.price), digits(size, places.size)]
          if (both.includes(null)) return null
          text += both.join('')
        }
        return crc32(text)
      }

// Asking for it

export const LEVELS = 100

type Channel = {
  /** Its number: a refusal repeats that and may not say what it is about. */
  number: number
  about: Record<string, unknown>
  /** Only of coins. */
  ofCoins?: Record<string, unknown>
  /** Only said when it is asked for. */
  first?: Record<string, unknown>
}

const CHANNELS: Record<string, Channel> = {
  ticker: {
    number: 1,
    about: { channel: 'ticker' },
    // Otherwise the best bid and ask only move when somebody trades.
    ofCoins: { event_trigger: 'bbo' },
  },
  trade: { number: 2, about: { channel: 'trade' }, first: { snapshot: true } },
  book: { number: 3, about: { channel: 'book', depth: LEVELS } },
  ...Object.fromEntries(
    Object.values(TIMEFRAMES).map((minutes, at) => [
      `ohlc.${minutes}`,
      {
        number: 4 + at,
        about: { channel: 'ohlc', interval: Number(minutes) },
      },
    ]),
  ),
}
const NAMES = new Map(
  Object.entries(CHANNELS).map(([name, { number }]) => [number, name]),
)

type PriceAsk = { name: string; symbol: string }

const topicOf = (name: string, { id }: Market, socket: string): Topic => ({
  name: `${name}:${id}`,
  ask: { name, symbol: id } satisfies PriceAsk,
  socket,
})

const spell =
  (kind: AssetClass, method: 'subscribe' | 'unsubscribe') =>
  (asks: Array<PriceAsk>): Array<string> => {
    const together = new Map<string, Array<string>>()
    for (const { name, symbol } of asks) {
      together.set(name, [...(together.get(name) ?? []), symbol])
    }
    return [...together].map(([name, symbol]) => {
      const { number, about, ofCoins, first } = CHANNELS[name]
      return JSON.stringify({
        method,
        params: {
          ...about,
          ...(method === 'subscribe' ? first : {}),
          ...(kind === 'spot' ? ofCoins : { asset_class: kind }),
          symbol,
        },
        req_id: number,
      })
    })
  }

export const PING: SocketRule['ping'] = {
  everyMs: 18_000,
  frame: () => '{"method":"ping"}',
}

const ASKED_TWICE = /already subscribed/i

export const priceSocket = (url: string, kind: AssetClass): SocketRule => ({
  url: () => url,
  ping: PING,
  // It answers for each one by itself, and hangs up when they are too many.
  perFrame: 200,
  join: spell(kind, 'subscribe'),
  leave: spell(kind, 'unsubscribe'),
  read: (frame: KrakenFrame) => {
    if (frame.method === 'pong') return ['pong']
    if (!frame.method) return news(frame)
    const { method, success, error: said = '', result, req_id = 0 } = frame
    const symbol = frame.symbol ?? result?.symbol
    if (method !== 'subscribe' || success || !symbol) return []
    if (ASKED_TWICE.test(said)) return []
    const on = `${NAMES.get(req_id)}:${symbol}`
    return [{ on, refused: said, kind: troubleWith(said) }]
  },
})

export const watchTicker =
  (socket: string) =>
  (market: Market): Stream<Partial<Ticker>> => ({
    topics: [topicOf('ticker', market, socket)],
  })

export const watchTrades =
  (socket: string) =>
  (market: Market): Stream<Array<Trade>> => ({
    topics: [topicOf('trade', market, socket)],
  })

export const watchCandles =
  (socketOf: (minutes: string) => string) =>
  (market: Market, every: Timeframe): Stream<Array<Candle>> => {
    const minutes = TIMEFRAMES[every] as string
    return { topics: [topicOf(`ohlc.${minutes}`, market, socketOf(minutes))] }
  }

export const watchBook =
  (
    socket: string,
    placesOf: (market: Market) => { price: number; size: number } | null,
  ) =>
  (market: Market): BookStream => ({
    topics: [topicOf('book', market, socket)],
    keep: LEVELS,
    checksum: checksumOf(placesOf(market)),
  })
