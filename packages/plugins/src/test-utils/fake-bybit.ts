// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend ByBit, coins and futures. The two are one API, so most of its
 * answers look at which of them was asked about.
 */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer, Question } from './fake-exchange'

export const BYBIT_ACCOUNT = WIRE_CREDENTIALS

const T = 1_798_582_311_144

export const bybitSays = (result: unknown = {}) => ({
  retCode: 0,
  retMsg: 'OK',
  result,
  retExtInfo: {},
  time: T,
})
export const bybitList = (...list: Array<unknown>) =>
  bybitSays({ list, nextPageCursor: '' })

/** How it says no: with a yes for a status, and the reason as a number. */
export const bybitNo = (retCode: number, retMsg: string) => ({
  ...bybitSays(),
  retCode,
  retMsg,
})

const names = { symbol: 'BTCUSDT', baseCoin: 'BTC', quoteCoin: 'USDT' }
export const BYBIT_SPOT = {
  ...names,
  status: 'Trading',
  lotSizeFilter: {
    basePrecision: '0.000001',
    minOrderQty: '0.000011',
    maxLimitOrderQty: '300',
    minOrderAmt: '5',
  },
  priceFilter: { tickSize: '0.1' },
}
export const BYBIT_PERP = {
  ...names,
  contractType: 'LinearPerpetual',
  status: 'Trading',
  settleCoin: 'USDT',
  leverageFilter: { maxLeverage: '100.00' },
  priceFilter: { tickSize: '0.10' },
  lotSizeFilter: {
    qtyStep: '0.001',
    minOrderQty: '0.001',
    maxOrderQty: '1500.000',
    minNotionalValue: '5',
  },
  preListingInfo: null,
}

const px = String(WIRE_PRICE)
const day = {
  symbol: 'BTCUSDT',
  lastPrice: px,
  price24hPcnt: '0',
  highPrice24h: px,
  lowPrice24h: px,
  volume24h: '10',
  turnover24h: '600000',
  bid1Price: String(WIRE_PRICE - 1),
  ask1Price: String(WIRE_PRICE + 1),
}
const contractDay = {
  ...day,
  markPrice: px,
  indexPrice: px,
  fundingRate: '0.0001',
  fundingIntervalHour: '8',
  nextFundingTime: '1798588800000',
  singleOpenInterest: '32753.907',
}
const by =
  (spot: unknown, linear: unknown) =>
  ({ query }: Question) =>
    query['category'] === 'spot' ? spot : linear

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/v5/market/instruments-info': ({ query }) =>
    query['category'] === 'spot'
      ? bybitList(BYBIT_SPOT)
      : bybitList(...(query['status'] ? [] : [BYBIT_PERP])),
  '/v5/market/tickers': by(bybitList(day), bybitList(contractDay)),
  '/v5/market/orderbook': bybitSays({
    s: 'BTCUSDT',
    b: [[String(WIRE_PRICE - 1), '100']],
    a: [[String(WIRE_PRICE + 1), '100']],
    ts: T,
    u: 1,
  }),
  // One bar, at the price everything here costs, and nothing before it.
  '/v5/market/kline': ({ query }) =>
    query['end']
      ? bybitList()
      : bybitList([
          String(Math.floor(Date.now() / 60_000) * 60_000),
          ...[px, px, px, px],
          '1',
          px,
        ]),
  '/v5/market/recent-trade': bybitList(),
  '/v5/user/query-api': bybitSays({ uta: 1 }),
  '/v5/account/info': bybitSays({ marginMode: 'REGULAR_MARGIN' }),
  // What a contract has before anybody sets it.
  '/v5/position/list': ({ query }) =>
    query['symbol']
      ? bybitList({ symbol: 'BTCUSDT', side: '', size: '0', leverage: '1' })
      : bybitList(),
  '/v5/position/set-leverage': bybitSays(),
}

export const fakeBybit = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    answers: { ...ANSWERS, ...over },
    notSent: () => bybitNo(170131, READ_NOT_SENT),
  })
