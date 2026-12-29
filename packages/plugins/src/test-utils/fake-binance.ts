// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend Binance, coins and futures. Its answers go by the whole path,
 * because the two have paths of their own.
 */
import { READ_NOT_SENT, WIRE_CREDENTIALS, WIRE_PRICE } from './order-wire'
import { fakeExchange } from './fake-exchange'
import type { ExchangeAnswer, Question } from './fake-exchange'

export const BINANCE_ACCOUNT = WIRE_CREDENTIALS

/** How it says no: a status of its own, and the reason as a number. */
export const binanceNo = (code: number, msg: string, status = 400) =>
  Response.json({ code, msg }, { status })

export const BINANCE_SPOT = {
  symbol: 'BTCUSDT',
  status: 'TRADING',
  baseAsset: 'BTC',
  quoteAsset: 'USDT',
  filters: [
    { filterType: 'PRICE_FILTER', tickSize: '0.10000000' },
    {
      filterType: 'LOT_SIZE',
      stepSize: '0.00001000',
      minQty: '0.00001000',
      maxQty: '9000.00000000',
    },
    { filterType: 'NOTIONAL', minNotional: '5.00000000' },
  ],
}
export const BINANCE_PERP = {
  symbol: 'BTCUSDT',
  contractType: 'PERPETUAL',
  status: 'TRADING',
  baseAsset: 'BTC',
  quoteAsset: 'USDT',
  marginAsset: 'USDT',
  filters: [
    { filterType: 'PRICE_FILTER', tickSize: '0.10' },
    {
      filterType: 'LOT_SIZE',
      stepSize: '0.001',
      minQty: '0.001',
      maxQty: '1000',
    },
    { filterType: 'MIN_NOTIONAL', notional: '50' },
  ],
}

const px = String(WIRE_PRICE)
const day = {
  symbol: 'BTCUSDT',
  lastPrice: px,
  priceChangePercent: '0.000',
  bidPrice: String(WIRE_PRICE - 1),
  askPrice: String(WIRE_PRICE + 1),
  highPrice: px,
  lowPrice: px,
  volume: '10',
  quoteVolume: '600000',
  closeTime: 1_798_577_985_005,
}
const mark = {
  symbol: 'BTCUSDT',
  markPrice: px,
  indexPrice: px,
  lastFundingRate: '0.00010000',
  nextFundingTime: 1_798_588_800_000,
  time: 1_798_577_985_005,
}
/** One market when it was named, and a list of them when not. */
const oneOrAll =
  (row: object) =>
  ({ query }: Question) =>
    query['symbol'] ? row : [row]
const book = {
  lastUpdateId: 1,
  bids: [[String(WIRE_PRICE - 1), '100']],
  asks: [[String(WIRE_PRICE + 1), '100']],
}
/** One bar, at the price everything here costs, and nothing before it. */
const bars = ({ query }: Question) =>
  query['endTime']
    ? []
    : [[Math.floor(Date.now() / 60_000) * 60_000, px, px, px, px, '1']]

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/api/v3/exchangeInfo': ({ query }) => ({
    symbols: query['symbolStatus'] === 'TRADING' ? [BINANCE_SPOT] : [],
  }),
  '/api/v3/ticker/24hr': oneOrAll(day),
  '/api/v3/depth': book,
  '/api/v3/klines': bars,
  '/api/v3/aggTrades': [],

  '/fapi/v1/exchangeInfo': { symbols: [BINANCE_PERP] },
  '/fapi/v1/ticker/24hr': oneOrAll(day),
  '/fapi/v1/premiumIndex': oneOrAll(mark),
  '/fapi/v1/fundingInfo': [],
  '/fapi/v1/depth': book,
  '/fapi/v1/klines': bars,
  '/fapi/v1/aggTrades': [],
  // What the account has before anybody sets it.
  '/fapi/v1/symbolConfig': [
    { symbol: 'BTCUSDT', marginType: 'CROSSED', leverage: 1 },
  ],
  '/fapi/v1/leverage': { symbol: 'BTCUSDT' },
}

export const fakeBinance = (over: Record<string, ExchangeAnswer> = {}) =>
  fakeExchange({
    answers: { ...ANSWERS, ...over },
    notSent: () => binanceNo(-2010, READ_NOT_SENT),
  })
