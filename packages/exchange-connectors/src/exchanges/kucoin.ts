// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * KuCoin, for coins. Its futures are in `kucoin-futures.ts`.
 * Written from https://www.kucoin.com/docs-new
 *
 * What is not obvious about it:
 * - Everybody gets the same prices. Somebody in the European Economic Area is
 *   a customer of KuCoin EU, which trades fewer pairs and has accounts of its
 *   own, so only what is signed goes there.
 * - What it says when somebody asks for candles without a beginning is the
 *   last hundred. One minute in which nothing traded has none.
 * - Weeks begin on a Thursday.
 * - A pair it does not have is no error on its sockets. It says yes and sends
 *   nothing.
 * - No web page may read what it answers.
 */

import { SPAN_MS } from '../format'
import { kucoinAccount, kucoinAccountSocket } from './kucoin-account'
import { kucoinUnifiedSocket } from './kucoin-unified'
import {
  BUDGET,
  FIGURES,
  HOST,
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
  price,
  priceSocket,
  refusal,
  topic,
  watchBook,
} from './kucoin-shared'
import type { KucoinPrice, OlderCandle, OlderFrame } from './kucoin-shared'
import type { ExchangeFile, News } from '../format'
import type { Market } from '../types'

type KucoinPair = {
  symbol: string
  baseCurrency: string
  quoteCurrency: string
  minBaseOrderSize: string
  maxBaseOrderSize: string
  minQuoteOrderSize: string
  minFunds: string | null
  baseOrderStep: string
  tickSize: string
  tradingStatus: string
}

const market = (raw: KucoinPair): Market => ({
  id: raw.symbol,
  kind: 'spot',
  base: coinOf(raw.baseCurrency),
  quote: coinOf(raw.quoteCurrency),
  open: raw.tradingStatus === 'TradingEnabled',
  price: { step: plain(raw.tickSize) },
  size: {
    step: plain(raw.baseOrderStep),
    min: plain(raw.minBaseOrderSize),
    max: plain(raw.maxBaseOrderSize),
    minWorth: plain(raw.minFunds ?? raw.minQuoteOrderSize),
  },
  contractSize: 1,
})

const CANDLES = 1_500

function news({ topic: on = '', data }: OlderFrame): Array<News> {
  if (data?.candles) {
    return [{ on, candles: [olderCandle(data.candles as OlderCandle)] }]
  }
  const day = data?.data
  if (!day) return []
  // The price in it is older than what the other socket says.
  return [
    {
      on,
      ticker: {
        high24h: above0(day.high),
        low24h: above0(day.low),
        change24h: changeOf(day.lastTradedPrice, day.open),
        volume24h: Number(day.vol),
        worth24h: Number(day.volValue),
      },
    },
  ]
}

export const kucoin: ExchangeFile = {
  id: 'kucoin',
  name: 'KuCoin',
  kinds: ['spot'],
  // It has no test network. See `tryOut` of its account.
  rest: () => HOST,
  needsApp: true,
  budget: BUDGET,
  refusal: refusal(),
  sockets: {
    prices: priceSocket('SPOT'),
    [FIGURES]: {
      ...olderSocket(news),
      url: () => handedOut('/api/v1/bullet-public'),
    },
    ...kucoinAccountSocket,
    ...kucoinUnifiedSocket('SPOT'),
  },

  markets: () => [
    getNew('/instrument', { tradeType: 'SPOT' }, 4, ({ list }) =>
      list.map(market),
    ),
  ],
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
  candlesPerAsk: CANDLES,
  candles: ({ id }, every, { limit, before }) => {
    // A quiet pair has fewer than there are minutes, so it is asked for all it
    // may say at once. The newest come first.
    const end = Math.ceil((before ?? Date.now() + SPAN_MS[every]) / 1000)
    const start = end - (CANDLES * SPAN_MS[every]) / 1000
    return get(
      '/api/v1/market/candles',
      {
        symbol: id,
        type: TIMEFRAMES[every],
        startAt: Math.max(1, start),
        endAt: end,
      },
      3,
      (all: Array<OlderCandle>) => all.slice(0, limit).map(olderCandle),
    )
  },
  watchCandles: ({ id }, every) =>
    olderTopic(`/market/candles:${id}_${TIMEFRAMES[every]}`),

  ticker: ({ id }) => askPrice('SPOT', id),
  tickers: () => ({
    asks: [
      getNew('/ticker', { tradeType: 'SPOT' }, 15, ({ list }) =>
        list.map((raw: KucoinPrice) => ({
          id: raw.symbol,
          ticker: price(raw),
        })),
      ),
    ],
    read: ([all]) => all,
  }),
  watchTicker: ({ id }) => ({
    topics: [
      ...topic('ticker', id).topics,
      ...olderTopic(`/market/snapshot:${id}`).topics,
    ],
    first: askPrice('SPOT', id),
  }),
  trades: ({ id }) => askTrades('SPOT', id),
  watchTrades: ({ id }) => ({
    ...topic('trade', id),
    first: askTrades('SPOT', id),
  }),
  book: ({ id }) => askBook('SPOT', id),
  watchBook: ({ id }) => watchBook(id),

  account: kucoinAccount,
}
