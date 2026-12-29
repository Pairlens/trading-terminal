// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend OKX. Its answers go by the path after `/api/v5`.
 */
import {
  READ_NOT_SENT,
  WIRE_CONTRACT,
  WIRE_CREDENTIALS,
  WIRE_PRICE,
} from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer, Question } from './fake-exchange'

export const OKX_ACCOUNT = WIRE_CREDENTIALS

export type OkxAnswer = ExchangeAnswer

export const okxDone = (...data: Array<unknown>) => ({
  code: '0',
  msg: '',
  data,
})
/** How it says no to one order: the reason is next to it. */
export const okxNo = (sCode: string, sMsg: string) => ({
  code: '1',
  msg: 'All operations failed',
  data: [{ sCode, sMsg, ordId: '' }],
})

export const OKX_SPOT = {
  instId: 'BTC-USDT',
  instType: 'SPOT',
  baseCcy: 'BTC',
  quoteCcy: 'USDT',
  settleCcy: '',
  instFamily: '',
  ctType: '',
  ctVal: '',
  ctMult: '',
  tickSz: '0.1',
  lotSz: '0.00001',
  minSz: '0.00001',
  maxLmtSz: '9999',
  lever: '10',
  state: 'live',
}
export const OKX_SWAP = {
  ...OKX_SPOT,
  instId: 'BTC-USDT-SWAP',
  instType: 'SWAP',
  baseCcy: '',
  quoteCcy: '',
  settleCcy: 'USDT',
  instFamily: 'BTC-USDT',
  ctType: 'linear',
  ctVal: String(WIRE_CONTRACT),
  ctMult: '1',
  lotSz: '1',
  minSz: '1',
  maxLmtSz: '100000000',
  lever: '100',
}
/** What an account in Europe trades: filed as a future, settled in dollars. */
export const OKX_X_PERP = {
  ...OKX_SWAP,
  instId: 'BTC-USD_UM_XPERP-310404',
  instType: 'FUTURES',
  settleCcy: 'USD',
  instFamily: 'BTC-USD_UM_XPERP',
  lever: '50',
}
const MARKETS = [OKX_SPOT, OKX_SWAP, OKX_X_PERP]
const marketsOf = ({ query }: Question) =>
  MARKETS.filter(({ instType }) => instType === query['instType'])

const px = String(WIRE_PRICE)
const ticker = (instId: string, instType: string) => ({
  instId,
  instType,
  last: px,
  bidPx: String(WIRE_PRICE - 1),
  askPx: String(WIRE_PRICE + 1),
  open24h: px,
  high24h: px,
  low24h: px,
  vol24h: '10',
  volCcy24h: '600000',
  ts: String(Date.now()),
})

const ANSWERS: Record<string, OkxAnswer> = {
  '/public/instruments': (asked) => okxDone(...marketsOf(asked)),
  '/market/ticker': ({ query }) =>
    okxDone(ticker(query['instId'], query['instType'] ?? 'SPOT')),
  '/market/tickers': (asked) =>
    okxDone(
      ...marketsOf(asked).map(({ instId, instType }) =>
        ticker(instId, instType),
      ),
    ),
  '/public/open-interest': (asked) =>
    okxDone(...marketsOf(asked).map(({ instId }) => ({ instId, oi: '5' }))),
  '/public/mark-price': (asked) =>
    okxDone(...marketsOf(asked).map(({ instId }) => ({ instId, markPx: px }))),
  '/market/books': okxDone({
    bids: [[String(WIRE_PRICE - 1), '100', '0', '1']],
    asks: [[String(WIRE_PRICE + 1), '100', '0', '1']],
    ts: '1',
    seqId: 1,
  }),
  // One bar, at the price everything here costs.
  '/market/candles': () =>
    okxDone([
      String(Math.floor(Date.now() / 60_000) * 60_000),
      ...[px, px, px, px, '1', '1', '1', '0'],
    ]),
  // And nothing before it.
  '/market/history-candles': okxDone(),
  '/account/config': okxDone({ settleCcy: 'USD' }),
  // What the account has before anybody sets it.
  '/account/leverage-info': okxDone({ lever: '1', mgnMode: 'cross' }),
  '/account/set-leverage': okxDone({}),
}

export const fakeOkx = (over: Record<string, OkxAnswer> = {}) =>
  fakeExchange({
    answers: { ...ANSWERS, ...over },
    notSent: () => okxNo('51000', READ_NOT_SENT),
    prefix: '/api/v5',
  })
