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
  AccountOrder,
  Balance,
  Candle,
  Funding,
  Key,
  Level,
  Leverage,
  Market,
  PastFunding,
  Position,
  Side,
  Ticker,
  Timeframe,
  Trade,
  TriggerKind,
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
  /** Goes through the account's `sign` before it leaves. */
  signed?: true
  /** Does not wait for its turn: an order that leaves late is another order. */
  urgent?: true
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
  /** Orders something happened to, or with `whole` all that are open. */
  | { on: string; orders: Array<OrderNews>; whole?: boolean }
  /** With `whole` some that happened before, for a start. */
  | { on: string; fills: Array<Fill>; whole?: boolean }
  /** The exchange took what we asked for. Only an account waits for this. */
  | { on: string; joined: true }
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

/** One page of the past. */
export type Page = {
  limit: number
  /** Only what is older than this moment, in milliseconds. */
  before: number | null
}

// Accounts

/**
 * An order as a message tells it. What it does not say is left out: a field
 * that is null says that there is none.
 */
export type OrderNews = {
  id: string
  marketId: string
  side: Side
} & Partial<Omit<AccountOrder, 'id' | 'market' | 'side'>>

/** One trade of ours. */
export type Fill = {
  id: string
  orderId: string
  ownId: string | null
  marketId: string
  side: Side
  price: string
  size: string
  fee: { amount: string; currency: string } | null
  ts: number
}

/** An order the core has read and checked, on its way out. */
export type OrderOut = {
  /** After `ownId`. */
  id: string
  market: Market
  side: Side
  type: 'market' | 'limit'
  /** The way the exchange counts it: contracts where it has them. */
  size: string
  /** `size` is an amount of the quote currency. */
  isMoney: boolean
  /**
   * Of a limit order. Of a market order it is the worst price it may fill at,
   * and only there when the file has `worstPrice`.
   */
  price: string | null
  postOnly: boolean
  reduceOnly: boolean
  trigger: { price: string; kind: TriggerKind } | null
  /** Both sell at market. `price` is the worst one again. */
  exits: Array<{ trigger: string; kind: TriggerKind; price: string | null }>
}

/** What an exchange says to an order it took. */
export type Placed = {
  id: string
  filled?: string
  averagePrice?: string
  /** It took the order and not what came along with it, in its own words. */
  butNot?: string
}

export type PositionNews = { marketId: string } & Omit<Position, 'market'>

/** What goes onto a request that is signed. */
export type Signature = Pick<Ask<unknown>, 'to' | 'headers' | 'body'>

export type AccountFile = {
  /** What a key is made of, in the exchange's own words. */
  keyFields: Array<string>
  /** What is wrong with a key by the look of it, as a sentence. */
  keyTrouble?: (key: Key) => string | null
  /** Asks the exchange what a key may do. Reads a sentence when it may not trade. */
  checkKey?: (key: Key) => Ask<string | null>
  /**
   * Puts the signature on a request. `at` is this moment, and never the same
   * twice, so it does for a number that may be used once.
   */
  sign: (
    ask: Ask<unknown>,
    key: Key,
    at: number,
    where: Where,
  ) => Signature | Promise<Signature>

  /** Our id for an order in the form it takes. The same one every time. */
  ownId: (id: string) => string
  /**
   * Its market orders are limit orders with the worst price somebody accepts.
   * How far that is from the middle of the book, and from the price of a
   * trigger, as a fraction.
   */
  worstPrice?: { market: number; trigger: number }
  /** It takes a size in money, for an order like this one. */
  takesMoney?: (side: Side, type: 'market' | 'limit') => boolean
  /** A stop or a target may only close something there, never open. */
  triggersClose?: true
  /** It takes a stop and a target along with an order. */
  takesExits?: (type: 'market' | 'limit') => boolean
  place: (order: OrderOut, key: Key) => Ask<Placed>
  cancel: (market: Market, id: string, key: Key) => Ask<void>
  /** One order, by its number or by ours. Null when the exchange has none. */
  order: (
    market: Market,
    which: { id: string } | { ownId: string },
    key: Key,
  ) => Ask<OrderNews | null>
  openOrders: (key: Key) => Ask<Array<OrderNews>>
  /** The last ones that are over. */
  pastOrders: (key: Key) => Ask<Array<OrderNews>>
  /**
   * Its messages about orders do not say what they filled at, so the core works
   * that out from our trades.
   */
  fills?: (key: Key) => Ask<Array<Fill>>
  /**
   * Where to hear about orders and fills, on a connection of the account's own.
   * The core asks what the money is whenever something happened to an order.
   */
  watch: (key: Key) => Array<Topic>

  /** Several requests when it takes several, and `read` gets all answers. */
  balances: (key: Key) => {
    asks: Array<Ask<any>>
    read: (answers: Array<any>) => Array<Balance>
  }
  positions?: (key: Key) => Ask<Array<PositionNews>>
  leverage?: (market: Market, key: Key) => Ask<Leverage>
  setLeverage?: (market: Market, to: Leverage, key: Key) => Ask<void>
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
    page: Page,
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
  /** The most payments one request brings. */
  pastFundingsPerAsk?: number
  pastFundings?: (market: Market, page: Page) => Ask<Array<PastFunding>>

  /** Left out where nobody can trade through us. */
  account?: AccountFile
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
