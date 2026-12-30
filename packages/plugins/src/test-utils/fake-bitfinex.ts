// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend Bitfinex. It answers in lists, and to a question about an account
 * it is asked with a POST. Only what stands under `w` changes anything.
 */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer } from './fake-exchange'

export const BITFINEX_ACCOUNT = {
  apiKey: WIRE_CREDENTIALS.apiKey,
  apiSecret: WIRE_CREDENTIALS.apiSecret,
}

/** A real pair and the one people practise on. */
const PAIRS = ['BTCUST', 'TESTBTC:TESTUSDT']
const minute = () => Math.floor(Date.now() / 60_000) * 60_000

type Order = { id?: number; cid?: number; symbol?: string; amount?: string }
/** An order that waits, the way it lists them. */
export const bitfinexRow = ({
  id = 5,
  cid = 7,
  symbol = 'tBTCUST',
  amount = '0.02',
}: Order = {}) => [
  ...[id, null, cid, symbol, Date.now(), Date.now()],
  ...[Number(amount), Number(amount), 'EXCHANGE LIMIT', null, null, null, 0],
  ...['ACTIVE', null, null, 59_000, 0, 0, 0],
]
/** What it says to something that was to be done. */
export const bitfinexTook = (about: string, what: unknown) => [
  ...[Date.now(), about, null, null, what, null, 'SUCCESS', 'Submitting'],
]
export const bitfinexNo = (code: number, said: string) =>
  Response.json(['error', code, said], { status: 500 })

const about = PAIRS.map((pair) => [
  pair,
  [null, null, null, '0.00004', '2000.0', null, null, null, null, null],
])
const day = [
  ...[WIRE_PRICE - 1, 10, WIRE_PRICE + 1, 10, 0, 0],
  ...[WIRE_PRICE, 10, WIRE_PRICE, WIRE_PRICE],
]

/** What it answers about one pair stands in the address. */
const ofPair = (pair: string): Record<string, ExchangeAnswer> => ({
  [`/ticker/t${pair}`]: day,
  [`/trades/t${pair}/hist`]: () => [[1, Date.now(), -1, WIRE_PRICE]],
  [`/book/t${pair}/P0`]: [
    [WIRE_PRICE - 1, 1, 100],
    [WIRE_PRICE + 1, 1, -100],
  ],
  // One bar, at the price everything here costs, and nothing before it.
  ...Object.fromEntries(
    ['1m', '5m', '15m', '30m', '1h', '1D', '1W', '1M'].map((every) => [
      `/candles/trade:${every}:t${pair}/hist`,
      () => [[minute(), WIRE_PRICE, WIRE_PRICE, WIRE_PRICE, WIRE_PRICE, 1]],
    ]),
  ),
})

/** A key that may not say whose it is, which is how it comes at first. */
const RIGHTS = [
  ['account', 0, 0],
  ['history', 1, 0],
  ['orders', 1, 1],
  ['wallets', 1, 0],
]

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/conf/pub:list:pair:exchange,pub:info:pair': [PAIRS, about],
  '/tickers': () => PAIRS.map((pair) => [`t${pair}`, ...day]),
  ...ofPair(PAIRS[0]),
  ...ofPair(PAIRS[1]),
  '/auth/r/permissions': RIGHTS,
  '/auth/r/wallets': [
    ['exchange', 'UST', 1000, 0, 900],
    ['margin', 'UST', 5, 0, 5],
  ],
  '/auth/r/orders': [],
  '/auth/r/orders/hist': [],
}

export const fakeBitfinex = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    prefix: '/v2',
    answers: { ...ANSWERS, ...over },
    notSent: () => bitfinexNo(10001, READ_NOT_SENT),
    isRead: ({ path }) => !path.startsWith('/auth/w/'),
    greets: (socket) =>
      socket.says({ event: 'info', version: 2, platform: { status: 1 } }),
    hears: ({ event, cid, subId, channel }, socket) => {
      const chanId = socket.sent.length
      const said = {
        auth: { event, status: 'OK', chanId: 0 },
        ping: { event: 'pong', cid, ts: Date.now() },
        subscribe: { event: 'subscribed', subId, chanId, channel },
      }[event as string]
      if (said) queueMicrotask(() => socket.says(said))
      return false
    },
  })
