// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What an exchange file says, and the whole of it.
 *
 * A file DESCRIBES an exchange: its addresses, how its messages are spelled and
 * what they mean. It opens no connection, starts no timer and remembers nothing.
 * All of that is in `core/`, written once, so a repair there is a repair for
 * every exchange. When an exchange needs something this format cannot say, the
 * format grows; the file does not start doing it by itself.
 *
 * Three things a file never has to do. Sizes go out as the exchange counts
 * them, the core turns contracts into coins. Order does not matter, the core
 * sorts. And a request that failed is not its business: `read` only ever sees
 * an answer that `refusal` had nothing against.
 */

import type { TroubleKind } from './errors'
import type {
  Candle,
  Funding,
  Level,
  Market,
  PastFunding,
  Ticker,
  Timeframe,
  Trade,
} from './types'

/** What an address can depend on. */
export type Where = {
  /** The country somebody declared, as two letters. Null when nobody asked. */
  region: string | null
  /** The exchange's own test network or demo account. */
  paper: boolean
}

/** One request, and how to read what comes back. */
export type Ask<T> = {
  /** A path under `rest`, or a whole address for another host. */
  to: string
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  headers?: Record<string, string>
  body?: string
  /** What it takes out of the exchange's budget. 1 when left out. */
  weight?: number
  /** Gets the parsed answer. Throwing means that it could not be read. */
  read: (answer: any) => T
}

/** One thing to hear about on a socket. */
export type Topic = {
  /** Unique on its socket, and what `read` gives back as `on`. */
  name: string
  /** What `join` and `leave` need to know to ask for it. */
  ask: unknown
  /** Which of the file's sockets. Its only one when left out. */
  socket?: string
}

export type BookNews = {
  /** The levels that changed, or all of them. A size of 0 takes a price away. */
  bids: Array<Level>
  asks: Array<Level>
  /** This is the whole book, not what changed in it. */
  whole?: boolean
  /**
   * Levels that go away by their place in the book as it was, best first and
   * counted from 0, for exchanges that say it that way.
   */
  gone?: [bids: Array<number>, asks: Array<number>]
  /** The number of this message, or the last one it covers. */
  seq?: number
  /** The number that has to come right before it. */
  after?: number
  /** The first number it covers, when it covers several. */
  from?: number
  /** What the exchange says the book adds up to now. See `BookStream`. */
  checksum?: number
  ts?: number
}

/** What a frame said. A file may answer with any number of these. */
export type News =
  | { on: string; ticker: Partial<Ticker> }
  | { on: string; trades: Array<Trade> }
  | { on: string; candles: Array<Candle> }
  | { on: string; book: BookNews }
  /** The exchange will not send this topic, in its own words. */
  | { on: string; refused: string }
  /** It answered our ping. */
  | 'pong'
  /** It is ready to be asked. See `SocketRule.waits`. */
  | 'ready'
  /** This connection is no good any more and another one is needed. */
  | { lost: string }

/** One open connection, as `read` sees it. New for every connection. */
export type Line = {
  /** Sends a frame right away, for a server that pings and wants an answer. */
  answer: (frame: string) => void
  /** Room for what an exchange says once and refers to later, like a channel's number. */
  notes: Map<string, unknown>
}

export type SocketAddress = { url: string; pingEveryMs?: number }

export type SocketRule = {
  /** Where it is. An exchange that hands out addresses is asked for one. */
  url: (where: Where) => string | Ask<SocketAddress>
  /** What keeps it open. An answer to it has to come back, as proof of life. */
  ping?: { everyMs: number; frame: () => string }
  /**
   * For a server that says something by itself on a quiet connection: after
   * this long without a word the connection counts as dead. With a `ping` this
   * is worked out from it.
   */
  silenceMs?: number
  /** Nothing may be asked before a frame was read as 'ready'. */
  waits?: boolean
  /** How many topics one connection takes. More of them open another one. */
  room?: number
  /** How many topics fit in one frame. All of them when left out. */
  perFrame?: number
  /** How many frames it takes in how much time. */
  pace?: { frames: number; perMs: number }
  /** The frames that ask for these topics. */
  join: (asks: Array<any>) => Array<string>
  leave: (asks: Array<any>) => Array<string>
  /**
   * Reads one frame: parsed when it was JSON, else its text, or its bytes when
   * it was not text.
   */
  read: (frame: any, line: Line) => Array<News>
}

/** What to listen to, and what to show until it speaks. */
export type Stream<T> = {
  topics: Array<Topic>
  /** For a stream that says nothing until something happens. */
  first?: Ask<T>
}

export type BookStream = Stream<BookNews> & {
  /** Where the whole book comes from when the stream only says what changed. */
  whole?: Ask<BookNews>
  /** How many levels a side has. What falls out of it is dropped. */
  keep?: number
  /** Adds the book up the way the exchange does, to compare the two. */
  checksum?: (book: { bids: Array<Level>; asks: Array<Level> }) => number
}

export type Refusal = {
  kind: TroubleKind
  /** The exchange's own words. */
  said?: string
  retryAfterMs?: number
}

export type CandleRange = {
  limit: number
  /** Only candles that opened before this moment, in milliseconds. */
  before: number | null
}

export type ExchangeFile = {
  /** Short and stable, for code: 'hyperliquid'. */
  id: string
  /** For people: 'Hyperliquid'. */
  name: string
  /** Where requests go. `null` when it has no such place, such as no test network. */
  rest: (where: Where) => string | null
  /** Its API lets no web page read an answer. */
  needsApp?: boolean
  /** How much may be asked in how much time, from one address. */
  budget: { weight: number; perMs: number }
  sockets: Record<string, SocketRule>
  /**
   * Whether this answer is a no, for exchanges that say so in the body, often
   * with a status of 200. What the status alone says is known already.
   */
  refusal?: (status: number, answer: any) => Refusal | null

  /** Everything it lists. Several requests when it takes several. */
  markets: () => Array<Ask<Array<Market>>>
  /** The market somebody means before the list is here, for a faster first look. */
  guess?: (base: string, quote: string, settle?: string) => Market | null

  /** The candles it has, by what it calls them. */
  timeframes: Partial<Record<Timeframe, string>>
  /** The most candles one request brings. The core asks again for more. */
  candlesPerAsk: number
  /**
   * Its history has a candle for a minute in which nothing traded. Its stream
   * does not, on any exchange, so the core writes them in between.
   */
  writesQuiet?: boolean
  candles: (
    market: Market,
    timeframe: Timeframe,
    range: CandleRange,
  ) => Ask<Array<Candle>>
  watchCandles: (market: Market, timeframe: Timeframe) => Stream<Array<Candle>>

  ticker?: (market: Market) => Ask<Partial<Ticker>>
  /** Every market at once. */
  tickers?: () => Ask<Array<{ id: string; ticker: Partial<Ticker> }>>
  watchTicker: (market: Market) => Stream<Partial<Ticker>>

  trades?: (market: Market) => Ask<Array<Trade>>
  watchTrades: (market: Market) => Stream<Array<Trade>>

  book: (market: Market) => Ask<BookNews>
  watchBook: (market: Market) => BookStream

  /** What every perpetual pays next. */
  fundings?: () => Ask<Array<Funding>>
  pastFundings?: (market: Market, limit: number) => Ask<Array<PastFunding>>
}

/** How long one candle is. A month is counted as 30 days. */
export const SPAN_MS: Record<Timeframe, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '6h': 21_600_000,
  '8h': 28_800_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
  '3d': 259_200_000,
  '1w': 604_800_000,
  '1M': 2_592_000_000,
}
