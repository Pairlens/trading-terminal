// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * KuCoin's perpetuals settled in dollars, USDT and USDC.
 * Written from https://www.kucoin.com/docs-new
 *
 * What is not obvious about it:
 * - Bitcoin is called XBT here, and nowhere else at KuCoin.
 * - Sizes are whole contracts, of a size of their own on every market. What
 *   was traded in a day it says in coins all the same.
 * - Its price is only told when somebody trades. In between, the best bid and
 *   ask come from the first five levels of the book.
 * - Its socket counts the volume of a day once and everything else counts it
 *   twice. A candle on its socket has the worth where coins have the volume.
 * - Two hundred candles fit in one answer, although its manual says 500. The
 *   ones before a moment come when only the end is given.
 * - Its European company has none of these. Prices are the same for everybody.
 */

import { SPAN_MS } from '../format'
import {
  kucoinFuturesAccount,
  kucoinFuturesAccountSocket,
} from './kucoin-futures-account'
import { kucoinUnifiedSocket } from './kucoin-unified'
import {
  BUDGET,
  FIGURES,
  TIMEFRAMES,
  above0,
  askBook,
  askPrice,
  askTrades,
  changeOf,
  coinOf,
  get,
  getNew,
  handedOut,
  olderCandle,
  olderSocket,
  olderTopic,
  plain,
  priceSocket,
  refusal,
  topic,
  watchBook,
} from './kucoin-shared'
import type { OlderCandle, OlderFrame } from './kucoin-shared'
import type { ExchangeFile, News } from '../format'
import type { Candle, Funding, Market, Ticker, Timeframe } from '../types'

type KucoinContract = {
  symbol: string
  contractType: string
  isInverse: boolean
  baseCurrency: string
  quoteCurrency: string
  settlementCurrency: string
  unitSize: string
  lotSize: string
  maxBaseOrderSize: string
  tickSize: string
  maxLeverage: string
  tradingStatus: string
}
/** All about one contract, prices too, in the words of the older generation. */
type KucoinState = {
  symbol: string
  lastTradePrice: number
  priceChg: number
  highPrice: number
  lowPrice: number
  volumeOf24h: number
  turnoverOf24h: number
  markPrice: number
  indexPrice: number
  fundingFeeRate: number | null
  fundingRateGranularity: number | null
  /** Where the hours were changed. */
  currentFundingRateGranularity: number | null
  nextFundingRateDateTime: number | null
  openInterest: string
}
type KucoinCandle = [
  opened: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume: number,
  worth: number,
]

const HOUR_MS = 3_600_000
/** One that never ends. */
const ENDLESS = '0'

function market(raw: KucoinContract): Array<Market> {
  if (raw.isInverse || raw.contractType !== ENDLESS) return []
  return [
    {
      id: raw.symbol,
      kind: 'perp',
      base: coinOf(raw.baseCurrency),
      quote: coinOf(raw.quoteCurrency),
      settle: coinOf(raw.settlementCurrency),
      open: raw.tradingStatus === 'Open',
      price: { step: plain(raw.tickSize) },
      size: {
        step: plain(raw.lotSize),
        min: plain(raw.lotSize),
        max: plain(raw.maxBaseOrderSize),
      },
      contractSize: Number(plain(raw.unitSize)),
      maxLeverage: Number(raw.maxLeverage),
    },
  ]
}

const state = (raw: KucoinState): Partial<Ticker> => ({
  last: raw.lastTradePrice,
  high24h: above0(raw.highPrice),
  low24h: above0(raw.lowPrice),
  change24h: changeOf(raw.lastTradePrice, raw.lastTradePrice - raw.priceChg),
  volume24h: raw.volumeOf24h,
  worth24h: raw.turnoverOf24h,
  mark: above0(raw.markPrice),
  index: above0(raw.indexPrice),
  funding: raw.fundingFeeRate,
  openInterest: Number(raw.openInterest),
})

function funding(raw: KucoinState): Array<Funding> {
  const every = raw.currentFundingRateGranularity ?? raw.fundingRateGranularity
  // One that ends pays nothing.
  if (raw.fundingFeeRate === null || !every) return []
  return [
    {
      id: raw.symbol,
      rate: raw.fundingFeeRate,
      everyHours: every / HOUR_MS,
      nextAt: raw.nextFundingRateDateTime,
      mark: above0(raw.markPrice),
      index: above0(raw.indexPrice),
      ts: Date.now(),
    },
  ]
}

const candle = (raw: KucoinCandle): Candle => ({
  ts: raw[0],
  open: raw[1],
  high: raw[2],
  low: raw[3],
  close: raw[4],
  volume: raw[5],
})

function news({ topic: on = '', data }: OlderFrame): Array<News> {
  if (data?.candles) {
    const raw = data.candles as OlderCandle
    return [{ on, candles: [{ ...olderCandle(raw), volume: Number(raw[6]) }] }]
  }
  if (!data || !('price24HoursBefore' in data)) return []
  return [
    {
      on,
      ticker: {
        high24h: above0(data.highPrice),
        low24h: above0(data.lowPrice),
        change24h: changeOf(data.lastPrice, data.price24HoursBefore),
        // Counted twice, like everywhere else at KuCoin.
        volume24h: data.volume * 2,
        worth24h: data.turnover * 2,
        funding: data.fundingRate ?? null,
      },
    },
  ]
}

const minutes = (every: Timeframe): number => SPAN_MS[every] / 60_000

const CANDLES = 200
const PAYMENTS = 100

const states = <T>(read: (raw: KucoinState) => T) =>
  get('/api/v1/contracts/active', {}, 3, (all: Array<KucoinState>) =>
    all.map(read),
  )

const { '3m': _, '6h': __, '1M': ___, ...ITS_TIMEFRAMES } = TIMEFRAMES

export const kucoinFutures: ExchangeFile = {
  id: 'kucoin-futures',
  name: 'KuCoin Futures',
  kinds: ['perp'],
  // It has no test network. See `tryOut` of its account.
  rest: () => 'https://api-futures.kucoin.com',
  needsApp: true,
  budget: BUDGET,
  refusal: refusal({ '200002': 'busy', '200003': 'unlisted' }),
  dayInCoins: true,
  sockets: {
    prices: priceSocket('FUTURES'),
    [FIGURES]: {
      ...olderSocket(news),
      url: () => handedOut('/api/v1/bullet-public'),
    },
    ...kucoinFuturesAccountSocket,
    ...kucoinUnifiedSocket('FUTURES'),
  },

  markets: () => [
    getNew('/instrument', { tradeType: 'FUTURES' }, 4, ({ list }) =>
      list.flatMap(market),
    ),
  ],

  timeframes: ITS_TIMEFRAMES,
  candlesPerAsk: CANDLES,
  candles: ({ id }, every, { limit, before }) =>
    get(
      '/api/v1/kline/query',
      {
        symbol: id,
        granularity: minutes(every),
        to: before === null ? undefined : before - 1,
      },
      3,
      (all: Array<KucoinCandle>) => all.slice(-limit).map(candle),
    ),
  watchCandles: ({ id }, every) =>
    olderTopic(`/contractMarket/limitCandle:${id}_${TIMEFRAMES[every]}`),

  ticker: ({ id }) => askPrice('FUTURES', id),
  tickers: () => ({
    asks: [states((raw) => ({ id: raw.symbol, ticker: state(raw) }))],
    read: ([all]) => all,
  }),
  watchTicker: ({ id }) => ({
    topics: [
      ...topic('ticker', id).topics,
      ...topic('best', id).topics,
      ...topic('mark', id).topics,
      ...olderTopic(`/contractMarket/snapshot:${id}`).topics,
    ],
    first: askPrice('FUTURES', id),
  }),
  trades: ({ id }) => askTrades('FUTURES', id),
  watchTrades: ({ id }) => ({
    ...topic('trade', id),
    first: askTrades('FUTURES', id),
  }),
  book: ({ id }) => askBook('FUTURES', id),
  watchBook: ({ id }) => watchBook(id),

  fundings: () => ({
    asks: [states(funding)],
    read: ([all]) => all.flat(),
  }),
  pastFundingsPerAsk: PAYMENTS,
  pastFundings: ({ id }, { before }) =>
    get(
      '/api/v1/contract/funding-rates',
      {
        symbol: id,
        // At most one an hour, and never more than a hundred.
        from: (before ?? Date.now()) - 60 * 24 * HOUR_MS,
        to: before === null ? Date.now() : before - 1,
      },
      5,
      (all) =>
        all.map((raw: { fundingRate: number; timepoint: number }) => ({
          rate: raw.fundingRate,
          ts: raw.timepoint,
        })),
    ),
  openInterest: ({ id }) =>
    getNew(
      '/open-interest',
      { symbol: id },
      10,
      ([raw]: [{ openInterest: string; ts: number }]) => ({
        openInterest: Number(raw.openInterest),
        ts: raw.ts,
      }),
    ),
  pastOpenInterest: ({ id }, hours) =>
    getNew(
      '/open-interest',
      { symbol: id, interval: '1hour', pageSize: Math.min(hours, 200) },
      10,
      (all: Array<{ openInterest: string; ts: number }>) =>
        all.map((raw) => ({
          openInterest: Number(raw.openInterest),
          ts: raw.ts,
        })),
    ),

  account: kucoinFuturesAccount,
}
