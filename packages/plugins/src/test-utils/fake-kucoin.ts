// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend KuCoin, coins and futures, with a classic account. Coins and
 * futures ask the new addresses for their prices, and each its own for the rest.
 */
import {
  READ_NOT_SENT,
  WIRE_CONTRACT,
  WIRE_CREDENTIALS,
  WIRE_PRICE,
} from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer, Question } from './fake-exchange'

export const KUCOIN_ACCOUNT = WIRE_CREDENTIALS

const px = String(WIRE_PRICE)

export const kucoinSays = (data: unknown) => ({ code: '200000', data })
export const kucoinNo = (code: string, msg: string) => ({ code, msg })
/** It opens a unified account, for `answers`. */
export const KUCOIN_UNIFIED = {
  '/api/ua/v2/account/mode': kucoinSays({ selfAccountMode: 'UNIFIED' }),
}

const PAIR = {
  symbol: 'BTC-USDT',
  baseCurrency: 'BTC',
  quoteCurrency: 'USDT',
  minBaseOrderSize: '0.00001',
  minQuoteOrderSize: '0.1',
  maxBaseOrderSize: '10000000000',
  baseOrderStep: '0.00000001',
  quoteOrderStep: '0.000001',
  tickSize: '0.1',
  tradingStatus: 'TradingEnabled',
  minFunds: '0.1',
}
const CONTRACT = {
  symbol: 'XBTUSDTM',
  baseCurrency: 'XBT',
  quoteCurrency: 'USDT',
  settlementCurrency: 'USDT',
  isInverse: false,
  contractType: '0',
  unitSize: String(WIRE_CONTRACT),
  lotSize: '1',
  maxBaseOrderSize: '1000000',
  tickSize: '0.1',
  maxLeverage: '125',
  tradingStatus: 'Open',
}

/** The new addresses are one for both, and are told which. */
const ofEither =
  (coins: object, futures: object) =>
  ({ query }: Question) =>
    kucoinSays(query['tradeType'] === 'FUTURES' ? futures : coins)

const day = (symbol: string) => ({
  ts: Date.now() * 1e6,
  list: [
    {
      symbol,
      lastPrice: px,
      bestBidPrice: String(WIRE_PRICE - 1),
      bestAskPrice: String(WIRE_PRICE + 1),
      open: px,
      high: px,
      low: px,
      baseVolume: '10',
      quoteVolume: '600000',
    },
  ],
})
const BOOK = {
  sequence: 1,
  bids: [[String(WIRE_PRICE - 1), '100']],
  asks: [[String(WIRE_PRICE + 1), '100']],
}
const door = kucoinSays({
  token: 'door',
  instanceServers: [
    { endpoint: 'wss://ws-api-spot.kucoin.com/', pingInterval: 18_000 },
  ],
})
const minute = () => Math.floor(Date.now() / 60_000) * 60_000
const pageOf = (...items: Array<object>) =>
  kucoinSays({ currentPage: 1, pageSize: 50, totalPage: 1, items })

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/api/ua/v2/market/instrument': ofEither(
    { list: [PAIR] },
    { list: [CONTRACT] },
  ),
  '/api/ua/v2/market/ticker': ofEither(day('BTC-USDT'), day('XBTUSDTM')),
  '/api/ua/v2/market/trade': kucoinSays({ list: [] }),
  '/api/ua/v2/market/orderbook': kucoinSays(BOOK),
  // One bar, at the price everything here costs, and nothing before it.
  '/api/v1/market/candles': () =>
    kucoinSays([[String(minute() / 1_000), px, px, px, px, '1', px]]),
  '/api/v1/kline/query': () =>
    kucoinSays([
      [minute(), WIRE_PRICE, WIRE_PRICE, WIRE_PRICE, WIRE_PRICE, 1, WIRE_PRICE],
    ]),
  '/api/v1/contracts/active': kucoinSays([
    {
      symbol: 'XBTUSDTM',
      lastTradePrice: WIRE_PRICE,
      priceChg: 0,
      highPrice: WIRE_PRICE,
      lowPrice: WIRE_PRICE,
      volumeOf24h: 10,
      turnoverOf24h: 600_000,
      markPrice: WIRE_PRICE,
      indexPrice: WIRE_PRICE,
      fundingFeeRate: 0.0001,
      fundingRateGranularity: 28_800_000,
      currentFundingRateGranularity: 28_800_000,
      nextFundingRateDateTime: Date.now() + 3_600_000,
      openInterest: '1000000',
    },
  ]),
  '/api/v1/bullet-public': door,
  '/api/v1/bullet-private': door,

  '/api/ua/v2/account/mode': kucoinSays({ selfAccountMode: 'CLASSIC' }),
  '/api/v1/accounts': kucoinSays([
    { currency: 'USDT', type: 'trade', balance: '1000', available: '900' },
  ]),
  '/api/v1/hf/orders/active/symbols': kucoinSays({ symbols: [] }),
  '/api/v1/stop-order': pageOf(),
  '/api/v1/hf/orders/done': kucoinSays({ lastId: 0, items: [] }),
  '/api/v1/hf/fills': kucoinSays({ lastId: 0, items: [] }),

  '/api/v1/account-overview': ({ query }) =>
    kucoinSays({
      currency: query['currency'],
      accountEquity: query['currency'] === 'USDT' ? 1000 : 0,
      availableBalance: query['currency'] === 'USDT' ? 900 : 0,
    }),
  '/api/v1/positions': kucoinSays([]),
  '/api/v1/orders': ({ method }) =>
    method === 'GET' ? pageOf() : kucoinNo('300000', READ_NOT_SENT),
  '/api/v1/stopOrders': pageOf(),
  '/api/v1/recentDoneOrders': kucoinSays([]),
  '/api/v1/fills': pageOf(),
  '/api/v2/position': kucoinSays([]),
  '/api/v2/position/getMarginMode': kucoinSays({
    symbol: 'XBTUSDTM',
    marginMode: 'CROSS',
  }),
  '/api/v2/getCrossUserLeverage': kucoinSays({
    symbol: 'XBTUSDTM',
    leverage: '2',
  }),
  // A leverage is no order.
  '/api/v2/changeCrossUserLeverage': kucoinSays(true),
}

export const fakeKucoin = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    answers: { ...ANSWERS, ...over },
    notSent: () => kucoinNo('400100', READ_NOT_SENT),
    isRead: ({ method, path }) =>
      method === 'GET' || path.includes('/bullet-p'),
    greets: ({ says }) =>
      says({ id: 'hello', type: 'welcome', message: 'welcome' }),
    hears: ({ id, type, op }, { says }) => {
      if (op === 'auth') queueMicrotask(() => says({ id, result: true }))
      else if (type === 'subscribe') {
        queueMicrotask(() => says({ id, type: 'ack' }))
      } else if (!op) queueMicrotask(() => says({ id, result: true }))
      return false
    },
  })
