// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Kraken, for coins. Its futures are in `kraken-futures.ts`.
 * Written from https://docs.kraken.com
 *
 * What is not obvious about it:
 * - The connection both will share takes no coins yet. That is announced for
 *   the first quarter of 2027. The one they are on speaks the same language,
 *   so the move is another address.
 * - Its page with all prices has no change over 24 hours, only since midnight
 *   in London. The stream does, and tells all 1,300 pairs within a second.
 * - It keeps the last 720 candles of every length and nothing before them, and
 *   none of two hours.
 * - One connection takes candles of one length for each pair.
 * - A candle for a quiet minute is in its history and not on its stream.
 * - It calls bitcoin XBT in some places and BTC in others. `assetVersion=1`
 *   asks for the names everybody knows.
 * - LUNA is the old one there, which everybody else calls LUNC by now.
 * - Everybody may read its prices, in a web page too. An account only opens
 *   outside of one.
 */

import { SPAN_MS } from '../format'
import { krakenAccount, krakenAccountSocket } from './kraken-account'
import {
  FOLDS,
  LEVELS,
  TIMEFRAMES,
  coinOf,
  plain,
  priceSocket,
  theirNameOf,
  watchBook,
  watchCandles,
  watchTicker,
  watchTrades,
} from './kraken-shared'
import { refusal } from './kraken-refusal'
import type { Ask, ExchangeFile } from '../format'
import type { Candle, Level, Market, Timeframe, Trade } from '../types'

const PRICES = 'wss://ws.kraken.com/v2'

type KrakenPair = {
  base: string
  quote: string
  altname: string
  status: string
  tick_size: string
  /** Its books are written with this many places, more than a step has at times. */
  pair_decimals: number
  lot_decimals: number
  ordermin: string
  costmin: string
}
type KrakenCandle = [
  opened: number,
  open: string,
  high: string,
  low: string,
  close: string,
  average: string,
  volume: string,
  trades: number,
]
type KrakenTrade = [
  price: string,
  volume: string,
  seconds: number,
  side: 'b' | 's',
  type: string,
  more: string,
  id: number,
]
type KrakenLevel = [price: string, volume: string, seconds: number]

const get = <T>(
  path: string,
  about: Record<string, string | number | undefined>,
  read: (result: any) => T,
): Ask<T> => ({
  to: `/0/public/${path}?${Object.entries({ ...about, assetVersion: 1 })
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}=${value}`)
    .join('&')}`,
  read: ({ result }) => read(result),
})

/** A question about one pair has its answer under a name of its own. */
const ofOne = <T>(result: Record<string, T>): T => {
  const [found] = Object.entries(result)
    .filter(([name]) => name !== 'last')
    .map(([, value]) => value)
  return found
}

const step = (places: number): string =>
  places === 0 ? '1' : `0.${'0'.repeat(places - 1)}1`

const market = ([id, raw]: [string, KrakenPair]): Market => ({
  id,
  kind: 'spot',
  base: coinOf(raw.base),
  quote: coinOf(raw.quote),
  open: raw.status === 'online',
  price: { step: plain(raw.tick_size) },
  size: {
    step: step(raw.lot_decimals),
    min: plain(raw.ordermin),
    minWorth: plain(raw.costmin),
  },
  contractSize: 1,
  own: {
    // What its answers about an account call the pair.
    altname: raw.altname,
    pricePlaces: raw.pair_decimals,
    sizePlaces: raw.lot_decimals,
  },
})

const candle = (raw: KrakenCandle): Candle => ({
  ts: raw[0] * 1_000,
  open: Number(raw[1]),
  high: Number(raw[2]),
  low: Number(raw[3]),
  close: Number(raw[4]),
  volume: Number(raw[6]),
})

const trade = ([price, size, seconds, side, , , id]: KrakenTrade): Trade => ({
  id: String(id),
  price: Number(price),
  size: Number(size),
  side: side === 'b' ? 'buy' : 'sell',
  ts: Math.floor(seconds * 1_000),
})

const level = ([price, size]: KrakenLevel): Level => [
  Number(price),
  Number(size),
]

const placesOf = ({ own }: Market) =>
  own ? { price: Number(own.pricePlaces), size: Number(own.sizePlaces) } : null

const CANDLES = 720
/** Seconds, and it leaves out the one it is told. */
const since = (before: number, limit: number, every: Timeframe): number =>
  Math.floor((before - (limit + 1) * SPAN_MS[every]) / 1_000)

export const kraken: ExchangeFile = {
  id: 'kraken',
  name: 'Kraken',
  kinds: ['spot'],
  // It has no test network. What a paper account does is in its account file.
  rest: () => 'https://api.kraken.com',
  // Ten at once and then one a second is what it lets everybody have.
  budget: { weight: 10, perMs: 10_000 },
  sockets: {
    prices: priceSocket(PRICES, 'spot'),
    // One connection takes one length of candle for each pair.
    ...Object.fromEntries(
      Object.values(TIMEFRAMES).map((minutes) => [
        `candles${minutes}`,
        priceSocket(PRICES, 'spot'),
      ]),
    ),
    account: krakenAccountSocket,
  },
  refusal,

  markets: () => [
    get('AssetPairs', {}, (all: Record<string, KrakenPair>) =>
      Object.entries(all).map(market),
    ),
  ],
  guess: (base, quote, settle) =>
    settle
      ? null
      : {
          id: `${theirNameOf(base)}/${theirNameOf(quote)}`,
          kind: 'spot',
          base,
          quote,
          open: true,
          price: {},
          size: { step: '1' },
          contractSize: 1,
        },

  timeframes: TIMEFRAMES,
  folds: FOLDS,
  candlesPerAsk: CANDLES,
  writesQuiet: true,
  candles: ({ id }, every, { limit, before }) =>
    get(
      'OHLC',
      {
        pair: id,
        interval: TIMEFRAMES[every],
        since: before === null ? undefined : since(before, limit, every),
      },
      (result) =>
        ofOne<Array<KrakenCandle>>(result)
          // One that never traded has a candle at the beginning of time.
          .filter(([opened]) => opened > 0)
          .map(candle)
          .filter(({ ts }) => before === null || ts < before)
          .slice(-limit),
    ),
  watchCandles: watchCandles((minutes) => `candles${minutes}`),

  hearsTickers: true,
  watchTicker: watchTicker('prices'),

  trades: ({ id }) =>
    get('Trades', { pair: id, count: 100 }, (result) =>
      ofOne<Array<KrakenTrade>>(result).map(trade),
    ),
  watchTrades: watchTrades('prices'),

  book: ({ id }) =>
    get('Depth', { pair: id, count: LEVELS }, (result) => {
      const { bids, asks } = ofOne<{
        bids: Array<KrakenLevel>
        asks: Array<KrakenLevel>
      }>(result)
      return { bids: bids.map(level), asks: asks.map(level), whole: true }
    }),
  watchBook: watchBook('prices', placesOf),

  account: krakenAccount,
}
