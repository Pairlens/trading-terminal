// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A pretend MEXC. It has no test network, only a question about an order. */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer } from './fake-exchange'

export const MEXC_ACCOUNT = {
  apiKey: WIRE_CREDENTIALS.apiKey,
  apiSecret: WIRE_CREDENTIALS.apiSecret,
}

const px = String(WIRE_PRICE)
const below = String(WIRE_PRICE - 1)
const above = String(WIRE_PRICE + 1)

export const mexcNo = (code: number, msg: string, status = 400) =>
  Response.json({ code, msg }, { status })

/** An order it took, as it says so. */
export const mexcTook = (orderId: string) => ({
  symbol: 'BTCUSDT',
  orderId,
  orderListId: -1,
  price: px,
  origQty: '0.02',
  type: 'LIMIT',
  side: 'BUY',
  transactTime: Date.now(),
})

const market = (symbol: string, orderTypes: Array<string>) => ({
  symbol,
  status: '1',
  baseAsset: symbol.replace('USDT', ''),
  baseAssetPrecision: 8,
  quoteAsset: 'USDT',
  quotePrecision: 2,
  baseSizePrecision: '0.000001',
  quoteAmountPrecision: '1',
  orderTypes,
  isSpotTradingAllowed: true,
  permissions: ['SPOT'],
  filters: [
    {
      filterType: 'PERCENT_PRICE_BY_SIDE',
      bidMultiplierUp: '0.2',
      askMultiplierDown: '0.2',
    },
  ],
})

const day = (symbol: string) => ({
  symbol,
  lastPrice: px,
  priceChangePercent: '0',
  bidPrice: below,
  askPrice: above,
  highPrice: px,
  lowPrice: px,
  volume: '10',
  quoteVolume: '600000',
  closeTime: Date.now(),
})

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/exchangeInfo': {
    symbols: [
      market('BTCUSDT', ['LIMIT', 'MARKET', 'LIMIT_MAKER']),
      market('ETHUSDT', ['LIMIT', 'LIMIT_MAKER']),
    ],
  },
  '/ticker/24hr': ({ query }) =>
    query['symbol'] ? day(query['symbol']) : ['BTCUSDT', 'ETHUSDT'].map(day),
  '/depth': () => ({
    lastUpdateId: 1,
    bids: [[below, '100']],
    asks: [[above, '100']],
    timestamp: Date.now(),
  }),
  // One bar, at the price everything here costs, and nothing before it.
  '/klines': () => {
    const minute = Math.floor(Date.now() / 60_000) * 60_000
    return [[minute, px, px, px, px, '1', minute + 60_000, px]]
  },

  '/apiKeyInfo': { permissions: 'SPOT_ACCOUNT_READ,SPOT_DEAL_WRITE' },
  '/account': {
    balances: [{ asset: 'USDT', free: '900', locked: '100' }],
  },
  '/openOrders': [],
  '/allOrders': [],
  '/userDataStream': { listenKey: 'ours' },
}

export const fakeMexc = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    prefix: '/api/v3',
    answers: { ...ANSWERS, ...over },
    notSent: () => mexcNo(30000, READ_NOT_SENT),
    // An address to listen at is asked for with a POST, and changes nothing.
    isRead: ({ method, path }) =>
      method === 'GET' || path === '/userDataStream',
    hears: ({ method, params }, { says }) => {
      if (method !== 'SUBSCRIPTION') return false
      queueMicrotask(() => says({ id: 0, code: 0, msg: params.join(',') }))
      return false
    },
  })
