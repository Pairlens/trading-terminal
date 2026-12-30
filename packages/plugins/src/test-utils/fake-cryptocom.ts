// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend Crypto.com. A question about an account is a POST, and an order or
 * a cancel is said on the connection of the account.
 */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer } from './fake-exchange'

export const CRYPTOCOM_ACCOUNT = {
  apiKey: WIRE_CREDENTIALS.apiKey,
  apiSecret: WIRE_CREDENTIALS.apiSecret,
}

const px = String(WIRE_PRICE)
const minute = () => Math.floor(Date.now() / 60_000) * 60_000

export const cryptocomSays = (...data: Array<unknown>) => ({
  id: -1,
  code: 0,
  result: { data },
})
/** What it says of one order, and to one that arrived. */
export const cryptocomSaysOne = (result: object) => ({ id: 1, code: 0, result })
export const cryptocomNo = (code: number, message: string) => ({
  id: 1,
  code,
  message,
})

const PAIR = {
  symbol: 'BTC_USD',
  inst_type: 'CCY_PAIR',
  base_ccy: 'BTC',
  quote_ccy: 'USD',
  price_tick_size: '0.01',
  qty_tick_size: '0.00001',
  tradable: true,
}
const day = () => ({
  i: 'BTC_USD',
  h: px,
  l: px,
  a: px,
  v: '10',
  vv: String(10 * WIRE_PRICE),
  c: '0',
  b: String(WIRE_PRICE - 1),
  k: String(WIRE_PRICE + 1),
  oi: '0',
  t: Date.now(),
})

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/public/get-instruments': cryptocomSays(PAIR),
  '/public/get-tickers': () => cryptocomSays(day()),
  '/public/get-trades': () =>
    cryptocomSays({
      d: '1',
      t: Date.now(),
      q: '1',
      p: px,
      s: 'sell',
      i: 'BTC_USD',
    }),
  '/public/get-book': () =>
    cryptocomSays({
      bids: [[String(WIRE_PRICE - 1), '100', '1']],
      asks: [[String(WIRE_PRICE + 1), '100', '1']],
      t: Date.now(),
    }),
  // One bar, at the price everything here costs, and nothing before it.
  '/public/get-candlestick': () =>
    cryptocomSays({ o: px, h: px, l: px, c: px, v: '1', t: minute() }),

  '/private/user-balance': cryptocomSays({
    position_balances: [
      { instrument_name: 'USD', quantity: '1000', reserved_qty: '100' },
    ],
  }),
  '/private/get-open-orders': cryptocomSays(),
  '/private/advanced/get-open-orders': cryptocomSays(),
  '/private/get-order-history': cryptocomSays(),
  '/private/advanced/get-order-history': cryptocomSays(),
  '/private/get-order-detail': cryptocomNo(212, 'INVALID_ORDERID'),
  '/private/advanced/get-order-detail': cryptocomNo(212, 'INVALID_ORDERID'),

  // On the connection of an account.
  'public/auth': { code: 0 },
}

const CHANGES = /^private\/(advanced\/)?(create|cancel)-/

export const fakeCryptocom = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    prefix: '/exchange/v1',
    answers: { ...ANSWERS, ...over },
    notSent: () => cryptocomNo(1, READ_NOT_SENT),
    isRead: () => true,
    hears: (frame, socket, answers) => {
      const { id, method, params } = frame
      const isChange = CHANGES.test(method)
      queueMicrotask(() => {
        if (method === 'subscribe') {
          for (const channel of params.channels) {
            const result = { subscription: channel, channel, data: [] }
            socket.says({ id, method, code: 0, result })
          }
          return
        }
        const known = answers[method]
        // One that throws is a connection that went dead.
        try {
          const answer = typeof known === 'function' ? known(frame) : known
          const said = answer ?? cryptocomNo(1, READ_NOT_SENT)
          socket.says({ ...said, id, method })
        } catch {
          socket.drops()
        }
      })
      return isChange
    },
  })
