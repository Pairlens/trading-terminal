// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend Coinbase. Its prices come from one machine and its accounts from
 * another, and here both are one, because their paths have nothing in common.
 */
import { generateKeyPairSync } from 'node:crypto'
import { READ_NOT_SENT, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer } from './fake-exchange'

const { privateKey } = generateKeyPairSync('ed25519')
const { d = '', x = '' } = privateKey.export({ format: 'jwk' })

/** A key of the kind Coinbase hands out by now, made up here. */
export const COINBASE_ACCOUNT = {
  apiKey: '6b1d2f3a-0c4e-4f5a-9b8c-7d6e5f4a3b2c',
  apiSecret: Buffer.concat([
    Buffer.from(d, 'base64url'),
    Buffer.from(x, 'base64url'),
  ]).toString('base64'),
}

const px = String(WIRE_PRICE)
const now = () => new Date().toISOString()

export const coinbaseTook = (id: string) => ({
  success: true,
  success_response: { order_id: id },
})
export const coinbaseNo = (message: string) => ({
  success: false,
  error_response: { error: 'UNKNOWN_FAILURE_REASON', message },
})

const PRODUCT = {
  product_id: 'BTC-USD',
  base_currency_id: 'BTC',
  quote_currency_id: 'USD',
  base_increment: '0.00000001',
  quote_increment: '0.01',
  price_increment: '0.01',
  base_min_size: '0.00000001',
  quote_min_size: '1',
  status: 'online',
  trading_disabled: false,
  is_disabled: false,
  cancel_only: false,
  view_only: false,
  alias: '',
}
/** The same, as a web page finds it. */
const IN_PAGE = {
  id: 'BTC-USD',
  base_currency: 'BTC',
  quote_currency: 'USD',
  base_increment: '0.00000001',
  quote_increment: '0.01',
  min_market_funds: '1',
  status: 'online',
  trading_disabled: false,
  cancel_only: false,
}

const day = { open: px, high: px, low: px, last: px, volume: '10' }
const list = (...orders: Array<object>) => ({
  orders,
  has_next: false,
  cursor: '',
})

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/market/products': { products: [PRODUCT], num_products: 1 },
  '/products': [IN_PAGE],
  '/products/stats': { 'BTC-USD': { stats_24hour: day } },
  '/products/BTC-USD/stats': day,
  '/products/BTC-USD/book': {
    sequence: 1,
    time: now(),
    bids: [[String(WIRE_PRICE - 1), '100', 1]],
    asks: [[String(WIRE_PRICE + 1), '100', 1]],
  },
  '/products/BTC-USD/trades': [
    { trade_id: 1, side: 'sell', size: '1', price: px, time: now() },
  ],
  // One bar, at the price everything here costs, and nothing before it.
  '/products/BTC-USD/candles': () => {
    const minute = Math.floor(Date.now() / 60_000) * 60
    return [[minute, WIRE_PRICE, WIRE_PRICE, WIRE_PRICE, WIRE_PRICE, 1]]
  },

  '/key_permissions': { can_view: true, can_trade: true, can_transfer: false },
  '/accounts': {
    accounts: [
      {
        currency: 'USD',
        available_balance: { value: '900', currency: 'USD' },
        hold: { value: '100', currency: 'USD' },
        type: 'ACCOUNT_TYPE_FIAT',
        platform: 'ACCOUNT_PLATFORM_CONSUMER',
      },
    ],
    has_next: false,
    cursor: '',
  },
  '/orders/historical/batch': list(),
}

export const fakeCoinbase = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    prefix: '/api/v3/brokerage',
    answers: { ...ANSWERS, ...over },
    notSent: () => coinbaseNo(READ_NOT_SENT),
    hears: ({ channel, type }, { says }) => {
      if (type !== 'subscribe' || !channel) return false
      queueMicrotask(() =>
        says({
          channel: 'subscriptions',
          timestamp: now(),
          sequence_num: channel === 'user' ? 0 : 1,
          events: [
            {
              subscriptions: {
                user: ['me'],
                ...(channel === 'user' ? {} : { heartbeats: ['heartbeats'] }),
              },
            },
          ],
        }),
      )
      return false
    },
  })
