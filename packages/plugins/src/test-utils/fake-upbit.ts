// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A pretend Upbit. It has nowhere to practise, only a question about an order. */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer, Question } from './fake-exchange'

export const UPBIT_ACCOUNT = {
  apiKey: WIRE_CREDENTIALS.apiKey,
  apiSecret: WIRE_CREDENTIALS.apiSecret,
}

export const upbitNo = (name: string | number, message: string, status = 400) =>
  Response.json({ error: { name, message } }, { status })

/** An order it took, as it says so. */
export const upbitTook = (uuid: string) => ({
  uuid,
  market: 'USDT-BTC',
  side: 'bid',
  ord_type: 'limit',
  price: String(WIRE_PRICE),
  volume: '0.02',
  executed_volume: '0',
  paid_fee: '0',
  trades_count: 0,
  state: 'wait',
  created_at: new Date().toISOString(),
})

const PAIRS = ['USDT-BTC', 'USDT-ETH', 'IDR-BTC']

const day = (market: string) => ({
  market,
  trade_price: WIRE_PRICE,
  high_price: WIRE_PRICE,
  low_price: WIRE_PRICE,
  signed_change_rate: 0,
  acc_trade_volume_24h: 10,
  acc_trade_price_24h: 600_000,
  timestamp: Date.now(),
})

const book = ({ query }: Question) => [
  {
    market: query['markets'],
    timestamp: Date.now(),
    orderbook_units: [
      {
        bid_price: WIRE_PRICE - 1,
        bid_size: 100,
        ask_price: WIRE_PRICE + 1,
        ask_size: 100,
      },
    ],
  },
]

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/market/all': PAIRS.map((market) => ({ market, english_name: market })),
  '/ticker/all': () => PAIRS.map(day),
  '/ticker': ({ query }) => [day(query['markets'])],
  '/orderbook': book,
  // One bar, at the price everything here costs, and nothing before it.
  '/candles/minutes/1': () => [
    {
      candle_date_time_utc: `${new Date().toISOString().slice(0, 16)}:00`,
      opening_price: WIRE_PRICE,
      high_price: WIRE_PRICE,
      low_price: WIRE_PRICE,
      trade_price: WIRE_PRICE,
      candle_acc_trade_volume: 1,
    },
  ],

  '/accounts': [{ currency: 'USDT', balance: '900', locked: '100' }],
  '/orders/open': [],
  '/orders/closed': [],
}

export const fakeUpbit = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    prefix: '/v1',
    answers: { ...ANSWERS, ...over },
    notSent: () => upbitNo('validation_error', READ_NOT_SENT),
  })
