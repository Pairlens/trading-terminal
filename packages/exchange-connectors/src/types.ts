// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What comes out of the library, the same for every exchange.
 *
 * Two rules hold for all of it. Every size and volume is in the asset itself
 * (BTC, not contracts and not dollars). And what an exchange does not say is
 * `null`: a zero would be an answer, and a wrong one.
 */

export type Side = 'buy' | 'sell'

/** Coins on hand, a perpetual future, or one outcome of a question. */
export type MarketKind = 'spot' | 'perp' | 'outcome'

/** How an exchange wants a price written. Every limit it names has to hold. */
export type PriceRule = {
  /** The price is a multiple of this, as a decimal text: '0.01'. */
  step?: string
  /** At most this many digits after the point. */
  decimals?: number
  /** At most this many digits that count. A whole number is always fine. */
  figures?: number
}

/** What an order's size has to be, in the unit the exchange counts orders in. */
export type SizeRule = {
  /** The size is a multiple of this, as a decimal text: '0.001'. */
  step: string
  min?: string
  max?: string
  /** The order has to be worth at least this much of the quote currency. */
  minWorth?: string
}

export type Market = {
  /** The exchange's own name for it, exactly as its API spells it. */
  id: string
  kind: MarketKind
  base: string
  quote: string
  /** What a future is settled in. */
  settle?: string
  /** False for one that is listed and cannot be traded right now. */
  open: boolean
  price: PriceRule
  size: SizeRule
  /** How much of the asset one unit of an order's size is. 1 when it counts coins. */
  contractSize: number
  maxLeverage?: number
  /** What only this exchange needs to know about it, such as a number for orders. */
  own?: Readonly<Record<string, string | number | boolean>>
}

export type Candle = {
  /** When it opened, in milliseconds. */
  ts: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

/** A price and how much waits there. */
export type Level = [price: number, size: number]

export type Book = {
  /** Best first: the highest bid, the lowest ask. */
  bids: Array<Level>
  asks: Array<Level>
  ts: number
}

export type Trade = {
  id: string
  price: number
  size: number
  /** Who crossed the spread, never the one whose order was waiting. */
  side: Side
  ts: number
}

export type Ticker = {
  last: number
  bid: number | null
  ask: number | null
  high24h: number | null
  low24h: number | null
  /** In the asset itself. */
  volume24h: number | null
  /** In the quote currency. */
  worth24h: number | null
  /** In percent. */
  change24h: number | null
  mark: number | null
  index: number | null
  /** What a perpetual pays at its next funding, as a fraction: 0.0001 is 0.01%. */
  funding: number | null
  /** In the asset itself. */
  openInterest: number | null
  ts: number
}

export type Funding = {
  /** The exchange's own name for the market. */
  id: string
  /** As a fraction of the position, for one period: 0.0001 is 0.01%. */
  rate: number
  /** Hours between two payments. */
  everyHours: number
  /** The next payment, in milliseconds. */
  nextAt: number | null
  mark: number | null
  index: number | null
  ts: number
}

/** A payment that has happened. */
export type PastFunding = { rate: number; ts: number }

export type Timeframe =
  | '1m'
  | '3m'
  | '5m'
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | '4h'
  | '6h'
  | '8h'
  | '12h'
  | '1d'
  | '3d'
  | '1w'
  | '1M'

/** One value for a stream: all of it, or what changed since the last one. */
export type CandleNews = { whole: boolean; candles: Array<Candle> }
