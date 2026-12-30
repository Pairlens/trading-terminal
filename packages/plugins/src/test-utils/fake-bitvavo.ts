// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend Bitvavo. Everything about an account is said on one connection, and
 * nothing of it goes by REST. It has nowhere to practise.
 */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer } from './fake-exchange'

export const BITVAVO_ACCOUNT = {
  // Its keys have 64 characters, and it is not asked about one that does not.
  apiKey: WIRE_CREDENTIALS.apiKey.padEnd(64, '0'),
  apiSecret: WIRE_CREDENTIALS.apiSecret,
}

export const bitvavoNo = (errorCode: number, error: string) => ({
  errorCode,
  error,
})

/** An order it took, as it says so. */
export const bitvavoTook = (orderId: string) => ({
  orderId,
  market: 'BTC-EUR',
  created: Date.now(),
  updated: Date.now(),
  status: 'new',
  side: 'buy',
  orderType: 'limit',
  amount: '0.02',
  price: String(WIRE_PRICE),
  filledAmount: '0',
  filledAmountQuote: '0',
  fills: [],
})

const px = String(WIRE_PRICE)
/** What a dollar costs there, which says what an order in euros is worth. */
const DOLLAR = '0.94'
const PRICES: Record<string, string> = {
  'BTC-EUR': px,
  'ETH-EUR': px,
  'USDC-EUR': DOLLAR,
}
const PAIRS = Object.keys(PRICES)

const listed = (market: string) => ({
  market,
  status: 'trading',
  base: market.split('-')[0],
  quote: market.split('-')[1],
  tickSize: '1.00',
  quantityDecimals: 8,
  minOrderInBaseAsset: '0.0001',
  minOrderInQuoteAsset: '5.00',
  maxOrderInBaseAsset: '1000000',
})
const day = (market: string) => {
  const last = PRICES[market]
  return {
    market,
    timestamp: Date.now(),
    open: last,
    high: last,
    low: last,
    last,
    bid: last,
    ask: last,
    volume: '10',
    volumeQuote: String(10 * Number(last)),
  }
}
const minute = () => Math.floor(Date.now() / 60_000) * 60_000
/** One bar, at what the pair costs, and nothing before it. */
const candles = (at: string, query: Record<string, string>) =>
  query['end'] ? [] : [[minute(), at, at, at, at, '1']]

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/markets': PAIRS.map(listed),
  '/ticker/24h': ({ query }) =>
    query['market'] ? day(query['market']) : PAIRS.map(day),
  '/BTC-EUR/trades': () => [
    { id: '1', timestamp: Date.now(), amount: '1', price: px, side: 'sell' },
  ],
  '/BTC-EUR/book': () => ({
    market: 'BTC-EUR',
    nonce: 1,
    bids: [[String(WIRE_PRICE - 1), '100']],
    asks: [[String(WIRE_PRICE + 1), '100']],
    timestamp: Date.now() * 1e6,
  }),
  '/BTC-EUR/candles': ({ query }) => candles(px, query),
  '/USDC-EUR/candles': ({ query }) => candles(DOLLAR, query),

  // On its connection, where an answer has a `response` around it.
  privateGetBalance: [{ symbol: 'EUR', available: '900', inOrder: '100' }],
  privateGetOrdersOpen: [],
  privateGetOrders: [],
  privateGetOrder: bitvavoNo(240, 'No order found.'),
  getTickerPrice: { market: 'BTC-EUR', price: px },
}

/** The number of no order: whoever asks about it only tries a key. */
const NOBODY = '00000000-0000-0000-0000-000000000000'

export const fakeBitvavo = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    prefix: '/v2',
    answers: { ...ANSWERS, ...over },
    notSent: () => bitvavoNo(203, READ_NOT_SENT),
    hears: (frame, socket, answers) => {
      const { action, requestId, orderId } = frame
      const isCheck = orderId === NOBODY
      queueMicrotask(() => {
        const known = answers[isCheck ? 'authenticate' : action]
        // One that throws is a connection that went dead.
        let said: any
        try {
          said = typeof known === 'function' ? known(frame) : known
        } catch {
          socket.drops()
          return
        }
        switch (action) {
          case 'authenticate':
            socket.says(
              said?.errorCode
                ? { action, ...said }
                : { event: 'authenticate', authenticated: true },
            )
            return
          case 'subscribe':
            socket.says({ event: 'subscribed', subscriptions: {} })
            return
          case 'getTime':
            socket.says({ action, response: { time: Date.now() } })
            return
          case 'unsubscribe':
            return
        }
        said ??= isCheck
          ? bitvavoNo(240, 'No order found.')
          : bitvavoNo(203, READ_NOT_SENT)
        socket.says({
          action,
          requestId,
          ...(said.errorCode ? said : { response: said }),
        })
      })
      return /^private(Create|Cancel)/.test(action) && !isCheck
    },
  })
