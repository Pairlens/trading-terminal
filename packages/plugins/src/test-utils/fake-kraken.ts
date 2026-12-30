// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend Kraken, coins and futures. A question about an account is a POST
 * like an order is, and an order for futures is said on a connection.
 */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer } from './fake-exchange'

export const KRAKEN_ACCOUNT = WIRE_CREDENTIALS

const AT = '2026-12-29T23:05:05.720663Z'
const px = String(WIRE_PRICE)

export const krakenSays = (result: unknown) => ({ error: [], result })
export const krakenNo = (...error: Array<string>) => ({ error })

const COIN = 'BTC/USDT'
const CONTRACT = 'PF_XBTUSD'

const KRAKEN_SPOT = {
  altname: 'XBTUSDT',
  wsname: 'XBT/USDT',
  base: 'BTC',
  quote: 'USDT',
  cost_decimals: 5,
  pair_decimals: 1,
  lot_decimals: 8,
  ordermin: '0.00005',
  costmin: '0.5',
  tick_size: '0.1',
  status: 'online',
}
const margin = [{ contracts: 0, initialMargin: 0.01, maintenanceMargin: 0.005 }]
const KRAKEN_PERP = {
  symbol: CONTRACT,
  type: 'flexible_futures',
  tickSize: 1,
  contractSize: 1,
  tradeable: true,
  maxPositionSize: 1600,
  marginLevels: margin,
  retailMarginLevels: margin,
  contractValueTradePrecision: 4,
  postOnly: false,
  suspended: false,
  base: 'BTC',
  quote: 'USD',
  pair: 'XBT:USD',
}

const contractDay = {
  symbol: CONTRACT,
  last: WIRE_PRICE,
  tag: 'perpetual',
  pair: 'XBT:USD',
  markPrice: WIRE_PRICE,
  indexPrice: WIRE_PRICE,
  bid: WIRE_PRICE - 1,
  bidSize: 100,
  ask: WIRE_PRICE + 1,
  askSize: 100,
  vol24h: 10,
  volumeQuote: 600_000,
  openInterest: 2773,
  open24h: WIRE_PRICE,
  high24h: WIRE_PRICE,
  low24h: WIRE_PRICE,
  suspended: false,
  postOnly: false,
  change24h: 0,
  fundingRate: 0.25,
  fundingRatePrediction: 0.25,
}

const minute = () => Math.floor(Date.now() / 60_000) * 60_000

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/0/public/AssetPairs': krakenSays({ [COIN]: KRAKEN_SPOT }),
  '/0/public/Depth': krakenSays({
    [COIN]: {
      asks: [[String(WIRE_PRICE + 1), '100', 1_798_585_492]],
      bids: [[String(WIRE_PRICE - 1), '100', 1_798_585_492]],
    },
  }),
  '/0/public/Trades': krakenSays({ [COIN]: [], last: '1' }),
  // One bar, at the price everything here costs, and nothing before it.
  '/0/public/OHLC': () =>
    krakenSays({
      [COIN]: [[minute() / 1_000, px, px, px, px, px, '1', 1]],
      last: minute() / 1_000,
    }),
  '/derivatives/api/v3/instruments': {
    result: 'success',
    instruments: [KRAKEN_PERP],
  },
  '/derivatives/api/v3/tickers': {
    result: 'success',
    serverTime: AT,
    tickers: [contractDay],
  },
  '/derivatives/api/v3/orderbook': {
    result: 'success',
    serverTime: AT,
    orderBook: {
      bids: [[WIRE_PRICE - 1, 100]],
      asks: [[WIRE_PRICE + 1, 100]],
    },
  },
  '/derivatives/api/v3/history': { result: 'success', history: [] },
  [`/api/charts/v1/trade/${CONTRACT}/1m`]: () => ({
    candles: [
      { time: minute(), open: px, high: px, low: px, close: px, volume: '1' },
    ],
    more_candles: false,
  }),

  '/0/private/GetApiKeyInfo': krakenSays({
    permissions: [
      'query-funds',
      'query-open-trades',
      'query-closed-trades',
      'modify-trades',
      'close-trades',
      'create-ws-token',
    ],
  }),
  '/0/private/GetWebSocketsToken': krakenSays({ token: 'door', expires: 900 }),
  '/0/private/BalanceEx': krakenSays({
    USDT: { balance: '1000.0000', hold_trade: '100.0000' },
  }),
  '/0/private/OpenOrders': krakenSays({ open: {} }),
  '/0/private/ClosedOrders': krakenSays({ closed: {}, count: 0 }),
  '/0/private/QueryOrders': krakenSays({}),

  // On the connection of an account, by the method. A leverage is no order.
  set_preference: { success: true, result: {} },
}

/** What a channel begins with. */
const FIRST: Record<string, (isFutures: boolean) => object> = {
  executions: () => ({ data: [], sequence: 1 }),
  balances: () => ({ data: [], sequence: 1 }),
  positions: () => ({ data: { futures: [] } }),
  margin: () => ({
    type: 'multi_collateral',
    data: { portfolio_value: 1000, available_margin: 900 },
  }),
  ticker: (isFutures) => ({
    data: [
      {
        symbol: isFutures ? CONTRACT : COIN,
        bid: WIRE_PRICE - 1,
        ask: WIRE_PRICE + 1,
        last: WIRE_PRICE,
        volume: 10,
        vwap: WIRE_PRICE,
        low: WIRE_PRICE,
        high: WIRE_PRICE,
        change: 0,
        change_pct: 0,
        timestamp: AT,
      },
    ],
  }),
}

const CHANGES_SOMETHING = new Set([
  'add_order',
  'cancel_order',
  'set_preference',
])

export const fakeKraken = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    answers: { ...ANSWERS, ...over },
    notSent: () => krakenNo(`EOrder:${READ_NOT_SENT}`),
    isRead: ({ path }) => !/\/(AddOrder|CancelOrder)$/.test(path),
    hears: (frame, { url, says }, answers) => {
      const { method, params, req_id } = frame
      const about = {
        method,
        ...(req_id === undefined ? {} : { req_id }),
        time_in: AT,
        time_out: AT,
      }
      if (CHANGES_SOMETHING.has(method)) {
        const known = answers[method]
        const answer = typeof known === 'function' ? known(frame) : known
        queueMicrotask(() =>
          says({
            ...about,
            ...(answer ?? { success: false, error: READ_NOT_SENT }),
          }),
        )
        return true
      }
      const isFutures = new URL(url).host.startsWith('uws')
      queueMicrotask(() => {
        if (method !== 'subscribe') return says(about)
        const { channel } = params
        const joined = { success: true, result: { channel } }
        says({ ...about, ...(isFutures ? {} : { channel }), ...joined })
        const first = FIRST[channel]?.(isFutures)
        if (first) says({ channel, type: 'snapshot', ...first })
      })
      return false
    },
  })
