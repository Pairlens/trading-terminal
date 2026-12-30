// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A pretend Gate, the real one and its test network, with a classic account. */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer } from './fake-exchange'

export const GATE_ACCOUNT = {
  apiKey: WIRE_CREDENTIALS.apiKey,
  apiSecret: WIRE_CREDENTIALS.apiSecret,
}

const px = String(WIRE_PRICE)
const below = String(WIRE_PRICE - 1)
const above = String(WIRE_PRICE + 1)

export const gateNo = (label: string, message: string, status = 400) =>
  Response.json({ label, message }, { status })

/** An order it took, as it says so. */
export const gateTook = (id: string) => ({
  id,
  text: 't-ours',
  create_time_ms: Date.now(),
  update_time_ms: Date.now(),
  status: 'open',
  currency_pair: 'BTC_USDT',
  type: 'limit',
  account: 'spot',
  side: 'buy',
  amount: '0.02',
  price: px,
  left: '0.02',
  filled_amount: '0',
})
/** It opens a unified account, for `answers`. */
export const GATE_UNIFIED: Record<string, ExchangeAnswer> = {
  '/unified/unified_mode': { mode: 'multi_currency' },
  '/unified/accounts': {
    balances: { USDT: { available: '700', freeze: '50' } },
  },
}

const PAIR = {
  id: 'BTC_USDT',
  base: 'BTC',
  quote: 'USDT',
  min_base_amount: '0.000001',
  min_quote_amount: '0.1',
  amount_precision: 8,
  precision: 1,
  trade_status: 'tradable',
}

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/spot/currency_pairs': [PAIR],
  '/spot/tickers': [
    {
      currency_pair: 'BTC_USDT',
      last: px,
      lowest_ask: above,
      highest_bid: below,
      change_percentage: '0',
      base_volume: '10',
      quote_volume: '600000',
      high_24h: px,
      low_24h: px,
    },
  ],
  '/spot/trades': [
    {
      id: '1',
      create_time_ms: String(Date.now()),
      currency_pair: 'BTC_USDT',
      side: 'sell',
      amount: '1',
      price: px,
    },
  ],
  '/spot/order_book': () => ({
    id: 1,
    current: Date.now(),
    update: Date.now(),
    bids: [[below, '100']],
    asks: [[above, '100']],
  }),
  // One bar, at the price everything here costs, and nothing before it.
  '/spot/candlesticks': () => {
    const minute = Math.floor(Date.now() / 60_000) * 60
    return [[String(minute), px, px, px, px, px, '1', 'false']]
  },

  '/unified/unified_mode': { mode: 'classic' },
  '/spot/accounts': [{ currency: 'USDT', available: '900', locked: '100' }],
  '/spot/open_orders': [],
  '/spot/orders': ({ method }) =>
    method === 'GET' ? [] : gateNo('INVALID_PARAM_VALUE', READ_NOT_SENT),
  '/spot/price_orders': ({ method }) =>
    method === 'GET' ? [] : gateNo('INVALID_PARAM_VALUE', READ_NOT_SENT),
}

export const fakeGate = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    prefix: '/api/v4',
    answers: { ...ANSWERS, ...over },
    notSent: () => gateNo('INVALID_PARAM_VALUE', READ_NOT_SENT),
    hears: ({ channel, event, payload }, { says }) => {
      if (event !== 'subscribe') return false
      queueMicrotask(() =>
        says({
          time_ms: Date.now(),
          channel,
          event,
          payload,
          result: { status: 'success' },
        }),
      )
      return false
    },
  })
