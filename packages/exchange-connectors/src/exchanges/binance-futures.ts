// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Binance Futures: perpetuals settled in dollars of one kind or another.
 * Written from
 * https://developers.binance.com/docs/derivatives/usds-margined-futures
 *
 * What is not obvious about it:
 * - It is not the spot exchange with more markets: its addresses, its limits,
 *   its accounts and the numbers of its orders are its own.
 * - Its sockets are three, by what they tell: prices, books, and an account.
 *   A stream asked for at the wrong one is taken and stays silent.
 * - A size is always in coins. 1000PEPE is a coin of its own here, worth a
 *   thousand PEPE.
 * - Shares and metals are perpetuals too, under another name. Trading them
 *   takes a contract that somebody has to sign on Binance first.
 * - What is held of a contract is only told one market at a time.
 */

import {
  binanceFuturesAccount,
  futuresAccountSocket,
} from './binance-futures-account'
import {
  TIMEFRAMES,
  candle,
  day,
  get,
  named,
  plain,
  priceSocket,
  refusal,
  rule,
  stream,
  trade,
  wholeBook,
} from './binance-shared'
import type { BinanceDay } from './binance-shared'
import type { ExchangeFile, Where } from '../format'
import type { Market } from '../types'

type BinanceContract = {
  symbol: string
  contractType: string
  status: string
  baseAsset: string
  quoteAsset: string
  marginAsset: string
  filters: Array<{ filterType: string } & Record<string, string>>
}
type BinanceMark = {
  symbol: string
  markPrice: string
  indexPrice: string
  lastFundingRate: string
  nextFundingTime: number
  time: number
}
type BinanceFundingRule = { symbol: string; fundingIntervalHours: number }

/** Without an end. The others are settled on a Friday. */
const ENDLESS = new Set(['PERPETUAL', 'TRADIFI_PERPETUAL'])

function market(raw: BinanceContract): Array<Market> {
  if (!ENDLESS.has(raw.contractType)) return []
  const {
    stepSize = '1',
    minQty = '0',
    maxQty = '0',
  } = rule(raw.filters, 'LOT_SIZE')
  const { notional } = rule(raw.filters, 'MIN_NOTIONAL')
  return [
    {
      id: raw.symbol,
      kind: 'perp',
      base: raw.baseAsset,
      quote: raw.quoteAsset,
      settle: raw.marginAsset,
      open: raw.status === 'TRADING',
      price: {
        step: plain(rule(raw.filters, 'PRICE_FILTER').tickSize ?? '1'),
      },
      size: {
        step: plain(stepSize),
        min: plain(minQty),
        max: plain(maxQty),
        ...(notional ? { minWorth: plain(notional) } : {}),
      },
      contractSize: 1,
    },
  ]
}

const LEVELS = 1000
const bookOf = (symbol: string, levels: number, weight: number) =>
  get(
    `/fapi/v1/depth?${named(symbol)}&limit=${levels}`,
    weight,
    wholeBook(levels),
  )
const priceOf = (symbol: string) =>
  get(`/fapi/v1/ticker/24hr?${named(symbol)}`, 1, day)
const lastTrades = (symbol: string) =>
  get(`/fapi/v1/aggTrades?${named(symbol)}&limit=100`, 20, (all) =>
    all.map(trade),
  )

const candleWeight = (limit: number): number =>
  limit < 100 ? 1 : limit < 500 ? 2 : limit <= 1_000 ? 5 : 10

const marks = get('/fapi/v1/premiumIndex', 10, (all) => all)

/** 500 of these in five minutes, next to what everything else may take. */
const FUNDING_WEIGHT = 24
/** Where nothing else is said. */
const USUAL_HOURS = 8

const isPaper = ({ paper }: Where) => paper

export const binanceFutures: ExchangeFile = {
  id: 'binance-futures',
  name: 'Binance Futures',
  kinds: ['perp'],
  rest: (where) =>
    isPaper(where)
      ? 'https://demo-fapi.binance.com'
      : 'https://fapi.binance.com',
  budget: { weight: 2_400, perMs: 60_000 },

  sockets: {
    market: priceSocket((where) => `${socketOf(where)}/market/stream`),
    public: priceSocket((where) => `${socketOf(where)}/public/stream`),
    private: futuresAccountSocket,
  },

  refusal,

  markets: () => [
    get('/fapi/v1/exchangeInfo', 1, ({ symbols }) => symbols.flatMap(market)),
  ],
  guess: (base, quote, settle) =>
    settle
      ? {
          id: `${base}${quote}`,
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
  candlesPerAsk: 1_500,
  writesQuiet: true,
  candles: ({ id }, every, { limit, before }) =>
    get(
      `/fapi/v1/klines?${named(id)}&interval=${TIMEFRAMES[every]}&limit=${limit}${before === null ? '' : `&endTime=${before - 1}`}`,
      candleWeight(limit),
      (all) => all.map(candle),
    ),
  watchCandles: ({ id }, every) =>
    stream(id, `kline_${TIMEFRAMES[every]}`, 'market'),

  ticker: ({ id }) => priceOf(id),
  tickers: () => ({
    asks: [get('/fapi/v1/ticker/24hr', 40, (all) => all), marks],
    read: ([days, now]: [Array<BinanceDay>, Array<BinanceMark>]) => {
      const byId = new Map(now.map((each) => [each.symbol, each]))
      return days.map((raw) => {
        const mark = byId.get(raw.symbol)
        return {
          id: raw.symbol,
          ticker: {
            ...day(raw),
            ...(mark
              ? {
                  mark: Number(mark.markPrice),
                  index: Number(mark.indexPrice),
                  funding: Number(mark.lastFundingRate),
                }
              : {}),
          },
        }
      })
    },
  }),
  watchTicker: ({ id }) => ({
    ...stream(id, 'ticker', 'market'),
    first: priceOf(id),
  }),

  trades: ({ id }) => lastTrades(id),
  watchTrades: ({ id }) => ({
    ...stream(id, 'aggTrade', 'market'),
    first: lastTrades(id),
  }),

  book: ({ id }) => bookOf(id, LEVELS, 20),
  watchBook: ({ id }) => ({
    ...stream(id, 'depth@100ms', 'public'),
    first: bookOf(id, 100, 5),
    whole: bookOf(id, LEVELS, 20),
  }),

  fundings: () => ({
    asks: [marks, get('/fapi/v1/fundingInfo', FUNDING_WEIGHT, (all) => all)],
    read: ([now, rules]: [Array<BinanceMark>, Array<BinanceFundingRule>]) => {
      const hours = new Map(
        rules.map((each) => [each.symbol, each.fundingIntervalHours]),
      )
      return now
        .filter(({ nextFundingTime }) => nextFundingTime > 0)
        .map((raw) => ({
          id: raw.symbol,
          rate: Number(raw.lastFundingRate),
          everyHours: hours.get(raw.symbol) ?? USUAL_HOURS,
          nextAt: raw.nextFundingTime,
          mark: Number(raw.markPrice),
          index: Number(raw.indexPrice),
          ts: raw.time,
        }))
    },
  }),
  pastFundingsPerAsk: 200,
  pastFundings: ({ id }, { limit, before }) =>
    get(
      `/fapi/v1/fundingRate?${named(id)}&limit=${limit}${before === null ? '' : `&endTime=${before - 1}`}`,
      FUNDING_WEIGHT,
      (all: Array<{ fundingRate: string; fundingTime: number }>) =>
        all.map(({ fundingRate, fundingTime }) => ({
          rate: Number(fundingRate),
          ts: fundingTime,
        })),
    ),
  openInterest: ({ id }) =>
    get(
      `/fapi/v1/openInterest?${named(id)}`,
      1,
      (raw: { openInterest: string; time: number }) => ({
        openInterest: Number(raw.openInterest),
        ts: raw.time,
      }),
    ),
  pastOpenInterest: ({ id }, hours) =>
    get(
      `/futures/data/openInterestHist?${named(id)}&period=1h&limit=${hours}`,
      1,
      (all: Array<{ sumOpenInterest: string; timestamp: number }>) =>
        all.map(({ sumOpenInterest, timestamp }) => ({
          openInterest: Number(sumOpenInterest),
          ts: timestamp,
        })),
    ),

  account: binanceFuturesAccount,
}

function socketOf(where: Where): string {
  return isPaper(where)
    ? 'wss://demo-fstream.binance.com'
    : 'wss://fstream.binance.com'
}
