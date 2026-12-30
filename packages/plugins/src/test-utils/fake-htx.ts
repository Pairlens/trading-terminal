// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend HTX. Its practice site is another address and answers to the newest
 * generation of its API (`/api/v6`), and the real one to the two before it.
 */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer } from './fake-exchange'

export const HTX_ACCOUNT = {
  apiKey: WIRE_CREDENTIALS.apiKey,
  apiSecret: WIRE_CREDENTIALS.apiSecret,
}

const below = String(WIRE_PRICE - 1)
const above = String(WIRE_PRICE + 1)
const micros = () => `${Date.now()}000`

/** The first generation, the second one and the newest, when they say yes. */
export const htxSays = (data: unknown) => ({ status: 'ok', data })
export const htxSays2 = (data: unknown) => ({
  code: 200,
  message: 'success',
  data,
})
export const htxSays6 = (...data: Array<unknown>) => ({
  code: '0',
  msg: '',
  data,
})
/** And when they say no. */
export const htxNo = (code: string, words: string) => ({
  status: 'error',
  'err-code': code,
  'err-msg': words,
  data: null,
})
export const htxNo2 = (code: number, message: string) => ({ code, message })
export const htxNo6 = (code: string, msg: string) => ({ code, msg, data: [] })

const tick = (about: object) => ({ status: 'ok', ts: Date.now(), tick: about })
const PAIR = {
  instType: 'SPOT',
  instId: 'BTC-USDT',
  baseCcy: 'BTC',
  quoteCcy: 'USDT',
  tickSz: '0.01',
  lotSz: '0.000001',
  minSz: '1',
  maxLmtSz: '1000',
  state: 'live',
}
const second = () => Math.floor(Date.now() / 60_000) * 60
// One bar, at the price everything here costs, and nothing before it.
const bars = () =>
  htxSays([
    {
      id: second(),
      open: WIRE_PRICE,
      high: WIRE_PRICE,
      low: WIRE_PRICE,
      close: WIRE_PRICE,
      amount: 1,
      vol: WIRE_PRICE,
      count: 1,
    },
  ])
const DAY = {
  open: WIRE_PRICE,
  high: WIRE_PRICE,
  low: WIRE_PRICE,
  close: WIRE_PRICE,
  amount: 10,
  vol: 10 * WIRE_PRICE,
}
const sold = () => ({
  id: 1,
  ts: Date.now(),
  data: [
    {
      'trade-id': 1,
      price: WIRE_PRICE,
      amount: 1,
      direction: 'sell',
      ts: Date.now(),
    },
  ],
})

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/api/v6/public/instruments': htxSays6(PAIR),
  '/v1/settings/common/market-symbols': htxSays([
    {
      symbol: 'btcusdt',
      bc: 'btc',
      qc: 'usdt',
      pp: 2,
      ap: 6,
      minov: '1',
      lomaxoa: '1000',
      state: 'online',
    },
  ]),
  '/market/detail/merged': () =>
    tick({ ...DAY, bid: [WIRE_PRICE - 1, 100], ask: [WIRE_PRICE + 1, 100] }),
  '/market/tickers': htxSays([
    { ...DAY, symbol: 'btcusdt', bid: WIRE_PRICE - 1, ask: WIRE_PRICE + 1 },
  ]),
  '/market/depth': () =>
    tick({ bids: [[WIRE_PRICE - 1, 100]], asks: [[WIRE_PRICE + 1, 100]] }),
  '/market/trade': () => tick(sold()),
  '/market/history/trade': () => htxSays([sold()]),
  '/market/history/kline': bars,
  '/market/history/candles': bars,

  '/v1/account/accounts': htxSays([
    { id: 7, type: 'spot', subtype: '', state: 'working' },
  ]),
  '/v2/user/uid': htxSays2(7),
  '/v2/user/api-key': htxSays2([{ permission: 'readOnly,trade' }]),
  '/v1/account/accounts/7/balance': htxSays({
    id: 7,
    list: [
      { currency: 'usdt', type: 'trade', balance: '900' },
      { currency: 'usdt', type: 'frozen', balance: '100' },
    ],
  }),
  '/v1/order/openOrders': htxSays([]),
  '/v1/order/history': htxSays([]),
  '/v1/order/matchresults': htxSays([]),
  '/v1/order/orders/getClientOrder': htxNo('base-record-invalid', 'No order'),
  '/v2/algo-orders/opening': htxSays2([]),
  '/v2/algo-orders/specific': htxSays2(null),

  '/api/v6/market/books': () =>
    htxSays6({ bids: [[below, '100']], asks: [[above, '100']], ts: micros() }),
  '/api/v6/account/config': htxSays6({ acctLv: '1', perm: 'read_only,trade' }),
  '/api/v6/account/balance': htxSays6({
    details: [{ ccy: 'USDT', eq: '750', availBal: '700', availEq: '' }],
  }),
  '/api/v6/trade/orders-pending': htxSays6(),
  '/api/v6/trade/orders-history': htxSays6(),
  '/api/v6/algo/orders-pending': htxSays6(),
  '/api/v6/algo/orders-history': htxSays6(),
}

export const fakeHtx = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    answers: { ...ANSWERS, ...over },
    notSent: () => htxNo('read-not-sent', READ_NOT_SENT),
    hears: (frame, { url, says }) => {
      if (frame === 'ping') return false
      queueMicrotask(() => {
        if (url.endsWith('/ws/v2')) {
          const { action, ch } = frame
          if (action !== 'pong') says({ action, code: 200, ch, data: {} })
          return
        }
        const { id, op, args } = frame
        if (op === 'login') says({ event: 'login', code: '0', msg: '' })
        if (op === 'subscribe') says({ id, event: op, arg: args[0] })
      })
      return false
    },
  })
