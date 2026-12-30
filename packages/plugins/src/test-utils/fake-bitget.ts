// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A pretend Bitget, with a classic account. Its demo mode is the same host. */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer } from './fake-exchange'

export const BITGET_ACCOUNT = WIRE_CREDENTIALS

const px = String(WIRE_PRICE)
const below = String(WIRE_PRICE - 1)
const above = String(WIRE_PRICE + 1)

export const bitgetSays = (data: unknown) => ({
  code: '00000',
  msg: 'success',
  data,
})
export const bitgetNo = (code: string, msg: string, status = 400) =>
  Response.json({ code, msg, data: null }, { status })

/** An order it took, as either kind of account says so. */
export const bitgetTook = (orderId: string) =>
  bitgetSays({ orderId, clientOid: 'ours' })

/** It opens a unified account, for `answers`. */
export const BITGET_UNIFIED: Record<string, ExchangeAnswer> = {
  '/account/settings': bitgetSays({ accountMode: 'unified' }),
  '/account/info': bitgetSays({
    permType: 'read_and_write',
    permissions: ['uta_trade'],
  }),
  '/account/assets': bitgetSays({
    assets: [{ coin: 'USDT', balance: '750', available: '700' }],
  }),
}
const notUnified = () => bitgetNo('25245', 'Not a unified account')

const PAIR = {
  symbol: 'BTCUSDT',
  category: 'SPOT',
  baseCoin: 'BTC',
  quoteCoin: 'USDT',
  buyLimitPriceRatio: '0.1',
  sellLimitPriceRatio: '0.1',
  minOrderQty: '0',
  maxOrderQty: '0',
  pricePrecision: '1',
  quantityPrecision: '8',
  minOrderAmount: '0.1',
  status: 'online',
  isReality: 'no',
}
const minute = () => Math.floor(Date.now() / 60_000) * 60_000
// One bar, at the price everything here costs, and nothing before it.
const bars = () => bitgetSays([[String(minute()), px, px, px, px, '1', px, px]])

/** Coins and accounts of the first generation, and the second in one list. */
const ANSWERS: Record<string, ExchangeAnswer> = {
  '/market/instruments': bitgetSays([PAIR]),
  '/market/tickers': () =>
    bitgetSays([
      {
        symbol: 'BTCUSDT',
        lastPrice: px,
        bid1Price: below,
        ask1Price: above,
        highPrice24h: px,
        lowPrice24h: px,
        price24hPcnt: '0',
        volume24h: '10',
        turnover24h: '600000',
        ts: String(Date.now()),
      },
    ]),
  '/market/orderbook': () =>
    bitgetSays({
      b: [[below, '100']],
      a: [[above, '100']],
      ts: String(Date.now()),
    }),
  '/spot/market/fills': () =>
    bitgetSays([
      {
        symbol: 'BTCUSDT',
        tradeId: '1',
        side: 'sell',
        price: px,
        size: '1',
        ts: String(Date.now()),
      },
    ]),
  '/spot/market/candles': bars,
  '/spot/market/history-candles': bars,

  '/account/settings': notUnified,
  '/account/info': notUnified,
  '/spot/account/info': bitgetSays({ authorities: ['stow'] }),
  '/spot/account/assets': bitgetSays([
    { coin: 'USDT', available: '900', frozen: '100', locked: '0' },
  ]),
  '/spot/trade/unfilled-orders': bitgetSays([]),
  '/spot/trade/history-orders': bitgetSays([]),
  '/spot/trade/orderInfo': bitgetSays([]),
  '/spot/trade/current-plan-order': bitgetSays({ orderList: [] }),
  '/spot/trade/history-plan-order': bitgetSays({ orderList: [] }),

  '/trade/unfilled-orders': bitgetSays({ list: [] }),
  '/trade/history-orders': bitgetSays({ list: [] }),
  '/trade/order-info': bitgetSays(null),
  '/trade/unfilled-strategy-orders': bitgetSays([]),
  '/trade/history-strategy-orders': bitgetSays({ list: [] }),
}

export const fakeBitget = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    prefix: /^\/api\/v[23]/,
    answers: { ...ANSWERS, ...over },
    notSent: () => bitgetNo('43011', READ_NOT_SENT),
    hears: (frame, { says }) => {
      if (frame === 'ping') return false
      const { op, args } = frame
      queueMicrotask(() => {
        if (op === 'login') says({ event: 'login', code: 0 })
        if (op !== 'subscribe') return
        for (const arg of args) says({ event: 'subscribe', arg })
      })
      return false
    },
  })
