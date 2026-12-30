// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Kraken, for its futures. Its coins are in `kraken.ts`.
 * Written from https://docs.kraken.com
 *
 * What is not obvious about it:
 * - Requests go to the machine futures always had. What is live comes over the
 *   connection coins will move to as well. The one futures had before ends on
 *   1 March 2027.
 * - One contract is one coin, and some of them are counted by the thousand.
 * - It pays every hour, and says the rate as an amount of money and as a part
 *   of the position. The second one is what everybody else calls the rate.
 * - The list has contracts that end as well. Those are not here.
 * - No web page may read its answers.
 */

import {
  krakenFuturesAccount,
  krakenFuturesSockets,
} from './kraken-futures-account'
import {
  FOLDS,
  TIMEFRAMES,
  above0,
  plain,
  priceSocket,
  timeOf,
  watchBook,
  watchCandles,
  watchTicker,
  watchTrades,
} from './kraken-shared'
import { refusal } from './kraken-refusal'
import type { Ask, ExchangeFile } from '../format'
import type {
  Candle,
  Funding,
  Level,
  Market,
  Side,
  Ticker,
  Trade,
} from '../types'

const PRICES = 'wss://uws.kraken.com/v2/public'

type KrakenContract = {
  symbol: string
  base: string
  quote: string
  tickSize: number
  /** How many places a size has. Below zero it counts in tens and hundreds. */
  contractValueTradePrecision: number
  contractSize: number
  maxPositionSize: number
  tradeable: boolean
  suspended: boolean
  postOnly: boolean
  isExpired: boolean
  retailMarginLevels: Array<{ initialMargin: number }>
}
type KrakenTicker = {
  symbol: string
  /** The last ones are missing from a contract nobody has traded yet. */
  last?: number
  high24h?: number
  low24h?: number
  bid: number
  ask: number
  vol24h: number
  volumeQuote: number
  change24h: number
  markPrice: number
  indexPrice: number
  openInterest: number
  relativeFundingRate: number
}
type KrakenCandle = Record<
  'open' | 'high' | 'low' | 'close' | 'volume',
  string
> & { time: number }
type KrakenTrade = {
  uid: string
  time: string
  price: number
  size: number
  side: Side
}

/** They never end, and are the ones whose size is in coins. */
const ENDLESS = /^PF_/

const get = <T>(
  path: string,
  about: Record<string, string | number | undefined>,
  read: (answer: any) => T,
): Ask<T> => {
  const said = Object.entries(about)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}=${value}`)
    .join('&')
  return { to: said ? `${path}?${said}` : path, read }
}

const rules = '/derivatives/api/v3'
const charts = '/api/charts/v1'

/** 4 places are steps of 0.0001 and -3 are steps of 1000. */
const step = (places: number): string =>
  places > 0 ? `0.${'0'.repeat(places - 1)}1` : `1${'0'.repeat(-places)}`

const placesAfter = (text: string): number => text.split('.')[1]?.length ?? 0

function market(raw: KrakenContract): Array<Market> {
  if (!ENDLESS.test(raw.symbol) || raw.isExpired) return []
  const tick = plain(raw.tickSize)
  return [
    {
      id: raw.symbol,
      kind: 'perp',
      // A share is TSLAx here and TSLAX in the name of its contract.
      base: raw.base.toUpperCase(),
      quote: raw.quote,
      settle: raw.quote,
      open: raw.tradeable && !raw.suspended && !raw.postOnly,
      price: { step: tick },
      size: {
        step: step(raw.contractValueTradePrecision),
        min: step(raw.contractValueTradePrecision),
        max: plain(raw.maxPositionSize),
      },
      contractSize: raw.contractSize,
      maxLeverage: Math.floor(1 / raw.retailMarginLevels[0].initialMargin),
      own: {
        pricePlaces: placesAfter(tick),
        sizePlaces: Math.max(0, raw.contractValueTradePrecision),
      },
    },
  ]
}

const candle = (raw: KrakenCandle): Candle => ({
  ts: raw.time,
  open: Number(raw.open),
  high: Number(raw.high),
  low: Number(raw.low),
  close: Number(raw.close),
  volume: Number(raw.volume),
})

const ticker = (raw: KrakenTicker, ts: number): Partial<Ticker> => ({
  ...(raw.last === undefined ? {} : { last: raw.last }),
  bid: above0(raw.bid),
  ask: above0(raw.ask),
  high24h: above0(raw.high24h),
  low24h: above0(raw.low24h),
  volume24h: raw.vol24h,
  worth24h: raw.volumeQuote,
  change24h: raw.change24h,
  mark: above0(raw.markPrice),
  index: above0(raw.indexPrice),
  funding: raw.relativeFundingRate,
  openInterest: raw.openInterest,
  ts,
})

const trade = (raw: KrakenTrade): Trade => ({
  id: raw.uid,
  price: raw.price,
  size: raw.size,
  side: raw.side,
  ts: timeOf(raw.time),
})

const HOUR = 3_600_000

const funding = (raw: KrakenTicker, ts: number): Funding => ({
  id: raw.symbol,
  rate: raw.relativeFundingRate,
  everyHours: 1,
  nextAt: (Math.floor(ts / HOUR) + 1) * HOUR,
  mark: above0(raw.markPrice),
  index: above0(raw.indexPrice),
  ts,
})

const allTickers = <T>(
  read: (raw: KrakenTicker, ts: number) => T,
): { asks: [Ask<Array<T>>]; read: (answers: [Array<T>]) => Array<T> } => ({
  asks: [
    get(
      `${rules}/tickers`,
      {},
      ({
        tickers,
        serverTime,
      }: {
        tickers: Array<KrakenTicker>
        serverTime: string
      }) =>
        tickers
          .filter(({ symbol }) => ENDLESS.test(symbol))
          .map((raw) => read(raw, timeOf(serverTime))),
    ),
  ],
  read: ([all]) => all,
})

const placesOf = ({ own }: Market) =>
  own ? { price: Number(own.pricePlaces), size: Number(own.sizePlaces) } : null

export const krakenFutures: ExchangeFile = {
  id: 'kraken-futures',
  name: 'Kraken Futures',
  kinds: ['perp'],
  // Its practice site closed in July 2026.
  rest: () => 'https://futures.kraken.com',
  needsApp: true,
  budget: { weight: 20, perMs: 10_000 },
  sockets: {
    prices: priceSocket(PRICES, 'derivatives'),
    ...krakenFuturesSockets,
  },
  refusal,

  markets: () => [
    get(
      `${rules}/instruments`,
      {},
      ({ instruments }: { instruments: Array<KrakenContract> }) =>
        instruments.flatMap(market),
    ),
  ],
  guess: (base, quote, settle) =>
    quote === 'USD' && settle === 'USD'
      ? {
          id: `PF_${base === 'BTC' ? 'XBT' : base}USD`,
          kind: 'perp',
          base,
          quote,
          settle,
          open: true,
          price: {},
          size: { step: '1' },
          contractSize: 1,
        }
      : null,

  timeframes: TIMEFRAMES,
  folds: FOLDS,
  candlesPerAsk: 2_000,
  writesQuiet: true,
  candles: ({ id }, every, { limit, before }) =>
    get(
      `${charts}/trade/${id}/${every}`,
      {
        count: limit,
        to: before === null ? undefined : Math.floor((before - 1) / 1_000),
      },
      ({ candles }: { candles: Array<KrakenCandle> }) => candles.map(candle),
    ),
  watchCandles: watchCandles(() => 'prices'),

  ticker: ({ id }) =>
    get(
      `${rules}/tickers/${id}`,
      {},
      ({
        ticker: raw,
        serverTime,
      }: {
        ticker: KrakenTicker
        serverTime: string
      }) => ticker(raw, timeOf(serverTime)),
    ),
  tickers: () =>
    allTickers((raw, ts) => ({ id: raw.symbol, ticker: ticker(raw, ts) })),
  watchTicker: watchTicker('prices'),

  trades: ({ id }) =>
    get(
      `${rules}/history`,
      { symbol: id },
      // The last one first, and many of one moment.
      ({ history }: { history: Array<KrakenTrade> }) =>
        history.map(trade).reverse(),
    ),
  watchTrades: watchTrades('prices'),

  book: ({ id }) =>
    get(
      `${rules}/orderbook`,
      { symbol: id },
      ({
        orderBook: { bids, asks },
      }: {
        orderBook: { bids: Array<Level>; asks: Array<Level> }
      }) => ({ bids, asks, whole: true }),
    ),
  watchBook: watchBook('prices', placesOf),

  fundings: () => allTickers(funding),
  // A year of them, whatever is asked for.
  pastFundingsPerAsk: 8_760,
  pastFundings: ({ id }, { limit, before }) =>
    get(
      `${rules}/historical-funding-rates`,
      { symbol: id },
      ({
        rates,
      }: {
        rates: Array<{ timestamp: string; relativeFundingRate: number }>
      }) =>
        rates
          .map((raw) => ({
            rate: raw.relativeFundingRate,
            ts: timeOf(raw.timestamp),
          }))
          .filter(({ ts }) => before === null || ts < before)
          .slice(-limit),
    ),
  pastOpenInterest: ({ id }, hours) => {
    const since = Math.floor(Date.now() / 1_000) - hours * 3_600
    return get(
      `${charts}/analytics/${id}/open-interest`,
      { since, interval: 3_600 },
      ({
        result: { timestamp, data },
      }: {
        result: { timestamp: Array<number>; data: Array<Array<string>> }
      }) =>
        timestamp.map((at, each) => ({
          // Four numbers for every hour, and the first one is how it began.
          openInterest: Number(data[each][0]),
          ts: at * 1_000,
        })),
    )
  },
  account: krakenFuturesAccount,
}
